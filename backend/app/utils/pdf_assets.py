from __future__ import annotations

import os
import tempfile
from contextlib import contextmanager
from typing import Iterator
from urllib.parse import urlparse

import requests

ALLOWED_HOSTS = {
    "notecast.co.ke",
    "www.notecast.co.ke",
    "notecast-web-705x.onrender.com",
}


def strip_known_origins(uri: str) -> str:
    cleaned = uri.strip()
    for origin in (
        "https://notecast-web-705x.onrender.com/",
        "https://notecast.co.ke/",
        "https://www.notecast.co.ke/",
    ):
        if cleaned.startswith(origin):
            return cleaned[len(origin) :]
    return cleaned


def is_safe_remote_image_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme == "https" and (parsed.hostname or "").lower() in ALLOWED_HOSTS


@contextmanager
def fetch_temp_image(url: str, max_bytes: int = 5 * 1024 * 1024) -> Iterator[str | None]:
    if not is_safe_remote_image_url(url):
        yield None
        return

    tmp_path: str | None = None
    try:
        resp = requests.get(url, timeout=5, stream=True)
        resp.raise_for_status()
        content_type = (resp.headers.get("Content-Type") or "").lower()
        if not content_type.startswith("image/"):
            yield None
            return

        suffix = ".png" if "png" in content_type else ".jpg"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp_path = tmp.name
            total = 0
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                total += len(chunk)
                if total > max_bytes:
                    raise ValueError("Image exceeds max allowed PDF export size")
                tmp.write(chunk)
        yield tmp_path
    except Exception:
        yield None
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass