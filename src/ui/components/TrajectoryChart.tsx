import { useEffect, useMemo, useRef, useState } from "react";
import type { TrajectoryData } from "../../contracts.ts";
import {
  PLOT_H,
  PLOT_W,
  SVG_H,
  SVG_W,
  computeTrajectoryGeometry,
  findNearestTrajectoryIndex,
  formatTrajectoryReadout,
} from "../charts.ts";
import { formatTokens } from "../format.ts";

export interface TrajectoryChartProps {
  trajectory: TrajectoryData | null | undefined;
  contextWindow: number | null | undefined;
  conversationId?: string | null;
  activeIdx?: number | null;
  onScrubActiveChange?: (scrubbing: boolean) => void;
}

export function TrajectoryChart({
  trajectory,
  contextWindow,
  conversationId,
  activeIdx = null,
  onScrubActiveChange,
}: TrajectoryChartProps) {
  const points = trajectory?.points ?? [];
  const geom = useMemo(
    () => computeTrajectoryGeometry(trajectory, contextWindow),
    [trajectory, contextWindow],
  );

  const [scrubIdx, setScrubIdx] = useState<number | null>(null);
  const [pointerScrubbing, setPointerScrubbing] = useState(false);
  const [keyScrubbing, setKeyScrubbing] = useState(false);
  const dragPointerIdRef = useRef<number | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const keyScrubbingRef = useRef(false);
  keyScrubbingRef.current = keyScrubbing;
  const onScrubActiveChangeRef = useRef(onScrubActiveChange);
  onScrubActiveChangeRef.current = onScrubActiveChange;
  const isFirstRenderRef = useRef(true);

  const hasControlledActiveIdx =
    geom !== null && activeIdx !== null && activeIdx >= 0 && activeIdx < geom.coords.length;
  const isInteractiveScrubbing =
    geom !== null && (pointerScrubbing || keyScrubbing) && scrubIdx !== null;
  const isScrubbing = isInteractiveScrubbing || hasControlledActiveIdx;

  useEffect(() => {
    onScrubActiveChange?.(geom !== null && (pointerScrubbing || keyScrubbing));
  }, [geom, pointerScrubbing, keyScrubbing, onScrubActiveChange]);

  useEffect(() => {
    return () => {
      onScrubActiveChangeRef.current?.(false);
    };
  }, []);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    dragPointerIdRef.current = null;
    setPointerScrubbing(false);
    setKeyScrubbing(false);
    setScrubIdx(null);
  }, [conversationId, trajectory]);

  useEffect(() => {
    const onBlur = () => {
      dragPointerIdRef.current = null;
      setPointerScrubbing(false);
      setKeyScrubbing(false);
      setScrubIdx(null);
    };
    const onDocLeave = () => {
      if (dragPointerIdRef.current !== null) return;
      setPointerScrubbing(false);
      if (!keyScrubbingRef.current) setScrubIdx(null);
    };
    window.addEventListener("blur", onBlur);
    document.documentElement.addEventListener("pointerleave", onDocLeave);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.documentElement.removeEventListener("pointerleave", onDocLeave);
    };
  }, []);

  if (points.length === 0) {
    return <div className="traj-empty">No turn trajectory data recorded yet.</div>;
  }

  const firstPoint = points[0];
  if (points.length < 2 || !geom) {
    return (
      <div className="traj-single">
        <span className="traj-single-text">{formatTrajectoryReadout(firstPoint)}</span>
      </div>
    );
  }

  const { coords, maxY } = geom;
  const effectiveIdx = isInteractiveScrubbing
    ? scrubIdx
    : hasControlledActiveIdx
      ? activeIdx
      : coords.length - 1;
  const focusIdx =
    effectiveIdx !== null
      ? Math.max(0, Math.min(coords.length - 1, effectiveIdx))
      : coords.length - 1;
  const focusCoord = coords[focusIdx];
  if (!focusCoord) return null;

  const readoutText = formatTrajectoryReadout(focusCoord.pt);
  const activePoly = coords.map((c) => `${c.x.toFixed(1)},${c.yActive.toFixed(1)}`).join(" ");
  const firstCoord = coords[0];
  const lastCoord = coords[coords.length - 1];
  const baseLineY = PLOT_H.toFixed(1);
  const cacheAreaPath =
    firstCoord && lastCoord
      ? [
          `M ${firstCoord.x.toFixed(1)} ${baseLineY}`,
          ...coords.map((c) => `L ${c.x.toFixed(1)} ${c.yCache.toFixed(1)}`),
          `L ${lastCoord.x.toFixed(1)} ${baseLineY}`,
          "Z",
        ].join(" ")
      : "";

  const gridLevels = [
    { frac: 1, val: maxY },
    { frac: 0.5, val: Math.round(maxY / 2) },
    { frac: 0, val: 0 },
  ];

  const showThreshold =
    contextWindow !== null &&
    contextWindow !== undefined &&
    contextWindow > 0 &&
    contextWindow * 0.75 <= maxY;
  const thresholdFrac = showThreshold ? (contextWindow * 0.75) / maxY : 0;
  const y75 = (PLOT_H - thresholdFrac * PLOT_H).toFixed(1);
  const thresholdTopPct = ((1 - thresholdFrac) * 100).toFixed(2);

  const scrubAtClientX = (clientX: number) => {
    const el = scrubberRef.current;
    if (!el) return;
    const idx = findNearestTrajectoryIndex(coords, clientX, el.getBoundingClientRect());
    if (idx >= 0) {
      setPointerScrubbing(true);
      setScrubIdx(idx);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
    const hadDrag = dragPointerIdRef.current !== null;
    const el = scrubberRef.current;
    if (hadDrag && el) {
      try {
        if (el.hasPointerCapture?.(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if pointer capture already released
      }
    }
    dragPointerIdRef.current = null;
    if (!hadDrag && !pointerScrubbing) return;

    if (!cancelled && e.pointerType === "mouse" && el) {
      const rect = el.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (inside) {
        scrubAtClientX(e.clientX);
        return;
      }
    }
    setPointerScrubbing(false);
    if (!keyScrubbing) {
      setScrubIdx(null);
    }
  };

  const lastPt = points[points.length - 1];

  return (
    <div className="traj-wrap">
      <div
        className="traj-readout"
        data-slot="traj-readout"
        data-scrubbing={isScrubbing ? "true" : "false"}
      >
        {readoutText}
      </div>
      <div className="traj-chart">
        <div className="traj-y-axis" aria-hidden="true">
          {gridLevels.map(({ frac, val }) => (
            <span className="traj-y-label" key={frac}>
              {formatTokens(val)}
            </span>
          ))}
        </div>
        <div
          ref={scrubberRef}
          className="traj-plot"
          id="traj-scrubber"
          data-slot="traj-scrubber"
          tabIndex={0}
          role="slider"
          aria-label="Context growth trajectory"
          aria-describedby="traj-desc"
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={focusIdx + 1}
          aria-valuetext={readoutText}
          onPointerDown={(e) => {
            if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
            dragPointerIdRef.current = e.pointerId;
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId);
            } catch {
              // Ignore synthetic events without active pointerId
            }
            scrubAtClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (dragPointerIdRef.current !== null) {
              if (e.pointerId !== dragPointerIdRef.current) return;
              scrubAtClientX(e.clientX);
              return;
            }
            if (e.pointerType !== "mouse") return;
            scrubAtClientX(e.clientX);
          }}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          onLostPointerCapture={(e) => finishDrag(e, true)}
          onPointerLeave={() => {
            if (dragPointerIdRef.current !== null) return;
            setPointerScrubbing(false);
            if (!keyScrubbing) setScrubIdx(null);
          }}
          onFocus={() => {
            if (scrubIdx === null) setScrubIdx(coords.length - 1);
            setKeyScrubbing(true);
          }}
          onBlur={() => {
            if (dragPointerIdRef.current === null) {
              setPointerScrubbing(false);
              setKeyScrubbing(false);
              setScrubIdx(null);
            } else {
              setKeyScrubbing(false);
            }
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            const len = coords.length;
            const computeNextIdx = (cur: number): number | null => {
              const clampIndex = (idx: number) => Math.max(0, Math.min(len - 1, idx));
              if (e.key === "ArrowLeft" || e.key === "ArrowDown") return clampIndex(cur - 1);
              if (e.key === "ArrowRight" || e.key === "ArrowUp") return clampIndex(cur + 1);
              if (e.key === "PageDown") return clampIndex(cur - 10);
              if (e.key === "PageUp") return clampIndex(cur + 10);
              if (e.key === "Home") return 0;
              if (e.key === "End") return len - 1;
              return null;
            };
            if (computeNextIdx(0) !== null) {
              e.preventDefault();
              setKeyScrubbing(true);
              setScrubIdx((prev) => computeNextIdx(prev !== null ? prev : len - 1));
              return;
            }
            if (e.key === "Escape" && dragPointerIdRef.current === null && isInteractiveScrubbing) {
              e.preventDefault();
              setPointerScrubbing(false);
              setKeyScrubbing(false);
              setScrubIdx(null);
            }
          }}
        >
          <svg
            className="traj-svg"
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            {gridLevels.map(({ frac }) => {
              const y = (PLOT_H * (1 - frac)).toFixed(1);
              return <line key={frac} className="traj-grid" x1="0" y1={y} x2={PLOT_W} y2={y} />;
            })}
            {showThreshold && (
              <line className="traj-threshold" x1="0" y1={y75} x2={PLOT_W} y2={y75} />
            )}
            <path className="traj-cache-area" d={cacheAreaPath} />
            {coords.map((c, i) => {
              if (c.pt.kind !== "checkpoint_peak") return null;
              const next = coords[i + 1];
              const lineX =
                next && next.pt.kind === "checkpoint_baseline"
                  ? ((c.x + next.x) / 2).toFixed(1)
                  : Math.min(PLOT_W, c.x + 4).toFixed(1);
              return (
                <line
                  key={`cp-${c.pt.turn}`}
                  className="traj-cp-line"
                  x1={lineX}
                  y1="0"
                  x2={lineX}
                  y2={baseLineY}
                />
              );
            })}
            <polyline className="traj-active-line" points={activePoly} />
            <line
              className="traj-crosshair"
              data-slot="traj-crosshair"
              data-active={isScrubbing ? "true" : "false"}
              x1={focusCoord.x.toFixed(1)}
              y1="0"
              x2={focusCoord.x.toFixed(1)}
              y2={PLOT_H}
            />
          </svg>
          {coords.map((c) => {
            if (c.pt.kind === "checkpoint_peak") {
              return (
                <span
                  key={`pk-${c.pt.turn}`}
                  className="traj-cp-peak"
                  aria-hidden="true"
                  style={{ left: `${c.xPct.toFixed(2)}%`, top: `${c.yActivePct.toFixed(2)}%` }}
                />
              );
            }
            if (c.pt.kind === "checkpoint_baseline") {
              return (
                <span
                  key={`bs-${c.pt.turn}`}
                  className="traj-cp-base"
                  aria-hidden="true"
                  style={{ left: `${c.xPct.toFixed(2)}%`, top: `${c.yActivePct.toFixed(2)}%` }}
                />
              );
            }
            return null;
          })}
          <span
            className="traj-cache-dot"
            data-slot="traj-cache-dot"
            data-active={isScrubbing ? "true" : "false"}
            aria-hidden="true"
            style={{
              left: `${focusCoord.xPct.toFixed(2)}%`,
              top: `${focusCoord.yCachePct.toFixed(2)}%`,
            }}
          />
          <span
            className="traj-active-dot"
            data-slot="traj-active-dot"
            data-active={isScrubbing ? "true" : "false"}
            aria-hidden="true"
            style={{
              left: `${focusCoord.xPct.toFixed(2)}%`,
              top: `${focusCoord.yActivePct.toFixed(2)}%`,
            }}
          />
          {showThreshold && (
            <span
              className="traj-threshold-lbl"
              aria-hidden="true"
              style={{ top: `${thresholdTopPct}%` }}
            >
              75%
            </span>
          )}
        </div>
        <div className="traj-x-axis" aria-hidden="true">
          <span className="traj-x-label">Turn {firstPoint?.turn ?? 1}</span>
          <span className="traj-x-label">Turn {lastPt?.turn ?? points.length}</span>
        </div>
        <span className="sr-only" id="traj-desc">
          Active prompt tokens and cached input tokens across {points.length} sampled turns. Use
          arrow keys or Page Up and Page Down to inspect turns, Home or End to jump, and Escape to
          reset.
        </span>
      </div>
      <div className="traj-legend">
        <span className="traj-legend-item">
          <span className="traj-legend-dot traj-legend-active" />
          Active prompt
        </span>
        <span className="traj-legend-item">
          <span className="traj-legend-dot traj-legend-cache" />
          Cache read
        </span>
        {(trajectory?.checkpointCount ?? 0) > 0 && (
          <span className="traj-legend-item">
            <span className="traj-legend-dot traj-legend-cp" />
            Compaction
          </span>
        )}
      </div>
      {trajectory?.isBounded && (
        <p className="traj-caption">
          Showing Turn 1, checkpoint milestones, and last 120 active-epoch turns of{" "}
          {trajectory.totalTurnCount}
        </p>
      )}
    </div>
  );
}
