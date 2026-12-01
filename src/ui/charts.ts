import type { TrajectoryData, TrajectoryPoint } from "../contracts.ts";
import { formatPercent, formatTokens } from "./format.ts";

export const SVG_W = 600;
export const SVG_H = 150;
export const PLOT_W = SVG_W;
export const PLOT_H = SVG_H;

export interface TrajectoryCoord {
  x: number;
  yActive: number;
  yCache: number;
  xPct: number;
  yActivePct: number;
  yCachePct: number;
  pt: TrajectoryPoint;
  idx: number;
}

export interface TrajectoryGeometry {
  coords: TrajectoryCoord[];
  maxY: number;
}

export function formatTrajectoryReadout(pt: TrajectoryPoint | null | undefined): string {
  if (!pt) return "—";
  const cachePct = pt.activeTokens > 0 ? (pt.cacheReadTokens / pt.activeTokens) * 100 : 0;
  const kindTag =
    pt.kind === "checkpoint_peak"
      ? " · Checkpoint peak"
      : pt.kind === "checkpoint_baseline"
        ? " · Post-compaction"
        : "";
  return `Turn ${pt.turn} · ${formatTokens(pt.activeTokens)} active (${formatTokens(pt.cacheReadTokens)} cached, ${formatPercent(cachePct)}) · ${formatTokens(pt.outputTokens)} out${kindTag}`;
}

export function computeTrajectoryGeometry(
  trajectory: Pick<TrajectoryData, "points"> | null | undefined,
  contextWindow: number | null | undefined,
): TrajectoryGeometry | null {
  const points = trajectory?.points || [];
  if (points.length < 2) return null;

  let maxActive = 0;
  for (const pt of points) {
    if (pt.activeTokens > maxActive) maxActive = pt.activeTokens;
  }
  const maxY = Math.max(contextWindow || 0, maxActive, 1);
  const n = points.length;

  const coords = points.map((pt, i) => {
    const x = (i / (n - 1)) * PLOT_W;
    const clampedActive = Math.max(0, Math.min(pt.activeTokens, maxY));
    const clampedCache = Math.max(0, Math.min(pt.cacheReadTokens, maxY));
    const yActive = PLOT_H - (clampedActive / maxY) * PLOT_H;
    const yCache = PLOT_H - (clampedCache / maxY) * PLOT_H;
    const xPct = (x / PLOT_W) * 100;
    const yActivePct = (yActive / PLOT_H) * 100;
    const yCachePct = (yCache / PLOT_H) * 100;
    return { x, yActive, yCache, xPct, yActivePct, yCachePct, pt, idx: i };
  });

  return { coords, maxY };
}

export function findNearestTrajectoryIndex(
  coords: readonly TrajectoryCoord[],
  clientX: number,
  rect: { left: number; width: number } | null | undefined,
): number {
  if (!Array.isArray(coords) || coords.length === 0) return -1;
  if (coords.length === 1) return 0;
  if (!rect || !(rect.width > 0)) return coords.length - 1;

  const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (!first || !last) return -1;

  const minX = first.x;
  const maxX = last.x;
  const span = maxX - minX;
  const targetX = span > 0 ? minX + frac * span : minX;

  let bestIdx = 0;
  let bestDist = Math.abs(first.x - targetX);
  for (let i = 1; i < coords.length; i += 1) {
    const c = coords[i];
    if (!c) continue;
    const dist = Math.abs(c.x - targetX);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}
