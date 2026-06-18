import { describe, expect, it } from "vitest";
import { generateItineraryWithModel, parseModelItineraryResponse } from "./llm-itinerary";

const validModelJson = {
  summary: {
    destination: "杭州西湖",
    title: "杭州西湖2日轻松打卡攻略",
    durationDays: 2,
    partySize: 3,
    totalBudgetCny: 3000,
    pace: "轻松游览，上午看景，下午拍照，晚上休整。",
  },
  extracted: {
    rawRequest: "明天去杭州西湖两日游，预算3000，三个人，想拍照和美食",
    destination: "杭州西湖",
    durationDays: 2,
    budgetCny: 3000,
    partySize: 3,
    timing: "明天",
    interests: ["拍照", "美食"],
  },
  timeline: [
    {
      time: "09:00",
      title: "抵达西湖景区",
      location: "西湖",
      transport: "地铁或打车",
      budgetCny: 100,
      action: "先确认天气和体力，沿湖开始轻松游览。",
      checkInTip: "从湖边开阔处拍第一张合照。",
    },
  ],
  routeStops: [
    {
      name: "西湖",
      area: "核心景区",
      reason: "适合作为行程起点，辨识度高。",
    },
  ],
  budgetBreakdown: [
    { label: "交通", amountCny: 600 },
    { label: "餐饮", amountCny: 1200 },
    { label: "机动", amountCny: 800 },
  ],
  warnings: ["AI 生成内容可能不包含实时营业时间。"],
};

describe("parseModelItineraryResponse", () => {
  it("parses fenced JSON returned by an OpenAI-compatible chat model", () => {
    const itinerary = parseModelItineraryResponse(`这里是攻略：\n\n\`\`\`json\n${JSON.stringify(validModelJson)}\n\`\`\``);

    expect(itinerary.summary.destination).toBe("杭州西湖");
    expect(itinerary.extracted.interests).toEqual(["拍照", "美食"]);
    expect(itinerary.warnings).toContain("AI 生成内容可能不包含实时营业时间。");
  });

  it("rejects model output when budget breakdown exceeds the requested budget", () => {
    const overBudget = {
      ...validModelJson,
      budgetBreakdown: [
        { label: "交通", amountCny: 2000 },
        { label: "餐饮", amountCny: 2000 },
      ],
    };

    expect(() => parseModelItineraryResponse(JSON.stringify(overBudget))).toThrow(/budget/i);
  });

  it("normalizes common Qwen field aliases into the app itinerary schema", () => {
    const qwenStyle = {
      summary: "三人间杭州西湖两日游，重点体验拍照和美食，预算3000元",
      extracted: {
        destination: "杭州西湖",
        travelTime: "明天",
        days: 2,
        people: 3,
        budget: 3000,
        preferences: ["拍照", "美食"],
      },
      timeline: [
        {
          time: "第一天上午",
          location: "断桥残雪",
          transport: "步行",
          budget: 0,
          action: "拍摄西湖经典景点，寻找最佳拍照角度",
          tips: "清晨光线最佳，建议穿浅色衣服",
        },
      ],
      routeStops: [
        {
          name: "断桥残雪",
          description: "西湖十景之一，适合拍照打卡",
        },
      ],
      budgetBreakdown: [
        {
          item: "餐饮费用",
          amount: 600,
          details: "三人每日两餐，平均每餐100元",
        },
      ],
      warnings: ["部分热门餐厅需要提前预约"],
    };

    const itinerary = parseModelItineraryResponse(JSON.stringify(qwenStyle), "明天去杭州西湖两日游，预算3000，三个人，想拍照和美食");

    expect(itinerary.summary).toMatchObject({
      destination: "杭州西湖",
      durationDays: 2,
      partySize: 3,
      totalBudgetCny: 3000,
    });
    expect(itinerary.timeline[0]).toMatchObject({
      title: "断桥残雪",
      budgetCny: 0,
      checkInTip: "清晨光线最佳，建议穿浅色衣服",
    });
    expect(itinerary.routeStops[0]).toMatchObject({
      area: "路线节点",
      reason: "西湖十景之一，适合拍照打卡",
    });
    expect(itinerary.budgetBreakdown[0]).toMatchObject({
      label: "餐饮费用",
      amountCny: 600,
    });
  });

  it("normalizes loose Qwen output with activity-only timeline and object budget", () => {
    const looseQwenStyle = {
      summary: "成都双流一日游规划，适合周末休闲放松，包含主要景点游览和美食体验",
      extracted: {
        destination: "成都双流区",
        duration: "1天",
        travelers: 2,
        budget: 2000,
        season: "秋季",
      },
      timeline: [
        {
          time: "08:30-09:30",
          activity: "早餐及出发前往双流博物馆",
        },
        {
          time: "09:30-11:30",
          activity: "参观双流博物馆，了解当地历史文化",
        },
      ],
      routeStops: [
        {
          name: "双流博物馆",
          description: "了解双流及成都历史文化",
          entranceFee: 0,
          estimatedTime: "2小时",
        },
      ],
      budgetBreakdown: {
        transportation: 200,
        entranceFees: 118,
        food: 600,
        accommodation: 0,
        miscellaneous: 100,
        total: 1018,
      },
      warnings: ["大熊猫基地需提前预约门票，建议提前规划"],
      nextPhaseHints: ["建议提前预订景区门票避免排队等候"],
    };

    const itinerary = parseModelItineraryResponse(JSON.stringify(looseQwenStyle), "下周末去成都双流一日游，预算2000，两个人");

    expect(itinerary.summary).toMatchObject({
      destination: "成都双流区",
      durationDays: 1,
      partySize: 2,
      totalBudgetCny: 2000,
    });
    expect(itinerary.timeline[0]).toMatchObject({
      title: "早餐及出发前往双流博物馆",
      location: "双流博物馆",
      transport: "待定",
      budgetCny: 0,
      action: "早餐及出发前往双流博物馆",
      checkInTip: "到达后拍摄地点门头、路线节点和同行合照，出行前核对营业时间。",
    });
    expect(itinerary.budgetBreakdown).toEqual([
      { label: "交通", amountCny: 200 },
      { label: "门票", amountCny: 118 },
      { label: "餐饮", amountCny: 600 },
      { label: "住宿", amountCny: 0 },
      { label: "机动", amountCny: 100 },
    ]);
  });
});

