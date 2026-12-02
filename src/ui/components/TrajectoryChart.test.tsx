// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { TrajectoryData } from "../../contracts.ts";
import { formatTrajectoryReadout } from "../charts.ts";
import { TrajectoryChart } from "./TrajectoryChart.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("TrajectoryChart markup, ARIA slider, and scrubbing state", () => {
  it("renders empty and single-point fallback states without SVG or slider", () => {
    const emptyHtml = renderToStaticMarkup(
      <TrajectoryChart
        trajectory={{ points: [], totalTurnCount: 0, checkpointCount: 0, isBounded: false }}
        contextWindow={1_000_000}
      />,
    );
    expect(emptyHtml).toMatch(/class="traj-empty"/);
    expect(emptyHtml).not.toContain('role="slider"');
    expect(emptyHtml).not.toContain("<svg");

    const singlePt = {
      turn: 1,
      stepIndex: 0,
      activeTokens: 25_000,
      inputTokens: 15_000,
      cacheReadTokens: 10_000,
      outputTokens: 500,
      kind: "turn" as const,
      createdAt: null,
    };
    const singleHtml = renderToStaticMarkup(
      <TrajectoryChart
        trajectory={{ points: [singlePt], totalTurnCount: 1, checkpointCount: 0, isBounded: false }}
        contextWindow={1_000_000}
      />,
    );
    expect(singleHtml).toMatch(/class="traj-single"/);
    expect(singleHtml).toContain(formatTrajectoryReadout(singlePt));
    expect(singleHtml).not.toContain('role="slider"');
    expect(singleHtml).not.toContain("<svg");
  });

  it("renders single-stop ARIA slider, HTML axis labels outside SVG, and crosshair states", () => {
    const trajectory: TrajectoryData = {
      points: [
        {
          turn: 1,
          stepIndex: 0,
          activeTokens: 20_000,
          inputTokens: 20_000,
          cacheReadTokens: 0,
          outputTokens: 100,
          kind: "turn",
          createdAt: null,
        },
        {
          turn: 8,
          stepIndex: 7,
          activeTokens: 780_000,
          inputTokens: 180_000,
          cacheReadTokens: 600_000,
          outputTokens: 400,
          kind: "checkpoint_peak",
          createdAt: null,
        },
        {
          turn: 9,
          stepIndex: 8,
          activeTokens: 120_000,
          inputTokens: 40_000,
          cacheReadTokens: 80_000,
          outputTokens: 250,
          kind: "checkpoint_baseline",
          createdAt: null,
        },
        {
          turn: 42,
          stepIndex: 41,
          activeTokens: 350_000,
          inputTokens: 50_000,
          cacheReadTokens: 300_000,
          outputTokens: 320,
          kind: "turn",
          createdAt: null,
        },
      ],
      totalTurnCount: 150,
      checkpointCount: 1,
      isBounded: true,
    };

    const idleHtml = renderToStaticMarkup(
      <TrajectoryChart trajectory={trajectory} contextWindow={1_000_000} />,
    );
    expect(idleHtml.match(/tabindex="0"/gi)?.length ?? 0).toBe(1);
    expect(idleHtml.match(/role="slider"/g)?.length ?? 0).toBe(1);
    expect(idleHtml).not.toContain("traj-hit");

    const svgMatch = idleHtml.match(/<svg[\s\S]*?<\/svg>/);
    expect(svgMatch).toBeTruthy();
    const svg = svgMatch?.[0] ?? "";
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).not.toContain("<text");
    expect(svg).not.toContain("<circle");
    expect(svg).not.toContain("<polygon");
    expect(svg).toContain('aria-hidden="true"');

    expect(idleHtml).toMatch(/class="traj-y-axis"[\s\S]*1M[\s\S]*500k[\s\S]*>0</);
    expect(idleHtml).toMatch(/class="traj-x-axis"[\s\S]*Turn 1[\s\S]*Turn 42/);
    expect(idleHtml).toMatch(/class="traj-threshold-lbl"[^>]*>75%</);
    expect(idleHtml).toMatch(/class="traj-readout"[^>]*data-scrubbing="false"/);
    expect(idleHtml).toContain('data-slot="traj-scrubber"');
    expect(idleHtml).toContain('aria-label="Context growth trajectory"');
    expect(idleHtml).toContain('aria-describedby="traj-desc"');
    expect(idleHtml).toContain("Page Up and Page Down");
    expect(idleHtml).toContain('aria-valuemin="1"');
    expect(idleHtml).toContain('aria-valuemax="4"');
    expect(idleHtml).toContain('aria-valuenow="4"');
    expect(idleHtml).toContain(`aria-valuetext="${formatTrajectoryReadout(trajectory.points[3])}"`);
    expect(idleHtml).toMatch(
      /class="traj-crosshair"[^>]*data-slot="traj-crosshair"[^>]*data-active="false"/,
    );
    expect(idleHtml).toContain('data-slot="traj-cache-dot" data-active="false"');
    expect(idleHtml).toContain('data-slot="traj-active-dot" data-active="false"');
    expect(idleHtml).toContain("left:100.00%;top:70.00%");
    expect(idleHtml).toContain("left:100.00%;top:65.00%");
    expect(idleHtml).toContain('class="traj-cp-peak"');
    expect(idleHtml).toContain('class="traj-cp-base"');
    expect(idleHtml).toContain('class="traj-caption"');

    const scrubHtml = renderToStaticMarkup(
      <TrajectoryChart trajectory={trajectory} contextWindow={1_000_000} activeIdx={1} />,
    );
    expect(scrubHtml).toMatch(/class="traj-readout"[^>]*data-scrubbing="true"/);
    expect(scrubHtml).toContain('aria-valuenow="2"');
    expect(scrubHtml).toContain(
      `aria-valuetext="${formatTrajectoryReadout(trajectory.points[1])}"`,
    );
    expect(scrubHtml).toMatch(
      /class="traj-crosshair"[^>]*data-slot="traj-crosshair"[^>]*data-active="true"/,
    );
    expect(scrubHtml).toContain('data-slot="traj-cache-dot" data-active="true"');
    expect(scrubHtml).toContain('data-slot="traj-active-dot" data-active="true"');
    expect(scrubHtml).toContain("left:33.33%;top:40.00%");
    expect(scrubHtml).toContain("left:33.33%;top:22.00%");
  });
});

