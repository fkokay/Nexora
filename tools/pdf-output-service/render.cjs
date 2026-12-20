"use strict";

// Local trusted-preview edge: measured sheets or single native flow in, PDF out. No local paths,
// remote navigation or script are accepted in the document.
const path = require("node:path");
const MAX_INPUT = 2 * 1024 * 1024;
const MAX_OUTPUT = 12 * 1024 * 1024;
const MAX_SHEETS = 120;
const PRINT_TIMEOUT = 12_000;
const JOB_TIMEOUT = 22_000;
let activeBrowser;
let deadlineReached = false;
const SECURITY_META = '<meta http-equiv="Content-Security-Policy" content="' +
  "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; " +
  "frame-src 'none'; worker-src 'none'; connect-src 'none'; script-src 'none'; " +
  "style-src 'unsafe-inline'; img-src data:; font-src 'none'; media-src 'none'" + '">';

class InvalidPrint extends Error {}

async function input() {
  const chunks = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > MAX_INPUT) throw new InvalidPrint();
    chunks.push(chunk);
  }
  if (!length) throw new InvalidPrint();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, length));
  } catch {
    throw new InvalidPrint();
  }
}

// This function runs in an isolated context inside Chromium. Parsing happens
// in an inert HTML document with no source-script execution. Only the checked
// DOM is serialized into the print page; source HTML is never navigated to.
function validateMarkup({ html, maximumSheets }) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const reject = () => { throw new Error("Invalid physical sheets"); };
  const htmlNS = "http://www.w3.org/1999/xhtml";
  const svgNS = "http://www.w3.org/2000/svg";
  const htmlTags = new Set(("main header footer section article aside div span p h1 h2 h3 h4 h5 h6 " +
    "small strong b i em u s br pre blockquote sub sup ul ol li a img table thead tbody tfoot " +
    "tr th td colgroup col caption").split(" "));
  const svgTags = new Set("svg g path rect line polyline polygon circle ellipse text tspan title desc".split(" "));
  const globalAttrs = new Set("class id title style role dir lang hidden tabindex".split(" "));
  const svgAttrs = new Set(("xmlns viewBox preserveAspectRatio fill fill-rule fill-opacity stroke " +
    "stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity " +
    "opacity vector-effect shape-rendering color transform x y x1 y1 x2 y2 rx ry cx cy r " +
    "width height d points text-anchor dominant-baseline font-size font-family focusable").split(" "));
  const extraAttrs = {
    a: new Set(["href"]), img: new Set(["src", "alt", "height", "width"]),
    col: new Set(["span"]), colgroup: new Set(["span"]),
    td: new Set(["colspan", "rowspan", "headers"]),
    th: new Set(["colspan", "rowspan", "headers", "scope", "abbr"]),
  };
  const fragment = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,159}$/;
  const imageType = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;
  const hasUnsafeCss = value => /\\|\/\*|@\s*(?:import|font-face|namespace)|(?:\burl|\bsrc|\bimage-set|\bexpression)\s*\(/i.test(value);
  const identifiers = new Set();
  const targets = new Set();
  const checkedImages = new Set();
  let imagePixels = 0;

  function acceptImage(src) {
    if (checkedImages.has(src)) return;
    if (src.length > 100_000) reject();
    const match = imageType.exec(src);
    if (!match) reject();
    const bytes = Uint8Array.from(atob(match[2]), ch => ch.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    let w, h;
    if (match[1] === "png" && bytes.length >= 33 &&
        [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82].every((x,i) => bytes[i] === x)) {
      w = view.getUint32(16); h = view.getUint32(20);
    } else if (match[1] === "jpeg" && bytes[0] === 255 && bytes[1] === 216) {
      for (let i = 2; i + 2 < bytes.length;) {
        if (bytes[i++] !== 255) reject();
        while (bytes[i] === 255) i++;
        const marker = bytes[i++];
        if (i + 2 > bytes.length) reject();
        const n = view.getUint16(i);
        if (n < 2 || i + n > bytes.length) reject();
        if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker) && n >= 7) {
          h = view.getUint16(i + 3); w = view.getUint16(i + 5); break;
        }
        if (marker === 218 || marker === 217) break;
        i += n;
      }
    }
    if (!w || !h || w > 2048 || h > 2048 || (imagePixels += w * h) > 12_600_000) reject();
    checkedImages.add(src);
  }

  if (doc.doctype?.name !== "html" || doc.doctype.publicId || doc.doctype.systemId ||
      doc.documentElement.attributes.length !== 1 ||
      doc.documentElement.getAttribute("lang") !== "tr" ||
      doc.head.attributes.length || doc.body.attributes.length ||
      [...doc.documentElement.children].some(node => node !== doc.head && node !== doc.body)) reject();
  const sheets = [...doc.body.children];
  if (!sheets.length || sheets.length > maximumSheets ||
      sheets.some(sheet => sheet.localName !== "main" || sheet.namespaceURI !== htmlNS) ||
      [...doc.body.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) reject();
  const standardMarkers = doc.querySelectorAll("[data-nx-standard-document]");
  const physicalMarkers = doc.querySelectorAll("[data-nx-physical-page]");
  const standard = standardMarkers.length > 0;
  if (standard) {
    if (sheets.length !== 1 || standardMarkers.length !== 1 || physicalMarkers.length ||
        sheets[0].getAttribute("data-nx-standard-document") !== "") reject();
  } else if (physicalMarkers.length !== sheets.length ||
      sheets.some(sheet => !sheet.hasAttribute("data-nx-physical-page"))) reject();
  for (const head of [...doc.head.children]) {
    if (head.namespaceURI !== htmlNS || !["meta", "style", "title"].includes(head.localName)) reject();
    if (head.localName === "meta") {
      const charset = head.attributes.length === 1 && head.getAttribute("charset")?.toLowerCase() === "utf-8";
      const viewport = head.attributes.length === 2 && head.getAttribute("name") === "viewport" &&
        head.getAttribute("content") === "width=device-width,initial-scale=1";
      const sourceCsp = head.attributes.length === 2 && head.getAttribute("http-equiv")?.toLowerCase() === "content-security-policy" &&
        ["default-src 'none'; style-src 'unsafe-inline'", "default-src 'none'; style-src 'unsafe-inline'; img-src data:"].includes(head.getAttribute("content"));
      if (!charset && !viewport && !sourceCsp) reject();
      if (sourceCsp) head.remove();
    } else if (head.attributes.length || (head.localName === "style" && hasUnsafeCss(head.textContent))) reject();
  }
  const nodes = doc.body.querySelectorAll("*");
  if (nodes.length > 30_000) reject();
  for (const element of nodes) {
    const tag = element.localName;
    const isSvg = element.namespaceURI === svgNS;
    if (!(isSvg ? svgTags.has(tag) : element.namespaceURI === htmlNS && htmlTags.has(tag))) reject();
    if (tag === "main" && element.parentNode !== doc.body) reject();
    for (const attr of element.attributes) {
      const { name, value } = attr;
      if (name === "style" && hasUnsafeCss(value)) reject();
      if (name === "id") {
        if (!fragment.test(value) || identifiers.has(value)) reject();
        identifiers.add(value);
      }
      if (name === "href") {
        if (isSvg || tag !== "a" || value[0] !== "#" || !fragment.test(value.slice(1))) reject();
        targets.add(value.slice(1));
      }
      if (name === "src") {
        if (isSvg || tag !== "img") reject();
        acceptImage(value);
      }
      if (name === "xmlns" && (!isSvg || tag !== "svg" || value !== svgNS)) reject();
      if (name.startsWith("aria-") || name.startsWith("data-") || globalAttrs.has(name) ||
          (isSvg ? svgAttrs.has(name) : extraAttrs[tag]?.has(name))) {
        if (isSvg && /\burl\s*\(/i.test(value)) reject();
        continue;
      }
      reject();
    }
    if (tag === "img" && !element.hasAttribute("src")) reject();
  }
  for (const target of targets) if (!identifiers.has(target)) reject();
  return { markup: "<!doctype html>" + doc.documentElement.outerHTML, sheetCount: standard ? "auto" : sheets.length };
}

async function render(html) {
  // Pin to the installed workspace Playwright, not the cwd, PATH or a
  // provider-chosen browser executable.
  const { chromium } = require(path.resolve(__dirname, "../../frontend/erp-web/node_modules/playwright"));
  let browser;
  try {
    browser = await chromium.launch({
      channel: "msedge", headless: true, chromiumSandbox: true, timeout: PRINT_TIMEOUT,
      args: ["--no-first-run", "--disable-background-networking", "--disable-component-update",
        "--disable-sync", "--disable-extensions", "--host-resolver-rules=MAP * ~NOTFOUND"],
    });
    activeBrowser = browser;
    if (deadlineReached) throw new Error("render deadline");
    const context = await browser.newContext({
      javaScriptEnabled: false, serviceWorkers: "block", acceptDownloads: false,
      permissions: [], offline: true,
    });
    let networkAttempts = 0;
    await context.route("**/*", async route => {
      networkAttempts++;
      await route.abort("blockedbyclient");
    });
    const page = await context.newPage();
    page.setDefaultTimeout(PRINT_TIMEOUT);
    page.setDefaultNavigationTimeout(PRINT_TIMEOUT);
    await page.setContent("<!doctype html><head>" + SECURITY_META + "</head>", { waitUntil: "load" });
    let checked;
    try {
      checked = await page.evaluate(validateMarkup, { html, maximumSheets: MAX_SHEETS });
    } catch {
      throw new InvalidPrint();
    }
    if (!checked?.markup || !checked.sheetCount || networkAttempts || page.url() !== "about:blank") throw new InvalidPrint();
    const printable = checked.markup.replace("<head>", "<head>" + SECURITY_META);
    if (printable === checked.markup) throw new InvalidPrint();
    await page.setContent(printable, { waitUntil: "load" });
    await page.emulateMedia({ media: "print" });
    const ready = await page.evaluate(count => {
      const standard = count === "auto";
      const selector = standard ? "body > main[data-nx-standard-document]" : "body > main[data-nx-physical-page]";
      const sheets = [...document.querySelectorAll(selector)];
      return sheets.length === (standard ? 1 : count) && sheets.every(sheet => {
        const { width, height } = sheet.getBoundingClientRect();
        // A flow document can be much taller than a physical sheet. Its
        // browser pagination is unmodified; Python bounds its actual pages.
        return width > 1 && width < 3000 && height > 1 && height < (standard ? 180_000 : 4000);
      }) && [...document.images].every(image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0);
    }, checked.sheetCount);
    if (!ready || networkAttempts || page.url() !== "about:blank" || page.frames().length !== 1) throw new InvalidPrint();
    const pdf = await page.pdf({
      printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false, timeout: PRINT_TIMEOUT,
    });
    if (networkAttempts || page.url() !== "about:blank" || pdf.length > MAX_OUTPUT ||
        !pdf.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new InvalidPrint();
    return { pdf, sheetCount: checked.sheetCount };
  } finally {
    if (browser) await browser.close();
    activeBrowser = undefined;
  }
}

(async () => {
  const watchdog = setTimeout(() => {
    deadlineReached = true;
    // Closing the isolated browser also releases current CDP awaits. Keep a
    // hard fallback below the parent's subprocess timeout.
    if (activeBrowser) void activeBrowser.close().catch(() => {});
    setTimeout(() => process.exit(3), 900).unref();
  }, JOB_TIMEOUT);
  try {
    const { pdf, sheetCount } = await render(await input());
    if (deadlineReached) throw new Error("render deadline");
    // Downstream checks the parsed count; measured sheets must match exactly.
    process.stderr.write("pages=" + sheetCount + "\n");
    process.stdout.write(pdf);
  } catch (error) {
    process.stderr.write(error instanceof InvalidPrint ? "invalid print document\n" : "local PDF renderer unavailable\n");
    process.exitCode = !deadlineReached && error instanceof InvalidPrint ? 2 : 3;
  } finally {
    clearTimeout(watchdog);
  }
})();