describe("generateItineraryWithModel", () => {
  it("calls an OpenAI-compatible chat completions endpoint and parses the itinerary", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(validModelJson),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const itinerary = await generateItineraryWithModel("明天去杭州西湖两日游，预算3000，三个人", {
      apiKey: "dummy",
      baseUrl: "http://127.0.0.1:18000/v1",
      model: "qwen3-coder-30b-a3b",
      fetchImpl,
    });

    expect(itinerary.summary.destination).toBe("杭州西湖");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("http://127.0.0.1:18000/v1/chat/completions");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.headers).toMatchObject({
      Authorization: "Bearer dummy",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      model: "qwen3-coder-30b-a3b",
      temperature: 0.3,
    });
  });

  it("retries transient model errors before returning a parsed itinerary", async () => {
    let calls = 0;
    const attempts: number[] = [];
    const fetchImpl = async () => {
      calls += 1;

      if (calls < 3) {
        return new Response(JSON.stringify({ error: "temporary overload" }), { status: 503 });
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(validModelJson),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const itinerary = await generateItineraryWithModel("明天去杭州西湖两日游，预算3000，三个人", {
      apiKey: "dummy",
      baseUrl: "http://127.0.0.1:18000/v1",
      model: "qwen3-coder-30b-a3b",
      fetchImpl,
      maxAttempts: 3,
      retryDelayMs: 0,
      onAttempt: (attempt) => attempts.push(attempt),
    });

    expect(itinerary.summary.destination).toBe("杭州西湖");
    expect(calls).toBe(3);
    expect(attempts).toEqual([1, 2, 3]);
  });

  it("does not retry non-transient model request errors", async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: "bad request" }), { status: 400 });
    };

    await expect(
      generateItineraryWithModel("明天去杭州西湖两日游，预算3000，三个人", {
        apiKey: "dummy",
        baseUrl: "http://127.0.0.1:18000/v1",
        model: "qwen3-coder-30b-a3b",
        fetchImpl,
        maxAttempts: 3,
        retryDelayMs: 0,
      }),
    ).rejects.toThrow("HTTP 400");

    expect(calls).toBe(1);
  });
});
