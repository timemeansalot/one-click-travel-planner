import { createRouteMapModel, type RouteMapModel, type RouteMapPoint, type RouteMapSegment } from "./route-map";
import type { TravelItinerary } from "./travel-planner";

type FetchImpl = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

type EnrichRouteOptions = {
  apiKey?: string;
  fetchImpl?: FetchImpl;
  retryDelayMs?: number;
};

type AmapPoi = {
  name?: string;
  address?: string;
  location?: string;
};

type AmapPlaceResponse = {
  status?: string;
  info?: string;
  pois?: AmapPoi[];
};

type AmapDirectionResponse = {
  status?: string;
  info?: string;
  route?: {
    paths?: Array<{
      distance?: string;
      duration?: string;
      steps?: Array<{
        instruction?: string;
        polyline?: string;
      }>;
    }>;
  };
};

type ResolvedRouteMapPoint = RouteMapPoint & {
  coordinate: NonNullable<RouteMapPoint["coordinate"]>;
};

const AMAP_BASE_URL = "https://restapi.amap.com";
const MIN_PROJECTED_SPAN = 0.01;
const DEFAULT_RETRY_DELAY_MS = 350;

export async function enrichItineraryRouteWithAmap(itinerary: TravelItinerary, options: EnrichRouteOptions = {}): Promise<RouteMapModel> {
  const fallback = createRouteMapModel(itinerary);
  const apiKey = options.apiKey?.trim();
  const fetchImpl = options.fetchImpl ?? fetch;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  if (!apiKey) {
    return {
      ...fallback,
      providerNotice: "未配置 AMAP_WEB_SERVICE_KEY，当前使用占位坐标和本地路线示意。",
    };
  }

  const resolvedPoints: RouteMapPoint[] = [];
  for (const point of fallback.points) {
    const poi = await searchPoi(point.name, itinerary.summary.destination, apiKey, fetchImpl, retryDelayMs);
    resolvedPoints.push(
      poi
        ? {
            ...point,
            coordinate: poi.coordinate,
            poiName: poi.name,
            address: poi.address,
          }
        : point,
    );
  }

  const optimizedPoints = optimizePointOrder(resolvedPoints);
  const projectedPoints = projectCoordinates(optimizedPoints);
  const segments = await createRouteSegments(projectedPoints, apiKey, fetchImpl);

  return {
    source: "amap",
    providerNotice: "已通过高德 Web 服务 API 搜索 POI，并按真实坐标优化站点顺序，计算相邻站点路线距离与预计耗时。",
    points: projectedPoints,
    segments,
    totalDistanceMeters: segments.reduce((sum, segment) => sum + segment.distanceMeters, 0),
    totalDurationSeconds: segments.reduce((sum, segment) => sum + segment.durationSeconds, 0),
    path: createPathFromPoints(projectedPoints),
  };
}

function optimizePointOrder(points: RouteMapPoint[]): RouteMapPoint[] {
  if (points.length <= 2 || points.some((point) => !point.coordinate)) {
    return points.map((point, index) => ({ ...point, order: index + 1 }));
  }

  const [startPoint, ...restPoints] = points as ResolvedRouteMapPoint[];
  const orderedPoints: ResolvedRouteMapPoint[] = [startPoint];
  const remainingPoints = [...restPoints];

  while (remainingPoints.length > 0) {
    const currentPoint = orderedPoints[orderedPoints.length - 1];
    let nearestIndex = 0;
    let nearestDistance = distanceBetweenCoordinates(currentPoint, remainingPoints[0]);

    for (let index = 1; index < remainingPoints.length; index += 1) {
      const distance = distanceBetweenCoordinates(currentPoint, remainingPoints[index]);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    }

    const [nextPoint] = remainingPoints.splice(nearestIndex, 1);
    orderedPoints.push(nextPoint);
  }

  return orderedPoints.map((point, index) => ({ ...point, order: index + 1 }));
}

function distanceBetweenCoordinates(origin: ResolvedRouteMapPoint, destination: ResolvedRouteMapPoint): number {
  const lngDistance = origin.coordinate.lng - destination.coordinate.lng;
  const latDistance = origin.coordinate.lat - destination.coordinate.lat;
  return lngDistance * lngDistance + latDistance * latDistance;
}

async function searchPoi(keyword: string, city: string, apiKey: string, fetchImpl: FetchImpl, retryDelayMs: number) {
  const url = new URL("/v3/place/text", AMAP_BASE_URL);
  const normalizedKeyword = normalizeSearchKeyword(keyword, city);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("keywords", normalizedKeyword);
  url.searchParams.set("city", inferAmapCity(city));
  url.searchParams.set("citylimit", "true");
  url.searchParams.set("offset", "1");
  url.searchParams.set("page", "1");
  url.searchParams.set("output", "json");

  const payload = (await fetchAmapJsonWithRetry(url, fetchImpl, retryDelayMs)) as AmapPlaceResponse;
  if (payload.status !== "1") {
    throw new Error(`高德 POI 搜索失败：${payload.info || "未知错误"}`);
  }

  const firstPoi = payload.pois?.find((poi) => typeof poi.location === "string" && poi.location.includes(","));

  if (!firstPoi?.location) {
    return null;
  }

  return {
    name: firstPoi.name || keyword,
    address: firstPoi.address || "",
    coordinate: parseLngLat(firstPoi.location),
  };
}

