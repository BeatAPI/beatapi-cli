# beatapi/
> L2 | 父级: ../AGENTS.md

pyproject.toml：声明 Hatchling 构建与 CLI 入口。
PYPI_README.md：PyPI 长描述和可执行示例。
LICENSE：沿用仓库 MIT 许可。
beatapi/__init__.py：固定 SDK 公共导入。
beatapi/py.typed：向类型检查器公开 SDK 类型。
beatapi/client.py：映射网关合约与轮询生命周期。
beatapi/downloads.py：下载媒体，不发送网关凭据。
beatapi/config.py：本地配置与技能安装。登录仅写私有文件。
beatapi/cli.py：解析命令。无输入时仅检查能力。
tests/test_sdk.py：模拟传输并隔离用户目录。

[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
