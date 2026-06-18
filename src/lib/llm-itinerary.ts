import { z } from "zod";
import { parseTravelRequest, type TravelItinerary } from "./travel-planner";

type FetchImpl = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

type GenerateItineraryOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: FetchImpl;
  maxAttempts?: number;
  retryDelayMs?: number;
  onAttempt?: (attempt: number) => void;
};

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 1_000;

const timelineItemSchema = z.object({
  time: z.string().min(1),
  title: z.string().min(1),
  location: z.string().min(1),
  transport: z.string().min(1),
  budgetCny: z.number().nonnegative(),
  action: z.string().min(1),
  checkInTip: z.string().min(1),
});

const routeStopSchema = z.object({
  name: z.string().min(1),
  area: z.string().min(1),
  reason: z.string().min(1),
});

const budgetItemSchema = z.object({
  label: z.string().min(1),
  amountCny: z.number().nonnegative(),
});

const travelRequestSchema = z.object({
  rawRequest: z.string().min(1),
  destination: z.string().min(1),
  durationDays: z.number().int().positive(),
  budgetCny: z.number().nonnegative(),
  partySize: z.number().int().positive(),
  timing: z.string().min(1),
  interests: z.array(z.string()),
});

export const travelItinerarySchema = z
  .object({
    summary: z.object({
      destination: z.string().min(1),
      title: z.string().min(1),
      durationDays: z.number().int().positive(),
      partySize: z.number().int().positive(),
      totalBudgetCny: z.number().nonnegative(),
      pace: z.string().min(1),
    }),
    extracted: travelRequestSchema,
    timeline: z.array(timelineItemSchema).min(1),
    routeStops: z.array(routeStopSchema).min(1),
    budgetBreakdown: z.array(budgetItemSchema).min(1),
    nextPhaseHints: z.array(z.string()).default([]),
    warnings: z.array(z.string()).default([]),
  })
  .superRefine((itinerary, context) => {
    const budgetTotal = itinerary.budgetBreakdown.reduce((sum, item) => sum + item.amountCny, 0);
    if (budgetTotal > itinerary.summary.totalBudgetCny) {
      context.addIssue({
        code: "custom",
        message: `budget breakdown ${budgetTotal} exceeds total budget ${itinerary.summary.totalBudgetCny}`,
        path: ["budgetBreakdown"],
      });
    }
  });

export function parseModelItineraryResponse(content: string, rawRequest = ""): TravelItinerary {
  const parsedJson = JSON.parse(extractJsonObject(content));
  return travelItinerarySchema.parse(normalizeModelItinerary(parsedJson, rawRequest));
}

export async function generateItineraryWithModel(
  request: string,
  options: GenerateItineraryOptions = {},
): Promise<TravelItinerary> {
  const baseUrl = options.baseUrl?.replace(/\/$/, "");
  const model = options.model;
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS));
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);

  if (!baseUrl) {
    throw new Error("OPENAI_BASE_URL is required for AI itinerary generation.");
  }

  if (!model) {
    throw new Error("OPENAI_MODEL is required for AI itinerary generation.");
  }

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    options.onAttempt?.(attempt);

    try {
      return await requestItineraryOnce(request, {
        apiKey: options.apiKey,
        baseUrl,
        model,
        fetchImpl,
      });
    } catch (error) {
      lastError = error;

      if (attempt >= maxAttempts || !isRetryableModelError(error)) {
        throw error;
      }

      await wait(retryDelayMs * attempt);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Model request failed.");
}