function normalizeSearchKeyword(keyword: string, destination: string): string {
  const cleanKeyword = keyword.replace(/周边$/, "").trim();

  if (/城区$/.test(cleanKeyword)) {
    return destination.includes("区") ? destination : `${destination}区`;
  }

  if (cleanKeyword.includes("机场商圈")) {
    return "双流机场";
  }

  if (cleanKeyword.includes(destination)) {
    return cleanKeyword;
  }

  return `${destination} ${cleanKeyword}`;
}

function inferAmapCity(destination: string): string {
  if (destination.includes("成都")) {
    return "成都市";
  }

  return destination;
}

async function fetchAmapJsonWithRetry(url: URL, fetchImpl: FetchImpl, retryDelayMs: number): Promise<unknown> {
  let lastPayload: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payload = await fetchJson(url, fetchImpl);
    lastPayload = payload;

    if (!isAmapQpsLimit(payload)) {
      return payload;
    }

    await wait(retryDelayMs * (attempt + 1));
  }

  return lastPayload;
}

function isAmapQpsLimit(payload: unknown) {
  return isRecord(payload) && payload.status === "0" && typeof payload.info === "string" && payload.info.includes("QPS");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function wait(ms: number) {
  if (ms <= 0) {
    return;
  }

  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function createRouteSegments(points: RouteMapPoint[], apiKey: string, fetchImpl: FetchImpl): Promise<RouteMapSegment[]> {
  const segments: RouteMapSegment[] = [];

  for (let index = 0; index < points.length - 1; index += 1) {
    const origin = points[index];
    const destination = points[index + 1];
    if (!hasCoordinate(origin) || !hasCoordinate(destination)) {
      continue;
    }

    segments.push(await getDirectionSegment(origin, destination, apiKey, fetchImpl));
  }

  return segments;
}

function hasCoordinate(point: RouteMapPoint): point is ResolvedRouteMapPoint {
  return Boolean(point.coordinate);
}

async function getDirectionSegment(origin: ResolvedRouteMapPoint, destination: ResolvedRouteMapPoint, apiKey: string, fetchImpl: FetchImpl): Promise<RouteMapSegment> {
  const url = new URL("/v3/direction/driving", AMAP_BASE_URL);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("origin", formatLngLat(origin.coordinate));
  url.searchParams.set("destination", formatLngLat(destination.coordinate));
  url.searchParams.set("output", "json");

  const payload = (await fetchJson(url, fetchImpl)) as AmapDirectionResponse;
  const path = payload.route?.paths?.[0];
  const steps = path?.steps ?? [];

  if (payload.status !== "1" || !path) {
    throw new Error(`高德路线规划失败：${payload.info || "未知错误"}`);
  }

  return {
    fromOrder: origin.order,
    toOrder: destination.order,
    mode: "driving",
    distanceMeters: Number(path.distance) || 0,
    durationSeconds: Number(path.duration) || 0,
    instruction: steps[0]?.instruction || `${origin.name} 到 ${destination.name}`,
    polyline: steps.flatMap((step) => parsePolyline(step.polyline)),
  };
}

async function fetchJson(url: URL, fetchImpl: FetchImpl): Promise<unknown> {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`高德服务 HTTP ${response.status}`);
  }

  return response.json();
}

function parseLngLat(value: string) {
  const [lng = 0, lat = 0] = value.split(",").map(Number);
  return { lng, lat };
}

function formatLngLat(coordinate: NonNullable<RouteMapPoint["coordinate"]>): string {
  return `${coordinate.lng},${coordinate.lat}`;
}

function parsePolyline(polyline?: string) {
  if (!polyline) {
    return [];
  }

  return polyline
    .split(";")
    .map(parseLngLat)
    .filter((coordinate) => Number.isFinite(coordinate.lng) && Number.isFinite(coordinate.lat));
}

function projectCoordinates(points: RouteMapPoint[]): RouteMapPoint[] {
  const coordinates = points.map((point) => point.coordinate).filter((coordinate) => coordinate !== undefined);
  if (coordinates.length < 2) {
    return points;
  }

  const minLng = Math.min(...coordinates.map((coordinate) => coordinate.lng));
  const maxLng = Math.max(...coordinates.map((coordinate) => coordinate.lng));
  const minLat = Math.min(...coordinates.map((coordinate) => coordinate.lat));
  const maxLat = Math.max(...coordinates.map((coordinate) => coordinate.lat));
  const lngSpan = Math.max(maxLng - minLng, MIN_PROJECTED_SPAN);
  const latSpan = Math.max(maxLat - minLat, MIN_PROJECTED_SPAN);

  return points.map((point) => {
    if (!point.coordinate) {
      return point;
    }

    return {
      ...point,
      x: 8 + ((point.coordinate.lng - minLng) / lngSpan) * 84,
      y: 88 - ((point.coordinate.lat - minLat) / latSpan) * 78,
    };
  });
}

function createPathFromPoints(points: RouteMapPoint[]): string {
  if (points.length === 0) {
    return "";
  }

  const [firstPoint, ...restPoints] = points;
  return restPoints.reduce((path, point) => `${path} L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`, `M ${firstPoint.x.toFixed(2)} ${firstPoint.y.toFixed(2)}`);
}
