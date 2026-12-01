import { describe, expect, it } from "vite-plus/test";
import type { ContextSegment, ExactMetrics } from "../contracts.ts";
import {
  FREE_CELL_KEY,
  GRID_COLS,
  GRID_ROWS,
  GRID_TOTAL_CELLS,
  buildContextGridModel,
} from "./contextGrid.ts";

function makeExact(overrides: Partial<ExactMetrics> = {}): ExactMetrics {
  return {
    activeTokens: 200_000,
    inputTokens: 50_000,
    cacheReadTokens: 150_000,
    cacheHitPercent: 75,
    lastOutputTokens: 1_000,
    totalOutputTokens: 5_000,
    postCheckpointOutputTokens: 5_000,
    turnCount: 6,
    checkpointCount: 0,
    cumulativeInputTokens: 300_000,
    cumulativeCacheReadTokens: 200_000,
    cacheInvalidationCount: 0,
    freeTokens: 800_000,
    freePercent: 80,
    usedPercent: 20,
    ...overrides,
  };
}

function makeSeg(
  id: ContextSegment["id"],
  label: string,
  colorKey: ContextSegment["colorKey"],
  tokens: number,
  percent: number | null = null,
): ContextSegment {
  return {
    id,
    label,
    colorKey,
    tokens,
    percent,
    kind: "estimated",
    detail: `${label} detail`,
  };
}

