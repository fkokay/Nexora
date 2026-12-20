"use strict";

const form = document.querySelector("#output-form");
const options = document.querySelector("#options");
const mainInput = document.querySelector("#main-pdf");
const manualMain = document.querySelector("#manual-main");
const receivedMain = document.querySelector("#received-main");
const handoffStatus = document.querySelector("#handoff-status");
const useManual = document.querySelector("#use-manual");
const attachmentInput = document.querySelector("#attachments");
const orderList = document.querySelector("#attachment-order");
const signInput = document.querySelector("#test-sign");
const download = document.querySelector("#download");
const submit = document.querySelector("#submit-output");
const status = document.querySelector("#status");
const token = document.querySelector('meta[name="nexora-token"]').content;
const maxAttachments = 4;
const totalLimit = 12 * 1024 * 1024;
const maxLayoutSize = 2 * 1024 * 1024;
const allowedSources = new Set(["http://127.0.0.1:5173", "http://localhost:5173"]);
const noncePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const physicalPage = /<main(?=\s)[^<>]*\sdata-nx-(?:physical-page|standard-document)(?=\s|=|>)[^<>]*>/i;
const attachments = [];
const pageRanges = new Map();
const bookmarkTitles = new Map();
let downloadUrl;
let active = false;
let currentLayout;
let stopHandoff;

function showStatus(message, state = "") {
  status.textContent = message;
  status.dataset.state = state;
}

function clearDownload() {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = undefined;
  download.removeAttribute("href");
  download.hidden = true;
}

function changed() {
  clearDownload();
  showStatus("");
}

function action(label, description, disabled, run) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.setAttribute("aria-label", description);
  button.disabled = disabled;
  button.addEventListener("click", run);
  return button;
}

function focusAction(index, actionIndex) {
  const row = orderList.children[index];
  if (!row) {
    attachmentInput.focus();
    return;
  }
  const actions = row.querySelectorAll("button");
  const button = actions[actionIndex];
  (button.disabled ? actions[2] : button).focus();
}

function attachmentField(file, caption, name, placeholder, limit, state, help) {
  const label = document.createElement("label");
  label.className = "attachment-pages";
  label.append(caption + " ");
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = limit;
  input.placeholder = placeholder;
  input.autocomplete = "off";
  input.value = state.get(file) ?? "";
  input.setAttribute("aria-label", file.name + " " + name);
  input.setAttribute("aria-describedby", help);
  input.addEventListener("input", () => { state.set(file, input.value); changed(); });
  label.append(input);
  return label;
}

function renderAttachments() {
  orderList.replaceChildren();
  orderList.hidden = attachments.length === 0;
  attachments.forEach((file, index) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.className = "attachment-name";
    name.textContent = file.name;
    const range = attachmentField(file, "Sayfalar", "sayfaları", "Örn. 2-4, 7", 128, pageRanges, "attachment-help");
    const bookmark = attachmentField(file, "Yer imi", "yer imi", "Örn. Teknik çizimler", 100, bookmarkTitles, "bookmark-help");
    const actions = document.createElement("div");
    actions.className = "attachment-actions";
    const move = (delta) => {
      const next = index + delta;
      if (next < 0 || next >= attachments.length) return;
      [attachments[index], attachments[next]] = [attachments[next], attachments[index]];
      changed();
      renderAttachments();
      focusAction(next, delta < 0 ? 0 : 1);
      showStatus("Ek sırası güncellendi.");
    };
    actions.append(
      action("Yukarı", file.name + " yukarı taşı", index === 0, () => move(-1)),
      action("Aşağı", file.name + " aşağı taşı", index === attachments.length - 1, () => move(1)),
      action("Kaldır", file.name + " ekini kaldır", false, () => {
        attachments.splice(index, 1);
        pageRanges.delete(file);
        bookmarkTitles.delete(file);
        changed();
        renderAttachments();
        focusAction(Math.min(index, attachments.length - 1), 2);
        showStatus("Ek kaldırıldı.");
      })
    );
    item.append(name, range, bookmark, actions);
    orderList.append(item);
  });
}

function setHandoffStatus(message) {
  handoffStatus.textContent = message;
  handoffStatus.hidden = !message;
}

function releaseLayout() {
  currentLayout = undefined;
  receivedMain.hidden = true;
  manualMain.hidden = false;
  mainInput.disabled = false;
  mainInput.required = true;
}

function initHandoff() {
  const query = new URLSearchParams(window.location.search);
  if (!query.has("handoff") && !query.has("source")) return;
  const source = query.get("source");
  const nonce = query.get("handoff");
  const opener = window.opener;
  const unavailable = "Nexora’dan belge alınamadı. Ana PDF’yi buradan seçebilirsiniz.";
  if ([...query].length !== 2 || query.getAll("handoff").length !== 1 ||
      query.getAll("source").length !== 1 || window.location.hash ||
      !noncePattern.test(nonce ?? "") || !allowedSources.has(source) ||
      !opener || opener.closed || !token || token === "__CSRF_TOKEN__") {
    setHandoffStatus(unavailable);
    return;
  }

  let timer;
  const cancel = () => {
    clearTimeout(timer);
    window.removeEventListener("message", receive);
    stopHandoff = undefined;
    setHandoffStatus("");
  };
  const receive = (event) => {
    if (event.source !== opener || event.origin !== source) return;
    const payload = event.data;
    if (!payload || typeof payload !== "object" || payload.type !== "nexora-pdf-layout" ||
      payload.nonce !== nonce || typeof payload.html !== "string") return;
    const html = payload.html;
    if (!html.length || html.length > maxLayoutSize || !physicalPage.test(html)) return;
    const bytes = new TextEncoder().encode(html).byteLength;
    if (bytes > maxLayoutSize) return;

    cancel();
    changed();
    currentLayout = { html, bytes };
    window.opener = null;
    mainInput.value = "";
    mainInput.required = false;
    mainInput.disabled = true;
    manualMain.hidden = true;
    receivedMain.hidden = false;
    setHandoffStatus("Nexora belgesi alındı.");
  };
  setHandoffStatus("Nexora belgesi bekleniyor. İsterseniz ana PDF’yi buradan da seçebilirsiniz.");
  stopHandoff = cancel;
  window.addEventListener("message", receive);
  timer = window.setTimeout(() => {
    cancel();
    setHandoffStatus(unavailable);
  }, 8000);
  try {
    opener.postMessage({ type: "nexora-pdf-ready", nonce }, source);
  } catch {
    cancel();
    setHandoffStatus(unavailable);
  }
}

