import type { RouteStop, TimelineItem, TravelItinerary } from "./travel-planner";

export type RouteMapTimelineItem = Pick<TimelineItem, "time" | "title" | "location" | "transport" | "budgetCny">;

export type RouteMapPoint = {
  order: number;
  name: string;
  area: string;
  reason: string;
  x: number;
  y: number;
  coordinate?: {
    lng: number;
    lat: number;
  };
  poiName?: string;
  address?: string;
  timelineItems: RouteMapTimelineItem[];
};

export type RouteMapSegment = {
  fromOrder: number;
  toOrder: number;
  mode: "driving" | "walking";
  distanceMeters: number;
  durationSeconds: number;
  instruction: string;
  polyline: Array<{
    lng: number;
    lat: number;
  }>;
};

export type RouteMapModel = {
  source: "placeholder" | "amap";
  providerNotice: string;
  points: RouteMapPoint[];
  segments: RouteMapSegment[];
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  path: string;
};

export type RouteMapStatus = "loading" | "ready" | "error";

const POINT_POSITIONS = [
  { x: 12, y: 74 },
  { x: 32, y: 58 },
  { x: 52, y: 45 },
  { x: 72, y: 36 },
  { x: 88, y: 18 },
  { x: 82, y: 72 },
  { x: 58, y: 82 },
  { x: 24, y: 28 },
];

export function createRouteMapModel(itinerary: TravelItinerary): RouteMapModel {
  const stops = itinerary.routeStops.length > 0 ? itinerary.routeStops : createStopsFromTimeline(itinerary.timeline);
  const points = stops.map((stop, index) => {
    const position = POINT_POSITIONS[index % POINT_POSITIONS.length];
    return {
      order: index + 1,
      name: stop.name,
      area: stop.area,
      reason: stop.reason,
      x: position.x,
      y: position.y,
      timelineItems: findTimelineItemsForStop(itinerary.timeline, stop),
    };
  });

  return {
    source: "placeholder",
    providerNotice: "当前使用占位坐标。配置 AMAP_WEB_SERVICE_KEY 后可搜索真实 POI 并计算路线距离。",
    points,
    segments: [],
    totalDistanceMeters: 0,
    totalDurationSeconds: 0,
    path: createSvgPath(points),
  };
}

export function getRenderableRouteMap(status: RouteMapStatus, enhancedRouteMap: RouteMapModel | null, fallbackRouteMap: RouteMapModel): RouteMapModel | null {
  if (status === "loading") {
    return null;
  }

  return enhancedRouteMap ?? fallbackRouteMap;
}

function createStopsFromTimeline(timeline: TimelineItem[]): RouteStop[] {
  const seen = new Set<string>();

  return timeline.reduce<RouteStop[]>((stops, item) => {
    const location = item.location.trim();
    if (!location || seen.has(location)) {
      return stops;
    }

    seen.add(location);
    return [
      ...stops,
      {
        name: location,
        area: "时间线地点",
        reason: item.action,
      },
    ];
  }, []);
}

function findTimelineItemsForStop(timeline: TimelineItem[], stop: RouteStop): RouteMapTimelineItem[] {
  return timeline
    .filter((item) => item.location.includes(stop.name) || stop.name.includes(item.location))
    .map((item) => ({
      time: item.time,
      title: item.title,
      location: item.location,
      transport: item.transport,
      budgetCny: item.budgetCny,
    }));
}

function createSvgPath(points: RouteMapPoint[]): string {
  if (points.length === 0) {
    return "";
  }

  const [firstPoint, ...restPoints] = points;
  return restPoints.reduce((path, point, index) => {
    const previous = points[index];
    const firstControlX = Math.round(previous.x + 10);
    const firstControlY = Math.round(previous.y - 18);
    const secondControlX = Math.round(point.x - 9);
    const secondControlY = Math.round(point.y - 6);
    return `${path} C ${firstControlX} ${firstControlY}, ${secondControlX} ${secondControlY}, ${point.x} ${point.y}`;
  }, `M ${firstPoint.x} ${firstPoint.y}`);
}
