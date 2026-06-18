import type { RouteMapModel, RouteMapPoint } from "./route-map";

export type StaticMapCoordinate = {
  lng: number;
  lat: number;
};

export type StaticMapPoint = StaticMapCoordinate & {
  order: number;
};

export type StaticRouteMapRequest = {
  points: StaticMapPoint[];
  path: StaticMapCoordinate[];
  width: number;
  height: number;
};

const DEFAULT_STATIC_MAP_SIZE = 760;
const MAX_STATIC_MARKERS = 10;
const MAX_STATIC_PATH_POINTS = 80;
const MAX_STATIC_MAP_SIZE = 1024;

export function createStaticRouteMapImagePath(routeMap: RouteMapModel, size = DEFAULT_STATIC_MAP_SIZE) {
  const request = createStaticRouteMapRequest(routeMap, size);
  if (!request) {
    return null;
  }

  const params = new URLSearchParams();
  params.set("points", serializeStaticPoints(request.points));
  params.set("path", serializeCoordinates(request.path));
  params.set("width", String(request.width));
  params.set("height", String(request.height));

  return `/api/static-route-map?${params.toString()}`;
}

export function createStaticRouteMapRequest(routeMap: RouteMapModel, size = DEFAULT_STATIC_MAP_SIZE): StaticRouteMapRequest | null {
  const points = routeMap.points
    .filter((point): point is RouteMapPoint & { coordinate: StaticMapCoordinate } => Boolean(point.coordinate))
    .slice(0, MAX_STATIC_MARKERS)
    .map((point) => ({
      order: point.order,
      lng: point.coordinate.lng,
      lat: point.coordinate.lat,
    }));

  if (points.length === 0) {
    return null;
  }

  const segmentPath = routeMap.segments.flatMap((segment) => segment.polyline);
  const pointPath = points.map(({ lng, lat }) => ({ lng, lat }));
  const path = downsampleCoordinates(segmentPath.length > 1 ? segmentPath : pointPath, MAX_STATIC_PATH_POINTS);

  return {
    points,
    path,
    width: clampMapSize(size),
    height: clampMapSize(size),
  };
}

export function parseStaticRouteMapSearchParams(params: URLSearchParams): StaticRouteMapRequest | null {
  const points = parseStaticPoints(params.get("points"));
  if (points.length === 0) {
    return null;
  }

  const width = clampMapSize(Number(params.get("width")) || DEFAULT_STATIC_MAP_SIZE);
  const height = clampMapSize(Number(params.get("height")) || DEFAULT_STATIC_MAP_SIZE);
  const path = parseCoordinates(params.get("path"));

  return {
    points,
    path: path.length > 1 ? downsampleCoordinates(path, MAX_STATIC_PATH_POINTS) : points.map(({ lng, lat }) => ({ lng, lat })),
    width,
    height,
  };
}

export function createAmapStaticMapUrl(request: StaticRouteMapRequest, apiKey: string) {
  const url = new URL("https://restapi.amap.com/v3/staticmap");
  url.searchParams.set("key", apiKey);
  url.searchParams.set("size", `${request.width}*${request.height}`);
  url.searchParams.set("scale", "2");
  url.searchParams.set("traffic", "0");
  url.searchParams.set("markers", createAmapMarkersParam(request.points));

  if (request.path.length > 1) {
    url.searchParams.set("paths", `8,0xff385c,0.95,,:${serializeCoordinates(request.path)}`);
  }

  return url;
}

function createAmapMarkersParam(points: StaticMapPoint[]) {
  return points.map((point) => `mid,0xff385c,${formatMarkerLabel(point.order)}:${formatCoordinate(point)}`).join("|");
}

function parseStaticPoints(value: string | null): StaticMapPoint[] {
  return (value ?? "")
    .split(";")
    .map((item) => {
      const [order, lng, lat] = item.split(",").map(Number);
      return { order, lng, lat };
    })
    .filter((point) => Number.isInteger(point.order) && isValidCoordinate(point))
    .slice(0, MAX_STATIC_MARKERS);
}

function parseCoordinates(value: string | null): StaticMapCoordinate[] {
  return (value ?? "")
    .split(";")
    .map((item) => {
      const [lng, lat] = item.split(",").map(Number);
      return { lng, lat };
    })
    .filter(isValidCoordinate);
}

function serializeStaticPoints(points: StaticMapPoint[]) {
  return points.map((point) => `${point.order},${formatCoordinate(point)}`).join(";");
}

function serializeCoordinates(coordinates: StaticMapCoordinate[]) {
  return coordinates.map(formatCoordinate).join(";");
}

function formatCoordinate(coordinate: StaticMapCoordinate) {
  return `${coordinate.lng.toFixed(6)},${coordinate.lat.toFixed(6)}`;
}

function formatMarkerLabel(order: number) {
  if (order >= 1 && order <= 9) {
    return String(order);
  }

  return "A";
}

function isValidCoordinate(coordinate: StaticMapCoordinate) {
  return Number.isFinite(coordinate.lng) && Number.isFinite(coordinate.lat) && coordinate.lng >= -180 && coordinate.lng <= 180 && coordinate.lat >= -90 && coordinate.lat <= 90;
}

function clampMapSize(size: number) {
  if (!Number.isFinite(size)) {
    return DEFAULT_STATIC_MAP_SIZE;
  }

  return Math.min(MAX_STATIC_MAP_SIZE, Math.max(320, Math.round(size)));
}

function downsampleCoordinates(coordinates: StaticMapCoordinate[], maxPoints: number) {
  if (coordinates.length <= maxPoints) {
    return coordinates;
  }

  const lastIndex = coordinates.length - 1;
  return Array.from({ length: maxPoints }, (_, index) => coordinates[Math.round((index / (maxPoints - 1)) * lastIndex)]);
}
