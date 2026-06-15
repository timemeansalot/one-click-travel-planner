import { describe, expect, it } from "vitest";
import { enrichItineraryRouteWithAmap } from "./amap-route";
import { generateMockItinerary } from "./travel-planner";

describe("enrichItineraryRouteWithAmap", () => {
  it("resolves route stops with AMap POIs and driving segments", async () => {
    const requestedUrls: string[] = [];
    const fetchImpl = async (url: string | URL | Request) => {
      const requestUrl = String(url);
      requestedUrls.push(requestUrl);

      if (requestUrl.includes("/v3/place/text")) {
        const keyword = new URL(requestUrl).searchParams.get("keywords");
        const locations: Record<string, string> = {
          "成都双流区": "103.92377,30.57447",
          "成都双流 棠湖公园": "103.92212,30.57031",
          "成都双流 双流老妈兔头": "103.92951,30.57286",
          "成都双流 空港花田": "103.96810,30.53140",
          "双流机场": "103.95570,30.57980",
        };

        return Response.json({
          status: "1",
          pois: [
            {
              name: keyword,
              address: `${keyword}测试地址`,
              location: locations[keyword ?? ""] ?? "103.90000,30.50000",
            },
          ],
        });
      }

      return Response.json({
        status: "1",
        route: {
          paths: [
            {
              distance: "2400",
              duration: "780",
              steps: [
                {
                  instruction: "沿测试道路行驶",
                  polyline: "103.92377,30.57447;103.92212,30.57031",
                },
              ],
            },
          ],
        },
      });
    };

    const model = await enrichItineraryRouteWithAmap(generateMockItinerary("下周末去成都双流一日游，预算2000，两个人"), {
      apiKey: "test-key",
      fetchImpl,
    });

    expect(model.source).toBe("amap");
    expect(model.points[0]).toMatchObject({
      name: "双流城区",
      poiName: "成都双流区",
      address: "成都双流区测试地址",
      coordinate: { lng: 103.92377, lat: 30.57447 },
    });
    expect(model.points.every((point) => point.x >= 8 && point.x <= 92 && point.y >= 10 && point.y <= 88)).toBe(true);
    expect(model.segments).toHaveLength(4);
    expect(model.totalDistanceMeters).toBe(9600);
    expect(model.totalDurationSeconds).toBe(3120);
    expect(requestedUrls.some((url) => url.includes("/v3/place/text"))).toBe(true);
    expect(requestedUrls.some((url) => url.includes("/v3/direction/driving"))).toBe(true);
  });

  it("returns a placeholder model with a configuration notice when the AMap key is missing", async () => {
    const model = await enrichItineraryRouteWithAmap(generateMockItinerary("下周末去成都双流一日游，预算2000，两个人"), {
      apiKey: "",
      fetchImpl: async () => {
        throw new Error("should not call AMap without a key");
      },
    });

    expect(model.source).toBe("placeholder");
    expect(model.providerNotice).toContain("AMAP_WEB_SERVICE_KEY");
    expect(model.points[0].coordinate).toBeUndefined();
  });

  it("throws the AMap error message when the configured key cannot call Web Service APIs", async () => {
    await expect(
      enrichItineraryRouteWithAmap(generateMockItinerary("下周末去成都双流一日游，预算2000，两个人"), {
        apiKey: "wrong-platform-key",
        fetchImpl: async () =>
          Response.json({
            status: "0",
            info: "USERKEY_PLAT_NOMATCH",
            infocode: "10009",
            pois: [],
          }),
      }),
    ).rejects.toThrow("USERKEY_PLAT_NOMATCH");
  });

  it("retries transient AMap QPS limit errors before resolving POIs", async () => {
    let poiAttempts = 0;
    const fetchImpl = async (url: string | URL | Request) => {
      const requestUrl = String(url);
      if (requestUrl.includes("/v3/place/text")) {
        poiAttempts += 1;
        if (poiAttempts === 1) {
          return Response.json({
            status: "0",
            info: "CUQPS_HAS_EXCEEDED_THE_LIMIT",
            infocode: "10021",
            pois: [],
          });
        }

        const keyword = new URL(requestUrl).searchParams.get("keywords");
        return Response.json({
          status: "1",
          pois: [
            {
              name: keyword,
              address: `${keyword}测试地址`,
              location: keyword === "成都双流区" ? "103.92377,30.57447" : "103.92212,30.57031",
            },
          ],
        });
      }

      return Response.json({
        status: "1",
        route: {
          paths: [
            {
              distance: "800",
              duration: "300",
              steps: [{ instruction: "沿测试路行驶", polyline: "103.92377,30.57447;103.92212,30.57031" }],
            },
          ],
        },
      });
    };

    const itinerary = {
      ...generateMockItinerary("下周末去成都双流一日游，预算2000，两个人"),
      routeStops: [
        { name: "双流城区", area: "起点", reason: "起点" },
        { name: "棠湖公园", area: "景点", reason: "游览" },
      ],
    };

    const model = await enrichItineraryRouteWithAmap(itinerary, {
      apiKey: "test-key",
      fetchImpl,
      retryDelayMs: 0,
    });

    expect(poiAttempts).toBe(3);
    expect(model.source).toBe("amap");
    expect(model.points.every((point) => point.coordinate)).toBe(true);
    expect(model.segments).toHaveLength(1);
  });

  it("reorders resolved stops by nearby coordinates while preserving the first stop as the start", async () => {
    const itinerary = {
      ...generateMockItinerary("下周末去测试一日游，预算2000，两个人"),
      summary: {
        ...generateMockItinerary("下周末去测试一日游，预算2000，两个人").summary,
        destination: "测试",
      },
      routeStops: [
        { name: "起点", area: "起点", reason: "起点" },
        { name: "远点", area: "远处", reason: "原始顺序靠前但距离远" },
        { name: "近点", area: "近处", reason: "应该先去" },
      ],
    };
    const fetchImpl = async (url: string | URL | Request) => {
      const requestUrl = String(url);
      if (requestUrl.includes("/v3/place/text")) {
        const keyword = new URL(requestUrl).searchParams.get("keywords");
        const locations: Record<string, string> = {
          "测试 起点": "100,30",
          "测试 远点": "110,30",
          "测试 近点": "101,30",
        };

        return Response.json({
          status: "1",
          pois: [
            {
              name: keyword,
              address: `${keyword}测试地址`,
              location: locations[keyword ?? ""],
            },
          ],
        });
      }

      return Response.json({
        status: "1",
        route: {
          paths: [
            {
              distance: "1000",
              duration: "600",
              steps: [{ instruction: "沿优化路线行驶", polyline: "100,30;101,30" }],
            },
          ],
        },
      });
    };

    const model = await enrichItineraryRouteWithAmap(itinerary, {
      apiKey: "test-key",
      fetchImpl,
      retryDelayMs: 0,
    });

    expect(model.points.map((point) => point.name)).toEqual(["起点", "近点", "远点"]);
    expect(model.points.map((point) => point.order)).toEqual([1, 2, 3]);
    expect(model.segments.map((segment) => [segment.fromOrder, segment.toOrder])).toEqual([
      [1, 2],
      [2, 3],
    ]);
  });
});
