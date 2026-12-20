import base64
import http.client
import io
import json
import os
import re
import threading
import unittest

from pypdf import PdfReader, PdfWriter
from server import LocalServer

def blank(width, height):
    writer = PdfWriter()
    writer.add_blank_page(width=width,height=height)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()

class ServiceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = LocalServer(0)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        response, page = cls.call("GET","/")
        assert response.status == 200
        cls.token = re.search(rb'<meta name="nexora-token" content="([^"]+)">',page)
        if not cls.token:
            # Attribute ordering is not semantic HTML.
            cls.token = re.search(rb'<meta\s+name=["\'](?:csrf-token|x-nexora-token)["\']\s+content=["\']([^"\']+)',page)
        assert cls.token and cls.token[1].decode() == cls.server.token
        cls.headers = {"Origin": cls.server.origin, "X-Nexora-Token": cls.server.token, "Content-Type": "application/json"}

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=3)

    @classmethod
    def call(cls, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1",cls.server.server_port,timeout=40)
        try:
            conn.request(method,path,body,headers or {})
            response = conn.getresponse()
            return response,response.read()
        finally:
            conn.close()

    def payload(self, docs, signed=False, **extras):
        return json.dumps({"files":[base64.b64encode(doc).decode("ascii") for doc in docs],"testSign": signed,**extras})

    def test_host_origin_csrf_and_size_restrictions(self):
        response, _ = self.call("GET","/healthz",headers={"Host":"example.invalid"})
        self.assertEqual(response.status,403)
        for invalid in ({"Origin":"https://example.invalid"},{"X-Nexora-Token":"invalid"},{"Sec-Fetch-Site":"cross-site"}):
            # Invalid provenance must be rejected even with no request body.
            response, _ = self.call("POST","/v1/output",b"",self.headers | invalid)
            self.assertEqual(response.status,403)
        response, _ = self.call("POST","/v1/output",b"",self.headers | {"Content-Length":"17825793"})
        self.assertEqual(response.status,413)
        response, _ = self.call("POST","/v1/output",json.dumps({"files":["no PDF"],"testSign":False}),self.headers)
        self.assertEqual(response.status,422)

    def test_handoff_page_and_rejects_nonphysical_layout(self):
        response, content = self.call("GET","/?handoff=45454545-4545-4545-8545-454545454545&source=http%3A%2F%2F127.0.0.1%3A5173")
        self.assertEqual(response.status,200)
        self.assertIn(self.token[1],content)
        for invalid in ("<html><body>Continuous preview is not accepted</body></html>", "x" * (2 * 1024 * 1024 + 1)):
            response, _ = self.call("POST","/v1/output",json.dumps({"files":[],"testSign":False,"layout":invalid}),self.headers)
            self.assertEqual(response.status,422)
        too_many = [base64.b64encode(blank(100,200)).decode("ascii")] * 5
        response, _ = self.call("POST","/v1/output",json.dumps({"files":too_many,"testSign":False,"layout":"<main data-nx-physical-page>" }),self.headers)
        self.assertEqual(response.status,422)

    def test_attachment_ranges_preserve_main_geometry_and_reject_invalid_selection(self):
        def document(sizes):
            out = io.BytesIO()
            writer = PdfWriter()
            for width,height in sizes:
                writer.add_blank_page(width=width,height=height)
            writer.write(out)
            return base64.b64encode(out.getvalue()).decode("ascii")

        files = [document([(200,240),(210,250)]), document([(300,330),(310,340),(320,350)]), document([(540,360)])]
        response, data = self.call("POST","/v1/output",json.dumps({"files":files,"testSign":False,"attachmentPages":["3, 1-2","1"],"attachmentTitles":["Çizimler","Ölçüler"]}),self.headers)
        self.assertEqual(response.status,200,data[:200])
        pdf=PdfReader(io.BytesIO(data),strict=True)
        self.assertEqual([round(p.mediabox.width) for p in pdf.pages],[200,210,320,300,310,540])
        self.assertEqual([(x.title,pdf.get_destination_page_number(x)) for x in pdf.outline],[("Ana belge",0),("Çizimler",2),("Ölçüler",5)])
        for titles in (None,["only one"],["first\nsecond",""],["\u202eLooks reversed",""]):
            result, _ = self.call("POST","/v1/output",json.dumps({"files":files,"testSign":False,"attachmentTitles":titles}),self.headers)
            self.assertEqual(result.status,422)
        for invalid in ("0","3-1","4","2,2","1-2,2","1,,2","1.5"):
            with self.subTest(selection=invalid):
                response, data = self.call("POST","/v1/output",json.dumps({"files":files,"testSign":False,"attachmentPages":[invalid,""]}),self.headers)
                self.assertEqual(response.status,422)
                self.assertIn("1. ek 3 sayfa",json.loads(data)["message"])

    @unittest.skipUnless(os.environ.get("NEXORA_RUN_RENDER_ACCEPTANCE") == "1","Requires local Windows Edge and workspace Playwright")
    def test_renderer_end_to_end_acceptance_through_http(self):
        head = ('<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>QA</title>'
                '<style>@page{size:160mm 200mm;margin:0}body{margin:0}main{font:14px Arial}'
                'main[data-nx-physical-page]{width:160mm;height:199mm;break-after:page}'
                'main[data-nx-physical-page]:last-child{break-after:auto}p{margin:0}'
                '.next{break-before:page}</style></head><body>')
        layouts = [
            head + '<main data-nx-standard-document=""><p>QA first</p><p class="next">QA second</p></main></body></html>',
            head + '<main data-nx-physical-page=""><p>QA first</p></main>'
                '<main data-nx-physical-page=""><p>QA second</p></main></body></html>',
        ]
        for i,layout in enumerate(layouts):
            with self.subTest(preview=i):
                body = json.dumps({"layout":layout,"files":[base64.b64encode(blank(250,120)).decode()],
                                   "attachmentTitles":["QA appendix"],"testSign":False})
                response,data = self.call("POST","/v1/output",body,self.headers)
                self.assertEqual(response.status,200,data[:400])
                pdf = PdfReader(io.BytesIO(data),strict=True)
                self.assertEqual(len(pdf.pages),3)
                self.assertIn("QA first",pdf.pages[0].extract_text())
                self.assertIn("QA second",pdf.pages[1].extract_text())
                self.assertEqual(round(pdf.pages[2].mediabox.width),250)
                self.assertEqual([(item.title,pdf.get_destination_page_number(item)) for item in pdf.outline],
                                 [("Ana belge",0),("QA appendix",2)])

    def test_unsigned_and_qa_signed_keep_page_geometry(self):
        from pyhanko.pdf_utils.reader import PdfFileReader
        from pyhanko.sign.validation import validate_pdf_signature
        from pyhanko_certvalidator import ValidationContext

        docs = [blank(595,842),blank(360,216),blank(432,648)]
        for signed in (False,True):
            response,data = self.call("POST","/v1/output",self.payload(docs,signed,attachmentTitles=["Teknik ek",""]),self.headers)
            self.assertEqual(response.status,200,data[:400])
            self.assertEqual(response.getheader("Content-Type"),"application/pdf")
            self.assertEqual(response.getheader("Cache-Control"),"no-store")
            self.assertEqual(response.getheader("Access-Control-Allow-Origin"),None)
            pdf = PdfReader(io.BytesIO(data),strict=True)
            self.assertEqual([(round(p.mediabox.width),round(p.mediabox.height)) for p in pdf.pages],[(595,842),(360,216),(432,648)])
            self.assertEqual([(item.title,pdf.get_destination_page_number(item)) for item in pdf.outline],[("Ana belge",0),("Teknik ek",1)])
            signatures = PdfFileReader(io.BytesIO(data)).embedded_signatures
            self.assertEqual(len(signatures),int(signed))
            if signed:
                signature = signatures[0]
                qa = signature.signer_cert
                verified = validate_pdf_signature(signature, ValidationContext(trust_roots=[qa], allow_fetching=False))
                self.assertTrue(verified.intact and verified.valid and verified.trusted)
                self.assertEqual(verified.coverage.name,"ENTIRE_FILE")
                self.assertIn("TEST ONLY", qa.subject.human_friendly)
                reject, _ = self.call("POST","/v1/output",self.payload([data]),self.headers)
                self.assertEqual(reject.status,422)

if __name__ == "__main__":
    unittest.main()
