import type { RefObject } from "react";
import type {
  ConversationFilter,
  ConversationSort,
  ConversationSummary,
  FleetSummary,
  ListKindFilter,
} from "../../contracts.ts";
import { formatRelativeTime } from "../format.ts";
import { cn } from "../lib/utils.ts";
import { Alert, AlertDescription } from "./ui/alert.tsx";
import { Badge } from "./ui/badge.tsx";
import { Button } from "./ui/button.tsx";
import { Input } from "./ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type SelectItemOption,
} from "./ui/select.tsx";
import { Skeleton } from "./ui/skeleton.tsx";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group.tsx";

const KIND_ITEMS: SelectItemOption<ListKindFilter>[] = [
  { value: "interactive", label: "Interactive" },
  { value: "all", label: "Show all" },
  { value: "subagent", label: "Subagents" },
  { value: "background", label: "Background" },
];

const SORT_ITEMS: SelectItemOption<ConversationSort>[] = [
  { value: "recent", label: "Recent" },
  { value: "usage_desc", label: "Highest usage" },
  { value: "tokens_desc", label: "Most tokens" },
  { value: "checkpoints_desc", label: "Checkpoints" },
];

const FILTER_OPTIONS: { id: ConversationFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "high_usage", label: "≥ 70%" },
  { id: "checkpointed", label: "Checkpointed" },
  { id: "running", label: "Running" },
];

export interface RailState {
  query: string;
  kind: ListKindFilter;
  filter: ConversationFilter;
  sort: ConversationSort;
  offset: number;
  limit: number;
  items: ConversationSummary[];
  fleet: FleetSummary | null;
  totalMatching: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
}

export interface ThreadRailProps {
  railState: RailState;
  selectedConversationId: string | null;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onSearchChange: (query: string) => void;
  onClearSearch: () => void;
  onKindChange: (kind: ListKindFilter) => void;
  onSortChange: (sort: ConversationSort) => void;
  onFilterChange: (filter: ConversationFilter) => void;
  onSelectConversation: (conversationId: string) => void;
  onLoadMore: () => void;
}

