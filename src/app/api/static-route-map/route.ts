import { createAmapStaticMapUrl, parseStaticRouteMapSearchParams } from "@/lib/amap-static-map";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const apiKey = process.env.AMAP_WEB_SERVICE_KEY?.trim();
  if (!apiKey) {
    return Response.json({ error: "未配置 AMAP_WEB_SERVICE_KEY，无法生成高德静态地图。" }, { status: 503 });
  }

  const parsedRequest = parseStaticRouteMapSearchParams(new URL(request.url).searchParams);
  if (!parsedRequest) {
    return Response.json({ error: "静态地图缺少有效坐标。" }, { status: 400 });
  }

  try {
    const upstreamUrl = createAmapStaticMapUrl(parsedRequest, apiKey);
    const response = await fetch(upstreamUrl, {
      signal: AbortSignal.timeout(15_000),
    });
    const contentType = response.headers.get("content-type") ?? "image/png";
    const body = await response.arrayBuffer();

    if (!response.ok || !contentType.startsWith("image/")) {
      return Response.json({ error: "高德静态地图生成失败。" }, { status: 502 });
    }

    return new Response(body, {
      headers: {
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
        "Content-Type": contentType,
      },
    });
  } catch {
    return Response.json({ error: "高德静态地图请求超时或失败。" }, { status: 502 });
  }
}
