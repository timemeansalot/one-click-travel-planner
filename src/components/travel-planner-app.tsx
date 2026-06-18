"use client";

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
  Send,
  Sparkles,
  Trash2,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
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
      setGenerationNotice(
        [attemptSummary, payload.warning ?? (payload.source === "ai" ? "已使用 Qwen3 生成攻略。" : "已使用演示数据。")].filter(Boolean).join(" "),
      );
      setViewMode("timeline");
    } catch (error) {
      setItinerary(generateMockItinerary(request));
      setGenerationSource("mock");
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
    setGenerationNotice("已新增时间线节点。");
  }

  function removeTimelineItem(index: number) {
    setItinerary(deleteTimelineItem(itinerary, index));
    setEditingIndex(null);
    setTimelineDraft(null);
    setGenerationNotice("时间线节点已删除，预算已重新汇总。");
  }

  function updateDraft<K extends keyof TimelineItem>(key: K, value: TimelineItem[K]) {
    if (!timelineDraft) {
      return;
    }

    setTimelineDraft({ ...timelineDraft, [key]: value });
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

            <div className="border border-stone-300 bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="font-medium text-stone-900">操作</div>
                <span className="text-xs text-stone-500">本机保存</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSaveCurrent}
                  className="flex h-10 items-center justify-center gap-2 border border-stone-300 bg-[#fffdf8] px-3 text-sm font-medium transition hover:bg-stone-100"
                >
                  <Save className="size-4" />
                  保存
                </button>
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="flex h-10 items-center justify-center gap-2 border border-stone-300 bg-[#fffdf8] px-3 text-sm font-medium transition hover:bg-stone-100"
                >
                  <Copy className="size-4" />
                  复制
                </button>
              </div>
            </div>

            <div className="border border-stone-300 bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="font-medium text-stone-900">历史攻略</div>
                <span className="font-mono text-xs text-stone-500">{history.length}</span>
              </div>
              {history.length === 0 ? (
                <p className="text-sm leading-6 text-stone-500">还没有保存的攻略。</p>
              ) : (
                <div className="space-y-2">
                  {history.map((saved) => (
                    <div key={saved.id} className="border border-stone-200 bg-[#fffdf8] p-3">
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
                          className="shrink-0 p-1 text-stone-500 transition hover:bg-stone-200 hover:text-stone-950"
                          aria-label={`删除 ${saved.title}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRestore(saved)}
                        className="h-8 w-full border border-stone-300 bg-white text-sm font-medium transition hover:bg-stone-100"
                      >
                        恢复
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>

          <section className="space-y-4">
            <div className="flex flex-col justify-between gap-3 border-b border-stone-300 pb-4 sm:flex-row sm:items-end">
              <div className="min-w-0">
                <p className="mb-1 flex min-w-0 items-start gap-2 text-sm font-medium text-emerald-800">
                  <CalendarDays className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 break-words">{itinerary.summary.pace}</span>
                </p>
                <h2 className="break-words text-2xl font-semibold text-stone-950">{itinerary.summary.title}</h2>
              </div>
              <div className="flex w-full max-w-full flex-col gap-2 sm:w-auto sm:min-w-64 sm:items-end">
                <div className="grid w-full max-w-full grid-cols-3 overflow-hidden border border-stone-300 bg-white text-sm">
                  <ViewButton active={viewMode === "timeline"} icon={<Clock3 className="size-4" />} label="时间线" onClick={() => setViewMode("timeline")} />
                  <ViewButton active={viewMode === "route"} icon={<Route className="size-4" />} label="路线" onClick={() => setViewMode("route")} />
                  <ViewButton active={viewMode === "guide"} icon={<BookOpenText className="size-4" />} label="图文" onClick={() => setViewMode("guide")} />
                </div>
                <button
                  type="button"
                  onClick={addBlankTimelineItem}
                  className="flex h-9 items-center justify-center gap-2 border border-stone-300 bg-white px-3 text-sm font-medium transition hover:bg-stone-100"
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
      title={label}
      className={`flex h-10 min-w-0 items-center justify-center gap-1.5 px-2 text-xs transition sm:gap-2 sm:px-3 sm:text-sm ${
        active ? "bg-emerald-800 text-white" : "bg-white text-stone-700 hover:bg-stone-100"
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
        <article key={`${item.time}-${item.location}`} className="grid gap-3 border border-stone-300 bg-white p-4 shadow-sm sm:grid-cols-[88px_1fr]">
          <div className="font-mono text-xl font-semibold text-emerald-800">{item.time}</div>
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="flex size-7 items-center justify-center bg-stone-950 text-sm font-semibold text-white">{index + 1}</span>
              <h3 className="text-lg font-semibold">{item.title}</h3>
              <div className="ml-auto flex gap-1">
                {editingIndex === index ? (
                  <>
                    <button
                      type="button"
                      onClick={onSaveEdit}
                      className="flex size-8 items-center justify-center border border-stone-300 bg-emerald-800 text-white transition hover:bg-emerald-700"
                      aria-label="保存节点"
                    >
                      <Check className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEdit}
                      className="flex size-8 items-center justify-center border border-stone-300 bg-white text-stone-700 transition hover:bg-stone-100"
                      aria-label="取消编辑"
                    >
                      <X className="size-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartEdit(index)}
                    className="flex size-8 items-center justify-center border border-stone-300 bg-white text-stone-700 transition hover:bg-stone-100"
                    aria-label={`编辑 ${item.title}`}
                  >
                    <Edit3 className="size-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(index)}
                  className="flex size-8 items-center justify-center border border-stone-300 bg-white text-stone-700 transition hover:bg-stone-100"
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
                  <span className="flex items-center gap-1.5"><MapPinned className="size-4 text-emerald-700" />{item.location}</span>
                  <span className="flex items-center gap-1.5"><Route className="size-4 text-sky-700" />{item.transport}</span>
                  <span className="flex items-center gap-1.5"><WalletCards className="size-4 text-amber-700" />¥{item.budgetCny}</span>
                </div>
                <p className="leading-7 text-stone-800">{item.action}</p>
                <p className="mt-2 flex gap-2 text-sm text-stone-600">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" />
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
        className="mt-1 h-10 w-full border border-stone-300 bg-[#fffdf8] px-2 text-sm text-stone-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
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
        className="mt-1 min-h-20 w-full resize-none border border-stone-300 bg-[#fffdf8] p-2 text-sm leading-6 text-stone-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
      />
    </label>
  );
}

function RouteView({ itinerary }: { itinerary: TravelItinerary }) {
  const fallbackRouteMap = useMemo(() => createRouteMapModel(itinerary), [itinerary]);
  const [enhancedRouteMap, setEnhancedRouteMap] = useState<RouteMapModel | null>(null);
  const [routeMapStatus, setRouteMapStatus] = useState<RouteMapStatus>("loading");
  const [routeMapNotice, setRouteMapNotice] = useState("正在请求地图服务。");
  const [selectedOrder, setSelectedOrder] = useState(1);
  const visibleRouteMap = getRenderableRouteMap(routeMapStatus, enhancedRouteMap, fallbackRouteMap);
  const detailRouteMap = visibleRouteMap ?? fallbackRouteMap;
  const selectedPoint = detailRouteMap.points.find((point) => point.order === selectedOrder) ?? detailRouteMap.points[0];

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

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="relative min-h-[500px] overflow-hidden border border-stone-300 bg-[#dfe8df]">
        <div className="absolute inset-0 opacity-50 [background-image:linear-gradient(#ffffff_1px,transparent_1px),linear-gradient(90deg,#ffffff_1px,transparent_1px)] [background-size:36px_36px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_25%,rgba(255,255,255,0.8),transparent_22%),radial-gradient(circle_at_78%_68%,rgba(15,118,110,0.12),transparent_24%)]" />
        {visibleRouteMap ? (
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="路线示意图">
            <path d={visibleRouteMap.path} fill="none" stroke="#0f766e" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="4 3" />
          </svg>
        ) : (
          <RouteMapLoadingState />
        )}
        <div className="absolute left-4 top-4 z-10 border border-stone-300 bg-white/95 px-3 py-2 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-stone-900">
            <Map className="size-4 text-emerald-800" />
            {visibleRouteMap?.source === "amap" ? "高德路线地图" : "路线地图"}
          </div>
          <p className="mt-1 text-xs text-stone-500">{routeMapStatus === "loading" ? "正在计算真实路线..." : routeMapNotice}</p>
        </div>
        {visibleRouteMap?.points.map((point) => (
          <RouteMapMarker key={point.order} point={point} active={point.order === selectedPoint?.order} onSelect={() => setSelectedOrder(point.order)} />
        ))}
        {visibleRouteMap && selectedPoint && (
          <div className="absolute bottom-4 left-4 right-4 z-10 border border-stone-300 bg-white/95 p-4 shadow-sm sm:left-auto sm:w-80">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex size-8 items-center justify-center bg-emerald-800 font-mono text-sm text-white">{selectedPoint.order}</span>
              <div>
                <h3 className="font-semibold text-stone-950">{selectedPoint.name}</h3>
                <p className="text-xs font-medium text-emerald-800">{selectedPoint.area}</p>
              </div>
            </div>
            <p className="text-sm leading-6 text-stone-700">{selectedPoint.reason}</p>
            {selectedPoint.address && <p className="mt-2 text-xs leading-5 text-stone-500">{selectedPoint.address}</p>}
          </div>
        )}
      </div>
      <div className="space-y-3">
        <div className="border border-stone-300 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="font-medium text-stone-900">地图服务</div>
            <span className={`px-2 py-1 text-xs ${visibleRouteMap?.source === "amap" ? "bg-emerald-800 text-white" : "bg-stone-200 text-stone-700"}`}>
              {visibleRouteMap?.source === "amap" ? "高德" : routeMapStatus === "loading" ? "加载中" : "占位"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <InfoChip label="总距离" value={formatDistance(visibleRouteMap?.totalDistanceMeters ?? 0)} />
            <InfoChip label="预计耗时" value={formatDuration(visibleRouteMap?.totalDurationSeconds ?? 0)} />
          </div>
          <p className={`mt-3 border-l-2 pl-3 text-sm leading-6 ${routeMapStatus === "error" ? "border-red-700 text-red-700" : "border-emerald-700 text-stone-600"}`}>
            {routeMapStatus === "loading" ? "正在搜索真实 POI 与路线。" : routeMapNotice}
          </p>
        </div>

        <div className="border border-stone-300 bg-white p-4">
          <div className="mb-3 flex items-center gap-2 font-medium">
            <Navigation className="size-4 text-sky-700" />
            路线站点
          </div>
          <div className="space-y-2">
            {detailRouteMap.points.map((point) => (
              <button
                key={point.order}
                type="button"
                onClick={() => setSelectedOrder(point.order)}
                className={`w-full border p-3 text-left transition ${
                  point.order === selectedPoint?.order ? "border-emerald-800 bg-emerald-50" : "border-stone-200 bg-[#fffdf8] hover:bg-stone-100"
                }`}
              >
                <div className="mb-1 flex items-center gap-2">
                  <span className="flex size-6 items-center justify-center bg-stone-950 font-mono text-xs text-white">{point.order}</span>
                  <span className="font-semibold text-stone-950">{point.name}</span>
                </div>
                <p className="line-clamp-2 text-sm leading-6 text-stone-600">{point.reason}</p>
                {point.poiName && <p className="mt-1 text-xs text-stone-500">POI：{point.poiName}</p>}
              </button>
            ))}
          </div>
        </div>
        {visibleRouteMap && visibleRouteMap.segments.length > 0 && (
          <div className="border border-stone-300 bg-white p-4">
            <div className="mb-3 flex items-center gap-2 font-medium">
              <Route className="size-4 text-emerald-800" />
              路段距离
            </div>
            <div className="space-y-2">
              {visibleRouteMap.segments.map((segment) => (
                <div key={`${segment.fromOrder}-${segment.toOrder}`} className="border border-stone-200 bg-[#fffdf8] p-3 text-sm">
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
          </div>
        )}
        {selectedPoint && (
          <div className="border border-stone-300 bg-white p-4">
            <div className="mb-3 flex items-center gap-2 font-medium">
              <Clock3 className="size-4 text-amber-700" />
              对应时间点
            </div>
            {selectedPoint.timelineItems.length === 0 ? (
              <p className="text-sm leading-6 text-stone-500">当前站点没有匹配的时间线节点。</p>
            ) : (
              <div className="space-y-2">
                {selectedPoint.timelineItems.map((item) => (
                  <div key={`${item.time}-${item.title}`} className="border border-stone-200 bg-[#fffdf8] p-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-emerald-800">{item.time}</span>
                      <span className="font-mono text-xs text-stone-500">¥{item.budgetCny}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-stone-950">{item.title}</h4>
                    <p className="mt-1 text-xs leading-5 text-stone-600">{item.transport}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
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
        className={`flex size-10 items-center justify-center border-2 font-mono text-sm font-semibold shadow-sm transition ${
          active ? "border-stone-950 bg-emerald-800 text-white" : "border-white bg-stone-950 text-white hover:bg-emerald-800"
        }`}
      >
        {point.order}
      </span>
      <span
        className={`mt-2 block max-w-36 border px-2 py-1 text-xs font-medium shadow-sm transition ${
          active ? "border-emerald-800 bg-white text-stone-950" : "border-stone-300 bg-white/90 text-stone-700"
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
      <div className="w-full max-w-md border border-stone-300 bg-white/95 p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 font-medium text-stone-950">
          <Loader2 className="size-4 animate-spin text-emerald-800" />
          正在加载真实路线
        </div>
        <div className="h-2 overflow-hidden bg-stone-200" role="progressbar" aria-label="路线数据加载中">
          <div className="h-full w-1/2 animate-[route-loading_1.2s_ease-in-out_infinite] bg-emerald-800" />
        </div>
        <p className="mt-3 text-sm leading-6 text-stone-600">正在搜索 POI、获取经纬度并计算相邻站点距离。</p>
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
