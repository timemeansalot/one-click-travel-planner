import { describe, expect, it } from "vitest";
import { createAmapStaticMapUrl, createStaticRouteMapImagePath, parseStaticRouteMapSearchParams } from "./amap-static-map";
import type { RouteMapModel } from "./route-map";

const routeMap: RouteMapModel = {
  source: "amap",
  providerNotice: "ok",
  totalDistanceMeters: 1000,
  totalDurationSeconds: 600,
  path: "",
  points: [
    {
      order: 1,
      name: "A",
      area: "A",
      reason: "A",
      x: 0,
      y: 0,
      coordinate: { lng: 103.92342, lat: 30.574884 },
      timelineItems: [],
    },
    {
      order: 2,
      name: "B",
      area: "B",
      reason: "B",
      x: 0,
      y: 0,
      coordinate: { lng: 103.951229, lat: 30.559807 },
      timelineItems: [],
    },
  ],
  segments: [
    {
      fromOrder: 1,
      toOrder: 2,
      mode: "driving",
      distanceMeters: 1000,
      durationSeconds: 600,
      instruction: "go",
      polyline: [
        { lng: 103.92342, lat: 30.574884 },
        { lng: 103.94, lat: 30.56 },
        { lng: 103.951229, lat: 30.559807 },
      ],
    },
  ],
};

describe("createStaticRouteMapImagePath", () => {
  it("creates a local image route without exposing the AMap key", () => {
    const path = createStaticRouteMapImagePath(routeMap, 720);

    expect(path).toContain("/api/static-route-map?");
    expect(path).toContain("points=");
    expect(path).not.toContain("key=");
  });

  it("returns null when the route has no coordinates", () => {
    expect(createStaticRouteMapImagePath({ ...routeMap, points: routeMap.points.map((point) => ({ ...point, coordinate: undefined })) })).toBeNull();
  });
});

describe("parseStaticRouteMapSearchParams", () => {
  it("parses and clamps a static map request", () => {
    const params = new URLSearchParams("points=1,103.923420,30.574884;2,103.951229,30.559807&path=103.923420,30.574884;103.951229,30.559807&width=2000&height=200");

    expect(parseStaticRouteMapSearchParams(params)).toEqual({
      points: [
        { order: 1, lng: 103.92342, lat: 30.574884 },
        { order: 2, lng: 103.951229, lat: 30.559807 },
      ],
      path: [
        { lng: 103.92342, lat: 30.574884 },
        { lng: 103.951229, lat: 30.559807 },
      ],
      width: 1024,
      height: 320,
    });
  });
});

describe("createAmapStaticMapUrl", () => {
  it("builds an upstream static map request with markers and path", () => {
    const parsed = parseStaticRouteMapSearchParams(
      new URLSearchParams("points=1,103.923420,30.574884;2,103.951229,30.559807&path=103.923420,30.574884;103.951229,30.559807&width=720&height=720"),
    );

    expect(parsed).not.toBeNull();
    const url = createAmapStaticMapUrl(parsed!, "secret-key");

    expect(url.hostname).toBe("restapi.amap.com");
    expect(url.searchParams.get("key")).toBe("secret-key");
    expect(url.searchParams.get("size")).toBe("720*720");
    expect(url.searchParams.get("markers")).toContain("mid,0xff385c,1:103.923420,30.574884");
    expect(url.searchParams.get("paths")).toContain("8,0xff385c,0.95");
  });
});
