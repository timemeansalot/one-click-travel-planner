"use client";

import Image from "next/image";
import {
  BookOpenText,
  CalendarDays,
  CheckCircle2,
  Check,
  Clock3,
  Compass,
  Copy,
  Edit3,
  Loader2,
  Map,
  MapPinned,
  Navigation,
  Plus,
  Route,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  addTimelineItem,
  createSavedItinerary,
  deleteTimelineItem,
  exportItineraryMarkdown,
  HISTORY_STORAGE_KEY,
  removeSavedItinerary,
  type SavedItinerary,
  updateTimelineItem,
  upsertSavedItinerary,
} from "@/lib/itinerary-workspace";
import { getAmapJsConfig, type AmapJsConfig } from "@/lib/amap-js-config";
import { createStaticRouteMapImagePath } from "@/lib/amap-static-map";
import { createRouteMapModel, getRenderableRouteMap, type RouteMapModel, type RouteMapPoint, type RouteMapStatus } from "@/lib/route-map";
import { generateMockItinerary, type TimelineItem, type TravelItinerary } from "@/lib/travel-planner";

type ViewMode = "timeline" | "route" | "guide";

const exampleRequest = "下周末去成都双流一日游，预算2000，两个人";
const historyChangeEvent = "one-click-travel-planner:history-change";

type GenerateItineraryResponse = {
  itinerary: TravelItinerary;
  source: "ai" | "mock";
  warning?: string;
  attempts?: number;
};

type RouteMapState = {
  fallbackRouteMap: RouteMapModel;
  enhancedRouteMap: RouteMapModel | null;
  routeMapStatus: RouteMapStatus;
  routeMapNotice: string;
  visibleRouteMap: RouteMapModel | null;
  detailRouteMap: RouteMapModel;
};

type AmapOverlay = {
  setMap?: (map: AmapMap | null) => void;
};

type AmapMap = {
  add: (overlay: AmapOverlay | AmapOverlay[]) => void;
  addControl: (control: unknown) => void;
  destroy: () => void;
  resize?: () => void;
  setFitView: (overlays?: AmapOverlay[], immediately?: boolean, avoid?: number[], maxZoom?: number) => void;
};

type AmapConstructorOptions = Record<string, unknown>;

type AmapNamespace = {
  Map: new (container: HTMLDivElement, options: AmapConstructorOptions) => AmapMap;
  Marker: new (options: AmapConstructorOptions) => AmapOverlay;
  Polyline: new (options: AmapConstructorOptions) => AmapOverlay;
  TileLayer: new (options?: AmapConstructorOptions) => unknown;
  ToolBar: new (options?: AmapConstructorOptions) => unknown;
  Scale: new (options?: AmapConstructorOptions) => unknown;
};

declare global {
  interface Window {
    AMap?: AmapNamespace;
    _AMapSecurityConfig?: {
      securityJsCode?: string;
    };
    __oneClickTravelAmapPromise?: Promise<AmapNamespace>;
  }
}

const amapJsConfig = getAmapJsConfig({
  NEXT_PUBLIC_AMAP_JS_API_KEY: process.env.NEXT_PUBLIC_AMAP_JS_API_KEY,
  NEXT_PUBLIC_AMAP_SECURITY_JS_CODE: process.env.NEXT_PUBLIC_AMAP_SECURITY_JS_CODE,
});
const enableNativeAmapJsMap = process.env.NEXT_PUBLIC_ENABLE_AMAP_JS_MAP === "true";

function subscribeToHistory(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(historyChangeEvent, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(historyChangeEvent, onStoreChange);
  };
}

function getHistorySnapshot() {
  if (typeof window === "undefined") {
    return "[]";
  }

  return window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? "[]";
}

function getServerHistorySnapshot() {
  return "[]";
}

function useSavedItineraryHistory(): SavedItinerary[] {
  const historySnapshot = useSyncExternalStore(subscribeToHistory, getHistorySnapshot, getServerHistorySnapshot);

  return useMemo(() => {
    try {
      return JSON.parse(historySnapshot);
    } catch {
      return [];
    }
  }, [historySnapshot]);
}

