"""Turns an uploaded file into sections of text with their page and heading."""

from dataclasses import dataclass
from pathlib import Path

import pymupdf
from docx import Document as DocxDocument

from app.ingestion.errors import IngestError

PDF = "application/pdf"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
TXT = "text/plain"


@dataclass(frozen=True)
class Section:
    text: str
    page: int | None = None  # 1-based; None when the format has no pages
    heading: str | None = None


def parse_file(path: Path, mime_type: str) -> list[Section]:
    try:
        if mime_type == PDF:
            sections = _parse_pdf(path)
        elif mime_type == DOCX:
            sections = _parse_docx(path)
        elif mime_type == TXT:
            sections = _parse_txt(path)
        else:
            raise IngestError(f"Unsupported file type: {mime_type}")
    except IngestError:
        raise
    except FileNotFoundError:
        raise IngestError("The uploaded file is missing from storage") from None
    except Exception as e:  # corrupt or password-protected files
        raise IngestError("The file could not be read; it may be damaged") from e

    sections = [s for s in sections if s.text.strip()]
    if not sections:
        raise IngestError(
            "No text found in the file. Scanned documents are not supported yet"
        )
    return sections


def _parse_pdf(path: Path) -> list[Section]:
    with pymupdf.open(path) as pdf:
        if pdf.needs_pass:
            raise IngestError("The PDF is password protected")
        return [
            Section(text=page.get_text("text"), page=number)
            for number, page in enumerate(pdf, start=1)
        ]


def _parse_docx(path: Path) -> list[Section]:
    """One section per heading, so every chunk can cite the heading it sits under."""
    doc = DocxDocument(str(path))
    sections: list[Section] = []
    heading: str | None = None
    lines: list[str] = []

    def flush() -> None:
        if lines:
            sections.append(Section(text="\n".join(lines), heading=heading))
            lines.clear()

    for para in doc.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style = (para.style.name if para.style is not None else "") or ""
        if style.startswith("Heading") or style == "Title":
            flush()
            heading = text
        else:
            lines.append(text)
    flush()

    # Tables hold real content in policies and handbooks; keep them, row by row.
    for table in doc.tables:
        rows = [
            " | ".join(cell.text.strip() for cell in row.cells) for row in table.rows
        ]
        sections.append(Section(text="\n".join(rows)))
    return sections


def _parse_txt(path: Path) -> list[Section]:
    raw = path.read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    return [Section(text=text)]
