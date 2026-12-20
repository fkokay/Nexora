"""Software QA signature only. No real credential/provider is accepted."""
from datetime import datetime, timedelta, timezone
from io import BytesIO

from asn1crypto import keys, x509 as asn1_x509
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign import fields, signers
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko_certvalidator import ValidationContext
from pyhanko_certvalidator.registry import SimpleCertificateStore

def sign_test_pdf(source: bytes) -> bytes:
    if PdfFileReader(BytesIO(source)).embedded_signatures:
        raise ValueError("Already signed")
    now = datetime.now(timezone.utc)
    key = rsa.generate_private_key(public_exponent=65537,key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Nexora QA - TEST ONLY")])
    builder = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
               .serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(minutes=2))
               .not_valid_after(now+timedelta(hours=1))
               .add_extension(x509.BasicConstraints(ca=False,path_length=None),critical=True)
               .add_extension(x509.KeyUsage(True,True,False,False,False,False,False,False,False),critical=True))
    qa_certificate = asn1_x509.Certificate.load(builder.sign(key,hashes.SHA256()).public_bytes(serialization.Encoding.DER))
    qa_key = keys.PrivateKeyInfo.load(key.private_bytes(serialization.Encoding.DER,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    signer = signers.SimpleSigner(qa_certificate,qa_key,SimpleCertificateStore(),embed_roots=False)
    buffer = BytesIO()
    signers.sign_pdf(
        IncrementalPdfFileWriter(BytesIO(source)),
        signers.PdfSignatureMetadata(field_name="NexoraQaTestOnly", subfilter=fields.SigSeedSubFilter.PADES, reason="QA ONLY"),
        signer=signer, new_field_spec=fields.SigFieldSpec("NexoraQaTestOnly"), output=buffer,
    )
    signed = buffer.getvalue()
    signatures = PdfFileReader(BytesIO(signed)).embedded_signatures
    if len(signatures) != 1:
        raise ValueError("Missing QA signature")
    verification = validate_pdf_signature(signatures[0], ValidationContext(trust_roots=[qa_certificate], allow_fetching=False))
    if not (verification.intact and verification.valid and verification.trusted and verification.coverage.name == "ENTIRE_FILE"):
        raise ValueError("QA signature did not verify")
    return signed
