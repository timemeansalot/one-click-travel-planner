import { z } from "zod";
import { parseTravelRequest, type TravelItinerary } from "./travel-planner";

type FetchImpl = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

type GenerateItineraryOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: FetchImpl;
};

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

  if (!baseUrl) {
    throw new Error("OPENAI_BASE_URL is required for AI itinerary generation.");
  }

  if (!model) {
    throw new Error("OPENAI_MODEL is required for AI itinerary generation.");
  }

  const response = await fetchImpl(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${options.apiKey || "dummy"}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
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
    throw new Error(`Model request failed with HTTP ${response.status}.`);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Model response did not include message content.");
  }

  return parseModelItineraryResponse(content, request);
}

function normalizeModelItinerary(value: unknown, rawRequest: string): unknown {
  if (!isRecord(value)) {
    return value;
  }

  const parsedRequest = parseTravelRequest(rawRequest);
  const extracted = isRecord(value.extracted) ? value.extracted : {};
  const destination = stringValue(extracted.destination) || parsedRequest.destination;
  const durationDays = numberValue(extracted.durationDays ?? extracted.days) ?? parsedRequest.durationDays;
  const budgetCny = numberValue(extracted.budgetCny ?? extracted.budget) ?? parsedRequest.budgetCny;
  const partySize = numberValue(extracted.partySize ?? extracted.people) ?? parsedRequest.partySize;
  const timing = stringValue(extracted.timing ?? extracted.travelTime) || parsedRequest.timing;
  const interests = arrayOfStrings(extracted.interests ?? extracted.preferences) ?? parsedRequest.interests;
  const summary = isRecord(value.summary) ? value.summary : {};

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

          return {
            time: item.time,
            title: item.title ?? item.location,
            location: item.location,
            transport: item.transport,
            budgetCny: item.budgetCny ?? item.budget,
            action: item.action,
            checkInTip: item.checkInTip ?? item.tips,
          };
        })
      : value.timeline,
    routeStops: Array.isArray(value.routeStops)
      ? value.routeStops.map((stop) => {
          if (!isRecord(stop)) {
            return stop;
          }

          return {
            name: stop.name,
            area: stop.area ?? stop.type ?? "路线节点",
            reason: stop.reason ?? stop.description ?? "模型未提供说明，建议出行前核对具体信息。",
          };
        })
      : value.routeStops,
    budgetBreakdown: Array.isArray(value.budgetBreakdown)
      ? value.budgetBreakdown.map((item) => {
          if (!isRecord(item)) {
            return item;
          }

          return {
            label: item.label ?? item.item,
            amountCny: item.amountCny ?? item.amount,
          };
        })
      : value.budgetBreakdown,
  };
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

function arrayOfStrings(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : undefined;
}