export function ThreadRail({
  railState,
  selectedConversationId,
  searchInputRef,
  onSearchChange,
  onClearSearch,
  onKindChange,
  onSortChange,
  onFilterChange,
  onSelectConversation,
  onLoadMore,
}: ThreadRailProps) {
  const { fleet, items, totalMatching, hasMore, loading, loadingMore, error } = railState;

  return (
    <aside className="thread-rail" id="thread-rail" aria-label="Tracked conversations">
      <div className="rail-sticky">
        <div className="rail-kpis" id="rail-kpis">
          {!fleet ? (
            <div className="rail-kpis-empty">Loading fleet…</div>
          ) : (
            <div className="kpi-grid">
              <div className="kpi-cell">
                <span className="kpi-val">
                  {fleet.interactiveCount} <span className="kpi-sub">/ {fleet.totalTracked}</span>
                </span>
                <span className="kpi-lbl">Interactive</span>
              </div>
              <div className="kpi-cell">
                <span className="kpi-val">{fleet.highUsageInteractiveCount}</span>
                <span className="kpi-lbl">&ge; 70% used</span>
              </div>
              <div className="kpi-cell">
                <span className="kpi-val">{fleet.checkpointedInteractiveCount}</span>
                <span className="kpi-lbl">Checkpointed</span>
              </div>
              {fleet.runningCount > 0 && (
                <div className="kpi-cell kpi-cell-running">
                  <span className="kpi-val">{fleet.runningCount}</span>
                  <span className="kpi-lbl">Running</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rail-toolbar" id="rail-toolbar">
          <div className="rail-search-wrap">
            <label htmlFor="rail-search" className="sr-only">
              Search conversations
            </label>
            <Input
              ref={searchInputRef}
              id="rail-search"
              type="search"
              placeholder="Search threads, models, IDs…"
              value={railState.query}
              onChange={(e) => onSearchChange(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && railState.query) {
                  e.preventDefault();
                  e.stopPropagation();
                  onClearSearch();
                }
              }}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="rail-select-row">
            <div>
              <span id="rail-kind-label" className="sr-only">
                Thread kind
              </span>
              <Select<ListKindFilter>
                items={KIND_ITEMS}
                value={railState.kind}
                onValueChange={(next) => {
                  if (next) onKindChange(next);
                }}
              >
                <SelectTrigger
                  id="rail-kind"
                  className="cm-select-trigger-rail"
                  aria-labelledby="rail-kind-label"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {KIND_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div>
              <span id="rail-sort-label" className="sr-only">
                Sort order
              </span>
              <Select<ConversationSort>
                items={SORT_ITEMS}
                value={railState.sort}
                onValueChange={(next) => {
                  if (next) onSortChange(next);
                }}
              >
                <SelectTrigger
                  id="rail-sort"
                  className="cm-select-trigger-rail"
                  aria-labelledby="rail-sort-label"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {SORT_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
          <ToggleGroup<ConversationFilter>
            aria-label="Filter conversations"
            value={[railState.filter]}
            onValueChange={(values) => {
              const next = values[0];
              if (next) onFilterChange(next);
            }}
          >
            {FILTER_OPTIONS.map((opt) => (
              <ToggleGroupItem key={opt.id} value={opt.id} data-rail-filter={opt.id}>
                {opt.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>

      <div
        className="rail-list"
        id="rail-list"
        role="region"
        aria-label="Conversation results"
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "j" && e.key !== "k") {
            return;
          }
          const active = document.activeElement;
          if (!(active instanceof HTMLElement)) return;
          const btns = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(".rail-item"));
          const curIdx = btns.indexOf(active);
          if (curIdx === -1 || btns.length === 0) return;
          e.preventDefault();
          const delta = e.key === "ArrowDown" || e.key === "j" ? 1 : -1;
          const nextIdx = Math.max(0, Math.min(btns.length - 1, curIdx + delta));
          btns[nextIdx]?.focus();
        }}
      >
        {error ? (
          <Alert variant="muted">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : loading && items.length === 0 ? (
          <div className="rail-skel-list" aria-hidden="true">
            <Skeleton className="rail-skel-item" />
            <Skeleton className="rail-skel-item" />
            <Skeleton className="rail-skel-item" />
            <Skeleton className="rail-skel-item" />
          </div>
        ) : items.length === 0 ? (
          <div className="rail-empty">No matching conversations.</div>
        ) : (
          items.map((conv) => {
            const isSelected = conv.conversationId === selectedConversationId;
            const pct =
              conv.usedPercent !== null && conv.usedPercent !== undefined
                ? Math.round(conv.usedPercent)
                : null;
            const barWidth =
              pct !== null && conv.usedPercent !== null
                ? Math.max(2, Math.min(100, conv.usedPercent))
                : 0;
            const isHigh = pct !== null && conv.usedPercent !== null && conv.usedPercent >= 70;
            const isRunning = conv.runState === "RUN_STATE_RUNNING";
            const rel = formatRelativeTime(conv.lastUpdated);

            return (
              <button
                key={conv.conversationId}
                type="button"
                className="rail-item"
                data-conv-id={conv.conversationId}
                aria-current={isSelected ? "true" : "false"}
                onClick={() => onSelectConversation(conv.conversationId)}
              >
                <div className="rail-item-top">
                  {isRunning && (
                    <span className="running-dot" title="Running" aria-label="Running" />
                  )}
                  <span className="rail-item-title">{conv.title}</span>
                  <span className={cn("rail-item-pct", isHigh && "is-high")}>
                    {pct !== null ? `${pct}%` : "—"}
                  </span>
                </div>
                <div className="rail-item-meta">
                  <span className="rail-item-model">{conv.modelName || "Unknown"}</span>
                  {rel && <span className="rail-item-time">{rel}</span>}
                  {conv.kind && conv.kind !== "interactive" && (
                    <Badge variant="muted">{conv.kind}</Badge>
                  )}
                  {conv.checkpointCount > 0 && <Badge>{conv.checkpointCount} cp</Badge>}
                </div>
                {pct !== null && (
                  <span className="rail-mini-track" aria-hidden="true">
                    <span
                      className={cn("rail-mini-fill", isHigh && "is-high")}
                      style={{ width: `${barWidth.toFixed(1)}%` }}
                    />
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      <div className="rail-footer" id="rail-footer">
        <span className="rail-footer-count">
          {totalMatching > 0 ? `Showing ${items.length} of ${totalMatching}` : "0 matching"}
        </span>
        {hasMore && (
          <Button id="rail-load-more" disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        )}
      </div>
    </aside>
  );
}
