"""Splits sections into overlapping, token-sized chunks."""

from dataclasses import dataclass

import tiktoken
from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.ingestion.parse import Section

_ENCODING = "cl100k_base"  # only used to measure chunk size; the embedding model has its own tokenizer


@dataclass(frozen=True)
class Chunk:
    index: int
    content: str
    token_count: int
    page: int | None
    heading: str | None


def chunk_sections(
    sections: list[Section], chunk_tokens: int = 350, overlap_tokens: int = 50
) -> list[Chunk]:
    splitter = RecursiveCharacterTextSplitter.from_tiktoken_encoder(
        encoding_name=_ENCODING,
        chunk_size=chunk_tokens,
        chunk_overlap=overlap_tokens,
    )
    encoding = tiktoken.get_encoding(_ENCODING)

    chunks: list[Chunk] = []
    for section in sections:
        # Chunks never cross a section, so each keeps one page and one heading.
        for piece in splitter.split_text(section.text):
            content = piece.strip()
            if not content:
                continue
            chunks.append(
                Chunk(
                    index=len(chunks),
                    content=content,
                    token_count=len(encoding.encode(content)),
                    page=section.page,
                    heading=section.heading,
                )
            )
    return chunks
