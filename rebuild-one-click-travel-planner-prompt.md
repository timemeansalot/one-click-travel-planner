# 从 0 重新实现：一键旅游攻略 Web App

## 项目目标

请从 0 实现一个“一键旅游攻略 Web App”。

用户只需要输入一句自然语言旅行需求，例如：

```text
下周末去成都双流一日游，预算2000，两个人
```

应用需要自动解析用户需求，并生成可执行的旅游攻略，包括时间线、路线、预算、打卡提示、地图路线等。

---

## 技术栈

使用以下技术栈：

- Next.js App Router
- React
- TypeScript
- Tailwind CSS
- Vitest
- lucide-react

约束：

- 不使用数据库。
- 本地历史记录使用 `localStorage`。
- 大模型调用通过 Next.js API Route 实现。
- 高德地图 Web 服务调用通过服务端 API Route 实现。
- 前端不能暴露 `AMAP_WEB_SERVICE_KEY`。
- AI 不可用时必须回退到本地 mock 数据。
- 地图服务不可用或未配置 Key 时必须回退到占位路线。

---

## 环境变量

项目需要支持以下环境变量：

```bash
OPENAI_API_KEY=dummy
OPENAI_BASE_URL=http://54.169.204.191:5007/v1
OPENAI_MODEL=qwen3-coder-30b-a3b
AMAP_WEB_SERVICE_KEY=你的高德Web服务Key
```

说明：

- `OPENAI_BASE_URL` 是 OpenAI-compatible 接口地址。
- 当前模型是远程 vLLM/Qwen3 服务。
- `AMAP_WEB_SERVICE_KEY` 是高德开放平台的 Web 服务 Key。
- 未配置 `AMAP_WEB_SERVICE_KEY` 时，地图路线功能应降级为占位路线。

---

## 核心用户流程

1. 用户打开 Web App。
2. 页面只有一个主要输入区域，用于输入旅行需求。
3. 用户点击“生成攻略”。
4. 应用解析需求中的：
   - 目的地
   - 出行时间
   - 天数
   - 预算
   - 人数
   - 兴趣偏好
5. 应用优先调用大模型生成结构化攻略。
6. 如果模型不可用、超时或返回结构不合规，则回退到本地 mock 攻略。
7. UI 展示攻略，并允许用户在三种视图之间切换：
   - 时间线视图
   - 路线视图
   - 图文视图
8. 用户可以编辑、新增、删除时间线节点。
9. 用户可以保存攻略到本地历史。
10. 用户可以恢复历史攻略。
11. 用户可以复制 Markdown 格式攻略。

---

## 数据结构要求

核心结构为 `TravelItinerary`：

```ts
type TravelItinerary = {
  summary: {
    destination: string;
    title: string;
    durationDays: number;
    partySize: number;
    totalBudgetCny: number;
    pace: string;
  };
  extracted: {
    rawRequest: string;
    destination: string;
    durationDays: number;
    budgetCny: number;
    partySize: number;
    timing: string;
    interests: string[];
  };
  timeline: Array<{
    time: string;
    title: string;
    location: string;
    transport: string;
    budgetCny: number;
    action: string;
    checkInTip: string;
  }>;
  routeStops: Array<{
    name: string;
    area: string;
    reason: string;
  }>;
  budgetBreakdown: Array<{
    label: string;
    amountCny: number;
  }>;
  warnings?: string[];
  nextPhaseHints: string[];
};
```

---

## 大模型接入要求

使用 OpenAI-compatible Chat Completions API：

```text
POST {OPENAI_BASE_URL}/chat/completions
```

请求中使用：

```json
{
  "model": "qwen3-coder-30b-a3b",
  "temperature": 0.3,
  "max_tokens": 4096
}
```

系统 Prompt 要求模型只返回 JSON，不返回 Markdown、解释或代码块。

但是需要注意：Qwen 可能返回松散 JSON，必须做字段兼容和归一化。

需要兼容的字段包括：

```text
activity -> timeline.title / timeline.action
travelers -> partySize
people -> partySize
duration -> durationDays
days -> durationDays
budget -> budgetCny
description -> routeStops.reason
tips -> checkInTip
item -> budgetBreakdown.label
amount -> budgetBreakdown.amountCny
```

