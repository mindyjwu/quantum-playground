#!/usr/bin/env python3
"""Generate the SYNTHETIC demo contracts in fixtures/contracts/.

Every party, person and clause here is invented for testing QSafe. None of these is a real agreement.
Output is committed (like the demo keys) so tests run on versioned files; rerun only to change the contracts:

    python3 fixtures/generate-contracts.py      # needs python-docx, reportlab, Pillow and LibreOffice (soffice)

Formats are deliberately mixed to exercise the extractors:
  bluefin-payments-msa.docx       Word document (python-docx)
  keystone-hsm-support.docx       Word document (python-docx)
  cirrus-hosting-dpa.pdf          PDF with standard fonts (reportlab)
  harbor-file-exchange-2018.pdf   PDF exported by LibreOffice (embedded subset fonts, like most real contracts)
  scanned-addendum.pdf            image-only PDF with no text layer (a scan): QSafe must say it could not read it
"""
import datetime
import os
import shutil
import subprocess
import tempfile

from docx import Document
from docx.shared import Pt
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from reportlab.pdfgen import canvas

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "contracts")
BANNER = "SYNTHETIC DEMO CONTRACT: NOT A REAL AGREEMENT. Generated for testing QSafe. All parties and people are fictional."
FIXED = datetime.datetime(2026, 12, 10, 0, 0, 0)

# Each contract: title, parties line, author (document metadata), and sections of (heading, [paragraphs]).
CONTRACTS = {
    "bluefin-payments-msa": {
        "title": "Master Services Agreement: Payment Settlement Services",
        "parties": "Between Acme Bank (demo), the \"Customer\", and Bluefin Payments Ltd. (fictional), the \"Provider\".",
        "author": "Acme Bank Legal (demo)",
        "sections": [
            ("1. Definitions", [
                "1.1 \"Effective Date\" means January 15, 2025.",
                "1.2 \"Settlement File\" means a file of payment instructions exchanged between the parties.",
            ]),
            ("5. Security Requirements", [
                "5.1 Settlement Files exchanged under this Agreement shall be signed using RSA-2048 with SHA-256 and verified by the receiving party before processing.",
                "5.2 All connections to the Provider API must use TLS 1.2 or higher with ECDHE key exchange.",
                "5.3 Cardholder data at rest shall be encrypted with AES-256.",
                "5.4 The Provider shall store all signing keys in hardware security modules validated to FIPS 140-2 Level 3.",
                "5.5 Neither party shall modify the cryptographic algorithms, key lengths or protocols specified in this Section 5 without the prior written consent of the other party.",
                "5.6 Signing certificates issued under this Agreement shall have a validity period of five (5) years.",
            ]),
            ("9. Term", [
                "9.1 This Agreement commences on the Effective Date and continues for an initial term of seven (7) years, and thereafter automatically renews for successive one (1) year periods unless either party gives notice of non-renewal.",
            ]),
            ("14. Notices", [
                "14.1 Notices to the Customer shall be sent to Acme Bank (demo), Attention: Jordan Blake, Head of Vendor Management.",
            ]),
        ],
    },
    "keystone-hsm-support": {
        "title": "Hardware Security Module Support and Maintenance Agreement",
        "parties": "Between Acme Bank (demo), the \"Customer\", and Keystone HSM Systems Inc. (fictional), the \"Vendor\".",
        "author": "Acme Bank Procurement (demo)",
        "sections": [
            ("2. Term", [
                "2.1 This Agreement is effective from July 1, 2024 and remains in force through December 31, 2034.",
            ]),
            ("4. Firmware", [
                "4.1 Firmware updates shall be signed with ECDSA P-384 in accordance with FIPS 186-4.",
                "4.2 Vendor will provide firmware supporting ML-DSA (FIPS 204) within six (6) months of the module's FIPS 140-3 validation.",
                "4.3 Firmware signing keys shall be rotated every five (5) years during a witnessed key ceremony.",
                "4.4 Master keys are stored only inside the module and are never exported in plaintext.",
            ]),
            ("11. Notices", [
                "11.1 Notices to the Customer: Acme Bank (demo), Attention: Riley Chen, Head of Cryptographic Services.",
            ]),
        ],
    },
    "cirrus-hosting-dpa": {
        "title": "Data Processing Addendum: Cloud Hosting",
        "parties": "Between Acme Bank (demo), the \"Customer\", and Cirrus Hosting Inc. (fictional), the \"Provider\".",
        "author": "Cirrus Hosting Legal (fictional)",
        "sections": [
            ("1. Term", [
                "1.1 This Addendum is effective from March 1, 2026 and continues for a term of three (3) years.",
            ]),
            ("6. Encryption", [
                "6.1 Customer Data at rest shall be encrypted using AES-256-GCM.",
                "6.2 Data in transit shall be protected with TLS 1.3. Provider shall enable hybrid post-quantum key exchange (X25519MLKEM768) on all customer-facing endpoints where the client supports it.",
                "6.3 Provider shall maintain cryptographic agility and shall migrate to algorithms standardized in FIPS 203, FIPS 204 or FIPS 205 within twelve (12) months of a written request by Customer.",
                "6.4 Provider shall not use MD5, SHA-1, 3DES or RC4 for any purpose.",
                "6.5 Cryptographic modules used to protect Customer Data shall be validated to FIPS 140-3.",
            ]),
            ("12. Notices", [
                "12.1 Notices to the Provider: Cirrus Hosting Inc. (fictional), Attention: Morgan Lee, Data Protection Officer.",
            ]),
        ],
    },
    "harbor-file-exchange-2018": {
        "title": "Secure File Exchange Agreement",
        "parties": "Between Acme Bank (demo), the \"Bank\", and Harbor File Exchange LLC (fictional), the \"Partner\".",
        "author": "Harbor File Exchange (fictional)",
        "sections": [
            ("1. Term", [
                "1.1 This Agreement is effective from June 1, 2018 and renews automatically for successive one (1) year terms unless either party gives ninety (90) days written notice.",
            ]),
            ("3. File Security", [
                "3.1 Files shall be encrypted using Triple DES (3DES) in CBC mode with PGP keys of at least 1024 bits.",
                "3.2 File integrity shall be verified with SHA-1 checksums.",
                "3.3 The SFTP server shall support the diffie-hellman-group1-sha1 key exchange for compatibility with the Partner's systems.",
            ]),
            ("8. Notices", [
                "8.1 Notices to the Bank: Acme Bank (demo), Attention: Casey Morgan, IT Operations.",
            ]),
        ],
    },
}


