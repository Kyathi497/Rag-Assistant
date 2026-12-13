from typing import Protocol

from langchain_openai import ChatOpenAI

from app.config import Settings


class ChatModel(Protocol):
    def complete(self, messages: list[tuple[str, str]]) -> str: ...


class GrokChat:
    """xAI's API follows the OpenAI format, so the OpenAI client works with a
    different base URL and key."""

    def __init__(self, settings: Settings) -> None:
        self._client = ChatOpenAI(
            model=settings.xai_chat_model,
            api_key=settings.xai_api_key or None,
            base_url=settings.xai_base_url,
            temperature=0.2,
            timeout=60,
            max_retries=2,
        )

    def complete(self, messages: list[tuple[str, str]]) -> str:
        reply = self._client.invoke(messages)
        content = reply.content
        if isinstance(content, str):
            return content.strip()
        # Some models return a list of content parts; keep the text ones.
        return "".join(
            part if isinstance(part, str) else str(part.get("text", ""))
            for part in content
        ).strip()
