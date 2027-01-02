# Nuri

[English](README.md) · [한국어](README.ko.md) · **中文** · [日本語](README.ja.md)

Nuri 是一款用自然语言指令自动完成电脑任务的桌面应用。

- 自动操作浏览器和桌面应用，也可定时执行任务。
- 可搜索任务记录、按状态筛选，并查看本周活动摘要。
- 可将任务记录备份为 JSON 文件，并从中恢复。
- 仅支持 Windows 10 和 11。
- 使用 Electron 和 TypeScript 开发。
- 可使用已有的 AI CLI 订阅。
- 在本机运行，本地服务仅监听 `127.0.0.1`。
- 采用 MIT 许可证。

首次克隆后，在仓库根目录依次运行 `npm ci` → `npm run setup:desktop` → `npx tsc -b` → `npm test`。CI 工作流见 `.github/workflows/ci.yml`。
