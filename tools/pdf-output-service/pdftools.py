"""Conservative PDF composition for trusted, explicitly selected local inputs."""
from io import BytesIO
import re
import unicodedata

from pypdf import PdfReader, PdfWriter, apply_configuration
from pypdf.errors import PyPdfError
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject, NameObject, StreamObject

MAX_DOCUMENTS = 5
MAX_BYTES = 12 * 1024 * 1024
MAX_PAGES = 120
MAX_OUTPUT_BYTES = 16 * 1024 * 1024
MAX_GRAPH_ITEMS = 80_000
MAX_GRAPH_DEPTH = 64

# These features must not silently disappear or survive merging. Signature
# detection deliberately does not attempt to read or verify the signature.
DISALLOWED_KEYS = frozenset({
    "/AcroForm", "/XFA", "/SigFlags", "/ByteRange", "/DocMDP", "/FieldMDP", "/Perms",
    "/AA", "/OpenAction", "/JS", "/JavaScript", "/EmbeddedFiles", "/EF", "/AF",
    "/Collection", "/RichMediaContent", "/RichMediaSettings", "/3DD", "/3DA",
})
DISALLOWED_TYPES = frozenset({"/Sig", "/DocTimeStamp", "/EmbeddedFile", "/Filespec"})
DISALLOWED_SUBTYPES = frozenset({
    "/Widget", "/FileAttachment", "/RichMedia", "/Screen", "/Movie", "/Sound", "/3D",
})
BLOCKED_ACTIONS = frozenset({
    "/GoToR", "/GoToE", "/GoToDp", "/Launch", "/Thread", "/URI", "/Sound",
    "/Movie", "/Hide", "/Named", "/SubmitForm", "/ResetForm", "/ImportData",
    "/JavaScript", "/SetOCGState", "/Rendition", "/Trans", "/GoTo3DView",
})


class PdfCompositionError(ValueError):
    """An input is invalid, unsupported, or exceeds a composition limit."""


class AttachmentPageError(PdfCompositionError):
    def __init__(self, index: int, page_count: int):
        super().__init__("Invalid attachment page selection.")
        self.index = index
        self.page_count = page_count


PAGE_PART = re.compile(r"([1-9][0-9]{0,2})(?:[ \t]*-[ \t]*([1-9][0-9]{0,2}))?", re.ASCII)


def attachment_indices(spec: str, page_count: int, index: int):
    if not isinstance(spec,str) or len(spec) > 128:
        raise AttachmentPageError(index, page_count)
    if not spec.strip():
        return range(page_count)
    pages = []
    seen = set()
    for part in spec.split(","):
        match = PAGE_PART.fullmatch(part.strip())
        if not match:
            raise AttachmentPageError(index, page_count)
        start = int(match.group(1))
        end = int(match.group(2) or start)
        if start > end or end > page_count:
            raise AttachmentPageError(index, page_count)
        for page in range(start - 1, end):
            if page in seen:
                raise AttachmentPageError(index, page_count)
            seen.add(page)
            pages.append(page)
    return pages


def validated_titles(values: list[str] | None, count: int) -> list[str]:
    if values is None:
        return [""] * count
    if not isinstance(values,list) or len(values) != count:
        raise PdfCompositionError("Bookmark titles must match attachments.")
    titles = []
    for value in values:
        if not isinstance(value,str) or len(value) > 100 or any(
            unicodedata.category(ch) in {"Cc","Cf","Cs","Zl","Zp"} for ch in value
        ):
            raise PdfCompositionError("Unsupported bookmark title.")
        titles.append(unicodedata.normalize("NFC", value.strip()))
    return titles


def _resolve(node):
    return node.get_object() if isinstance(node, IndirectObject) else node


def _check_action(action):
    action = _resolve(action)
    if (not isinstance(action, DictionaryObject) or _resolve(action.get("/S")) != "/GoTo"
            or "/Next" in action or "/D" not in action):
        raise PdfCompositionError("Only internal PDF navigation actions are supported.")


