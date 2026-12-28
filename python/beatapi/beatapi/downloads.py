"""[INPUT]: 任务输出中的 HTTPS 媒体地址。
[OUTPUT]: media_urls 提取媒体，save 原子写入文件。
[POS]: 独立于网关鉴权，拒绝重定向与覆盖。
[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
"""

import os
from collections.abc import Iterator
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any
from urllib.parse import urlsplit
from uuid import uuid4

import httpx

_EXTENSIONS = {
    ".mp4",
    ".mov",
    ".webm",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".avif",
    ".mp3",
    ".wav",
    ".ogg",
    ".aac",
    ".flac",
    ".m4a",
}
_FIELDS = {
    "output",
    "outputs",
    "media",
    "images",
    "videos",
    "audio",
    "r2_url",
    "media_url",
    "image_url",
    "video_url",
    "audio_url",
}


def _links(value: Any, media: bool = False) -> Iterator[str]:
    if isinstance(value, list):
        for item in value:
            yield from _links(item, media)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key in _FIELDS or (media and key in {"url", "urls", "image", "video"}):
                yield from _links(item, True)
            elif key in {"data", "result", "items"}:
                yield from _links(item)
    elif media and isinstance(value, str) and value.startswith("https://"):
        yield value


def media_urls(result: dict[str, Any]) -> Iterator[tuple[str, str]]:
    for url in dict.fromkeys(_links(result)):
        suffix = Path(urlsplit(url).path).suffix.lower()
        yield url, f"beatapi-{uuid4()}" + (suffix if suffix in _EXTENSIONS else ".bin")


def save(url: str, dest: Path, timeout: float) -> Path:
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or parts.username is not None:
        raise ValueError("Expected HTTPS without embedded credentials.")
    if dest.exists():
        raise FileExistsError(dest)
    with httpx.stream("GET", url, timeout=timeout) as response:
        response.raise_for_status()
        mime = response.headers.get("content-type", "").split(";")[0]
        if response.status_code != 200 or not (
            mime.startswith(("image/", "video/", "audio/"))
            or mime in {"application/octet-stream", "application/json"}
        ):
            raise ValueError("Invalid output response.")
        dest.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=dest.parent) as staging:
            for chunk in response.iter_bytes():
                staging.write(chunk)
            if not staging.tell():
                raise ValueError("Empty download.")
            staging.flush()
            os.link(staging.name, dest)
    return dest
