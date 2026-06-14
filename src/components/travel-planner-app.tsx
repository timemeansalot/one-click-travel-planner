"use client";

import {
  BookOpenText,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Compass,
  Loader2,
  Map,
  MapPinned,
  Route,
  Send,
  Sparkles,
  Users,
  WalletCards,
} from "lucide-react";
import { useMemo, useState } from "react";
import { generateMockItinerary, type TravelItinerary } from "@/lib/travel-planner";

type ViewMode = "timeline" | "route" | "guide";

const exampleRequest = "下周末去成都双流一日游，预算2000，两个人";

export function TravelPlannerApp() {
  const [request, setRequest] = useState(exampleRequest);
  const [itinerary, setItinerary] = useState<TravelItinerary>(() => generateMockItinerary(exampleRequest));
  const [viewMode, setViewMode] = useState<ViewMode>("timeline");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationSource, setGenerationSource] = useState<"mock" | "ai">("mock");
  const [generationNotice, setGenerationNotice] = useState("当前为演示数据。配置 Qwen3/vLLM 后会优先使用真实模型生成。");

  const usedBudget = useMemo(
    () => itinerary.budgetBreakdown.reduce((sum, item) => sum + item.amountCny, 0),
    [itinerary],
  );

  async function handleGenerate() {
    setIsGenerating(true);
    setGenerationNotice("正在请求模型生成结构化攻略。");

    try {
      const response = await fetch("/api/generate-itinerary", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ request }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || `生成接口返回 HTTP ${response.status}`);
      }

      const payload = await response.json();
      setItinerary(payload.itinerary);
      setGenerationSource(payload.source === "ai" ? "ai" : "mock");
      setGenerationNotice(payload.warning ?? (payload.source === "ai" ? "已使用 Qwen3 生成攻略。" : "已使用演示数据。"));
      setViewMode("timeline");
    } catch (error) {
      setItinerary(generateMockItinerary(request));
      setGenerationSource("mock");
      setGenerationNotice(error instanceof Error ? `生成接口不可用，已回退到演示数据：${error.message}` : "生成接口不可用，已回退到演示数据。");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f6f3ee] text-stone-950">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8">
        <header className="grid gap-4 border-b border-stone-300 pb-5 lg:grid-cols-[1fr_420px] lg:items-end">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-emerald-800">
              <Compass className="size-4" />
              <span>一键旅游攻略</span>
            </div>
            <h1 className="max-w-4xl text-4xl font-semibold leading-tight text-stone-950 sm:text-5xl">
              把一句旅行需求变成可执行的一日路线
            </h1>
          </div>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <Metric icon={<MapPinned className="size-4" />} label="目的地" value={itinerary.summary.destination} />
            <Metric icon={<Users className="size-4" />} label="人数" value={`${itinerary.summary.partySize} 人`} />
            <Metric icon={<WalletCards className="size-4" />} label="预算" value={`¥${itinerary.summary.totalBudgetCny}`} />
          </div>
        </header>

        <section className="grid gap-5 lg:grid-cols-[420px_1fr]">
          <aside className="space-y-4">
            <div className="border border-stone-300 bg-white p-4 shadow-sm">
              <label className="mb-2 block text-sm font-medium text-stone-700" htmlFor="travel-request">
                旅行需求
              </label>
              <textarea
                id="travel-request"
                value={request}
                onChange={(event) => setRequest(event.target.value)}
                className="min-h-36 w-full resize-none border border-stone-300 bg-[#fffdf8] p-3 text-base leading-7 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
              />
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 bg-stone-950 px-4 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-500"
              >
                {isGenerating ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                {isGenerating ? "生成中" : "生成攻略"}
              </button>
            </div>

            <div className="border border-stone-300 bg-[#fffdf8] p-4">
              <div className="mb-3 flex items-center justify-between gap-2 font-medium text-stone-900">
                <span className="flex items-center gap-2">
                  <Sparkles className="size-4 text-amber-600" />
                  已解析特征
                </span>
                <span className={`px-2 py-1 text-xs ${generationSource === "ai" ? "bg-emerald-800 text-white" : "bg-stone-200 text-stone-700"}`}>
                  {generationSource === "ai" ? "Qwen3" : "Mock"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <InfoChip label="时间" value={itinerary.extracted.timing} />
                <InfoChip label="天数" value={`${itinerary.extracted.durationDays} 日`} />
                <InfoChip label="区域" value={itinerary.extracted.destination} />
                <InfoChip label="预算" value={`¥${itinerary.extracted.budgetCny}`} />
              </div>
              <p className="mt-3 border-l-2 border-amber-600 pl-3 text-sm leading-6 text-stone-600">{generationNotice}</p>
            </div>

            <div className="border border-stone-300 bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-medium">
                  <WalletCards className="size-4 text-sky-700" />
                  <span>预算分配</span>
                </div>
                <span className="font-mono text-sm text-stone-600">
                  ¥{usedBudget} / ¥{itinerary.summary.totalBudgetCny}
                </span>
              </div>
              <div className="space-y-3">
                {itinerary.budgetBreakdown.map((item) => (
                  <div key={item.label}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{item.label}</span>
                      <span className="font-mono">¥{item.amountCny}</span>
                    </div>
                    <div className="h-2 bg-stone-200">
                      <div
                        className="h-2 bg-emerald-700"
                        style={{ width: `${Math.min((item.amountCny / itinerary.summary.totalBudgetCny) * 100, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>

          <section className="space-y-4">
            <div className="flex flex-col justify-between gap-3 border-b border-stone-300 pb-4 sm:flex-row sm:items-end">
              <div>
                <p className="mb-1 flex items-center gap-2 text-sm font-medium text-emerald-800">
                  <CalendarDays className="size-4" />
                  {itinerary.summary.pace}
                </p>
                <h2 className="text-2xl font-semibold text-stone-950">{itinerary.summary.title}</h2>
              </div>
              <div className="grid grid-cols-3 border border-stone-300 bg-white text-sm">
                <ViewButton active={viewMode === "timeline"} icon={<Clock3 className="size-4" />} label="时间线" onClick={() => setViewMode("timeline")} />
                <ViewButton active={viewMode === "route"} icon={<Route className="size-4" />} label="路线" onClick={() => setViewMode("route")} />
                <ViewButton active={viewMode === "guide"} icon={<BookOpenText className="size-4" />} label="图文" onClick={() => setViewMode("guide")} />
              </div>
            </div>

            {viewMode === "timeline" && <TimelineView itinerary={itinerary} />}
            {viewMode === "route" && <RouteView itinerary={itinerary} />}
            {viewMode === "guide" && <GuideView itinerary={itinerary} />}
          </section>
        </section>
      </div>
    </main>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="border border-stone-300 bg-white p-3">
      <div className="mb-2 flex items-center gap-1.5 text-stone-500">{icon}</div>
      <div className="text-xs text-stone-500">{label}</div>
      <div className="truncate text-sm font-semibold text-stone-950">{value}</div>
    </div>
  );
}

function InfoChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-stone-200 bg-white p-3">
      <div className="text-xs text-stone-500">{label}</div>
      <div className="mt-1 truncate font-medium">{value}</div>
    </div>
  );
}

function ViewButton({ active, icon, label, onClick }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-10 items-center justify-center gap-2 px-3 transition ${
        active ? "bg-emerald-800 text-white" : "bg-white text-stone-700 hover:bg-stone-100"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function TimelineView({ itinerary }: { itinerary: TravelItinerary }) {
  return (
    <div className="space-y-3">
      {itinerary.timeline.map((item, index) => (
        <article key={`${item.time}-${item.location}`} className="grid gap-3 border border-stone-300 bg-white p-4 shadow-sm sm:grid-cols-[88px_1fr]">
          <div className="font-mono text-xl font-semibold text-emerald-800">{item.time}</div>
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="flex size-7 items-center justify-center bg-stone-950 text-sm font-semibold text-white">{index + 1}</span>
              <h3 className="text-lg font-semibold">{item.title}</h3>
            </div>
            <div className="mb-3 grid gap-2 text-sm text-stone-700 sm:grid-cols-3">
              <span className="flex items-center gap-1.5"><MapPinned className="size-4 text-emerald-700" />{item.location}</span>
              <span className="flex items-center gap-1.5"><Route className="size-4 text-sky-700" />{item.transport}</span>
              <span className="flex items-center gap-1.5"><WalletCards className="size-4 text-amber-700" />¥{item.budgetCny}</span>
            </div>
            <p className="leading-7 text-stone-800">{item.action}</p>
            <p className="mt-2 flex gap-2 text-sm text-stone-600">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" />
              {item.checkInTip}
            </p>
          </div>
        </article>
      ))}
    </div>
  );
}

function RouteView({ itinerary }: { itinerary: TravelItinerary }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="relative min-h-[420px] overflow-hidden border border-stone-300 bg-[#dfe8df] p-6">
        <div className="absolute inset-0 opacity-50 [background-image:linear-gradient(#ffffff_1px,transparent_1px),linear-gradient(90deg,#ffffff_1px,transparent_1px)] [background-size:38px_38px]" />
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 760 430" role="img" aria-label="路线示意图">
          <path d="M80 330 C170 250 210 250 280 190 S435 105 530 160 S625 270 680 100" fill="none" stroke="#0f766e" strokeWidth="8" strokeLinecap="round" strokeDasharray="16 14" />
        </svg>
        <div className="relative grid h-full content-between gap-5">
          {itinerary.routeStops.map((stop, index) => (
            <div key={stop.name} className="max-w-sm border border-stone-300 bg-white/95 p-3 shadow-sm" style={{ marginLeft: `${Math.min(index * 12, 42)}%` }}>
              <div className="mb-1 flex items-center gap-2">
                <span className="flex size-7 items-center justify-center bg-emerald-800 font-mono text-sm text-white">{index + 1}</span>
                <h3 className="font-semibold">{stop.name}</h3>
              </div>
              <p className="text-sm text-stone-600">{stop.reason}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        {itinerary.routeStops.map((stop) => (
          <article key={stop.name} className="border border-stone-300 bg-white p-4">
            <p className="text-xs font-medium text-emerald-800">{stop.area}</p>
            <h3 className="mt-1 font-semibold">{stop.name}</h3>
            <p className="mt-2 text-sm leading-6 text-stone-700">{stop.reason}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

function GuideView({ itinerary }: { itinerary: TravelItinerary }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {itinerary.timeline.map((item) => (
        <article key={`${item.time}-${item.title}`} className="border border-stone-300 bg-white">
          <div className="flex h-32 items-end justify-between bg-gradient-to-br from-emerald-800 via-stone-800 to-amber-600 p-4 text-white">
            <Map className="size-7" />
            <span className="font-mono text-2xl font-semibold">{item.time}</span>
          </div>
          <div className="p-4">
            <h3 className="text-lg font-semibold">{item.title}</h3>
            <p className="mt-2 text-sm leading-6 text-stone-700">{item.checkInTip}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-stone-700">
              <span className="border border-stone-300 px-2 py-1">{item.location}</span>
              <span className="border border-stone-300 px-2 py-1">{item.transport}</span>
              <span className="border border-stone-300 px-2 py-1">¥{item.budgetCny}</span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