def _visit_pdf(root):
    pending = [(root, 0)]
    visited_refs = set()
    visited_direct = set()
    visited = 0
    while pending:
        node, depth = pending.pop()
        visited += 1
        if visited > MAX_GRAPH_ITEMS or depth > MAX_GRAPH_DEPTH:
            raise PdfCompositionError("PDF object structure exceeds composition limits.")
        if isinstance(node, IndirectObject):
            key = (node.idnum, node.generation)
            if key not in visited_refs:
                visited_refs.add(key)
                pending.append((node.get_object(), depth + 1))
            continue
        if not isinstance(node, (DictionaryObject, ArrayObject)):
            continue
        if id(node) in visited_direct:
            continue
        visited_direct.add(id(node))

        if isinstance(node, DictionaryObject):
            kind, subtype, field = (_resolve(node.get(key)) for key in ("/Type", "/Subtype", "/FT"))
            if (DISALLOWED_KEYS.intersection(node)
                    or isinstance(kind, NameObject) and kind in DISALLOWED_TYPES
                    or isinstance(subtype, NameObject) and subtype in DISALLOWED_SUBTYPES or field == "/Sig"):
                raise PdfCompositionError("Forms, signed PDFs, active content and embedded files are not supported.")
            if isinstance(node, StreamObject) and any(key in node for key in ("/F", "/FFilter", "/FDecodeParms")):
                raise PdfCompositionError("External PDF stream sources are not supported.")
            action_kind = _resolve(node.get("/S"))
            if isinstance(action_kind, NameObject) and action_kind in BLOCKED_ACTIONS:
                raise PdfCompositionError("Only internal PDF navigation actions are supported.")
            if kind == "/Action" or action_kind == "/GoTo":
                _check_action(node)
            # A tagged PDF may also have /A for harmless structure attributes.
            # A link annotation only uses it for an action.
            if "/A" in node:
                action = _resolve(node.raw_get("/A"))
                if subtype == "/Link" or isinstance(action, DictionaryObject) and "/S" in action:
                    _check_action(action)
            children = node.values()
        else:
            children = node
        if len(children) > MAX_GRAPH_ITEMS - visited - len(pending):
            raise PdfCompositionError("PDF object structure exceeds composition limits.")
        pending.extend((value, depth + 1) for value in children)


def _compose(documents: list[bytes], attachment_pages: list[str], titles: list[str]) -> bytes:
    writer = PdfWriter()
    page_count = 0
    for index, data in enumerate(documents):
        if not data.startswith(b"%PDF-"):
            raise PdfCompositionError("Input must be a PDF file.")
        reader = PdfReader(BytesIO(data), strict=True)
        if reader.is_encrypted:
            raise PdfCompositionError("Encrypted PDFs are not supported.")
        root = reader.trailer["/Root"]
        if not isinstance(root, DictionaryObject) or root.get("/Type") != "/Catalog":
            raise PdfCompositionError("PDF catalog is invalid.")
        _visit_pdf(root)
        # Iterate only to the first over-limit page, and bound the parser's
        # page-tree traversal independently (it may flatten before iteration).
        pages = []
        for page in reader.pages:
            page_count += 1
            if page_count > MAX_PAGES:
                raise PdfCompositionError("Combined page count exceeds 120.")
            pages.append(page)
        if not pages:
            raise PdfCompositionError("PDF must contain at least one page.")
        if index == 0:
            # pypdf translates main-document internal destinations, including
            # Chromium's named bookmarks. Do not copy the source outline.
            writer.append(reader, import_outline=False, excluded_fields=("/B",))
            if any(titles):
                writer.add_outline_item("Ana belge", 0)
        else:
            # add_page does not import the attachment's catalog or name tree.
            # In particular, duplicate attachment link names cannot hijack TOC.
            first_output_page = len(writer.pages)
            for selected in attachment_indices(attachment_pages[index-1], len(pages), index):
                writer.add_page(pages[selected], excluded_keys=("/Annots", "/B"))
            if titles[index-1]:
                writer.add_outline_item(titles[index-1], first_output_page)

    output = BytesIO()
    writer.write(output)
    if output.tell() > MAX_OUTPUT_BYTES:
        raise PdfCompositionError("Combined PDF output exceeds 16 MiB.")
    return output.getvalue()


def compose(documents: list[bytes], attachment_pages: list[str] | None = None,
            attachment_titles: list[str] | None = None) -> bytes:
    """Join main and optional static appendix PDFs, retaining page geometry."""
    if not isinstance(documents, list) or not 1 <= len(documents) <= MAX_DOCUMENTS:
        raise PdfCompositionError("Select between one and five PDF documents.")
    if any(not isinstance(data, bytes) or not data for data in documents):
        raise PdfCompositionError("Input must be non-empty PDF bytes.")
    if sum(map(len, documents)) > MAX_BYTES:
        raise PdfCompositionError("Combined PDF input exceeds 12 MiB.")

    if attachment_pages is None:
        attachment_pages = [""] * (len(documents) - 1)
    if not isinstance(attachment_pages, list) or len(attachment_pages) != len(documents) - 1:
        raise PdfCompositionError("Page selections must match attachments.")
    titles = validated_titles(attachment_titles, len(documents)-1)
    try:
        with apply_configuration(
            maximum_declared_stream_length=MAX_BYTES,
            array_based_stream_maximum_output_length=16 * 1024 * 1024,
            zlib_maximum_output_length=16 * 1024 * 1024,
            stream_decoding_work_maximum_length=32 * 1024 * 1024,
            page_tree_maximum_depth=32,
            page_tree_maximum_entries=1024,
            page_tree_maximum_page_entries=32_000,
            jbig2dec_binary=None,
            disable_legacy_handling=True,
        ):
            return _compose(documents,attachment_pages,titles)
    except PdfCompositionError:
        raise
    except (PyPdfError, ValueError, TypeError, KeyError, IndexError, AttributeError, ArithmeticError, RecursionError, EOFError, OSError) as exc:
        raise PdfCompositionError("Input could not be composed as a supported PDF.") from exc
