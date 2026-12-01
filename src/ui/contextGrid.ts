import type { ContextSegment, ExactMetrics, SegmentColorKey, SegmentId } from "../contracts.ts";

export const GRID_ROWS = 5;
export const GRID_COLS = 20;
export const GRID_TOTAL_CELLS = 100;
export const FREE_CELL_KEY = "free";

export type ContextGridCell =
  | {
      kind: "segment";
      index: number;
      segmentId: SegmentId;
      label: string;
      colorKey: SegmentColorKey;
      tokens: number;
      percent: number | null;
      cellCount: number;
      detail: string;
    }
  | {
      kind: "free";
      index: number;
      label: "Free space";
      tokens: number | null;
      percent: number | null;
      cellCount: number;
    };

export interface ContextGridCategory {
  key: string;
  label: string;
  colorKey: SegmentColorKey | "free";
  tokens: number | null;
  percent: number | null;
  cellCount: number;
}

export interface ContextGridModel {
  rows: number;
  cols: number;
  totalCells: number;
  usedCells: number;
  freeCells: number;
  tokensPerCell: number | null;
  cells: ContextGridCell[];
  hasUsageData: boolean;
  categories: ContextGridCategory[];
}

export interface BuildContextGridInput {
  segments: readonly ContextSegment[];
  exact: ExactMetrics | null | undefined;
  contextWindow: number | null | undefined;
  hasUsageData: boolean;
}

function buildFreeCells(
  startIndex: number,
  count: number,
  tokens: number | null,
  percent: number | null,
): ContextGridCell[] {
  const result: ContextGridCell[] = [];
  for (let i = 0; i < count; i += 1) {
    result.push({
      kind: "free",
      index: startIndex + i,
      label: "Free space",
      tokens,
      percent,
      cellCount: count,
    });
  }
  return result;
}

function allocateSegmentCells(
  positiveSegments: readonly ContextSegment[],
  usedCells: number,
): number[] {
  const counts = Array.from({ length: positiveSegments.length }, () => 0);
  if (usedCells <= 0 || positiveSegments.length === 0) return counts;

  if (usedCells < positiveSegments.length) {
    const ranked = positiveSegments
      .map((seg, origIndex) => ({ tokens: seg.tokens, origIndex }))
      .sort((a, b) => b.tokens - a.tokens || a.origIndex - b.origIndex);
    for (let i = 0; i < usedCells; i += 1) {
      const target = ranked[i];
      if (target) counts[target.origIndex] = 1;
    }
    return counts;
  }

  counts.fill(1);
  const remaining = usedCells - positiveSegments.length;
  if (remaining <= 0) return counts;

  const sumPositiveTokens = positiveSegments.reduce((sum, seg) => sum + seg.tokens, 0);
  if (sumPositiveTokens <= 0) return counts;

  let allocated = 0;
  const remainders = positiveSegments.map((seg, origIndex) => {
    const exactShare = (seg.tokens / sumPositiveTokens) * remaining;
    const base = Math.floor(exactShare);
    counts[origIndex] = (counts[origIndex] ?? 0) + base;
    allocated += base;
    return {
      origIndex,
      tokens: seg.tokens,
      remainder: exactShare - base,
    };
  });

  const leftover = remaining - allocated;
  if (leftover > 0) {
    remainders.sort(
      (a, b) => b.remainder - a.remainder || b.tokens - a.tokens || a.origIndex - b.origIndex,
    );
    for (let i = 0; i < leftover; i += 1) {
      const target = remainders[i];
      if (target) {
        counts[target.origIndex] = (counts[target.origIndex] ?? 0) + 1;
      }
    }
  }

  return counts;
}

