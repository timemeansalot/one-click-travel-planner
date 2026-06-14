# 一键旅游攻略 App

一个本地运行的 Web MVP：用户只输入一句自然语言旅行需求，应用解析目的地、天数、预算、人数等特征，并调用 OpenAI 兼容接口生成可执行的旅游攻略。未配置模型或模型不可用时，应用会自动回退到演示数据。

## Project Purpose

- 首屏只有一个主要输入区，用于输入旅行需求。
- 默认展示行动导向时间线，帮助用户按时间点旅行和打卡。
- 同一份结构化攻略数据支持手动切换为路线视图和图文攻略视图。
- 支持 OpenAI 兼容接口，例如本地通过 SSH tunnel 访问远程 vLLM/Qwen3。
- 保留 mock 生成器作为无模型配置时的演示和兜底。
- 支持编辑生成后的时间线节点、保存本地历史、恢复历史攻略和复制 Markdown 攻略。
- 支持路线地图视图：用占位地图展示站点打点、路线连线、地点卡片和时间线联动。

## Tech Stack

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS v4
- Vitest
- lucide-react

## Setup and Run

```bash
npm install
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。

## Qwen3 / vLLM Setup

如果使用 `shanxiTitan57` 上的 vLLM 服务，先在本机启动 SSH tunnel：

```bash
ssh -N -L 18000:127.0.0.1:8000 shanxiTitan57
```

复制环境变量示例：

```bash
cp .env.example .env.local
```

`.env.local` 默认内容：

```bash
OPENAI_API_KEY=dummy
OPENAI_BASE_URL=http://127.0.0.1:18000/v1
OPENAI_MODEL=qwen3-coder-30b-a3b
```

可以用下面命令确认 tunnel 和模型可用：

```bash
curl http://127.0.0.1:18000/v1/models
```

## Test and Build

```bash
npm test
npm run lint
npm run build
```

## Current Implementation Status

- 已创建 Next.js Web MVP。
- 已实现 OpenAI 兼容接口调用，当前可接 `shanxiTitan57` 上的 Qwen3/vLLM。
- 已实现 Zod 结构化校验，校验模型输出字段和预算总额。
- 已实现模型失败时回退到 mock 攻略。
- 已实现时间线、路线、图文三种展示视图。
- 已实现时间线节点编辑、新增、删除和预算自动重算。
- 已实现浏览器本地历史记录保存、恢复和删除。
- 已实现一键复制 Markdown 格式攻略。
- 已实现第五版 B 的占位地图：路线点位、路线连线、地点卡片和对应时间点联动。
- 已添加产品 prompt：[docs/product-prompt.md](docs/product-prompt.md)。

## Known Gaps and Next Steps

- 当前真实模型生成仍不包含实时营业时间、价格、距离或交通状态。
- 路线地图当前使用稳定占位坐标，不是真实经纬度；后续可接入高德/百度/腾讯地图做 POI 检索和路线规划。
- Qwen3 输出质量依赖提示词和模型状态，复杂需求可能需要重试或进一步调 prompt。
- 历史记录目前只保存在当前浏览器，不支持多设备同步。
- 后续可以增加地图 API、真实地点检索、导出长图和账号同步。
- 移动端可以继续优化为更适合旅途中单手查看的布局。

## Project Prompt

用于后续接入大模型的提示词草案在 [docs/product-prompt.md](docs/product-prompt.md)。

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