export function TravelPlannerApp() {
  const [request, setRequest] = useState(exampleRequest);
  const [itinerary, setItinerary] = useState<TravelItinerary>(() => generateMockItinerary(exampleRequest));
  const [viewMode, setViewMode] = useState<ViewMode>("timeline");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationSource, setGenerationSource] = useState<"mock" | "ai">("mock");
  const [generationNotice, setGenerationNotice] = useState("当前为演示数据。配置 Qwen3/vLLM 后会优先使用真实模型生成。");
  const history = useSavedItineraryHistory();
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [timelineDraft, setTimelineDraft] = useState<TimelineItem | null>(null);
  const [selectedRouteOrder, setSelectedRouteOrder] = useState(1);
  const itineraryContentRef = useRef<HTMLElement | null>(null);
  const historySectionRef = useRef<HTMLDivElement | null>(null);
  const routeMapState = useRouteMapState(itinerary);
  const selectedRoutePoint = routeMapState.detailRouteMap.points.find((point) => point.order === selectedRouteOrder) ?? routeMapState.detailRouteMap.points[0];

  const usedBudget = useMemo(
    () => itinerary.budgetBreakdown.reduce((sum, item) => sum + item.amountCny, 0),
    [itinerary],
  );

  async function handleGenerate() {
    setIsGenerating(true);
    setGenerationNotice("正在请求模型生成结构化攻略，失败时会自动重试最多 3 次。");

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

      const payload = (await response.json()) as GenerateItineraryResponse;
      const attemptSummary =
        typeof payload.attempts === "number" && payload.attempts > 1
          ? payload.source === "ai"
            ? `第 ${payload.attempts} 次尝试成功。`
            : `已尝试 ${payload.attempts} 次后回退。`
          : payload.source === "ai"
            ? "模型一次请求成功。"
            : "";

      setItinerary(payload.itinerary);
      setGenerationSource(payload.source === "ai" ? "ai" : "mock");
      setSelectedRouteOrder(1);
      setGenerationNotice(
        [attemptSummary, payload.warning ?? (payload.source === "ai" ? "已使用 Qwen3 生成攻略。" : "已使用演示数据。")].filter(Boolean).join(" "),
      );
      setViewMode("timeline");
    } catch (error) {
      setItinerary(generateMockItinerary(request));
      setGenerationSource("mock");
      setSelectedRouteOrder(1);
      setGenerationNotice(error instanceof Error ? `生成接口不可用，已回退到演示数据：${error.message}` : "生成接口不可用，已回退到演示数据。");
    } finally {
      setIsGenerating(false);
    }
  }

  function persistHistory(nextHistory: SavedItinerary[]) {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextHistory));
    window.dispatchEvent(new Event(historyChangeEvent));
  }

  function handleSaveCurrent() {
    const saved = createSavedItinerary(itinerary, generationSource);
    persistHistory(upsertSavedItinerary(history, saved));
    setGenerationNotice("当前攻略已保存到本地历史。");
  }

  async function handleCopyMarkdown() {
    const markdown = exportItineraryMarkdown(itinerary);

    try {
      await navigator.clipboard.writeText(markdown);
      setGenerationNotice("已复制 Markdown 攻略。");
    } catch {
      setGenerationNotice("复制失败：当前浏览器未开放剪贴板权限。");
    }
  }

  function handleRestore(saved: SavedItinerary) {
    setItinerary(saved.itinerary);
    setGenerationSource(saved.source);
    setGenerationNotice(`已恢复历史攻略：${saved.title}`);
    setViewMode("timeline");
    setEditingIndex(null);
    setTimelineDraft(null);
    setSelectedRouteOrder(1);
  }

  function handleDeleteSaved(id: string) {
    persistHistory(removeSavedItinerary(history, id));
  }

  function startEditing(index: number) {
    setEditingIndex(index);
    setTimelineDraft(itinerary.timeline[index]);
  }

  function cancelEditing() {
    setEditingIndex(null);
    setTimelineDraft(null);
  }

  function saveTimelineDraft() {
    if (editingIndex === null || !timelineDraft) {
      return;
    }

    setItinerary(updateTimelineItem(itinerary, editingIndex, timelineDraft));
    setSelectedRouteOrder(1);
    setGenerationNotice("时间线节点已更新，预算已重新汇总。");
    cancelEditing();
  }

  function addBlankTimelineItem() {
    const item: TimelineItem = {
      time: "待定",
      title: "新增行程节点",
      location: itinerary.summary.destination,
      transport: "待定",
      budgetCny: 0,
      action: "补充这一站的行动建议。",
      checkInTip: "补充这一站的打卡提示。",
    };
    const next = addTimelineItem(itinerary, item);
    setItinerary(next);
    setViewMode("timeline");
    setEditingIndex(next.timeline.length - 1);
    setTimelineDraft(item);
    setSelectedRouteOrder(1);
    setGenerationNotice("已新增时间线节点。");
  }

  function removeTimelineItem(index: number) {
    setItinerary(deleteTimelineItem(itinerary, index));
    setEditingIndex(null);
    setTimelineDraft(null);
    setSelectedRouteOrder(1);
    setGenerationNotice("时间线节点已删除，预算已重新汇总。");
  }

  function updateDraft<K extends keyof TimelineItem>(key: K, value: TimelineItem[K]) {
    if (!timelineDraft) {
      return;
    }

    setTimelineDraft({ ...timelineDraft, [key]: value });
  }

  function scrollToItineraryContent() {
    requestAnimationFrame(() => {
      itineraryContentRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function handleTopNavView(nextViewMode: ViewMode) {
    setViewMode(nextViewMode);
    scrollToItineraryContent();
  }

  function handleTopNavHistory() {
    requestAnimationFrame(() => {
      historySectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return (
    <main className="min-h-screen bg-white text-[#222222]">
      <div className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-[#ff385c]">
            <span className="flex size-9 items-center justify-center rounded-full bg-[#ff385c] text-white shadow-sm">
              <Compass className="size-5" />
            </span>
            <span className="text-lg font-bold tracking-tight">Travelbnb</span>
          </div>
          <nav className="hidden items-center rounded-full border border-stone-200 bg-white p-1 text-sm font-medium shadow-sm md:flex">
            <button type="button" onClick={() => handleTopNavView("timeline")} aria-pressed={viewMode === "timeline"} className={topNavButtonClass(viewMode === "timeline")}>
              智能攻略
            </button>
            <button type="button" onClick={() => handleTopNavView("route")} aria-pressed={viewMode === "route"} className={topNavButtonClass(viewMode === "route")}>
              顺路路线
            </button>
            <button type="button" onClick={handleTopNavHistory} className={topNavButtonClass(false)}>
              本地历史
            </button>
          </nav>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm font-semibold text-stone-700 sm:inline">开始规划旅程</span>
            <button type="button" className="flex size-10 items-center justify-center rounded-full bg-stone-100 text-stone-700 transition hover:bg-stone-200" aria-label="旅行设置">
              <MapPinned className="size-4" />
            </button>
          </div>
        </div>

        <section className="mx-auto w-full max-w-5xl px-4 pb-9 pt-3 sm:px-6 lg:px-8">
          <div className="mb-6 text-center">
            <p className="mb-2 text-sm font-semibold text-[#ff385c]">一键旅游攻略</p>
            <h1 className="text-3xl font-semibold tracking-tight text-stone-950 sm:text-5xl">一句话生成可执行旅行路线</h1>
          </div>
          <div className="rounded-[32px] border border-stone-200 bg-white p-2 shadow-[0_18px_60px_rgba(0,0,0,0.12)]">
            <div className="grid gap-1 lg:grid-cols-[1fr_150px_130px_96px] lg:items-stretch">
              <label className="flex min-h-16 flex-col justify-center rounded-[24px] px-5 py-3 transition focus-within:bg-stone-50" htmlFor="travel-request">
                <span className="block text-xs font-semibold text-stone-950">旅行需求</span>
                <textarea
                  id="travel-request"
                  value={request}
                  onChange={(event) => setRequest(event.target.value)}
                  rows={1}
                  className="mt-1 h-6 min-h-6 w-full resize-none overflow-hidden bg-transparent text-base leading-6 text-stone-700 outline-none placeholder:text-stone-400"
                  placeholder="例如：下周末去成都双流一日游，预算2000，两个人"
                />
              </label>
              <Metric icon={<MapPinned className="size-4" />} label="目的地" value={itinerary.summary.destination} variant="search" />
              <Metric icon={<Users className="size-4" />} label="人数" value={`${itinerary.summary.partySize} 人`} variant="search" />
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-[#ff385c] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#e31c5f] disabled:cursor-not-allowed disabled:bg-stone-400 lg:size-16 lg:justify-self-end lg:px-0"
              >
                {isGenerating ? <Loader2 className="size-5 animate-spin" /> : <Search className="size-5" />}
                <span className="lg:hidden">{isGenerating ? "生成中" : "搜索"}</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
        <section className="grid gap-6 lg:grid-cols-[380px_1fr]">
          <aside className="space-y-4">

            <div ref={historySectionRef} className="scroll-mt-6 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2 font-medium text-stone-900">
                <span className="flex items-center gap-2">
                  <Sparkles className="size-4 text-[#ff385c]" />
                  已解析特征
                </span>
                <span className={`rounded-full px-3 py-1 text-xs ${generationSource === "ai" ? "bg-[#ff385c] text-white" : "bg-stone-100 text-stone-700"}`}>
                  {generationSource === "ai" ? "Qwen3" : "Mock"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <InfoChip label="时间" value={itinerary.extracted.timing} />
                <InfoChip label="天数" value={`${itinerary.extracted.durationDays} 日`} />
                <InfoChip label="区域" value={itinerary.extracted.destination} />
                <InfoChip label="预算" value={`¥${itinerary.extracted.budgetCny}`} />
              </div>
              <p className="mt-4 rounded-2xl bg-[#fff1f3] p-3 text-sm leading-6 text-stone-700">{generationNotice}</p>
            </div>

            {viewMode === "route" && (
              <RouteMapSidebar
                routeMapState={routeMapState}
                selectedPoint={selectedRoutePoint}
                selectedOrder={selectedRouteOrder}
                onSelectOrder={setSelectedRouteOrder}
              />
            )}

            {viewMode !== "route" && (
              <>
                <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 font-medium">
                      <WalletCards className="size-4 text-[#ff385c]" />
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
                        <div className="h-2 rounded-full bg-stone-100">
                          <div
                            className="h-2 rounded-full bg-[#ff385c]"
                            style={{ width: `${Math.min((item.amountCny / itinerary.summary.totalBudgetCny) * 100, 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="font-medium text-stone-900">操作</div>
                    <span className="text-xs text-stone-500">本机保存</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleSaveCurrent}
                      className="flex h-11 items-center justify-center gap-2 rounded-full border border-stone-200 bg-white px-3 text-sm font-semibold transition hover:border-stone-300 hover:bg-stone-50"
                    >
                      <Save className="size-4" />
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyMarkdown}
                      className="flex h-11 items-center justify-center gap-2 rounded-full border border-stone-200 bg-white px-3 text-sm font-semibold transition hover:border-stone-300 hover:bg-stone-50"
                    >
                      <Copy className="size-4" />
                      复制
                    </button>
                  </div>
                </div>

                <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="font-medium text-stone-900">历史攻略</div>
                    <span className="font-mono text-xs text-stone-500">{history.length}</span>
                  </div>
                  {history.length === 0 ? (
                    <p className="text-sm leading-6 text-stone-500">还没有保存的攻略。</p>
                  ) : (
                    <div className="space-y-2">
                      {history.map((saved) => (
                        <div key={saved.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
                          <div className="mb-2 flex items-start justify-between gap-2">
                            <div>
                              <div className="line-clamp-2 text-sm font-medium text-stone-950">{saved.title}</div>
                              <div className="mt-1 text-xs text-stone-500">
                                {saved.destination} · {saved.source === "ai" ? "Qwen3" : "Mock"}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteSaved(saved.id)}
                              className="shrink-0 rounded-full p-1 text-stone-500 transition hover:bg-stone-200 hover:text-stone-950"
                              aria-label={`删除 ${saved.title}`}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRestore(saved)}
                            className="h-9 w-full rounded-full border border-stone-200 bg-white text-sm font-semibold transition hover:bg-stone-100"
                          >
                            恢复
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>

          <section ref={itineraryContentRef} className="scroll-mt-6 space-y-4">
            <div className="flex flex-col justify-between gap-4 pb-2 sm:flex-row sm:items-end">
              <div className="min-w-0">
                <p className="mb-2 flex min-w-0 items-start gap-2 text-sm font-semibold text-[#ff385c]">
                  <CalendarDays className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 break-words">{itinerary.summary.pace}</span>
                </p>
                <h2 className="break-words text-3xl font-semibold tracking-tight text-stone-950">{itinerary.summary.title}</h2>
              </div>
              <div className="flex w-full max-w-full flex-col gap-2 sm:w-auto sm:min-w-64 sm:items-end">
                <div className="grid w-full max-w-full grid-cols-3 overflow-hidden rounded-full border border-stone-200 bg-white p-1 text-sm shadow-sm">
                  <ViewButton active={viewMode === "timeline"} icon={<Clock3 className="size-4" />} label="时间线" onClick={() => setViewMode("timeline")} />
                  <ViewButton active={viewMode === "route"} icon={<Route className="size-4" />} label="路线" onClick={() => setViewMode("route")} />
                  <ViewButton active={viewMode === "guide"} icon={<BookOpenText className="size-4" />} label="图文" onClick={() => setViewMode("guide")} />
                </div>
                <button
                  type="button"
                  onClick={addBlankTimelineItem}
                  className="flex h-10 items-center justify-center gap-2 rounded-full border border-stone-200 bg-white px-4 text-sm font-semibold shadow-sm transition hover:border-stone-300 hover:bg-stone-50"
                >
                  <Plus className="size-4" />
                  新增节点
                </button>
              </div>
            </div>

            {viewMode === "timeline" && (
              <TimelineView
                itinerary={itinerary}
                editingIndex={editingIndex}
                draft={timelineDraft}
                onStartEdit={startEditing}
                onCancelEdit={cancelEditing}
                onSaveEdit={saveTimelineDraft}
                onDelete={removeTimelineItem}
                onDraftChange={updateDraft}
              />
            )}
            {viewMode === "route" && (
              <RouteView
                routeMapState={routeMapState}
                selectedPoint={selectedRoutePoint}
                onSelectOrder={setSelectedRouteOrder}
              />
            )}
            {viewMode === "guide" && <GuideView itinerary={itinerary} />}
          </section>
        </section>
      </div>
    </main>
  );
}

function Metric({ icon, label, value, variant = "card" }: { icon: React.ReactNode; label: string; value: string; variant?: "card" | "search" }) {
  if (variant === "search") {
    return (
      <div className="rounded-[24px] px-5 py-4 transition hover:bg-stone-50">
        <div className="flex items-center gap-2 text-xs font-semibold text-stone-950">
          {icon}
          {label}
        </div>
        <div className="mt-1 truncate text-sm text-stone-500">{value}</div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-3">
      <div className="mb-2 flex items-center gap-1.5 text-[#ff385c]">{icon}</div>
      <div className="text-xs text-stone-500">{label}</div>
      <div className="truncate text-sm font-semibold text-stone-950">{value}</div>
    </div>
  );
}

function InfoChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-stone-100 bg-stone-50 p-3">
      <div className="text-xs text-stone-500">{label}</div>
      <div className="mt-1 truncate font-medium">{value}</div>
    </div>
  );
}

function topNavButtonClass(active: boolean) {
  return `rounded-full px-5 py-2 transition ${
    active ? "bg-stone-950 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100 hover:text-stone-950"
  }`;
}

function ViewButton({ active, icon, label, onClick }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition sm:gap-2 sm:px-3 sm:text-sm ${
        active ? "bg-stone-950 text-white shadow-sm" : "bg-white text-stone-600 hover:bg-stone-100"
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}

function TimelineView({
  itinerary,
  editingIndex,
  draft,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  onDraftChange,
}: {
  itinerary: TravelItinerary;
  editingIndex: number | null;
  draft: TimelineItem | null;
  onStartEdit: (index: number) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onDelete: (index: number) => void;
  onDraftChange: <K extends keyof TimelineItem>(key: K, value: TimelineItem[K]) => void;
}) {
  return (
    <div className="space-y-3">
      {itinerary.timeline.map((item, index) => (
        <article key={`${item.time}-${item.location}`} className="grid gap-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm transition hover:shadow-md sm:grid-cols-[88px_1fr]">
          <div className="font-mono text-xl font-semibold text-[#ff385c]">{item.time}</div>
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-full bg-stone-950 text-sm font-semibold text-white">{index + 1}</span>
              <h3 className="text-lg font-semibold">{item.title}</h3>
              <div className="ml-auto flex gap-1">
                {editingIndex === index ? (
                  <>
                    <button
                      type="button"
                      onClick={onSaveEdit}
                      className="flex size-9 items-center justify-center rounded-full border border-[#ff385c] bg-[#ff385c] text-white transition hover:bg-[#e31c5f]"
                      aria-label="保存节点"
                    >
                      <Check className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEdit}
                      className="flex size-9 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-100"
                      aria-label="取消编辑"
                    >
                      <X className="size-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartEdit(index)}
                    className="flex size-9 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-100"
                    aria-label={`编辑 ${item.title}`}
                  >
                    <Edit3 className="size-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(index)}
                  className="flex size-9 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-100"
                  aria-label={`删除 ${item.title}`}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
            {editingIndex === index && draft ? (
              <TimelineEditor draft={draft} onDraftChange={onDraftChange} />
            ) : (
              <>
                <div className="mb-3 grid gap-2 text-sm text-stone-700 sm:grid-cols-3">
                  <span className="flex items-center gap-1.5"><MapPinned className="size-4 text-[#ff385c]" />{item.location}</span>
                  <span className="flex items-center gap-1.5"><Route className="size-4 text-stone-600" />{item.transport}</span>
                  <span className="flex items-center gap-1.5"><WalletCards className="size-4 text-[#ff385c]" />¥{item.budgetCny}</span>
                </div>
                <p className="leading-7 text-stone-800">{item.action}</p>
                <p className="mt-2 flex gap-2 text-sm text-stone-600">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#ff385c]" />
                  {item.checkInTip}
                </p>
              </>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

function TimelineEditor({
  draft,
  onDraftChange,
}: {
  draft: TimelineItem;
  onDraftChange: <K extends keyof TimelineItem>(key: K, value: TimelineItem[K]) => void;
}) {
  return (
    <div className="grid gap-3">
      <div className="grid gap-2 sm:grid-cols-[120px_1fr_1fr_120px]">
        <LabeledInput label="时间" value={draft.time} onChange={(value) => onDraftChange("time", value)} />
        <LabeledInput label="标题" value={draft.title} onChange={(value) => onDraftChange("title", value)} />
        <LabeledInput label="地点" value={draft.location} onChange={(value) => onDraftChange("location", value)} />
        <LabeledInput
          label="预算"
          value={String(draft.budgetCny)}
          inputMode="numeric"
          onChange={(value) => onDraftChange("budgetCny", Number(value) || 0)}
        />
      </div>
      <LabeledInput label="交通" value={draft.transport} onChange={(value) => onDraftChange("transport", value)} />
      <LabeledTextarea label="行动建议" value={draft.action} onChange={(value) => onDraftChange("action", value)} />
      <LabeledTextarea label="打卡提示" value={draft.checkInTip} onChange={(value) => onDraftChange("checkInTip", value)} />
    </div>
  );
}

function LabeledInput({
  label,
  value,
  inputMode,
  onChange,
}: {
  label: string;
  value: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-xs font-medium text-stone-500">
      {label}
      <input
        value={value}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 h-11 w-full rounded-2xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-950 outline-none transition focus:border-[#ff385c] focus:bg-white focus:ring-2 focus:ring-[#ff385c]/15"
      />
    </label>
  );
}

function LabeledTextarea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-xs font-medium text-stone-500">
      {label}
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 min-h-24 w-full resize-none rounded-2xl border border-stone-200 bg-stone-50 p-3 text-sm leading-6 text-stone-950 outline-none transition focus:border-[#ff385c] focus:bg-white focus:ring-2 focus:ring-[#ff385c]/15"
      />
    </label>
  );
}

function useRouteMapState(itinerary: TravelItinerary): RouteMapState {
  const fallbackRouteMap = useMemo(() => createRouteMapModel(itinerary), [itinerary]);
  const [enhancedRouteMap, setEnhancedRouteMap] = useState<RouteMapModel | null>(null);
  const [routeMapStatus, setRouteMapStatus] = useState<RouteMapStatus>("loading");
  const [routeMapNotice, setRouteMapNotice] = useState("正在请求地图服务。");
  const visibleRouteMap = getRenderableRouteMap(routeMapStatus, enhancedRouteMap, fallbackRouteMap);
  const detailRouteMap = visibleRouteMap ?? fallbackRouteMap;

  useEffect(() => {
    let cancelled = false;

    async function enrichRoute() {
      await Promise.resolve();
      if (cancelled) {
        return;
      }

      setRouteMapStatus("loading");
      setRouteMapNotice("正在搜索真实 POI 并计算路线。");
      setEnhancedRouteMap(null);

      try {
        const response = await fetch("/api/enrich-route", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ itinerary }),
        });

        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          throw new Error(payload?.error || `地图接口返回 HTTP ${response.status}`);
        }

        const payload = await response.json();
        if (!cancelled) {
          setEnhancedRouteMap(payload.routeMap);
          setRouteMapStatus("ready");
          setRouteMapNotice(payload.routeMap.providerNotice);
        }
      } catch (error) {
        if (!cancelled) {
          setRouteMapStatus("error");
          setRouteMapNotice(error instanceof Error ? `地图增强失败：${error.message}` : "地图增强失败，已使用占位路线。");
        }
      }
    }

    enrichRoute();

    return () => {
      cancelled = true;
    };
  }, [itinerary]);

  return {
    fallbackRouteMap,
    enhancedRouteMap,
    routeMapStatus,
    routeMapNotice,
    visibleRouteMap,
    detailRouteMap,
  };
}

function RouteMapSidebar({
  routeMapState,
  selectedPoint,
  selectedOrder,
  onSelectOrder,
}: {
  routeMapState: RouteMapState;
  selectedPoint?: RouteMapPoint;
  selectedOrder: number;
  onSelectOrder: (order: number) => void;
}) {
  const { routeMapStatus, routeMapNotice, visibleRouteMap, detailRouteMap } = routeMapState;

  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="font-medium text-stone-900">地图服务</div>
          <span className={`rounded-full px-3 py-1 text-xs ${visibleRouteMap?.source === "amap" ? "bg-[#ff385c] text-white" : "bg-stone-100 text-stone-700"}`}>
            {visibleRouteMap?.source === "amap" ? "高德静态" : routeMapStatus === "loading" ? "加载中" : "占位"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <InfoChip label="总距离" value={formatDistance(visibleRouteMap?.totalDistanceMeters ?? 0)} />
          <InfoChip label="预计耗时" value={formatDuration(visibleRouteMap?.totalDurationSeconds ?? 0)} />
        </div>
        <p className={`mt-3 line-clamp-2 rounded-2xl p-3 text-sm leading-6 ${routeMapStatus === "error" ? "bg-red-50 text-red-700" : "bg-stone-50 text-stone-600"}`}>
          {routeMapStatus === "loading" ? "正在搜索真实 POI 与路线。" : visibleRouteMap?.source === "amap" ? `${routeMapNotice} 已通过服务端代理渲染高德静态地图。` : routeMapNotice}
        </p>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 font-medium">
          <Navigation className="size-4 text-[#ff385c]" />
          路线站点
        </div>
        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {detailRouteMap.points.map((point) => (
            <button
              key={point.order}
              type="button"
              onClick={() => onSelectOrder(point.order)}
              className={`w-full rounded-2xl border p-3 text-left transition ${
                point.order === selectedOrder ? "border-[#ff385c] bg-[#fff1f3]" : "border-stone-100 bg-stone-50 hover:bg-stone-100"
              }`}
            >
              <div className="mb-1 flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-stone-950 font-mono text-xs text-white">{point.order}</span>
                <span className="font-semibold text-stone-950">{point.name}</span>
              </div>
              <p className="line-clamp-2 text-sm leading-6 text-stone-600">{point.reason}</p>
              {point.poiName && <p className="mt-1 text-xs text-stone-500">POI：{point.poiName}</p>}
            </button>
          ))}
        </div>
      </div>

      {visibleRouteMap && visibleRouteMap.segments.length > 0 && (
        <details className="group rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
            <span className="flex items-center gap-2">
            <Route className="size-4 text-[#ff385c]" />
            路段距离
            </span>
            <span className="text-xs text-stone-500 group-open:hidden">展开</span>
            <span className="hidden text-xs text-stone-500 group-open:inline">收起</span>
          </summary>
          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
            {visibleRouteMap.segments.map((segment) => (
              <div key={`${segment.fromOrder}-${segment.toOrder}`} className="rounded-2xl border border-stone-100 bg-stone-50 p-3 text-sm">
                <div className="mb-1 flex items-center justify-between gap-2 font-medium text-stone-950">
                  <span>
                    {segment.fromOrder} → {segment.toOrder}
                  </span>
                  <span>{formatDistance(segment.distanceMeters)}</span>
                </div>
                <p className="text-xs leading-5 text-stone-600">
                  {formatDuration(segment.durationSeconds)} · {segment.instruction}
                </p>
              </div>
            ))}
          </div>
        </details>
      )}

      {selectedPoint && (
        <details className="group rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
            <span className="flex items-center gap-2">
            <Clock3 className="size-4 text-[#ff385c]" />
            对应时间点
            </span>
            <span className="text-xs text-stone-500 group-open:hidden">展开</span>
            <span className="hidden text-xs text-stone-500 group-open:inline">收起</span>
          </summary>
          {selectedPoint.timelineItems.length === 0 ? (
            <p className="mt-3 text-sm leading-6 text-stone-500">当前站点没有匹配的时间线节点。</p>
          ) : (
            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
              {selectedPoint.timelineItems.map((item) => (
                <div key={`${item.time}-${item.title}`} className="rounded-2xl border border-stone-100 bg-stone-50 p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-[#ff385c]">{item.time}</span>
                    <span className="font-mono text-xs text-stone-500">¥{item.budgetCny}</span>
                  </div>
                  <h4 className="text-sm font-semibold text-stone-950">{item.title}</h4>
                  <p className="mt-1 text-xs leading-5 text-stone-600">{item.transport}</p>
                </div>
              ))}
            </div>
          )}
        </details>
      )}
    </div>
  );
}

function RouteView({
  routeMapState,
  selectedPoint,
  onSelectOrder,
}: {
  routeMapState: RouteMapState;
  selectedPoint?: RouteMapPoint;
  onSelectOrder: (order: number) => void;
}) {
  const { routeMapStatus, routeMapNotice, visibleRouteMap } = routeMapState;

  return (
    <div className="relative min-h-[640px] overflow-hidden rounded-[32px] border border-stone-200 bg-[#f7f7f7] shadow-sm lg:min-h-[720px]">
        {visibleRouteMap?.source === "amap" && hasNativeAmapCoordinates(visibleRouteMap) ? (
          enableNativeAmapJsMap && amapJsConfig ? (
            <AmapNativeRouteMap routeMap={visibleRouteMap} selectedOrder={selectedPoint?.order ?? 1} onSelect={onSelectOrder} config={amapJsConfig} />
          ) : (
            <AmapStaticRouteMap routeMap={visibleRouteMap} />
          )
        ) : (
          <>
            <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(#ffffff_1px,transparent_1px),linear-gradient(90deg,#ffffff_1px,transparent_1px)] [background-size:36px_36px]" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_25%,rgba(255,56,92,0.16),transparent_24%),radial-gradient(circle_at_78%_68%,rgba(0,0,0,0.08),transparent_24%)]" />
            {visibleRouteMap ? (
              <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="路线示意图">
                <path d={visibleRouteMap.path} fill="none" stroke="#ff385c" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="4 3" />
              </svg>
            ) : (
              <RouteMapLoadingState />
            )}
          </>
        )}
        <div className="absolute left-4 top-4 z-10 rounded-2xl border border-stone-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
          <div className="flex items-center gap-2 text-sm font-medium text-stone-900">
            <Map className="size-4 text-[#ff385c]" />
            {visibleRouteMap?.source === "amap" ? "高德静态地图" : "路线地图"}
          </div>
          <p className="mt-1 text-xs text-stone-500">
            {routeMapStatus === "loading" ? "正在计算真实路线..." : visibleRouteMap?.source === "amap" ? "已用高德静态地图服务渲染真实底图、站点和路线。" : routeMapNotice}
          </p>
        </div>
        {visibleRouteMap?.source !== "amap" &&
          visibleRouteMap?.points.map((point) => (
            <RouteMapMarker key={point.order} point={point} active={point.order === selectedPoint?.order} onSelect={() => onSelectOrder(point.order)} />
          ))}
        {visibleRouteMap && selectedPoint && (
          <div className="absolute bottom-4 left-4 right-4 z-10 rounded-3xl border border-stone-200 bg-white/95 p-4 shadow-sm backdrop-blur sm:left-auto sm:w-80">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#ff385c] font-mono text-sm text-white">{selectedPoint.order}</span>
              <div>
                <h3 className="font-semibold text-stone-950">{selectedPoint.name}</h3>
                <p className="text-xs font-medium text-[#ff385c]">{selectedPoint.area}</p>
              </div>
            </div>
            <p className="text-sm leading-6 text-stone-700">{selectedPoint.reason}</p>
            {selectedPoint.address && <p className="mt-2 text-xs leading-5 text-stone-500">{selectedPoint.address}</p>}
          </div>
        )}
      </div>
  );
}

function AmapNativeRouteMap({
  routeMap,
  selectedOrder,
  onSelect,
  config,
}: {
  routeMap: RouteMapModel;
  selectedOrder: number;
  onSelect: (order: number) => void;
  config: AmapJsConfig;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let map: AmapMap | null = null;
    const overlays: AmapOverlay[] = [];

    async function renderMap() {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      try {
        setMapReady(false);
        setMapError(null);
        const AMap = await loadAmapJs(config);
        if (cancelled) {
          return;
        }

        const firstCoordinate = routeMap.points.find((point) => point.coordinate)?.coordinate;
        if (!firstCoordinate) {
          throw new Error("路线缺少可渲染坐标。");
        }

        map = new AMap.Map(container, {
          center: [firstCoordinate.lng, firstCoordinate.lat],
          features: ["bg", "road", "point"],
          layers: [new AMap.TileLayer({ zooms: [3, 18] })],
          resizeEnable: true,
          viewMode: "2D",
          zoom: 13,
          zooms: [3, 18],
        });
        map.addControl(new AMap.ToolBar({ position: "RB" }));
        map.addControl(new AMap.Scale());

        routeMap.points.forEach((point) => {
          if (!point.coordinate) {
            return;
          }

          const marker = new AMap.Marker({
            anchor: "bottom-center",
            content: createAmapMarkerContent(point, point.order === selectedOrder),
            position: [point.coordinate.lng, point.coordinate.lat],
            title: point.name,
          });
          // The JS API marker supports click events at runtime; the lean type above only models what we use broadly.
          (marker as AmapOverlay & { on?: (event: string, handler: () => void) => void }).on?.("click", () => onSelect(point.order));
          overlays.push(marker);
        });

        const routePolyline = createAmapPolyline(routeMap);
        if (routePolyline.length > 1) {
          overlays.push(
            new AMap.Polyline({
              borderWeight: 2,
              isOutline: true,
              lineJoin: "round",
              outlineColor: "#ffffff",
              path: routePolyline,
              showDir: true,
              strokeColor: "#ff385c",
              strokeOpacity: 0.95,
              strokeWeight: 7,
            }),
          );
        }

        map.add(overlays);
        requestAnimationFrame(() => {
          if (cancelled || !map) {
            return;
          }

          map.resize?.();
          map.setFitView(overlays, false, [56, 56, 56, 56], 15);
          setMapReady(true);
        });
      } catch (error) {
        if (!cancelled) {
          setMapError(error instanceof Error ? error.message : "高德地图加载失败。");
        }
      }
    }

    renderMap();

    return () => {
      cancelled = true;
      setMapReady(false);
      overlays.forEach((overlay) => overlay.setMap?.(null));
      map?.destroy();
    };
  }, [config, onSelect, routeMap, selectedOrder]);

  return (
    <>
      <div ref={containerRef} className="absolute inset-0" aria-label="高德地图路线" />
      {!mapReady && !mapError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 p-6">
          <div className="rounded-3xl border border-stone-200 bg-white/95 p-4 text-sm font-medium text-stone-700 shadow-sm">
            正在渲染高德地图底图...
          </div>
        </div>
      )}
      {mapError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/90 p-6">
          <div className="max-w-md rounded-3xl border border-stone-200 bg-white p-5 text-sm leading-6 text-stone-700 shadow-sm">
            <div className="mb-2 font-semibold text-stone-950">高德 JS 地图加载失败</div>
            <p>{mapError}</p>
            <p className="mt-2 text-stone-500">已保留右侧真实路线数据，可检查 Web端 JS Key 和安全密钥配置。</p>
          </div>
        </div>
      )}
    </>
  );
}

function AmapStaticRouteMap({ routeMap }: { routeMap: RouteMapModel }) {
  const [imageFailed, setImageFailed] = useState(false);
  const imagePath = useMemo(() => createStaticRouteMapImagePath(routeMap), [routeMap]);

  if (!imagePath || imageFailed) {
    return (
      <>
        <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(#ffffff_1px,transparent_1px),linear-gradient(90deg,#ffffff_1px,transparent_1px)] [background-size:36px_36px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_25%,rgba(255,56,92,0.16),transparent_24%),radial-gradient(circle_at_78%_68%,rgba(0,0,0,0.08),transparent_24%)]" />
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="路线示意图">
          <path d={routeMap.path} fill="none" stroke="#ff385c" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="4 3" />
        </svg>
      </>
    );
  }

  return (
    <Image
      src={imagePath}
      alt="高德静态路线地图"
      fill
      className="absolute inset-0 h-full w-full object-cover"
      decoding="async"
      sizes="(min-width: 1024px) 50vw, 100vw"
      unoptimized
      onError={() => setImageFailed(true)}
    />
  );
}

function hasNativeAmapCoordinates(routeMap: RouteMapModel) {
  return routeMap.points.some((point) => point.coordinate);
}

function createAmapPolyline(routeMap: RouteMapModel) {
  const segmentPolyline = routeMap.segments.flatMap((segment) => segment.polyline.map((coordinate) => [coordinate.lng, coordinate.lat]));
  if (segmentPolyline.length > 1) {
    return segmentPolyline;
  }

  return routeMap.points
    .map((point) => point.coordinate)
    .filter((coordinate): coordinate is NonNullable<RouteMapPoint["coordinate"]> => Boolean(coordinate))
    .map((coordinate) => [coordinate.lng, coordinate.lat]);
}

function createAmapMarkerContent(point: RouteMapPoint, active: boolean) {
  const background = active ? "#ff385c" : "#222222";
  const size = active ? 34 : 30;
  return `<div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:999px;background:${background};color:white;border:2px solid white;box-shadow:0 6px 16px rgba(0,0,0,.18);font:700 13px ui-monospace,monospace;">${point.order}</div>`;
}

function loadAmapJs(config: AmapJsConfig) {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("高德 JS API 只能在浏览器中加载。"));
  }

  if (window.AMap) {
    return Promise.resolve(window.AMap);
  }

  if (window.__oneClickTravelAmapPromise) {
    return window.__oneClickTravelAmapPromise;
  }

  window._AMapSecurityConfig = {
    securityJsCode: config.securityJsCode,
  };

  window.__oneClickTravelAmapPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>("script[data-one-click-travel-amap]");
    if (existingScript) {
      existingScript.addEventListener("load", () => {
        if (window.AMap) {
          resolve(window.AMap);
        } else {
          reject(new Error("高德 JS API 加载后未发现 AMap 对象。"));
        }
      });
      existingScript.addEventListener("error", () => reject(new Error("高德 JS API 脚本加载失败。")));
      return;
    }

    const script = document.createElement("script");
    script.async = true;
    script.dataset.oneClickTravelAmap = "true";
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(config.key)}&plugin=AMap.ToolBar,AMap.Scale`;
    script.onload = () => {
      if (window.AMap) {
        resolve(window.AMap);
      } else {
        reject(new Error("高德 JS API 加载后未发现 AMap 对象。"));
      }
    };
    script.onerror = () => reject(new Error("高德 JS API 脚本加载失败。"));
    document.head.appendChild(script);
  });

  return window.__oneClickTravelAmapPromise;
}

function formatDistance(distanceMeters: number) {
  if (!distanceMeters) {
    return "待计算";
  }

  if (distanceMeters < 1000) {
    return `${Math.round(distanceMeters)} m`;
  }

  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

function formatDuration(durationSeconds: number) {
  if (!durationSeconds) {
    return "待计算";
  }

  const minutes = Math.round(durationSeconds / 60);
  if (minutes < 60) {
    return `${minutes} 分钟`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} 小时 ${remainingMinutes} 分钟` : `${hours} 小时`;
}

function RouteMapMarker({ point, active, onSelect }: { point: RouteMapPoint; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="absolute z-10 -translate-x-1/2 -translate-y-1/2 text-left"
      style={{ left: `${point.x}%`, top: `${point.y}%` }}
      aria-label={`查看 ${point.name}`}
    >
      <span
        className={`flex size-10 items-center justify-center rounded-full border-2 font-mono text-sm font-semibold shadow-sm transition ${
          active ? "border-stone-950 bg-[#ff385c] text-white" : "border-white bg-stone-950 text-white hover:bg-[#ff385c]"
        }`}
      >
        {point.order}
      </span>
      <span
        className={`mt-2 block max-w-36 rounded-full border px-3 py-1 text-xs font-medium shadow-sm transition ${
          active ? "border-[#ff385c] bg-white text-stone-950" : "border-stone-200 bg-white/90 text-stone-700"
        }`}
      >
        {point.name}
      </span>
    </button>
  );
}

function RouteMapLoadingState() {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white/95 p-6 shadow-sm">
        <div className="mb-3 flex items-center gap-2 font-medium text-stone-950">
          <Loader2 className="size-4 animate-spin text-[#ff385c]" />
          正在加载真实路线
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="路线数据加载中">
          <div className="h-full w-1/2 animate-[route-loading_1.2s_ease-in-out_infinite] rounded-full bg-[#ff385c]" />
        </div>
        <p className="mt-3 text-sm leading-6 text-stone-600">正在搜索 POI、获取经纬度并计算相邻站点距离。</p>
      </div>
    </div>
  );
}

function GuideView({ itinerary }: { itinerary: TravelItinerary }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {itinerary.timeline.map((item) => (
        <article key={`${item.time}-${item.title}`} className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm transition hover:shadow-md">
          <div className="flex h-36 items-end justify-between bg-[linear-gradient(135deg,#ff385c,#92174d_52%,#222222)] p-5 text-white">
            <Map className="size-7" />
            <span className="font-mono text-2xl font-semibold">{item.time}</span>
          </div>
          <div className="p-5">
            <h3 className="text-lg font-semibold">{item.title}</h3>
            <p className="mt-2 text-sm leading-6 text-stone-700">{item.checkInTip}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-stone-700">
              <span className="rounded-full border border-stone-200 px-3 py-1">{item.location}</span>
              <span className="rounded-full border border-stone-200 px-3 py-1">{item.transport}</span>
              <span className="rounded-full border border-stone-200 px-3 py-1">¥{item.budgetCny}</span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