还需要兼容对象型预算结构，例如：

```json
{
  "budgetBreakdown": {
    "transportation": 200,
    "entranceFees": 118,
    "food": 600,
    "accommodation": 0,
    "miscellaneous": 100,
    "total": 1018
  }
}
```

应转换为：

```json
[
  { "label": "交通", "amountCny": 200 },
  { "label": "门票", "amountCny": 118 },
  { "label": "餐饮", "amountCny": 600 },
  { "label": "住宿", "amountCny": 0 },
  { "label": "机动", "amountCny": 100 }
]
```

---

## Mock 生成器要求

当 AI 不可用时，生成本地 mock 攻略。

默认示例输入：

```text
下周末去成都双流一日游，预算2000，两个人
```

mock 数据至少包含：

- 6 个时间线节点
- 5 个路线站点
- 预算分配
- 打卡提示
- 交通建议

---

## 时间线视图

时间线视图需要展示：

- 时间
- 标题
- 地点
- 交通
- 预算
- 行动建议
- 打卡提示

用户可以：

- 编辑节点
- 新增节点
- 删除节点

编辑后需要自动重算预算：

```text
时间线预算 = 所有 timeline.budgetCny 之和
机动预算 = totalBudgetCny - 时间线预算
```

---

## 本地历史

使用 `localStorage` 保存历史攻略。

功能包括：

- 保存当前攻略
- 恢复历史攻略
- 删除历史攻略
- 最多保留 12 条

建议 key：

```text
one-click-travel-planner:history
```

注意避免 SSR hydration mismatch。

---

## Markdown 导出

支持一键复制 Markdown 攻略。

格式示例：

```md
# 成都双流1日轻松打卡攻略

目的地：成都双流
人数：2 人
预算：¥2000
节奏：轻松但不松散，适合第一次到访时按时间推进。

## 09:00 抵达双流，开始轻松节奏

- 地点：双流城区
- 交通：打车或地铁
- 预算：¥80
- 行动：先把行李和早餐问题解决，确认当天体力和天气。
- 打卡提示：拍一张出发合照，作为当天路线的起点。
```

---

## 路线视图

路线视图需要实现：

- 地图示意区域
- 路线连线
- 站点打点
- 点击站点后高亮
- 右侧路线站点列表
- 当前站点对应时间线节点
- 地点卡片
- 地图服务状态提示

即使没有真实地图服务，也必须能用占位坐标展示路线。

---

## 高德地图 Web 服务接入

接入高德 Web 服务 API，而不是前端 JS SDK。

服务端 API Route 负责调用高德接口。

需要使用：

### 1. POI 搜索

```text
GET https://restapi.amap.com/v3/place/text
```

参数：

```text
key=AMAP_WEB_SERVICE_KEY
keywords=地点名
city=目的地
citylimit=false
offset=1
page=1
output=json
```

用于获取：

- POI 名称
- 地址
- 经纬度

### 2. 驾车路线规划

```text
GET https://restapi.amap.com/v3/direction/driving
```

参数：

```text
key=AMAP_WEB_SERVICE_KEY
origin=lng,lat
destination=lng,lat
output=json
```

用于获取：

- 相邻站点距离
- 预计耗时
- 路线步骤
- polyline

---

## 地图服务降级逻辑

如果没有配置：

```bash
AMAP_WEB_SERVICE_KEY
```

UI 显示：

```text
未配置 AMAP_WEB_SERVICE_KEY，当前使用占位坐标和本地路线示意。
```

此时：

- 不调用高德接口
- 使用本地占位坐标
- 仍然展示路线站点和时间线联动

如果配置了 Key：

- 服务端搜索真实 POI
- 计算真实经纬度
- 根据经纬度投影到 SVG 地图区域
- 调用路线规划计算相邻站点距离和耗时
- UI 显示“高德”状态
- 展示总距离和预计耗时
- 展示每段路线距离和耗时

---

## UI 要求

整体风格：

- 工作型、清晰、信息密度适中
- 不做营销 landing page
- 首屏就是可用 App
- 使用简洁的卡片、时间线、按钮和图标
- 使用 lucide-react 图标
- 移动端不能横向溢出

