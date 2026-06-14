import { describe, expect, it } from "vitest";
import { generateMockItinerary } from "./travel-planner";
import {
  addTimelineItem,
  createSavedItinerary,
  deleteTimelineItem,
  exportItineraryMarkdown,
  removeSavedItinerary,
  updateTimelineItem,
  upsertSavedItinerary,
} from "./itinerary-workspace";

describe("timeline editing", () => {
  it("updates a timeline item and recalculates the editable budget breakdown", () => {
    const itinerary = generateMockItinerary("下周末去成都双流一日游，预算2000，两个人");
    const updated = updateTimelineItem(itinerary, 0, {
      time: "08:30",
      title: "提前抵达双流",
      location: "双流机场",
      transport: "地铁",
      budgetCny: 120,
      action: "先确认返程时间并吃早餐。",
      checkInTip: "拍一张机场出发照。",
    });

    expect(updated.timeline[0]).toMatchObject({
      time: "08:30",
      title: "提前抵达双流",
      budgetCny: 120,
    });
    expect(updated.budgetBreakdown[0]).toEqual({
      label: "时间线预算",
      amountCny: 900,
    });
  });

  it("adds and deletes timeline items without mutating the original itinerary", () => {
    const itinerary = generateMockItinerary("下周末去成都双流一日游，预算2000，两个人");
    const added = addTimelineItem(itinerary, {
      time: "21:00",
      title: "夜间复盘",
      location: "酒店",
      transport: "步行",
      budgetCny: 60,
      action: "整理照片和当天开销。",
      checkInTip: "挑选当天最满意的九宫格。",
    });
    const deleted = deleteTimelineItem(added, 0);

    expect(itinerary.timeline).toHaveLength(6);
    expect(added.timeline).toHaveLength(7);
    expect(deleted.timeline).toHaveLength(6);
    expect(deleted.timeline[0].title).toBe("棠湖公园慢逛");
  });
});

describe("history and export", () => {
  it("upserts saved itineraries with the newest record first", () => {
    const itinerary = generateMockItinerary("下周末去成都双流一日游，预算2000，两个人");
    const first = createSavedItinerary(itinerary, "mock", "2026-06-14T10:00:00.000Z");
    const second = createSavedItinerary(
      { ...itinerary, summary: { ...itinerary.summary, title: "更新后的攻略" } },
      "ai",
      "2026-06-14T11:00:00.000Z",
    );

    const history = upsertSavedItinerary(upsertSavedItinerary([], first), second);
    const replaced = upsertSavedItinerary(history, { ...first, title: "替换旧攻略" });

    expect(history.map((item) => item.title)).toEqual(["更新后的攻略", "成都双流1日轻松打卡攻略"]);
    expect(replaced).toHaveLength(2);
    expect(replaced[0].title).toBe("替换旧攻略");
  });

  it("removes saved itineraries and exports markdown", () => {
    const itinerary = generateMockItinerary("下周末去成都双流一日游，预算2000，两个人");
    const saved = createSavedItinerary(itinerary, "mock", "2026-06-14T10:00:00.000Z");
    const markdown = exportItineraryMarkdown(itinerary);

    expect(removeSavedItinerary([saved], saved.id)).toEqual([]);
    expect(markdown).toContain("# 成都双流1日轻松打卡攻略");
    expect(markdown).toContain("## 09:00 抵达双流，开始轻松节奏");
    expect(markdown).toContain("- 预算：¥80");
  });
});
