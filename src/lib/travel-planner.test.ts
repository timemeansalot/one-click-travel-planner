import { describe, expect, it } from "vitest";
import { generateMockItinerary, parseTravelRequest } from "./travel-planner";

describe("parseTravelRequest", () => {
  it("extracts destination, duration, budget, party size, and timing from a natural language request", () => {
    const parsed = parseTravelRequest("下周末去成都双流一日游，预算2000，两个人");

    expect(parsed).toEqual({
      rawRequest: "下周末去成都双流一日游，预算2000，两个人",
      destination: "成都双流",
      durationDays: 1,
      budgetCny: 2000,
      partySize: 2,
      timing: "下周末",
      interests: [],
    });
  });
});

describe("generateMockItinerary", () => {
  it("builds a structured day plan with budget, route stops, and action-oriented timeline items", () => {
    const itinerary = generateMockItinerary("下周末去成都双流一日游，预算2000，两个人");

    expect(itinerary.summary.destination).toBe("成都双流");
    expect(itinerary.summary.totalBudgetCny).toBe(2000);
    expect(itinerary.timeline).toHaveLength(6);
    expect(itinerary.timeline[0]).toMatchObject({
      time: "09:00",
      title: "抵达双流，开始轻松节奏",
      location: "双流城区",
      transport: "打车或地铁",
    });
    expect(itinerary.routeStops.map((stop) => stop.name)).toEqual([
      "双流城区",
      "棠湖公园",
      "双流老妈兔头周边",
      "空港花田",
      "双流机场商圈",
    ]);
    expect(itinerary.budgetBreakdown.reduce((sum, item) => sum + item.amountCny, 0)).toBeLessThanOrEqual(2000);
    expect(itinerary.nextPhaseHints).toContain("接入 OpenAI 兼容接口后，用同一份结构化数据替换当前 mock 生成器。");
  });
});