async function requestItineraryOnce(
  request: string,
  options: Required<Pick<GenerateItineraryOptions, "baseUrl" | "model" | "fetchImpl">> & Pick<GenerateItineraryOptions, "apiKey">,
): Promise<TravelItinerary> {
  const response = await options.fetchImpl(`${options.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${options.apiKey || "dummy"}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: options.model,
      temperature: 0.3,
      max_tokens: 4096,
      messages: [
        {
          role: "system",
          content: buildSystemPrompt(),
        },
        {
          role: "user",
          content: request,
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new ModelRequestError(response.status);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Model response did not include message content.");
  }

  return parseModelItineraryResponse(content, request);
}

class ModelRequestError extends Error {
  constructor(readonly status: number) {
    super(`Model request failed with HTTP ${status}.`);
  }
}

function isRetryableModelError(error: unknown): boolean {
  if (error instanceof ModelRequestError) {
    return error.status === 429 || error.status >= 500;
  }

  return true;
}

function wait(ms: number) {
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeModelItinerary(value: unknown, rawRequest: string): unknown {
  if (!isRecord(value)) {
    return value;
  }

  const parsedRequest = parseTravelRequest(rawRequest);
  const extracted = isRecord(value.extracted) ? value.extracted : {};
  const destination = stringValue(extracted.destination) || parsedRequest.destination;
  const durationDays = numberFromValue(extracted.durationDays ?? extracted.days ?? extracted.duration) ?? parsedRequest.durationDays;
  const budgetCny = numberFromValue(extracted.budgetCny ?? extracted.budget) ?? parsedRequest.budgetCny;
  const partySize = numberFromValue(extracted.partySize ?? extracted.people ?? extracted.travelers) ?? parsedRequest.partySize;
  const timing = stringValue(extracted.timing ?? extracted.travelTime) || parsedRequest.timing;
  const interests = arrayOfStrings(extracted.interests ?? extracted.preferences) ?? parsedRequest.interests;
  const summary = isRecord(value.summary) ? value.summary : {};
  const routeStops = normalizeRouteStops(value.routeStops);

  return {
    ...value,
    summary: {
      destination: stringValue(summary.destination) || destination,
      title: stringValue(summary.title) || stringValue(value.summary) || `${destination}${durationDays}日旅行攻略`,
      durationDays: numberValue(summary.durationDays) ?? durationDays,
      partySize: numberValue(summary.partySize) ?? partySize,
      totalBudgetCny: numberValue(summary.totalBudgetCny) ?? budgetCny,
      pace: stringValue(summary.pace) || "按时间推进，控制预算和体力消耗。",
    },
    extracted: {
      rawRequest: stringValue(extracted.rawRequest) || rawRequest || parsedRequest.rawRequest,
      destination,
      durationDays,
      budgetCny,
      partySize,
      timing,
      interests,
    },
    timeline: Array.isArray(value.timeline)
      ? value.timeline.map((item) => {
          if (!isRecord(item)) {
            return item;
          }

          const action = stringValue(item.action ?? item.activity) || "按计划游览当前地点，注意控制节奏和体力。";
          const location = stringValue(item.location) || inferLocationFromText(action, routeStops, destination);

          return {
            time: item.time,
            title: item.title ?? item.location ?? item.activity,
            location,
            transport: item.transport ?? "待定",
            budgetCny: numberFromValue(item.budgetCny ?? item.budget) ?? 0,
            action,
            checkInTip: item.checkInTip ?? item.tips ?? "到达后拍摄地点门头、路线节点和同行合照，出行前核对营业时间。",
          };
        })
      : value.timeline,
    routeStops,
    budgetBreakdown: normalizeBudgetBreakdown(value.budgetBreakdown),
  };
}

function normalizeRouteStops(value: unknown): unknown {
  return Array.isArray(value)
    ? value.map((stop) => {
        if (!isRecord(stop)) {
          return stop;
        }

        return {
          name: stop.name,
          area: stop.area ?? stop.type ?? "路线节点",
          reason: stop.reason ?? stop.description ?? "模型未提供说明，建议出行前核对具体信息。",
        };
      })
    : value;
}

function normalizeBudgetBreakdown(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (!isRecord(item)) {
        return item;
      }

      return {
        label: item.label ?? item.item,
        amountCny: numberFromValue(item.amountCny ?? item.amount),
      };
    });
  }

  if (!isRecord(value)) {
    return value;
  }

  const labelMap: Record<string, string> = {
    transportation: "交通",
    entranceFees: "门票",
    food: "餐饮",
    accommodation: "住宿",
    miscellaneous: "机动",
  };

  return Object.entries(labelMap)
    .map(([key, label]) => ({
      label,
      amountCny: numberFromValue(value[key]) ?? 0,
    }))
    .filter((item) => item.amountCny >= 0);
}

function inferLocationFromText(text: string, routeStops: unknown, fallback: string): string {
  if (Array.isArray(routeStops)) {
    const matched = routeStops.find((stop) => isRecord(stop) && typeof stop.name === "string" && text.includes(stop.name));
    if (isRecord(matched) && typeof matched.name === "string") {
      return matched.name;
    }
  }

  return fallback;
}

function buildSystemPrompt(): string {
  return [
    "你是一个旅游规划产品专家和结构化行程生成助手。",
    "根据用户的一句自然语言旅行需求，提取目的地、出行时间、天数、人数、预算和偏好。",
    "生成适合陌生城市执行的旅行攻略，每个时间点必须包含地点、交通、预算、行动建议和打卡提示。",
    "路线要顺畅，预算总和不能超过用户预算，不要把一天塞得过满。",
    "只返回 JSON，不要返回 Markdown、解释、代码块或额外文本。",
    "JSON 字段必须包含 summary、extracted、timeline、routeStops、budgetBreakdown、warnings、nextPhaseHints。",
    "timeline 至少 4 项，routeStops 至少 3 项，budgetBreakdown 至少 3 项。",
  ].join("\n");
}

function extractJsonObject(content: string): string {
  const fencedMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch?.[1] ?? content;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model response did not contain a JSON object.");
  }

  return candidate.slice(start, end + 1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function numberFromValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const match = value.match(/\d+/);
  return match ? Number(match[0]) : undefined;
}

function arrayOfStrings(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : undefined;
}
