"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const entry = path.join(__dirname, "render.cjs");
const markup = (body, style = "", head = "") =>
  '<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Sentetik</title><style>' +
  "@page{size:110mm 180mm;margin:0}main{width:110mm;height:179.65mm;break-after:page;overflow:hidden}" +
  'main:last-child{break-after:auto}' + style + "</style>" + head + "</head><body>" + body + "</body></html>";
const sheet = content => "<main data-nx-physical-page>" + content + "</main>";
const run = html => spawnSync(process.execPath, [entry], {
  input: html, timeout: 45_000, maxBuffer: 13 * 1024 * 1024, windowsHide: true,
});

test("renders two physical sheets through sandboxed Edge and returns binary PDF only", () => {
  const result = run(markup(sheet('<a href="#target">Birinci sayfa</a>') +
    sheet('<h2 id="target">İkinci sayfa</h2><svg viewBox="0 0 20 20"><rect x="5" y="5" width="10" height="10"/></svg>')));
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr.toString());
  assert.match(result.stderr.toString(), /^pages=2\r?\n$/);
  assert.equal(result.stdout.subarray(0, 5).toString(), "%PDF-");
});

test("flows a long standard order across native A4 pages without losing lines", () => {
  const rows = Array.from({ length: 104 }, (_, i) => '<tr><td>QA-STANDARD-' +
    String(i + 1).padStart(3, '0') + '</td><td>Example ordered item with selectable text</td></tr>').join('');
  const html = '<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Standard QA</title><style>' +
    '@page{size:A4;margin:12mm}body{margin:0}table{width:100%;border-collapse:collapse}' +
    'td,th{padding:14px 7px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}' +
    '</style></head><body><main data-nx-standard-document=""><h1>Standard QA</h1><table>' +
    '<thead><tr><th>Item number</th><th>Description</th></tr></thead><tbody>' +
    rows + '</tbody></table><footer>End of order</footer></main></body></html>';
  const result = run(html);
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr.toString());
  assert.match(result.stderr.toString(), /^pages=auto\r?\n$/);
  const verify = spawnSync("python", ["-c", [
    "import re,sys,io",
    "from pypdf import PdfReader",
    "pages=PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=True).pages",
    "assert len(pages) >= 3",
    "assert all(abs(float(p.mediabox.width)-595.28)<1 and abs(float(p.mediabox.height)-841.89)<1 for p in pages)",
    "text='\\n'.join(p.extract_text() for p in pages)",
    "assert re.findall(r'QA-STANDARD-[0-9]{3}',text)==[f'QA-STANDARD-{i:03d}' for i in range(1,105)]",
    "assert text.count('End of order')==1",
  ].join("\n")], { input: result.stdout, timeout: 15_000, windowsHide: true });
  assert.equal(verify.error, undefined);
  assert.equal(verify.status, 0, verify.stderr.toString());
});

test("rejects markup outside the passive document contract", () => {
  for (const input of [
    markup("<p>Not a physical sheet</p>"),
    markup('<main data-nx-standard-document="">Standard</main>' + sheet("Physical")),
    markup('<main data-nx-standard-document="" data-nx-physical-page>Mixed attributes</main>'),
    markup('<main data-nx-standard-document=""><span data-nx-standard-document="">Nested marker</span></main>'),
    markup(sheet("<span>One</span>") + "<p>Outside sheet</p>"),
    markup(sheet("<object>Not passive</object>")),
    markup(sheet('<a href="https://example.invalid/unused">External</a>')),
    markup(sheet('<img src="file:///never-read.png" alt="">')),
    markup(sheet("<div>Plain</div>"), '@import "https://example.invalid/unused.css";'),
    markup(sheet("<div>Plain</div>"), "", "<base href='https://example.invalid/unused/'>"),
  ]) {
    const result = run(input);
    assert.equal(result.error, undefined);
    assert.equal(result.status, 2, result.stderr.toString());
    assert.equal(result.stdout.length, 0);
  }
});

test("rejects input exceeding 2 MiB without starting the browser", () => {
  const result = run(Buffer.alloc(2 * 1024 * 1024 + 1, 0x41));
  assert.equal(result.status, 2, result.stderr.toString());
  assert.equal(result.stdout.length, 0);
});
