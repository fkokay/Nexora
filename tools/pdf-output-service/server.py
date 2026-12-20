"""Optional loopback-only PDF output service. No ERP access and no production signing."""
import argparse
import hmac
import json
import os
import re
import secrets
import subprocess
import sys
from urllib.parse import urlsplit
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MAX_BODY = 17 * 1024 * 1024
MAX_OUTPUT = 24 * 1024 * 1024
CHILD_TIMEOUT = 35
ERRORS = {
    b"invalid": (422, "Dosyalar işlenemedi. Şifresiz, imzasız, form içermeyen PDF dosyaları seçin; dosya ve sayfa sınırlarını kontrol edin."),
    b"signature": (422, "Test imzası eklenemedi veya doğrulanamadı. Çıktı oluşturulmadı."),
    b"layout": (422, "Önizleme PDF’ye dönüştürülemedi. Yerel tarayıcıyı kontrol edin veya Yazdır / PDF kaydet yolunu kullanın."),
}

class LocalServer(HTTPServer):
    def __init__(self, port):
        self.token = secrets.token_urlsafe(32)
        super().__init__(("127.0.0.1", port), Handler)
        self.address = "127.0.0.1:" + str(self.server_port)
        self.origin = "http://" + self.address

    def get_request(self):
        conn, address = super().get_request()
        conn.settimeout(8)
        return conn, address

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # Explicitly avoid logging paths, headers, and job details.

    def once(self, name):
        values = self.headers.get_all(name, [])
        return values[0] if len(values) == 1 else None

    def allowed_host(self):
        return self.once("Host") == self.server.address

    def respond(self, status, content, mime, filename=None):
        self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        if filename:
            self.send_header("Content-Disposition", 'attachment; filename="' + filename + '"')
        self.end_headers()
        try:
            self.wfile.write(content)
        except (OSError, TimeoutError):
            pass

    def error(self, status, message):
        self.respond(status, json.dumps({"message":message}, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def do_GET(self):
        if not self.allowed_host():
            return self.error(403, "Geçersiz yerel adres.")
        if self.path == "/healthz":
            return self.respond(200, b'{"status":"ok","mode":"local-test"}', "application/json")
        assets = {"/": ("index.html","text/html"), "/ui.js": ("ui.js","text/javascript"), "/ui.css": ("ui.css","text/css")}
        try:
            requested = urlsplit(self.path)
        except ValueError:
            return self.error(404, "Sayfa bulunamadı.")
        asset = assets.get(requested.path) if not requested.netloc else None
        if not asset:
            return self.error(404, "Sayfa bulunamadı.")
        body = (ROOT / asset[0]).read_bytes()
        if requested.path == "/":
            body = body.replace(b"__CSRF_TOKEN__", self.server.token.encode("ascii"))
        self.respond(200, body, asset[1] + "; charset=utf-8")

    def do_POST(self):
        host_ok = self.allowed_host()
        valid_site = self.once("Origin") == self.server.origin and self.once("Sec-Fetch-Site") in (None, "same-origin")
        token = self.once("X-Nexora-Token") or ""
        if not (host_ok and valid_site and token.isascii() and hmac.compare_digest(token, self.server.token)):
            return self.error(403, "İsteği PDF çıktı sayfasından başlatın.")
        if self.path != "/v1/output":
            return self.error(404, "İşlem bulunamadı.")
        if self.once("Content-Type") != "application/json" or "Transfer-Encoding" in self.headers or "Expect" in self.headers:
            return self.error(415, "Geçersiz istek biçimi.")
        length = self.once("Content-Length") or ""
        if not length.isascii() or not length.isdecimal() or len(length) > 8:
            return self.error(400, "Geçersiz istek uzunluğu.")
        size = int(length)
        if not 0 < size <= MAX_BODY:
            return self.error(413, "PDF paketi boyut sınırını aşıyor.")
        try:
            payload = self.rfile.read(size)
        except (OSError, TimeoutError):
            return self.error(408, "Dosya aktarımı tamamlanmadı.")
        if len(payload) != size:
            return self.error(400, "Dosya aktarımı tamamlanmadı.")
        environment = {key: value for key, value in os.environ.items() if key.upper() in
                       {"SYSTEMROOT","WINDIR","TEMP","TMP","PATH","PYTHONPATH","LANG","LC_ALL",
                        "LOCALAPPDATA","APPDATA","PROGRAMFILES","PROGRAMFILES(X86)","PROGRAMW6432","USERPROFILE","HOMEDRIVE","HOMEPATH"}}
        try:
            result = subprocess.run([sys.executable, "-B", str(ROOT / "worker.py")], cwd=ROOT,
                                    input=payload, capture_output=True, timeout=CHILD_TIMEOUT, env=environment)
        except subprocess.TimeoutExpired:
            return self.error(422, "İşlem süre sınırını aştı. Daha küçük dosyalarla deneyin.")
        except OSError:
            return self.error(503, "PDF işlemcisi başlatılamadı.")
        if result.returncode != 0:
            selection = re.fullmatch(rb"pages:([1-4]):([1-9][0-9]{0,2})", result.stdout)
            if selection:
                index, count = (int(piece) for piece in selection.groups())
                return self.error(422, f"{index}. ek {count} sayfa. 1–{count} arasında, tekrarsız sayfalar veya aralıklar yazın.")
            status, message = ERRORS.get(result.stdout, (503, "PDF işlemcisi hazır değil. Kurulumu kontrol edin."))
            return self.error(status, message)
        if not result.stdout.startswith(b"%PDF-") or len(result.stdout) > MAX_OUTPUT:
            return self.error(422, "PDF çıktı sınırı aşıldı veya geçerli çıktı alınamadı.")
        self.respond(200, result.stdout, "application/pdf", "nexora-pdf-paketi.pdf")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8766)
    options = parser.parse_args()
    with LocalServer(options.port) as server:
        print(server.origin, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()
