import { generateItineraryWithModel } from "@/lib/llm-itinerary";
import { generateMockItinerary } from "@/lib/travel-planner";

export const runtime = "nodejs";

type GenerateRequestBody = {
  request?: unknown;
};

export async function POST(request: Request) {
  let body: GenerateRequestBody;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求体必须是 JSON。" }, { status: 400 });
  }

  if (typeof body.request !== "string" || !body.request.trim()) {
    return Response.json({ error: "请先输入旅行需求。" }, { status: 400 });
  }

  const userRequest = body.request.trim();
  let attempts = 0;

  try {
    if (!process.env.OPENAI_BASE_URL || !process.env.OPENAI_MODEL) {
      throw new Error("模型配置缺失，已使用演示数据。");
    }

    const itinerary = await generateItineraryWithModel(userRequest, {
      apiKey: process.env.OPENAI_API_KEY || "dummy",
      baseUrl: process.env.OPENAI_BASE_URL,
      model: process.env.OPENAI_MODEL,
      maxAttempts: 3,
      retryDelayMs: 1_000,
      onAttempt: (attempt) => {
        attempts = attempt;
      },
      fetchImpl: (url, init) =>
        fetch(url, {
          ...init,
          signal: AbortSignal.timeout(120_000),
        }),
    });

    return Response.json({
      itinerary,
      source: "ai",
      attempts,
      warning: itinerary.warnings?.[0] ?? "AI 生成内容可能不包含实时营业时间，出行前请核对。",
    });
  } catch (error) {
    const fallback = generateMockItinerary(userRequest);
    return Response.json({
      itinerary: fallback,
      source: "mock",
      attempts,
      warning: `真实模型不可用，已回退到演示数据：${formatGenerationError(error)}`,
    });
  }
}

function formatGenerationError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "未知错误。";
  }

  if (error.name === "ZodError") {
    return "模型返回结构不完整。";
  }

  return error.message;
}