describe("buildContextGridModel", () => {
  it("returns 100 free cells in empty/no-usage state", () => {
    const noData = buildContextGridModel({
      segments: [],
      exact: null,
      contextWindow: 1_000_000,
      hasUsageData: false,
    });

    expect(noData.rows).toBe(GRID_ROWS);
    expect(noData.cols).toBe(GRID_COLS);
    expect(noData.totalCells).toBe(GRID_TOTAL_CELLS);
    expect(noData.usedCells).toBe(0);
    expect(noData.freeCells).toBe(100);
    expect(noData.tokensPerCell).toBe(10_000);
    expect(noData.hasUsageData).toBe(false);
    expect(noData.categories).toEqual([]);
    expect(noData.cells).toHaveLength(100);
    expect(noData.cells.every((c) => c.kind === "free" && c.cellCount === 100)).toBe(true);

    const zeroActive = buildContextGridModel({
      segments: [makeSeg("baseline", "System & tools", "blue", 0, 0)],
      exact: makeExact({
        activeTokens: 0,
        freeTokens: 1_000_000,
        freePercent: 100,
        usedPercent: 0,
      }),
      contextWindow: 1_000_000,
      hasUsageData: true,
    });
    expect(zeroActive.usedCells).toBe(0);
    expect(zeroActive.freeCells).toBe(100);
    expect(zeroActive.categories).toEqual([
      {
        key: FREE_CELL_KEY,
        label: "Free space",
        colorKey: "free",
        tokens: 1_000_000,
        percent: 100,
        cellCount: 100,
      },
    ]);
  });

  it("allocates usedCells across segments with Hamilton largest-remainder method summing to 100", () => {
    // 50% used = 50 cells across 3 segments with 47 cells remaining after base 1 each:
    // 255k / 500k * 47 = 23.97 (rem 0.97), 153k / 500k * 47 = 14.382 (rem 0.382), 92k / 500k * 47 = 8.648 (rem 0.648)
    // Base adds: 23 + 14 + 8 = 45, leftover = 2 -> goes to seg 1 (0.97) and seg 3 (0.648)
    // Totals: seg 1 = 1 + 24 = 25, seg 2 = 1 + 14 = 15, seg 3 = 1 + 9 = 10 -> sum = 50
    const segments = [
      makeSeg("baseline", "System & tools", "blue", 255_000, 25.5),
      makeSeg("tool_calls", "Tool calls", "orange", 153_000, 15.3),
      makeSeg("user_messages", "User messages", "green", 92_000, 9.2),
      makeSeg("agent_responses", "Assistant responses", "amber", 0, 0),
    ];

    const model = buildContextGridModel({
      segments,
      exact: makeExact({
        activeTokens: 500_000,
        freeTokens: 500_000,
        freePercent: 50,
        usedPercent: 50,
      }),
      contextWindow: 1_000_000,
      hasUsageData: true,
    });

    expect(model.cells).toHaveLength(100);
    expect(model.usedCells).toBe(50);
    expect(model.freeCells).toBe(50);
    expect(model.tokensPerCell).toBe(10_000);

    const segCats = model.categories.filter((c) => c.key !== FREE_CELL_KEY);
    expect(segCats.map((c) => [c.key, c.cellCount])).toEqual([
      ["baseline", 25],
      ["tool_calls", 15],
      ["user_messages", 10],
    ]);
    expect(segCats.reduce((s, c) => s + c.cellCount, 0)).toBe(model.usedCells);

    // Contiguous ordering: segments in order followed by free cells
    expect(
      model.cells.slice(0, 25).every((c) => c.kind === "segment" && c.segmentId === "baseline"),
    ).toBe(true);
    expect(
      model.cells.slice(25, 40).every((c) => c.kind === "segment" && c.segmentId === "tool_calls"),
    ).toBe(true);
    expect(
      model.cells
        .slice(40, 50)
        .every((c) => c.kind === "segment" && c.segmentId === "user_messages"),
    ).toBe(true);
    expect(model.cells.slice(50, 100).every((c) => c.kind === "free")).toBe(true);
  });

  it("preserves at least 1 cell for tiny non-zero segments when usedCells >= segment count", () => {
    const segments = [
      makeSeg("baseline", "System & tools", "blue", 199_990, 20),
      makeSeg("tool_calls", "Tool calls", "orange", 10, 0.001),
    ];

    const model = buildContextGridModel({
      segments,
      exact: makeExact({
        activeTokens: 200_000,
        freeTokens: 800_000,
        freePercent: 80,
        usedPercent: 20,
      }),
      contextWindow: 1_000_000,
      hasUsageData: true,
    });

    expect(model.usedCells).toBe(20);
    expect(model.freeCells).toBe(80);
    const tiny = model.categories.find((c) => c.key === "tool_calls");
    expect(tiny?.cellCount).toBe(1);
    const large = model.categories.find((c) => c.key === "baseline");
    expect(large?.cellCount).toBe(19);
  });

  it("clamps over-100% usage to 100 used cells and 0 free cells", () => {
    const segments = [
      makeSeg("baseline", "System & tools", "blue", 750_000, 62.5),
      makeSeg("tool_calls", "Tool calls", "orange", 450_000, 37.5),
    ];

    const model = buildContextGridModel({
      segments,
      exact: makeExact({
        activeTokens: 1_200_000,
        freeTokens: 0,
        freePercent: 0,
        usedPercent: 120,
      }),
      contextWindow: 1_000_000,
      hasUsageData: true,
    });

    expect(model.usedCells).toBe(100);
    expect(model.freeCells).toBe(0);
    expect(model.tokensPerCell).toBe(12_000);
    expect(model.cells).toHaveLength(100);
    expect(model.cells.every((c) => c.kind === "segment")).toBe(true);
    expect(model.categories.some((c) => c.key === FREE_CELL_KEY)).toBe(false);
  });

  it("fills all 100 cells proportionally when contextWindow is unknown", () => {
    const segments = [
      makeSeg("baseline", "System & tools", "blue", 30_000, 60),
      makeSeg("user_messages", "User messages", "green", 20_000, 40),
    ];

    const model = buildContextGridModel({
      segments,
      exact: makeExact({
        activeTokens: 50_000,
        freeTokens: null,
        freePercent: null,
        usedPercent: null,
      }),
      contextWindow: null,
      hasUsageData: true,
    });

    expect(model.usedCells).toBe(100);
    expect(model.freeCells).toBe(0);
    expect(model.tokensPerCell).toBe(500);
    expect(model.categories.map((c) => [c.key, c.cellCount])).toEqual([
      ["baseline", 60],
      ["user_messages", 40],
    ]);
  });

  it("selects top segments by tokens and emits in original order when usedCells < positiveSegments.length", () => {
    // 2% of 1M = 20_000 -> usedCells = 2, while 5 segments have > 0 tokens
    const segments = [
      makeSeg("baseline", "System & tools", "blue", 2_000, 0.2),
      makeSeg("tool_calls", "Tool calls", "orange", 9_000, 0.9),
      makeSeg("user_messages", "User messages", "green", 1_500, 0.15),
      makeSeg("agent_responses", "Assistant responses", "amber", 6_500, 0.65),
      makeSeg("system_messages", "System notices", "slate", 1_000, 0.1),
    ];

    const model = buildContextGridModel({
      segments,
      exact: makeExact({
        activeTokens: 20_000,
        freeTokens: 980_000,
        freePercent: 98,
        usedPercent: 2,
      }),
      contextWindow: 1_000_000,
      hasUsageData: true,
    });

    expect(model.usedCells).toBe(2);
    expect(model.freeCells).toBe(98);
    expect(model.cells).toHaveLength(100);
    // Top 2 by tokens are tool_calls (9k) and agent_responses (6.5k), emitted in original order
    expect(model.categories.map((c) => [c.key, c.cellCount])).toEqual([
      ["tool_calls", 1],
      ["agent_responses", 1],
      [FREE_CELL_KEY, 98],
    ]);
    expect(model.cells[0]).toMatchObject({ kind: "segment", segmentId: "tool_calls" });
    expect(model.cells[1]).toMatchObject({ kind: "segment", segmentId: "agent_responses" });
    expect(model.cells[2]).toMatchObject({ kind: "free" });
  });
});
