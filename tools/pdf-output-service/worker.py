"""One isolated, bounded in-memory job. No fetches or file storage."""
import base64
import binascii
import json
from io import BytesIO
from pathlib import Path
import re
import subprocess
import sys

from pypdf import PdfReader

from pdftools import AttachmentPageError, compose, validated_titles

MAX_BODY = 17 * 1024 * 1024
MAX_PDFS = 5
MAX_TOTAL = 12 * 1024 * 1024
MAX_OUTPUT = 24 * 1024 * 1024
MAX_LAYOUT = 2 * 1024 * 1024
RENDERER = Path(__file__).with_name("render.cjs")
SHEET_COUNT = re.compile(rb"pages=(auto|[1-9][0-9]{0,2})\r?\n")

def request(raw):
    if not 0 < len(raw) <= MAX_BODY:
        raise ValueError("request length")
    package = json.loads(raw)
    if not isinstance(package, dict) or not {"files","testSign"} <= set(package) <= {"files","testSign","layout","attachmentPages","attachmentTitles"} or type(package["testSign"]) is not bool:
        raise ValueError("request shape")
    layout = None
    if "layout" in package:
        raw_layout = package["layout"]
        if not isinstance(raw_layout,str) or not raw_layout.strip():
            raise ValueError("layout shape")
        layout = raw_layout.encode("utf-8")
        if len(layout) > MAX_LAYOUT:
            raise ValueError("layout length")
    files = package["files"]
    if not isinstance(files, list) or not ((0 <= len(files) <= MAX_PDFS - 1) if layout is not None else (1 <= len(files) <= MAX_PDFS)):
        raise ValueError("file count")
    docs = []
    total = len(layout or b"")
    for file in files:
        if not isinstance(file, str):
            raise ValueError("file format")
        decoded = base64.b64decode(file, validate=True)
        total += len(decoded)
        if not decoded.startswith(b"%PDF-") or total > MAX_TOTAL:
            raise ValueError("file bytes or length")
        docs.append(decoded)
    attachments = len(files) - (0 if layout is not None else 1)
    selections = package.get("attachmentPages", [""] * attachments)
    if not isinstance(selections,list) or len(selections) != attachments or any(not isinstance(s,str) or len(s) > 128 for s in selections):
        raise ValueError("attachment selection shape")
    if "attachmentTitles" in package and package["attachmentTitles"] is None:
        raise ValueError("attachment titles")
    titles = validated_titles(package.get("attachmentTitles"), attachments)
    return docs, package["testSign"], layout, selections, titles

def render_main(layout):
    render = subprocess.run(["node", str(RENDERER)], input=layout, capture_output=True, timeout=25, cwd=RENDERER.parent)
    data = render.stdout
    number = SHEET_COUNT.fullmatch(render.stderr)
    if render.returncode != 0 or number is None or not data.startswith(b"%PDF-") or len(data) > MAX_TOTAL:
        raise ValueError("Could not render main PDF")
    actual = len(PdfReader(BytesIO(data), strict=True).pages)
    hint = number.group(1)
    if not 1 <= actual <= 120 or (hint != b"auto" and actual != int(hint)):
        raise ValueError("Rendered sheet count does not match preview")
    return data

def main():
    try:
        docs, enable_test_sign, layout, selections, titles = request(sys.stdin.buffer.read(MAX_BODY + 1))
    except (ValueError, UnicodeError, binascii.Error):
        sys.stdout.buffer.write(b"invalid")
        return 2
    if layout is not None:
        try:
            docs.insert(0, render_main(layout))
        except Exception:
            sys.stdout.buffer.write(b"layout")
            return 4
    try:
        result = compose(docs,selections,titles)
        if len(result) > MAX_OUTPUT:
            raise ValueError("output length")
    except AttachmentPageError as issue:
        sys.stdout.buffer.write(f"pages:{issue.index}:{issue.page_count}".encode("ascii"))
        return 2
    except (ValueError, UnicodeError, binascii.Error):
        sys.stdout.buffer.write(b"invalid")
        return 2
    if enable_test_sign:
        from signing import sign_test_pdf
        try:
            result = sign_test_pdf(result)
            if len(result) > MAX_OUTPUT:
                raise ValueError("output length")
        except Exception:
            sys.stdout.buffer.write(b"signature")
            return 3
    sys.stdout.buffer.write(result)
    return 0

if __name__ == "__main__":
    sys.exit(main())
