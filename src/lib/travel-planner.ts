export type TravelRequest = {
  rawRequest: string;
  destination: string;
  durationDays: number;
  budgetCny: number;
  partySize: number;
  timing: string;
  interests: string[];
};

export type TimelineItem = {
  time: string;
  title: string;
  location: string;
  transport: string;
  budgetCny: number;
  action: string;
  checkInTip: string;
};

export type RouteStop = {
  name: string;
  area: string;
  reason: string;
};

export type BudgetItem = {
  label: string;
  amountCny: number;
};

export type TravelItinerary = {
  summary: {
    destination: string;
    title: string;
    durationDays: number;
    partySize: number;
    totalBudgetCny: number;
    pace: string;
  };
  extracted: TravelRequest;
  timeline: TimelineItem[];
  routeStops: RouteStop[];
  budgetBreakdown: BudgetItem[];
  nextPhaseHints: string[];
  warnings?: string[];
};

const DEFAULT_REQUEST = "下周末去成都双流一日游，预算2000，两个人";

export function parseTravelRequest(input: string): TravelRequest {
  const rawRequest = input.trim() || DEFAULT_REQUEST;
  const budgetMatch = rawRequest.match(/预算\s*(\d+)/);
  const partyMatch = rawRequest.match(/([一二两三四五六七八九十\d]+)\s*个?人/);
  const durationMatch = rawRequest.match(/([一二两三四五六七八九十\d]+)\s*(日|天)/);
  const timingMatch = rawRequest.match(/(下周末|周末|明天|后天|今天|下周|国庆|春节|五一)/);

  return {
    rawRequest,
    destination: extractDestination(rawRequest),
    durationDays: durationMatch ? parseChineseNumber(durationMatch[1]) : 1,
    budgetCny: budgetMatch ? Number(budgetMatch[1]) : 1000,
    partySize: partyMatch ? parseChineseNumber(partyMatch[1]) : 1,
    timing: timingMatch?.[1] ?? "待定",
    interests: extractInterests(rawRequest),
  };
}

export function generateMockItinerary(input: string): TravelItinerary {
  const extracted = parseTravelRequest(input);

  return {
    summary: {
      destination: extracted.destination,
      title: `${extracted.destination}${extracted.durationDays}日轻松打卡攻略`,
      durationDays: extracted.durationDays,
      partySize: extracted.partySize,
      totalBudgetCny: extracted.budgetCny,
      pace: "轻松但不松散，适合第一次到访时按时间推进。",
    },
    extracted,
    timeline: [
      {
        time: "09:00",
        title: "抵达双流，开始轻松节奏",
        location: "双流城区",
        transport: "打车或地铁",
        budgetCny: 80,
        action: "先把行李和早餐问题解决，确认当天体力和天气。",
        checkInTip: "拍一张出发合照，作为当天路线的起点。",
      },
      {
        time: "10:00",
        title: "棠湖公园慢逛",
        location: "棠湖公园",
        transport: "步行或短途打车",
        budgetCny: 0,
        action: "用公园作为低成本热身点，留足拍照和散步时间。",
        checkInTip: "选择湖边、桥边和树荫下的开阔位置拍照。",
      },
      {
        time: "12:00",
        title: "午餐尝试双流本地风味",
        location: "双流老妈兔头周边",
        transport: "打车",
        budgetCny: 260,
        action: "优先选择评价稳定、排队可控的门店，不把午餐拖太久。",
        checkInTip: "拍菜单和招牌菜，方便回顾预算和口味。",
      },
      {
        time: "14:00",
        title: "空港花田拍照打卡",
        location: "空港花田",
        transport: "打车",
        budgetCny: 160,
        action: "下午安排视觉记忆点，天气好时多留 30 分钟。",
        checkInTip: "用飞机、花田和远景做同框构图。",
      },
      {
        time: "17:00",
        title: "机场商圈休整",
        location: "双流机场商圈",
        transport: "打车",
        budgetCny: 240,
        action: "把晚餐、购物、充电和返程缓冲集中处理。",
        checkInTip: "整理当天照片，挑出 6-9 张形成一组攻略图。",
      },
      {
        time: "19:30",
        title: "返程或加一站夜间散步",
        location: "双流城区",
        transport: "地铁或打车",
        budgetCny: 120,
        action: "根据体力决定是否加一站，避免为了打卡影响返程。",
        checkInTip: "记录当天最值得推荐的一站和一个避坑点。",
      },
    ],
    routeStops: [
      { name: "双流城区", area: "起终点", reason: "交通灵活，适合作为一天节奏的锚点。" },
      { name: "棠湖公园", area: "城市休闲", reason: "低成本、低压力，适合上午进入状态。" },
      { name: "双流老妈兔头周边", area: "本地美食", reason: "突出双流地域记忆点，午餐体验明确。" },
      { name: "空港花田", area: "拍照打卡", reason: "下午光线更适合拍照，也符合空港区域特色。" },
      { name: "双流机场商圈", area: "休整返程", reason: "方便晚餐、购物、补给和返程衔接。" },
    ],
    budgetBreakdown: [
      { label: "市内交通", amountCny: 360 },
      { label: "餐饮小吃", amountCny: 520 },
      { label: "门票与体验", amountCny: 260 },
      { label: "咖啡休息", amountCny: 160 },
      { label: "机动预算", amountCny: 500 },
    ],
    nextPhaseHints: [
      "接入 OpenAI 兼容接口后，用同一份结构化数据替换当前 mock 生成器。",
      "路线视图和图文攻略视图可以复用 timeline、routeStops 和 budgetBreakdown。",
    ],
  };
}

function extractDestination(rawRequest: string): string {
  const destinationMatch = rawRequest.match(/去(.+?)(一日游|两日游|\d+日游|\d+天|，|,|预算)/);
  return destinationMatch?.[1]?.trim() || "目的地待定";
}

function extractInterests(rawRequest: string): string[] {
  const interestKeywords = ["美食", "拍照", "亲子", "徒步", "博物馆", "夜景", "购物"];
  return interestKeywords.filter((keyword) => rawRequest.includes(keyword));
}

function parseChineseNumber(value: string): number {
  if (/^\d+$/.test(value)) {
    return Number(value);
  }

  const map: Record<string, number> = {
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
  };

  return map[value] ?? 1;
}
