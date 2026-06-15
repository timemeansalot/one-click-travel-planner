import { enrichItineraryRouteWithAmap } from "@/lib/amap-route";
import { travelItinerarySchema } from "@/lib/llm-itinerary";

export const runtime = "nodejs";

type EnrichRouteBody = {
  itinerary?: unknown;
};

export async function POST(request: Request) {
  let body: EnrichRouteBody;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求体必须是 JSON。" }, { status: 400 });
  }

  const parsedItinerary = travelItinerarySchema.safeParse(body.itinerary);
  if (!parsedItinerary.success) {
    return Response.json({ error: "itinerary 结构不完整，无法计算路线。" }, { status: 400 });
  }

  try {
    const routeMap = await enrichItineraryRouteWithAmap(parsedItinerary.data, {
      apiKey: process.env.AMAP_WEB_SERVICE_KEY,
      fetchImpl: (url, init) =>
        fetch(url, {
          ...init,
          signal: AbortSignal.timeout(20_000),
        }),
    });

    return Response.json({ routeMap });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "高德路线增强失败。",
      },
      { status: 502 },
    );
  }
}
