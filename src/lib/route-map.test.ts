import { describe, expect, it } from "vitest";
import { createRouteMapModel, getRenderableRouteMap } from "./route-map";
import { generateMockItinerary } from "./travel-planner";

describe("route map model", () => {
  it("builds stable map points from route stops and matching timeline items", () => {
    const itinerary = generateMockItinerary("下周末去成都双流一日游，预算2000，两个人");
    const model = createRouteMapModel(itinerary);

    expect(model.points).toHaveLength(itinerary.routeStops.length);
    expect(model.points[0]).toMatchObject({
      order: 1,
      name: "双流城区",
      area: "起终点",
      timelineItems: [
        expect.objectContaining({
          time: "09:00",
          title: "抵达双流，开始轻松节奏",
        }),
        expect.objectContaining({
          time: "19:30",
          title: "返程或加一站夜间散步",
        }),
      ],
    });
    expect(model.points.every((point) => point.x >= 8 && point.x <= 92 && point.y >= 10 && point.y <= 88)).toBe(true);
    expect(model.path).toBe("M 12 74 C 22 56, 23 52, 32 58 C 42 40, 43 39, 52 45 C 62 27, 63 30, 72 36 C 82 18, 79 12, 88 18");
  });

  it("falls back to timeline locations when route stops are missing", () => {
    const itinerary = {
      ...generateMockItinerary("下周末去成都双流一日游，预算2000，两个人"),
      routeStops: [],
    };
    const model = createRouteMapModel(itinerary);

    expect(model.points.map((point) => point.name)).toEqual([
      "双流城区",
      "棠湖公园",
      "双流老妈兔头周边",
      "空港花田",
      "双流机场商圈",
    ]);
    expect(model.points[0].timelineItems).toHaveLength(2);
  });

  it("does not render the placeholder map while route enrichment is loading", () => {
    const fallback = createRouteMapModel(generateMockItinerary("下周末去成都双流一日游，预算2000，两个人"));
    const enhanced = {
      ...fallback,
      source: "amap" as const,
      providerNotice: "已完成高德路线增强。",
    };

    expect(getRenderableRouteMap("loading", enhanced, fallback)).toBeNull();
    expect(getRenderableRouteMap("ready", enhanced, fallback)).toBe(enhanced);
    expect(getRenderableRouteMap("error", null, fallback)).toBe(fallback);
  });
});
