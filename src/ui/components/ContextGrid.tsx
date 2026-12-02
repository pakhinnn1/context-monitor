import { useRef } from "react";
import { FREE_CELL_KEY, type ContextGridCategory, type ContextGridModel } from "../contextGrid.ts";
import { formatPercent, formatTokens } from "../format.ts";
import { cn } from "../lib/utils.ts";

export interface ContextGridProps {
  model: ContextGridModel;
  usedHeadline: string;
  fractionText: string;
  highlightedKey: string | null;
  onHighlight: (key: string | null) => void;
}

const AXIS_TICKS = [
  { label: "0%", colClass: "col-0" },
  { label: "25%", colClass: "col-25" },
  { label: "50%", colClass: "col-50" },
  { label: "75%", colClass: "col-75" },
  { label: "100%", colClass: "col-100" },
] as const;

function formatCategoryReadout(category: ContextGridCategory): string {
  const tokenText = category.tokens !== null ? formatTokens(category.tokens) : "—";
  const pctText = category.percent !== null ? ` (${formatPercent(category.percent)})` : "";
  const unit = category.cellCount === 1 ? "square" : "squares";
  return `${category.label} · ${tokenText}${pctText} · ${category.cellCount} ${unit}`;
}

export function ContextGrid({
  model,
  usedHeadline,
  fractionText,
  highlightedKey,
  onHighlight,
}: ContextGridProps) {
  const keyboardActiveRef = useRef(false);

  const activeCategory =
    highlightedKey !== null
      ? (model.categories.find((cat) => cat.key === highlightedKey) ?? null)
      : null;

  let statusText: string;
  if (activeCategory) {
    statusText = formatCategoryReadout(activeCategory);
  } else if (!model.hasUsageData) {
    statusText = "0 of 100 squares used";
  } else if (model.tokensPerCell !== null) {
    statusText = `1 square ≈ ${formatTokens(Math.round(model.tokensPerCell))} · ${model.usedCells} of 100 used`;
  } else {
    statusText = `1 square = 1% · ${model.usedCells} of 100 used`;
  }

  const segmentCategories = model.categories.filter((cat) => cat.colorKey !== "free");
  const validCategoryKeys = new Set(model.categories.map((cat) => cat.key));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const cats = model.categories;
    if (e.key === "Escape") {
      if (highlightedKey !== null) {
        e.preventDefault();
        keyboardActiveRef.current = false;
        onHighlight(null);
      }
      return;
    }
    if (cats.length === 0) return;

    const currentIdx =
      highlightedKey !== null ? cats.findIndex((cat) => cat.key === highlightedKey) : -1;

    let nextIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % cats.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = currentIdx < 0 ? cats.length - 1 : (currentIdx - 1 + cats.length) % cats.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = cats.length - 1;
    }

    if (nextIdx !== null) {
      e.preventDefault();
      const target = cats[nextIdx];
      if (target) {
        keyboardActiveRef.current = true;
        onHighlight(target.key);
      }
    }
  };

  return (
    <div className="commit-grid-card">
      <div className="commit-grid-axis" aria-hidden="true">
        {AXIS_TICKS.map((tick) => (
          <span
            key={tick.label}
            className={cn(
              "commit-grid-tick",
              tick.colClass,
              tick.label === "75%" && model.usedCells >= 75 && "is-warn",
            )}
          >
            {tick.label}
          </span>
        ))}
      </div>

      <div
        className="commit-grid"
        role="group"
        tabIndex={0}
        aria-label={`Context usage grid: ${usedHeadline}, ${fractionText}`}
        aria-describedby="context-grid-desc"
        data-slot="context-grid"
        data-has-highlight={highlightedKey ? "true" : "false"}
        onKeyDown={handleKeyDown}
        onPointerLeave={() => {
          if (!keyboardActiveRef.current) {
            onHighlight(null);
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            keyboardActiveRef.current = false;
            onHighlight(null);
          }
        }}
      >
        {model.cells.map((cell) => {
          const cellKey = cell.kind === "segment" ? cell.segmentId : FREE_CELL_KEY;
          const isHighlighted = highlightedKey !== null && cellKey === highlightedKey;
          const titleVal = `${cell.label}: ${cell.tokens !== null ? formatTokens(cell.tokens) : "—"}`;
          return (
            <span
              key={cell.index}
              className={cn(
                "commit-cell",
                cell.kind === "segment" ? `cell-${cell.colorKey}` : "cell-free",
              )}
              data-cell-kind={cell.kind}
              data-seg-id={cellKey}
              data-highlighted={isHighlighted ? "true" : "false"}
              title={titleVal}
              onPointerEnter={() => {
                if (
                  window.matchMedia?.("(hover: hover) and (pointer: fine)").matches &&
                  validCategoryKeys.has(cellKey)
                ) {
                  keyboardActiveRef.current = false;
                  onHighlight(cellKey);
                }
              }}
              onClick={() => {
                if (!validCategoryKeys.has(cellKey)) return;
                keyboardActiveRef.current = false;
                onHighlight(highlightedKey === cellKey ? null : cellKey);
              }}
            />
          );
        })}
      </div>
      <span className="sr-only" id="context-grid-desc">
        Use arrow keys, Home, or End to inspect capacity categories, and Escape to clear.
      </span>

      <div className="commit-grid-footer">
        <span
          className="commit-grid-status"
          data-slot="grid-readout"
          aria-live="polite"
          aria-atomic="true"
        >
          {statusText}
        </span>
        <div className="commit-grid-scale" aria-hidden="true">
          <span className="commit-grid-scale-lbl">Empty</span>
          <span className="commit-cell commit-cell-key cell-free" />
          <span className="commit-grid-scale-lbl">Used</span>
          {segmentCategories.map((cat) => (
            <span
              key={cat.key}
              className={cn("commit-cell commit-cell-key", `cell-${cat.colorKey}`)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
