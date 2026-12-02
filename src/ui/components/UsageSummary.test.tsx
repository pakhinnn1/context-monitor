// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ConversationDetail } from "../../contracts.ts";
import { FREE_CELL_KEY } from "../contextGrid.ts";
import { UsageSummary } from "./UsageSummary.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeCurrent(overrides: Partial<ConversationDetail> = {}): ConversationDetail {
  return {
    conversationId: "conv-grid-1",
    title: "Grid Test",
    kind: "interactive",
    runState: null,
    model: {
      id: "gemini-4-neon",
      displayName: "Gemini 4 Neon",
      contextWindow: 1_000_000,
      windowSource: "Model native spec (1M)",
      windowVerified: true,
    },
    lastUpdated: "2026-12-01T10:00:00.000Z",
    usedFullTranscript: false,
    exact: {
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
    },
    segments: [
      {
        id: "baseline",
        label: "System & tools",
        tokens: 80_000,
        percent: 8,
        colorKey: "blue",
        kind: "estimated",
        detail: "Base prompt",
      },
      {
        id: "tool_calls",
        label: "Tool calls",
        tokens: 120_000,
        percent: 12,
        colorKey: "orange",
        kind: "estimated",
        detail: "Tool results",
      },
    ],
    hasUsageData: true,
    ...overrides,
  };
}

