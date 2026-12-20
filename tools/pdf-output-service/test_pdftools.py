"""Composition contracts, using only synthetic documents and no network."""
from io import BytesIO
import unittest

from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Link
from pypdf.generic import (DecodedStreamObject, DictionaryObject, NameObject,
                          TextStringObject)

from pdftools import MAX_BYTES, MAX_PAGES, PdfCompositionError, compose


def _name(text):
    return NameObject(text)


def sample(label, widths=(360, 432), heights=(216, 648), action=None):
    writer = PdfWriter()
    font = DictionaryObject({_name("/Type"): _name("/Font"), _name("/Subtype"): _name("/Type1"),
                             _name("/BaseFont"): _name("/Helvetica")})
    for index, (width, height) in enumerate(zip(widths, heights)):
        page = writer.add_blank_page(width, height)
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 30 50 Td ({label} {index}) Tj ET".encode("ascii"))
        page[_name("/Contents")] = writer._add_object(stream)
        page[_name("/Resources")] = DictionaryObject({_name("/Font"): DictionaryObject({_name("/F1"): font})})
    if action:
        action(writer)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def _bookmark(writer):
    writer.add_named_destination("shared", 1)
    writer.add_annotation(0, Link(rect=(30, 30, 130, 60), target_page_index=1))
    link = writer.pages[0]["/Annots"][0].get_object()
    link.pop("/Dest", None)
    link[_name("/A")] = DictionaryObject({_name("/S"): _name("/GoTo"), _name("/D"): TextStringObject("shared")})
    writer.add_annotation(0, Link(rect=(50, 60, 170, 120), target_page_index=1, fit=_fit()))


def _fit():
    from pypdf.generic import Fit
    return Fit.xyz(left=32, top=121, zoom=1)


def _active_link(writer, action):
    writer.add_annotation(0, Link(rect=(30, 30, 130, 60), target_page_index=1))
    link = writer.pages[0]["/Annots"][0].get_object()
    link.pop("/Dest", None)
    link[_name("/A")] = DictionaryObject({_name("/S"): _name(action), _name("/D"): TextStringObject("test")})


class ComposeTest(unittest.TestCase):
    def test_selectable_content_sizes_and_main_destination_coordinates(self):
        main = sample("MAIN", widths=(595, 595), heights=(842, 842), action=_bookmark)
        addendum = sample("ADDENDUM", action=_bookmark)
        source = PdfReader(BytesIO(main))
        output = PdfReader(BytesIO(compose([main, addendum, addendum])), strict=True)
        self.assertEqual([tuple(p.mediabox) for p in output.pages],
                         [(0, 0, 595, 842), (0, 0, 595, 842), (0, 0, 360, 216),
                          (0, 0, 432, 648), (0, 0, 360, 216), (0, 0, 432, 648)])
        self.assertEqual([p.extract_text().strip() for p in output.pages],
                         ["MAIN 0", "MAIN 1", "ADDENDUM 0", "ADDENDUM 1", "ADDENDUM 0", "ADDENDUM 1"])
        self.assertEqual(len(output.named_destinations), 1)
        self.assertEqual(output.get_destination_page_number(output.named_destinations["shared"]), 1)
        before, after = source.pages[0]["/Annots"], output.pages[0]["/Annots"]
        self.assertEqual(len(after), 2)
        self.assertEqual(after[0].get_object()["/A"]["/D"], "shared")
        self.assertEqual(after[1].get_object()["/Dest"][1:], before[1].get_object()["/Dest"][1:])
        self.assertEqual(after[1].get_object()["/Dest"][0].idnum, output.pages[1].indirect_reference.idnum)
        self.assertTrue(all("/Annots" not in page for page in list(output.pages)[2:]))

    def test_page_orientation_and_boxes_are_not_flattened(self):
        def geometry(writer):
            writer.pages[0].rotate(90)
            writer.pages[0].cropbox.lower_left = (5, 8)
            writer.pages[0].cropbox.upper_right = (300, 200)
        output = PdfReader(BytesIO(compose([sample("MAIN"), sample("ADD", action=geometry)])))
        self.assertEqual(output.pages[2].rotation, 90)
        self.assertEqual(tuple(output.pages[2].cropbox), (5, 8, 300, 200))

    def test_shape_and_size_bounds(self):
        good = sample("VALID")
        zero_pages = sample("EMPTY", widths=(), heights=())
        too_many_pages = sample("LONG", widths=(360,) * MAX_PAGES, heights=(216,) * MAX_PAGES)
        exact_limit = sample("EXACT", widths=(360,) * MAX_PAGES, heights=(216,) * MAX_PAGES)
        self.assertEqual(len(PdfReader(BytesIO(compose([exact_limit]))).pages), MAX_PAGES)
        for inputs in ([], [good] * 6, [b""], [bytearray(good)], [b"PNG fake"], [b"%PDF-broken"],
                       [good, zero_pages], [good, too_many_pages], [b"x" * (MAX_BYTES + 1)]):
            with self.subTest(lengths=[len(value) for value in inputs]):
                with self.assertRaises(PdfCompositionError):
                    compose(inputs)

    def test_encrypted_forms_signed_actions_and_embedded_rejected_as_primary_or_appendix(self):
        def add_root(key, obj):
            return lambda w: w.root_object.update({_name(key): obj})
        dangerous = (
            lambda w: w.encrypt("test-only"),
            add_root("/AcroForm", DictionaryObject()),
            add_root("/SpiderInfo", DictionaryObject({_name("/Type"): _name("/Sig"),
                         _name("/ByteRange"): TextStringObject("test placeholder not a real signature")})),
            add_root("/OpenAction", DictionaryObject({_name("/S"): _name("/GoTo")})),
            lambda w: _active_link(w, "/JavaScript"),
            lambda w: _active_link(w, "/Launch"),
            lambda w: _active_link(w, "/URI"),
            lambda w: w.add_attachment("sample.txt", b"synthetic"),
        )
        for setup in dangerous:
            unsupported = sample("UNSUPPORTED", action=setup)
            for inputs in ([unsupported], [sample("VALID"), unsupported]):
                with self.assertRaises(PdfCompositionError):
                    compose(inputs)


if __name__ == "__main__":
    unittest.main()
