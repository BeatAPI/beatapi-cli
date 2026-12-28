# python/
> L2 | 父级: ../AGENTS.md

beatapi/：独立构建 SDK 和终端命令。
beatapi-langchain/：只通过 SDK 调用网关。

分别运行 uv build python/beatapi 和 uv build python/beatapi-langchain。
在空环境安装两个 wheel，再运行 pytest python。
先发布 SDK，再单独发布 LangChain 包。
两个项目各自配置 pypi 环境的可信发布者。
工作流为 publish-pypi.yml，仅允许 main。

[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
