# 一键旅游攻略 App

一个本地运行的 Web MVP：用户只输入一句自然语言旅行需求，应用解析目的地、天数、预算、人数等特征，并用模拟 AI 数据生成可执行的旅游攻略。

## Project Purpose

- 首屏只有一个主要输入区，用于输入旅行需求。
- 默认展示行动导向时间线，帮助用户按时间点旅行和打卡。
- 同一份结构化攻略数据支持手动切换为路线视图和图文攻略视图。
- 第一阶段使用 mock 生成器，不需要 API Key。
- 第二阶段计划接入 OpenAI 兼容接口，例如 DeepSeek、通义、智谱或 OpenAI。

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

## Test and Build

```bash
npm test
npm run lint
npm run build
```

## Current Implementation Status

- 已创建 Next.js Web MVP。
- 已实现自然语言需求的基础 mock 解析。
- 已实现结构化 mock 攻略生成。
- 已实现时间线、路线、图文三种展示视图。
- 已添加产品 prompt：[docs/product-prompt.md](docs/product-prompt.md)。

## Known Gaps and Next Steps

- 当前攻略内容为模拟数据，不包含实时营业时间、价格、距离或交通状态。
- 下一步接入 `/api/generate-itinerary`，读取 `OPENAI_API_KEY`、`OPENAI_BASE_URL`、`OPENAI_MODEL`。
- 接入真实模型后，需要增加 JSON schema 校验和错误兜底。
- 移动端可以继续优化为更适合旅途中单手查看的布局。

## Project Prompt

用于后续接入大模型的提示词草案在 [docs/product-prompt.md](docs/product-prompt.md)。

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