useManual.addEventListener("click", () => {
  changed();
  releaseLayout();
  setHandoffStatus("");
  mainInput.focus();
});
mainInput.addEventListener("change", () => {
  if (mainInput.files.length) {
    stopHandoff?.();
    setHandoffStatus("");
  }
  changed();
});
signInput.addEventListener("change", changed);
attachmentInput.addEventListener("change", () => {
  const selected = Array.from(attachmentInput.files);
  attachmentInput.value = "";
  changed();
  if (selected.length + attachments.length > maxAttachments) {
    showStatus("En fazla 4 PDF eki seçebilirsiniz. Mevcut ekler değiştirilmedi.", "error");
    return;
  }
  attachments.push(...selected);
  renderAttachments();
  if (selected.length) showStatus(attachments.length + " PDF eki seçildi.");
});

async function readPdf(file) {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (head.length !== 5 || ![37, 80, 68, 70, 45].every((byte, index) => head[index] === byte)) {
    throw new Error("Seçilen dosyalardan biri geçerli bir PDF başlığı içermiyor.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const value = reader.result;
      const marker = typeof value === "string" ? value.indexOf(",") : -1;
      if (marker < 0) {
        reject(new Error("Seçilen PDF okunamadı."));
        return;
      }
      resolve(value.slice(marker + 1));
    });
    reader.addEventListener("error", () => reject(new Error("Seçilen PDF okunamadı.")));
    reader.addEventListener("abort", () => reject(new Error("PDF okuma işlemi iptal edildi.")));
    reader.readAsDataURL(file);
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (active) return;
  clearDownload();
  stopHandoff?.();
  const layout = currentLayout;
  const primary = mainInput.files[0];
  if (!layout && !primary) {
    showStatus("Önce ana PDF’yi seçin.", "error");
    return;
  }
  const files = layout ? [...attachments] : [primary, ...attachments];
  if (files.reduce((sum, file) => sum + file.size, layout?.bytes ?? 0) > totalLimit) {
    showStatus("Ana belge ve ekler toplam 12 MiB’ı aşmamalı." +
      (layout ? " Ekleri azaltarak tekrar deneyin." : ""), "error");
    return;
  }
  if (!token || token === "__CSRF_TOKEN__") {
    showStatus("Yerel oturum bulunamadı. Sayfayı yerel hizmetten yeniden açın.", "error");
    return;
  }
  const testSign = signInput.checked;
  const selections = attachments.map(file => (pageRanges.get(file) ?? "").trim());
  const titles = attachments.map(file => (bookmarkTitles.get(file) ?? "").trim());
  active = true;
  options.disabled = true;
  form.setAttribute("aria-busy", "true");
  showStatus("PDF hazırlanıyor…");
  try {
    const encoded = [];
    for (const file of files) encoded.push(await readPdf(file));
    let result;
    try {
      result = await fetch("/v1/output", {
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Nexora-Token": token },
        body: JSON.stringify({ files: encoded, testSign,
          ...(layout && { layout: layout.html }),
          ...(selections.some(Boolean) && { attachmentPages: selections }),
          ...(titles.some(Boolean) && { attachmentTitles: titles }) })
      });
    } catch {
      throw new Error("Yerel PDF hizmetine ulaşılamadı.");
    }
    if (!result.ok) {
      const data = await result.json().catch(() => null);
      const message = typeof data?.message === "string" ? data.message.trim().slice(0, 300) : "";
      throw new Error(message || "Yerel PDF hizmeti çıktıyı hazırlayamadı.");
    }
    if (result.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/pdf") {
      throw new Error("Yerel PDF hizmeti beklenen PDF yanıtını döndürmedi.");
    }
    const pdf = await result.blob();
    if (pdf.size === 0) throw new Error("Yerel PDF hizmeti boş çıktı döndürdü.");
    downloadUrl = URL.createObjectURL(pdf);
    download.href = downloadUrl;
    download.download = testSign ? "nexora-test-imzali-cikti.pdf" : "nexora-cikti.pdf";
    download.hidden = false;
    showStatus(testSign ? "PDF hazır. Yalnızca test sertifikası kullanıldı." : "PDF çıktısı hazır.");
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "PDF hazırlanamadı.", "error");
  } finally {
    active = false;
    options.disabled = false;
    form.removeAttribute("aria-busy");
  }
});

window.addEventListener("pagehide", () => {
  clearDownload();
  stopHandoff?.();
  if (currentLayout) {
    releaseLayout();
    setHandoffStatus("");
  }
});
submit.disabled = false;
initHandoff();
