import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import type { TrajectoryData } from "../../contracts.ts";
import { formatTrajectoryReadout } from "../charts.ts";
import { TrajectoryChart } from "./TrajectoryChart.tsx";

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