def write_docx(name, c, path):
    d = Document()
    d.core_properties.author = c["author"]
    d.core_properties.last_modified_by = c["author"]
    d.core_properties.title = c["title"]
    d.core_properties.created = FIXED
    d.core_properties.modified = FIXED
    d.core_properties.revision = 1
    d.add_paragraph(BANNER).runs[0].font.size = Pt(8)
    d.add_heading(c["title"], level=1)
    d.add_paragraph(c["parties"])
    for heading, paras in c["sections"]:
        d.add_heading(heading, level=2)
        for p in paras:
            d.add_paragraph(p)
    d.add_paragraph(BANNER).runs[0].font.size = Pt(8)
    d.save(path)


def write_pdf_reportlab(c, path):
    styles = getSampleStyleSheet()
    doc = SimpleDocTemplate(path, pagesize=A4, title=c["title"], author=c["author"], invariant=1)
    flow = [Paragraph(BANNER, styles["Italic"]), Spacer(1, 8), Paragraph(c["title"], styles["Title"]), Paragraph(c["parties"], styles["Normal"])]
    for heading, paras in c["sections"]:
        flow += [Spacer(1, 10), Paragraph(heading, styles["Heading2"])]
        flow += [Paragraph(p.replace("&", "&amp;"), styles["Normal"]) for p in paras]
    doc.build(flow)


def write_pdf_libreoffice(name, c, path):
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, f"{name}.docx")
        write_docx(name, c, src)
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", tmp, src], check=True, capture_output=True)
        shutil.copy(os.path.join(tmp, f"{name}.pdf"), path)


def write_scanned_pdf(path):
    """A page that is only a picture of text, like a scanned signature page. There is no text layer to read."""
    img = Image.new("L", (1240, 1754), 255)
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 28)
    lines = ["SYNTHETIC DEMO DOCUMENT (scanned image, no text layer)", "", "Addendum No. 2 to the Secure File Exchange Agreement",
             "The parties agree that file signatures shall use RSA-1024.", "", "Signed: ____________   (fictional)"]
    for i, line in enumerate(lines):
        draw.text((90, 120 + i * 48), line, fill=0, font=font)
    with tempfile.TemporaryDirectory() as tmp:
        png = os.path.join(tmp, "scan.png")
        img.save(png)
        cv = canvas.Canvas(path, pagesize=A4, invariant=1)
        cv.setTitle("Scanned addendum (synthetic)")
        cv.drawImage(png, 0, 0, width=A4[0], height=A4[1])
        cv.showPage()
        cv.save()


def main():
    os.makedirs(OUT, exist_ok=True)
    write_docx("bluefin-payments-msa", CONTRACTS["bluefin-payments-msa"], os.path.join(OUT, "bluefin-payments-msa.docx"))
    write_docx("keystone-hsm-support", CONTRACTS["keystone-hsm-support"], os.path.join(OUT, "keystone-hsm-support.docx"))
    write_pdf_reportlab(CONTRACTS["cirrus-hosting-dpa"], os.path.join(OUT, "cirrus-hosting-dpa.pdf"))
    write_pdf_libreoffice("harbor-file-exchange-2018", CONTRACTS["harbor-file-exchange-2018"], os.path.join(OUT, "harbor-file-exchange-2018.pdf"))
    write_scanned_pdf(os.path.join(OUT, "scanned-addendum.pdf"))
    with open(os.path.join(OUT, "README.md"), "w") as f:
        f.write("# Synthetic demo contracts\n\n" + BANNER + "\n\nGenerated by `../generate-contracts.py`. "
                "`../contracts.expected.json` lists what QSafe should find in each one.\n")
    print("wrote", sorted(os.listdir(OUT)))


if __name__ == "__main__":
    main()
