import type { TimelineItem, TravelItinerary } from "./travel-planner";

export type ItinerarySource = "ai" | "mock";

export type SavedItinerary = {
  id: string;
  title: string;
  destination: string;
  createdAt: string;
  source: ItinerarySource;
  itinerary: TravelItinerary;
};

export const HISTORY_STORAGE_KEY = "one-click-travel-planner:history";

export function updateTimelineItem(itinerary: TravelItinerary, index: number, item: TimelineItem): TravelItinerary {
  if (!itinerary.timeline[index]) {
    return itinerary;
  }

  const timeline = itinerary.timeline.map((current, currentIndex) => (currentIndex === index ? item : current));
  return withEditableBudget({ ...itinerary, timeline });
}

export function addTimelineItem(itinerary: TravelItinerary, item: TimelineItem): TravelItinerary {
  return withEditableBudget({
    ...itinerary,
    timeline: [...itinerary.timeline, item],
  });
}

export function deleteTimelineItem(itinerary: TravelItinerary, index: number): TravelItinerary {
  if (!itinerary.timeline[index] || itinerary.timeline.length <= 1) {
    return itinerary;
  }

  return withEditableBudget({
    ...itinerary,
    timeline: itinerary.timeline.filter((_, currentIndex) => currentIndex !== index),
  });
}

export function createSavedItinerary(
  itinerary: TravelItinerary,
  source: ItinerarySource,
  createdAt = new Date().toISOString(),
): SavedItinerary {
  return {
    id: `${createdAt}-${itinerary.summary.destination}-${itinerary.summary.title}`,
    title: itinerary.summary.title,
    destination: itinerary.summary.destination,
    createdAt,
    source,
    itinerary,
  };
}

export function upsertSavedItinerary(history: SavedItinerary[], saved: SavedItinerary): SavedItinerary[] {
  return [saved, ...history.filter((item) => item.id !== saved.id)].slice(0, 12);
}

export function removeSavedItinerary(history: SavedItinerary[], id: string): SavedItinerary[] {
  return history.filter((item) => item.id !== id);
}

export function exportItineraryMarkdown(itinerary: TravelItinerary): string {
  const timeline = itinerary.timeline
    .map(
      (item) => [
        `## ${item.time} ${item.title}`,
        ``,
        `- 地点：${item.location}`,
        `- 交通：${item.transport}`,
        `- 预算：¥${item.budgetCny}`,
        `- 行动：${item.action}`,
        `- 打卡提示：${item.checkInTip}`,
      ].join("\n"),
    )
    .join("\n\n");

  const budget = itinerary.budgetBreakdown.map((item) => `- ${item.label}：¥${item.amountCny}`).join("\n");

  return [
    `# ${itinerary.summary.title}`,
    ``,
    `目的地：${itinerary.summary.destination}`,
    `人数：${itinerary.summary.partySize} 人`,
    `预算：¥${itinerary.summary.totalBudgetCny}`,
    `节奏：${itinerary.summary.pace}`,
    ``,
    timeline,
    ``,
    `# 预算分配`,
    ``,
    budget,
  ].join("\n");
}

function withEditableBudget(itinerary: TravelItinerary): TravelItinerary {
  const timelineBudget = itinerary.timeline.reduce((sum, item) => sum + item.budgetCny, 0);
  const remainingBudget = Math.max(itinerary.summary.totalBudgetCny - timelineBudget, 0);

  return {
    ...itinerary,
    budgetBreakdown: [
      { label: "时间线预算", amountCny: timelineBudget },
      { label: "机动预算", amountCny: remainingBudget },
    ],
  };
}
