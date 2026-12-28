# BeatAPI CLI - 网关客户端与命令行
TypeScript + Node.js + Python 3.10+ + Hatchling

contract/ - OpenAPI 快照是请求与响应的依据。
packages/ - TypeScript SDK 与 Node CLI。
python/ - Python SDK、CLI 与 LangChain 工具。
scripts/ - 合约同步、生成检查和 npm 发布辅助。
test/ - npm 发布流程测试。
docs/ - 能力与发布指南。
assets/ - README 资源。
.github/workflows/ - 验证与发布分离。PyPI 仅手动发布。

package.json - npm run verify 校验 Node 工作区。
tsconfig.json - TypeScript 工作区构建入口。