function makeSampleTrajectory(pointsCount: 3 | 4): TrajectoryData {
  const basePoints: TrajectoryData["points"] = [
    {
      turn: 1,
      stepIndex: 0,
      activeTokens: 20_000,
      inputTokens: 20_000,
      cacheReadTokens: 0,
      outputTokens: 100,
      kind: "turn",
      createdAt: null,
    },
    {
      turn: 2,
      stepIndex: 1,
      activeTokens: 120_000,
      inputTokens: 40_000,
      cacheReadTokens: 80_000,
      outputTokens: 200,
      kind: "turn",
      createdAt: null,
    },
    {
      turn: 3,
      stepIndex: 2,
      activeTokens: 220_000,
      inputTokens: 60_000,
      cacheReadTokens: 160_000,
      outputTokens: 300,
      kind: "turn",
      createdAt: null,
    },
  ];
  if (pointsCount === 4) {
    basePoints.push({
      turn: 4,
      stepIndex: 3,
      activeTokens: 320_000,
      inputTokens: 80_000,
      cacheReadTokens: 240_000,
      outputTokens: 400,
      kind: "turn",
      createdAt: null,
    });
  }
  return {
    points: basePoints,
    totalTurnCount: pointsCount,
    checkpointCount: 0,
    isBounded: false,
  };
}