主要区域：

1. 顶部标题和目的地/人数/预算指标
2. 左侧输入区、解析特征、预算、操作、历史
3. 右侧主内容区
4. 视图切换：时间线 / 路线 / 图文

---

## API Routes

至少实现：

```text
POST /api/generate-itinerary
POST /api/enrich-route
```

### `/api/generate-itinerary`

输入：

```json
{
  "request": "下周末去成都双流一日游，预算2000，两个人"
}
```

输出：

```json
{
  "itinerary": "...",
  "source": "ai",
  "warning": "..."
}
```

AI 不可用时：

```json
{
  "itinerary": "...mock itinerary...",
  "source": "mock",
  "warning": "真实模型不可用，已回退到演示数据：..."
}
```

### `/api/enrich-route`

输入：

```json
{
  "itinerary": "TravelItinerary"
}
```

输出：

```json
{
  "routeMap": {
    "source": "amap | placeholder",
    "providerNotice": "...",
    "points": [],
    "segments": [],
    "totalDistanceMeters": 0,
    "totalDurationSeconds": 0,
    "path": "..."
  }
}
```

---

## 测试要求

必须使用 Vitest。

至少覆盖：

1. 旅行需求解析
2. mock 攻略生成
3. 大模型 JSON 解析
4. Qwen 松散字段归一化
5. 模型预算超限校验
6. 时间线编辑
7. 新增/删除时间线节点
8. 预算自动重算
9. 本地历史 upsert/delete
10. Markdown 导出
11. 路线地图模型
12. 无 routeStops 时从 timeline 兜底生成路线点
13. 高德 POI 搜索和路线规划服务层
14. 未配置 `AMAP_WEB_SERVICE_KEY` 时降级为 placeholder

---

## 验收标准

完成后必须运行：

```bash
npm test
npm run lint
npm run build
```

全部通过。

还需要浏览器验证：

- 桌面端能生成攻略
- AI 不可用时能回退 mock
- 路线页能展示地图示意
- 地图站点和右侧列表能联动
- 未配置高德 Key 时显示明确提示
- 移动端 390px 宽度无横向溢出

---

## 当前期望效果

用户输入：

```text
下周末去成都双流一日游，预算2000，两个人
```

应用应该展示：

- 已解析特征：
  - 时间：下周末
  - 天数：1 日
  - 区域：成都双流
  - 预算：¥2000
- 时间线攻略
- 路线地图
- 路线站点
- 对应时间点
- 预算分配
- 本地历史
- Markdown 复制

如果 AI 可用，显示：

```text
Qwen3
```

如果 AI 不可用，显示：

```text
Mock
```

如果高德 Key 未配置，显示：

```text
未配置 AMAP_WEB_SERVICE_KEY，当前使用占位坐标和本地路线示意。
```

---

## 推荐项目结构

```text
src/
  app/
    api/
      generate-itinerary/
        route.ts
      enrich-route/
        route.ts
    page.tsx
    layout.tsx
    globals.css
  components/
    travel-planner-app.tsx
  lib/
    travel-planner.ts
    travel-planner.test.ts
    llm-itinerary.ts
    llm-itinerary.test.ts
    itinerary-workspace.ts
    itinerary-workspace.test.ts
    route-map.ts
    route-map.test.ts
    amap-route.ts
    amap-route.test.ts
docs/
  product-prompt.md
README.md
.env.example
```

---

## README 要求

README 必须说明：

- 项目目的
- 技术栈
- 安装和运行
- Qwen/vLLM 配置
- 高德 Web 服务配置
- 测试和构建命令
- 当前已实现功能
- 已知限制和下一步

---

## 注意事项

- 不要把 API Key 写死到代码。
- `.env.local` 不要提交。
- 前端不要直接请求高德服务。
- 服务端 API Route 负责保护 Key。
- 所有外部服务失败都要有降级路径。
- 不要让用户看到空白页面。
- 不要因为 AI 返回字段不标准就直接失败，应尽量归一化。
- 但预算总额校验必须保留，预算分项总和不能超过用户总预算。
