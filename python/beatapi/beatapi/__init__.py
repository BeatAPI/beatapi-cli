"""[INPUT]: client 的网关接口。
[OUTPUT]: BeatAPIClient 和 BeatAPIError。
[POS]: SDK 公共导入边界，供 CLI 和 LangChain 使用。
[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
"""

from .client import BeatAPIClient, BeatAPIError

__all__ = ["BeatAPIClient", "BeatAPIError"]
