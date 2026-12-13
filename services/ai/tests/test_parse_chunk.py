import pymupdf
import pytest
from docx import Document as DocxDocument

from app.ingestion.chunk import chunk_sections
from app.ingestion.errors import IngestError
from app.ingestion.parse import DOCX, PDF, TXT, Section, parse_file


def make_pdf(path, pages):
    doc = pymupdf.open()
    for text in pages:
        doc.new_page().insert_text((72, 72), text)
    doc.save(path)
    doc.close()


def test_pdf_keeps_page_numbers(tmp_path):
    f = tmp_path / "a.pdf"
    make_pdf(f, ["Leave policy page one", "Sick leave page two"])
    sections = parse_file(f, PDF)
    assert [s.page for s in sections] == [1, 2]
    assert "Sick leave" in sections[1].text


def test_pdf_without_text_is_refused(tmp_path):
    f = tmp_path / "blank.pdf"
    make_pdf(f, [""])
    with pytest.raises(IngestError, match="No text found"):
        parse_file(f, PDF)


def test_docx_tracks_headings_and_reads_tables(tmp_path):
    f = tmp_path / "a.docx"
    d = DocxDocument()
    d.add_heading("Laptops", level=1)
    d.add_paragraph("Request a laptop from IT.")
    d.add_heading("VPN", level=1)
    d.add_paragraph("Install the VPN client.")
    t = d.add_table(rows=1, cols=2)
    t.rows[0].cells[0].text = "Tool"
    t.rows[0].cells[1].text = "Owner"
    d.save(f)

    sections = parse_file(f, DOCX)
    assert [(s.heading, s.text) for s in sections[:2]] == [
        ("Laptops", "Request a laptop from IT."),
        ("VPN", "Install the VPN client."),
    ]
    assert sections[2].text == "Tool | Owner"


def test_txt_falls_back_to_latin1(tmp_path):
    f = tmp_path / "a.txt"
    f.write_bytes("caf\xe9 hours".encode("latin-1"))
    assert parse_file(f, TXT)[0].text == "café hours"


def test_damaged_and_unknown_files_give_a_clear_error(tmp_path):
    bad = tmp_path / "bad.pdf"
    bad.write_bytes(b"not a pdf")
    with pytest.raises(IngestError, match="could not be read"):
        parse_file(bad, PDF)
    with pytest.raises(IngestError, match="missing"):
        parse_file(tmp_path / "gone.txt", TXT)
    with pytest.raises(IngestError, match="Unsupported"):
        parse_file(bad, "image/png")


def test_chunks_keep_page_and_heading_and_stay_within_size():
    long_text = " ".join(f"word{i}" for i in range(2000))
    sections = [
        Section(text="Short intro.", page=1, heading="Intro"),
        Section(text=long_text, page=2, heading="Details"),
    ]
    chunks = chunk_sections(sections, chunk_tokens=100, overlap_tokens=10)

    assert chunks[0].page == 1 and chunks[0].heading == "Intro"
    details = [c for c in chunks if c.heading == "Details"]
    assert len(details) > 1
    assert all(c.page == 2 for c in details)
    assert all(c.token_count <= 100 for c in chunks)
    assert [c.index for c in chunks] == list(range(len(chunks)))