describe("TrajectoryChart interactive scrubber lifecycle (Rank 5)", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    document.body.innerHTML = "";
  });

  it("notifies onScrubActiveChange(false) on unmount while scrubbing", async () => {
    const trajA = makeSampleTrajectory(4);
    const onScrub = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root?.render(
        <TrajectoryChart
          conversationId="conv-a"
          trajectory={trajA}
          contextWindow={1_000_000}
          onScrubActiveChange={onScrub}
        />,
      );
    });

    const scrubber = container.querySelector('[data-slot="traj-scrubber"]') as HTMLDivElement;
    await act(async () => {
      scrubber.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });

    expect(onScrub).toHaveBeenCalledWith(true);
    expect(
      container.querySelector('[data-slot="traj-readout"]')?.getAttribute("data-scrubbing"),
    ).toBe("true");

    onScrub.mockClear();
    await act(async () => {
      root?.unmount();
    });
    root = null;

    expect(onScrub).toHaveBeenCalledWith(false);
  });

  it("resets scrubIdx and keyScrubbing when conversationId or trajectory changes", async () => {
    const trajA = makeSampleTrajectory(4);
    const trajB = makeSampleTrajectory(3);
    const onScrub = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root?.render(
        <TrajectoryChart
          conversationId="conv-a"
          trajectory={trajA}
          contextWindow={1_000_000}
          onScrubActiveChange={onScrub}
        />,
      );
    });

    const scrubber = container.querySelector('[data-slot="traj-scrubber"]') as HTMLDivElement;
    await act(async () => {
      scrubber.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });

    expect(
      container.querySelector('[data-slot="traj-readout"]')?.getAttribute("data-scrubbing"),
    ).toBe("true");
    expect(scrubber.getAttribute("aria-valuenow")).toBe("3");

    onScrub.mockClear();
    await act(async () => {
      root?.render(
        <TrajectoryChart
          conversationId="conv-b"
          trajectory={trajB}
          contextWindow={1_000_000}
          onScrubActiveChange={onScrub}
        />,
      );
    });

    expect(
      container.querySelector('[data-slot="traj-readout"]')?.getAttribute("data-scrubbing"),
    ).toBe("false");
    expect(
      container.querySelector('[data-slot="traj-scrubber"]')?.getAttribute("aria-valuenow"),
    ).toBe("3");
    expect(container.querySelector('[data-slot="traj-readout"]')?.textContent).toBe(
      formatTrajectoryReadout(trajB.points[2]),
    );
    expect(onScrub).toHaveBeenCalledWith(false);

    // Also reset when conversationId is omitted and only trajectory changes
    await act(async () => {
      root?.render(
        <TrajectoryChart
          trajectory={trajA}
          contextWindow={1_000_000}
          onScrubActiveChange={onScrub}
        />,
      );
    });
    const scrubberNoId = container.querySelector('[data-slot="traj-scrubber"]') as HTMLDivElement;
    await act(async () => {
      scrubberNoId.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
      scrubberNoId.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(
      container.querySelector('[data-slot="traj-readout"]')?.getAttribute("data-scrubbing"),
    ).toBe("true");

    onScrub.mockClear();
    await act(async () => {
      root?.render(
        <TrajectoryChart
          trajectory={trajB}
          contextWindow={1_000_000}
          onScrubActiveChange={onScrub}
        />,
      );
    });
    expect(
      container.querySelector('[data-slot="traj-readout"]')?.getAttribute("data-scrubbing"),
    ).toBe("false");
    expect(onScrub).toHaveBeenCalledWith(false);
  });

  it("supports ArrowUp, ArrowDown, PageUp, and PageDown keyboard scrubbing with clamping", async () => {
    const points = Array.from({ length: 25 }, (_, i) => ({
      turn: i + 1,
      stepIndex: i,
      activeTokens: 10_000 * (i + 1),
      inputTokens: 5_000 * (i + 1),
      cacheReadTokens: 5_000 * (i + 1),
      outputTokens: 200,
      kind: "turn" as const,
      createdAt: null,
    }));
    const traj: TrajectoryData = {
      points,
      totalTurnCount: 25,
      checkpointCount: 0,
      isBounded: false,
    };

    root = createRoot(container);
    await act(async () => {
      root?.render(<TrajectoryChart trajectory={traj} contextWindow={1_000_000} />);
    });

    const scrubber = container.querySelector('[data-slot="traj-scrubber"]') as HTMLDivElement;
    const readout = container.querySelector('[data-slot="traj-readout"]') as HTMLElement;

    await act(async () => {
      scrubber.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("25");

    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("24");
    expect(readout.getAttribute("data-scrubbing")).toBe("true");
    expect(readout.textContent).toBe(formatTrajectoryReadout(points[23]));

    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("25");
    expect(readout.textContent).toBe(formatTrajectoryReadout(points[24]));

    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("15");
    expect(readout.textContent).toBe(formatTrajectoryReadout(points[14]));

    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("5");
    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("1");
    expect(readout.textContent).toBe(formatTrajectoryReadout(points[0]));

    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("11");
    expect(readout.textContent).toBe(formatTrajectoryReadout(points[10]));

    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("21");
    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }));
    });
    expect(scrubber.getAttribute("aria-valuenow")).toBe("25");
    expect(readout.textContent).toBe(formatTrajectoryReadout(points[24]));

    await act(async () => {
      scrubber.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(readout.getAttribute("data-scrubbing")).toBe("false");
  });
});