/** Build a 20x5 (100-cell) context capacity grid using Hamilton largest-remainder allocation. */
export function buildContextGridModel({
  segments,
  exact,
  contextWindow,
  hasUsageData,
}: BuildContextGridInput): ContextGridModel {
  const hasWindow =
    contextWindow !== null &&
    contextWindow !== undefined &&
    Number.isFinite(contextWindow) &&
    contextWindow > 0;

  if (!hasUsageData || !exact || exact.activeTokens <= 0) {
    const tokensPerCell = hasWindow ? contextWindow / GRID_TOTAL_CELLS : null;
    const freeTokens =
      hasUsageData && exact && hasWindow
        ? (exact.freeTokens ?? Math.max(0, contextWindow - exact.activeTokens))
        : null;
    const freePercent = hasUsageData && exact && hasWindow ? (exact.freePercent ?? 100) : null;
    const categories: ContextGridCategory[] =
      hasUsageData && exact && hasWindow
        ? [
            {
              key: FREE_CELL_KEY,
              label: "Free space",
              colorKey: "free",
              tokens: freeTokens,
              percent: freePercent,
              cellCount: GRID_TOTAL_CELLS,
            },
          ]
        : [];

    return {
      rows: GRID_ROWS,
      cols: GRID_COLS,
      totalCells: GRID_TOTAL_CELLS,
      usedCells: 0,
      freeCells: GRID_TOTAL_CELLS,
      tokensPerCell,
      cells: buildFreeCells(0, GRID_TOTAL_CELLS, freeTokens, freePercent),
      hasUsageData: Boolean(hasUsageData && exact),
      categories,
    };
  }

  const positiveSegments = segments.filter((seg) => seg.tokens > 0);
  const denom = hasWindow ? Math.max(contextWindow, exact.activeTokens) : exact.activeTokens;
  const tokensPerCell = denom / GRID_TOTAL_CELLS;

  if (positiveSegments.length === 0) {
    const freeTokens = hasWindow
      ? (exact.freeTokens ?? Math.max(0, contextWindow - exact.activeTokens))
      : null;
    const freePercent = hasWindow
      ? (exact.freePercent ??
        Math.max(
          0,
          ((exact.freeTokens ?? Math.max(0, contextWindow - exact.activeTokens)) / contextWindow) *
            100,
        ))
      : null;
    return {
      rows: GRID_ROWS,
      cols: GRID_COLS,
      totalCells: GRID_TOTAL_CELLS,
      usedCells: 0,
      freeCells: GRID_TOTAL_CELLS,
      tokensPerCell,
      cells: buildFreeCells(0, GRID_TOTAL_CELLS, freeTokens, freePercent),
      hasUsageData: true,
      categories: hasWindow
        ? [
            {
              key: FREE_CELL_KEY,
              label: "Free space",
              colorKey: "free",
              tokens: freeTokens,
              percent: freePercent,
              cellCount: GRID_TOTAL_CELLS,
            },
          ]
        : [],
    };
  }

  const usedCells = hasWindow
    ? Math.min(
        GRID_TOTAL_CELLS,
        Math.max(1, Math.round((exact.activeTokens / denom) * GRID_TOTAL_CELLS)),
      )
    : GRID_TOTAL_CELLS;
  const freeCells = GRID_TOTAL_CELLS - usedCells;
  const counts = allocateSegmentCells(positiveSegments, usedCells);

  const cells: ContextGridCell[] = [];
  const categories: ContextGridCategory[] = [];

  for (let i = 0; i < positiveSegments.length; i += 1) {
    const seg = positiveSegments[i];
    const cellCount = counts[i] ?? 0;
    if (!seg || cellCount <= 0) continue;

    categories.push({
      key: seg.id,
      label: seg.label,
      colorKey: seg.colorKey,
      tokens: seg.tokens,
      percent: seg.percent,
      cellCount,
    });

    for (let j = 0; j < cellCount; j += 1) {
      cells.push({
        kind: "segment",
        index: cells.length,
        segmentId: seg.id,
        label: seg.label,
        colorKey: seg.colorKey,
        tokens: seg.tokens,
        percent: seg.percent,
        cellCount,
        detail: seg.detail,
      });
    }
  }

  if (freeCells > 0) {
    const freeTokens = hasWindow
      ? (exact.freeTokens ?? Math.max(0, contextWindow - exact.activeTokens))
      : null;
    const freePercent = hasWindow
      ? (exact.freePercent ??
        Math.max(
          0,
          ((exact.freeTokens ?? Math.max(0, contextWindow - exact.activeTokens)) / contextWindow) *
            100,
        ))
      : null;

    cells.push(...buildFreeCells(cells.length, freeCells, freeTokens, freePercent));
    if (hasWindow) {
      categories.push({
        key: FREE_CELL_KEY,
        label: "Free space",
        colorKey: "free",
        tokens: freeTokens,
        percent: freePercent,
        cellCount: freeCells,
      });
    }
  }

  return {
    rows: GRID_ROWS,
    cols: GRID_COLS,
    totalCells: GRID_TOTAL_CELLS,
    usedCells,
    freeCells,
    tokensPerCell,
    cells,
    hasUsageData: true,
    categories,
  };
}
