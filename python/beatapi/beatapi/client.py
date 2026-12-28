"""[INPUT]: httpx、配置凭据和 OpenAPI 合约。
[OUTPUT]: BeatAPIClient 与带请求标识的 BeatAPIError。
[POS]: 统一鉴权和任务轮询，隔离文件下载请求。
[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
"""

from __future__ import annotations

import os
import platform
import re
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlsplit
from uuid import uuid4

import httpx

from .config import read_config
from .downloads import media_urls, save

Json = dict[str, Any]


class BeatAPIError(Exception):
    def __init__(
        self,
        message: str,
        *,
        status: int | None = None,
        code: str | None = None,
        request_id: str | None = None,
    ):
        super().__init__(message)
        self.status = status
        self.code = code
        self.request_id = request_id


def _reference(value: str) -> str:
    if not re.fullmatch(r"(model|data|workflow):\S+", value):
        raise ValueError("Use a model:, data: or workflow: reference from search.")
    return value


class _Capabilities:
    def __init__(self, client: BeatAPIClient):
        self._client = client

    def run(self, reference: str, payload: Json, **options: Any) -> Json:
        return self._client.run_capability(reference, payload, **options)


class BeatAPIClient:
    def __init__(
        self,
        api_key: str | None = None,
        base_url: str = "https://api.beatapi.io",
        timeout: float = 60.0,
    ):
        origin = urlsplit(base_url)
        local = origin.scheme == "http" and origin.hostname in {
            "localhost",
            "127.0.0.1",
            "::1",
        }
        if (
            not origin.hostname
            or origin.username is not None
            or origin.query
            or origin.fragment
            or origin.path not in ("", "/")
            or (origin.scheme != "https" and not local)
        ):
            raise ValueError("Use an HTTPS origin or local test server.")
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self._key = (
            api_key
            if api_key is not None
            else os.getenv("BEATAPI_API_KEY", "").strip()
            or read_config().get("api_key", "")
        ).strip()
        if self._key and not re.fullmatch(r"[!-~]+", self._key):
            raise ValueError("Invalid API key format.")

    @property
    def capabilities(self) -> _Capabilities:
        return _Capabilities(self)

    def _request(
        self,
        path: str,
        body: Json | None = None,
        *,
        public: bool = False,
        raw: bool = False,
        key: str | None = None,
    ) -> Json:
        headers = {}
        if not public:
            if not self._key:
                raise BeatAPIError(
                    "Set BEATAPI_API_KEY or run beatapi auth login.", code="missing_key"
                )
            headers["Authorization"] = f"Bearer {self._key}"
        if key is not None:
            if not re.fullmatch(r"[!-~][ -~]{0,254}", key) or key.endswith(" "):
                raise ValueError("Invalid idempotency key.")
            headers["Idempotency-Key"] = key
        try:
            response = httpx.request(
                "GET" if body is None else "POST",
                self.base_url + "/v1/" + path,
                json=body,
                headers=headers,
                timeout=self.timeout,
            )
        except httpx.HTTPError:
            raise BeatAPIError(
                "Unable to reach BeatAPI.", code="network_error"
            ) from None
        try:
            result = response.json()
        except ValueError:
            result = None
        if not response.is_success:
            error = result.get("error") if isinstance(result, dict) else None
            error = error if isinstance(error, dict) else {}
            message = str(
                error.get("message") or f"BeatAPI HTTP {response.status_code}"
            )
            raise BeatAPIError(
                message.replace(self._key, "[redacted]") if self._key else message,
                status=response.status_code,
                code=error.get("code"),
                request_id=error.get("request_id")
                or response.headers.get("x-request-id"),
            )
        if not raw and isinstance(result, dict):
            result = result.get("data", result)
        if not isinstance(result, dict):
            raise BeatAPIError(
                "Expected a JSON object from BeatAPI.", code="invalid_response"
            )
        return result

    def search_capabilities(
        self,
        query: str | None = None,
        *,
        kind: str | None = None,
        platform: str | None = None,
        limit: int | None = None,
        view: str | None = None,
        cursor: str | None = None,
    ) -> Json:
        if kind not in (None, "model", "data", "workflow") or view not in (
            None,
            "compact",
            "full",
        ):
            raise ValueError("Invalid kind or view.")
        if limit is not None and (type(limit) is not int or not 1 <= limit <= 50):
            raise ValueError("limit must be an integer from 1 to 50.")
        params = {
            "query": query,
            "kind": kind,
            "platform": platform,
            "limit": limit,
            "view": view,
            "cursor": cursor,
        }
        return self._request(
            "capabilities/search",
            {k: v for k, v in params.items() if v is not None},
            public=True,
        )

    def inspect_capability(self, reference: str) -> Json:
        return self._request(
            "capabilities/inspect", {"reference": _reference(reference)}, public=True
        )

    def _run(self, body: Json) -> Json:
        result = self._request(
            "capabilities/run", body, raw=True, key=body.get("idempotency_key")
        )
        if not result.get("object") and isinstance(result.get("data"), dict):
            return {
                **result["data"],
                **({"next": result["next"]} if "next" in result else {}),
            }
        return result

    def run_capability(
        self,
        reference: str,
        inputs: Json,
        *,
        idempotency_key: str | None = None,
        wait: bool = False,
        download_dir: str | Path | None = None,
    ) -> Json:
        if not isinstance(inputs, dict):
            raise TypeError("Input must be a JSON object.")
        key = str(uuid4()) if idempotency_key is None else idempotency_key
        result = self._run(
            {
                "reference": _reference(reference),
                "operation": "start",
                "input": inputs,
                "idempotency_key": key,
            }
        )
        if (wait or download_dir is not None) and result.get("status") in {
            "queued",
            "processing",
            "editing",
            "composing",
        }:
            if not result.get("id"):
                raise BeatAPIError(
                    "Missing task ID. Do not restart.", code="invalid_response"
                )
            result = self.wait_for_task(result["id"], reference=reference)
        if download_dir is not None:
            result["downloads"] = [
                str(self.download_output(url, Path(download_dir) / name))
                for url, name in media_urls(result)
            ]
        return result

    def get_task(self, task_id: str) -> Json:
        if not task_id.strip() or task_id in (".", ".."):
            raise ValueError("Invalid task ID.")
        return self._request("tasks/" + quote(task_id, safe=""))

    def wait_for_task(
        self,
        task_id: str,
        *,
        interval: float = 5,
        max_attempts: int = 120,
        reference: str | None = None,
    ) -> Json:
        if interval < 0 or max_attempts < 1:
            raise ValueError("Invalid polling interval or attempt limit.")
        for attempt in range(max_attempts):
            if attempt:
                time.sleep(interval)
            task = (
                self._run(
                    {
                        "reference": _reference(reference),
                        "operation": "status",
                        "task_id": task_id,
                    }
                )
                if reference
                else self.get_task(task_id)
            )
            if task.get("status") in {
                "succeeded",
                "failed",
                "requires_action",
                "storyboard_ready",
            }:
                return task
        raise BeatAPIError(
            f"Polling timed out. Resume task {task_id}; do not restart.",
            code="polling_timeout",
        )

    def download_output(self, url: str, dest: str | Path) -> Path:
        try:
            return save(url, Path(dest), self.timeout)
        except httpx.HTTPError:
            raise BeatAPIError(
                "Output download failed.", code="download_error"
            ) from None

    def get_balance(self) -> float:
        usage = self._request("usage")
        if type(usage.get("credit_balance")) not in (int, float):
            raise BeatAPIError("Invalid credit_balance in usage.")
        return usage["credit_balance"]

    def auth_status(self) -> Json:
        return (
            {"authenticated": True, "credit_balance": self.get_balance()}
            if self._key
            else {"authenticated": False}
        )

    def doctor(self) -> Json:
        if not isinstance(self.search_capabilities(limit=1).get("data"), list):
            raise BeatAPIError("Invalid capability search response.")
        return {
            "python": platform.python_version(),
            "connected": True,
            **self.auth_status(),
        }

    def create_text_response(self, inputs: Json) -> Json:
        return self._request("responses", inputs, raw=True)

    def create_image_task(
        self, inputs: Json, *, idempotency_key: str | None = None
    ) -> Json:
        return self._request("images/tasks", inputs, key=idempotency_key)

    def create_video_task(
        self, inputs: Json, *, idempotency_key: str | None = None
    ) -> Json:
        return self._request("videos/tasks", inputs, key=idempotency_key)

    def search_web(self, query: str, **options: Any) -> Json:
        return self._request("web/search", {"query": query, **options}, raw=True)

    def call_social_data(self, action: str, params: Json) -> Json:
        return self._request(
            "social-data/call", {"action": action, "params": params}, raw=True
        )