describe("UsageSummary + ContextGrid", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("hover: hover") && query.includes("pointer: fine"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("renders 100 grid cells with a single tab stop and resting readout", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<UsageSummary current={makeCurrent()} inventory={null} />);
    });

    const grid = container.querySelector('[data-slot="context-grid"]') as HTMLElement;
    expect(grid).toBeTruthy();
    expect(grid.getAttribute("tabindex")).toBe("0");
    expect(grid.getAttribute("aria-describedby")).toBe("context-grid-desc");
    expect(grid.querySelectorAll('[tabindex="0"]').length).toBe(0);

    const desc = container.querySelector("#context-grid-desc") as HTMLElement;
    expect(desc).toBeTruthy();
    expect(desc.classList.contains("sr-only")).toBe(true);
    expect(desc.textContent).toContain("arrow keys");

    const cells = grid.querySelectorAll(".commit-cell");
    expect(cells.length).toBe(100);
    expect(grid.querySelectorAll('[data-seg-id="baseline"]').length).toBe(8);
    expect(grid.querySelectorAll('[data-seg-id="tool_calls"]').length).toBe(12);
    expect(grid.querySelectorAll(`[data-seg-id="${FREE_CELL_KEY}"]`).length).toBe(80);

    const readout = container.querySelector('[data-slot="grid-readout"]');
    expect(readout?.getAttribute("aria-live")).toBe("polite");
    expect(readout?.getAttribute("aria-atomic")).toBe("true");
    expect(readout?.textContent).toBe("1 square ≈ 10k · 20 of 100 used");
  });

  it("supports bidirectional hover/focus highlighting between grid cells and rows including Free space", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<UsageSummary current={makeCurrent()} inventory={null} />);
    });

    const grid = container.querySelector('[data-slot="context-grid"]') as HTMLElement;
    const toolCell = grid.querySelector('[data-seg-id="tool_calls"]') as HTMLElement;
    const toolRow = container.querySelector('li.row[data-seg-id="tool_calls"]') as HTMLElement;
    const freeRow = container.querySelector(
      `li.row[data-seg-id="${FREE_CELL_KEY}"]`,
    ) as HTMLElement;
    const readout = container.querySelector('[data-slot="grid-readout"]') as HTMLElement;

    // Grid cell -> row + readout (React delegates onPointerEnter via pointerover)
    await act(async () => {
      toolCell.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    });
    expect(grid.getAttribute("data-has-highlight")).toBe("true");
    expect(toolCell.getAttribute("data-highlighted")).toBe("true");
    expect(toolRow.classList.contains("is-highlighted")).toBe(true);
    expect(readout.textContent).toBe("Tool calls · 120k (12.0%) · 12 squares");

    // Pointer leave on grid clears highlight (React delegates onPointerLeave via pointerout)
    await act(async () => {
      grid.dispatchEvent(
        new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(grid.getAttribute("data-has-highlight")).toBe("false");
    expect(toolRow.classList.contains("is-highlighted")).toBe(false);
    expect(readout.textContent).toBe("1 square ≈ 10k · 20 of 100 used");

    // Free space row -> grid free cells + readout
    await act(async () => {
      freeRow.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    });
    expect(freeRow.classList.contains("is-highlighted")).toBe(true);
    const freeCells = Array.from(grid.querySelectorAll(`[data-seg-id="${FREE_CELL_KEY}"]`));
    expect(freeCells.every((c) => c.getAttribute("data-highlighted") === "true")).toBe(true);
    expect(readout.textContent).toBe("Free space · 800k (80.0%) · 80 squares");

    await act(async () => {
      freeRow.dispatchEvent(
        new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(grid.getAttribute("data-has-highlight")).toBe("false");

    // Focus on row trigger -> grid highlight
    const freeTrigger = freeRow.querySelector("#trigger-tip-free-space") as HTMLElement;
    await act(async () => {
      freeTrigger.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(freeRow.classList.contains("is-highlighted")).toBe(true);
    expect(readout.textContent).toBe("Free space · 800k (80.0%) · 80 squares");
    await act(async () => {
      freeTrigger.dispatchEvent(
        new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(grid.getAttribute("data-has-highlight")).toBe("false");
  });

  it("supports keyboard Arrow/Home/End/Escape stepping across grid categories", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<UsageSummary current={makeCurrent()} inventory={null} />);
    });

    const grid = container.querySelector('[data-slot="context-grid"]') as HTMLElement;
    const readout = container.querySelector('[data-slot="grid-readout"]') as HTMLElement;

    await act(async () => {
      grid.focus();
      grid.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(readout.textContent).toBe("System & tools · 80k (8.0%) · 8 squares");

    await act(async () => {
      grid.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(readout.textContent).toBe("Tool calls · 120k (12.0%) · 12 squares");

    await act(async () => {
      grid.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(readout.textContent).toBe("Free space · 800k (80.0%) · 80 squares");

    await act(async () => {
      grid.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    });
    expect(readout.textContent).toBe("System & tools · 80k (8.0%) · 8 squares");

    await act(async () => {
      grid.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(readout.textContent).toBe("Free space · 800k (80.0%) · 80 squares");

    await act(async () => {
      grid.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(grid.getAttribute("data-has-highlight")).toBe("false");
    expect(readout.textContent).toBe("1 square ≈ 10k · 20 of 100 used");
  });

  it("renders clean empty readout when hasUsageData is false", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <UsageSummary
          current={makeCurrent({ hasUsageData: false, segments: [] })}
          inventory={null}
        />,
      );
    });

    const grid = container.querySelector('[data-slot="context-grid"]') as HTMLElement;
    const readout = container.querySelector('[data-slot="grid-readout"]') as HTMLElement;
    expect(grid.querySelectorAll(".commit-cell").length).toBe(100);
    expect(readout.textContent).toBe("0 of 100 squares used");
    expect(container.querySelector(".empty-state")?.textContent).toContain(
      "No planner token usage recorded",
    );
  });

  it("renders keyboard- and click-accessible button for non-tooltip category rows", async () => {
    const current = makeCurrent({
      segments: [
        {
          id: "baseline",
          label: "System & tools",
          tokens: 80_000,
          percent: 8,
          colorKey: "blue",
          kind: "estimated",
          detail: "",
        },
        {
          id: "tool_calls",
          label: "Tool calls",
          tokens: 120_000,
          percent: 12,
          colorKey: "orange",
          kind: "estimated",
          detail: "Tool results",
        },
      ],
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<UsageSummary current={current} inventory={null} />);
    });

    const baselineRow = container.querySelector('li.row[data-seg-id="baseline"]') as HTMLElement;
    const baselineBtn = baselineRow.querySelector(
      "button.tip-trigger.row-label-btn",
    ) as HTMLButtonElement;
    const toolTrigger = container.querySelector("#trigger-tip-seg-tool_calls") as HTMLElement;
    const grid = container.querySelector('[data-slot="context-grid"]') as HTMLElement;
    const readout = container.querySelector('[data-slot="grid-readout"]') as HTMLElement;

    expect(baselineBtn).toBeTruthy();
    expect(baselineBtn.type).toBe("button");
    expect(baselineBtn.getAttribute("aria-pressed")).toBe("false");
    expect(baselineRow.querySelector("#trigger-tip-seg-baseline")).toBeNull();
    expect(toolTrigger).toBeTruthy();

    // Focus/blur highlights and clears via the button
    await act(async () => {
      baselineBtn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(baselineRow.classList.contains("is-highlighted")).toBe(true);
    expect(baselineBtn.getAttribute("aria-pressed")).toBe("true");
    expect(grid.getAttribute("data-has-highlight")).toBe("true");
    expect(readout.textContent).toBe("System & tools · 80k (8.0%) · 8 squares");

    await act(async () => {
      baselineBtn.dispatchEvent(
        new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(baselineRow.classList.contains("is-highlighted")).toBe(false);
    expect(baselineBtn.getAttribute("aria-pressed")).toBe("false");
    expect(grid.getAttribute("data-has-highlight")).toBe("false");

    // Touch/pointer tap (pointerdown -> focusin -> click) activates on first tap and toggles off on second tap
    await act(async () => {
      baselineBtn.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      baselineBtn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      baselineBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(baselineRow.classList.contains("is-highlighted")).toBe(true);
    expect(baselineBtn.getAttribute("aria-pressed")).toBe("true");
    expect(readout.textContent).toBe("System & tools · 80k (8.0%) · 8 squares");

    await act(async () => {
      baselineBtn.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      baselineBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(baselineRow.classList.contains("is-highlighted")).toBe(false);
    expect(baselineBtn.getAttribute("aria-pressed")).toBe("false");
    expect(grid.getAttribute("data-has-highlight")).toBe("false");
  });
});
