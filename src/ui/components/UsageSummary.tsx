import { useState } from "react";
import type { ConversationDetail, LocalInventory } from "../../contracts.ts";
import { formatExactNumber, formatPercent, formatTokens } from "../format.ts";
import { cn } from "../lib/utils.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip.tsx";

interface MetricRowProps {
  segId?: string;
  swatchClass: string;
  label: string;
  tipId?: string;
  tipText?: string;
  tokensSlot?: string;
  tokensText: string;
  pctSlot?: string;
  pctText: string;
  pctMuted?: boolean;
  isHighlighted?: boolean;
  onHighlight?: (segId: string | null) => void;
}

function MetricRow({
  segId,
  swatchClass,
  label,
  tipId,
  tipText,
  tokensSlot,
  tokensText,
  pctSlot,
  pctText,
  pctMuted = false,
  isHighlighted = false,
  onHighlight,
}: MetricRowProps) {
  return (
    <li
      className={cn("row", isHighlighted && "is-highlighted")}
      data-seg-id={segId}
      onPointerEnter={() => {
        if (segId && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) {
          onHighlight?.(segId);
        }
      }}
      onPointerLeave={() => {
        if (segId && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) {
          onHighlight?.(null);
        }
      }}
      onFocus={() => {
        if (segId) onHighlight?.(segId);
      }}
      onBlur={(e) => {
        if (segId && !e.currentTarget.contains(e.relatedTarget)) {
          onHighlight?.(null);
        }
      }}
    >
      <span className={cn("swatch", swatchClass)} aria-hidden="true" />
      <div className="row-label-wrap">
        {tipId && tipText ? (
          <Tooltip>
            <TooltipTrigger className="tip-trigger" id={`trigger-${tipId}`}>
              <span className="tip-trigger-text">{label}</span>
            </TooltipTrigger>
            <TooltipContent id={tipId} data-tip-slot={tipId}>
              {tipText}
            </TooltipContent>
          </Tooltip>
        ) : (
          <span className="row-label">{label}</span>
        )}
      </div>
      <span className="row-tokens" data-slot={tokensSlot}>
        {tokensText}
      </span>
      <span className={cn("row-pct", pctMuted && "muted")} data-slot={pctSlot}>
        {pctText}
      </span>
    </li>
  );
}

export interface UsageSummaryProps {
  current: ConversationDetail | null;
  inventory: LocalInventory | null | undefined;
}

export function UsageSummary({ current, inventory }: UsageSummaryProps) {
  const [highlightedSegId, setHighlightedSegId] = useState<string | null>(null);

  const exact = current?.exact;
  const model = current?.model;
  const hasWindow =
    model?.contextWindow !== null && model?.contextWindow !== undefined && model.contextWindow > 0;
  const hasUsageData = Boolean(current?.hasUsageData && exact);

  const usedHeadline =
    exact && exact.usedPercent !== null
      ? `${Math.round(exact.usedPercent)}% used`
      : hasUsageData && exact
        ? `${formatTokens(exact.activeTokens)} active`
        : "No turns yet";

  const fractionText =
    hasUsageData && exact
      ? `${formatTokens(exact.activeTokens)} / ${hasWindow && model?.contextWindow ? formatTokens(model.contextWindow) : "?"}`
      : "0 / —";

  const denom =
    hasUsageData && exact
      ? hasWindow && model?.contextWindow
        ? Math.max(model.contextWindow, exact.activeTokens)
        : exact.activeTokens
      : 1;

  const freePct =
    hasWindow && hasUsageData && exact && model?.contextWindow
      ? (exact.freePercent ??
        (model.contextWindow > 0
          ? Math.max(0, ((exact.freeTokens || 0) / model.contextWindow) * 100)
          : null))
      : null;

  const mcpInfo = inventory?.mcp;
  const mcpEst = mcpInfo
    ? mcpInfo.activeToolCount > 0
      ? mcpInfo.activeEstTokens
      : mcpInfo.totalCachedEstTokens
    : 0;
  const rulesInfo = inventory?.rules;
  const skillsInfo = inventory?.skills;

  const mcpScopeLabel = mcpInfo
    ? mcpInfo.activeToolCount > 0
      ? `Local estimate (~bytes/4) across ${mcpInfo.activeServerCount} configured MCP servers (${mcpInfo.activeToolCount} tools; ${mcpInfo.totalCachedToolCount} total cached on disk). Antigravity loads lazy schemas on demand.`
      : `Local estimate (~bytes/4) across ${mcpInfo.cachedServerCount} cached MCP schema directories (${mcpInfo.totalCachedToolCount} tools) under ~/.gemini/antigravity/mcp.`
    : "";

  const positiveSegments =
    hasUsageData && exact && exact.activeTokens > 0
      ? (current?.segments ?? []).filter((seg) => seg.tokens > 0)
      : [];

  return (
    <>
      <div className="usage-block">
        <div className="usage-summary">
          <span className="usage-percent" data-slot="used-headline">
            {usedHeadline}
          </span>
          <span className="usage-fraction" data-slot="fraction-text">
            {fractionText}
          </span>
        </div>
        <div
          className={cn("bar-track", highlightedSegId && "has-highlight")}
          role="img"
          aria-label={`Context usage bar: ${usedHeadline}, ${fractionText}`}
        >
          {positiveSegments.map((seg) => {
            const widthPct = denom > 0 ? Math.max(0.6, (seg.tokens / denom) * 100) : 0;
            return (
              <span
                key={seg.id}
                className={cn(
                  "bar-segment",
                  `bar-${seg.colorKey}`,
                  highlightedSegId === seg.id && "is-highlighted",
                )}
                data-seg-id={seg.id}
                style={{ width: `${widthPct.toFixed(2)}%` }}
                title={`${seg.label}: ${formatTokens(seg.tokens)}`}
              />
            );
          })}
        </div>
      </div>

      {hasUsageData && exact ? (
        <ul className="rows" role="list">
          {(current?.segments ?? []).map((seg) => (
            <MetricRow
              key={seg.id}
              segId={seg.id}
              swatchClass={`swatch-${seg.colorKey}`}
              label={seg.label}
              tipId={seg.detail ? `tip-seg-${seg.id}` : undefined}
              tipText={
                seg.detail
                  ? `${seg.detail} Exact total active prompt is ${formatExactNumber(exact.activeTokens)} tokens.`
                  : undefined
              }
              tokensSlot={`seg-tok-${seg.id}`}
              tokensText={formatTokens(seg.tokens)}
              pctSlot={`seg-pct-${seg.id}`}
              pctText={seg.percent !== null ? formatPercent(seg.percent) : "—"}
              pctMuted={seg.percent === null}
              isHighlighted={highlightedSegId === seg.id}
              onHighlight={setHighlightedSegId}
            />
          ))}
          {hasWindow && model?.contextWindow && (
            <MetricRow
              swatchClass="swatch-free"
              label="Free space"
              tipId="tip-free-space"
              tipText={`Remaining capacity before ${formatExactNumber(model.contextWindow)} tokens (${model.windowSource}). Antigravity may compact earlier automatically.`}
              tokensSlot="free-tok"
              tokensText={formatTokens(exact.freeTokens)}
              pctSlot="free-pct"
              pctText={formatPercent(freePct)}
            />
          )}
        </ul>
      ) : (
        <div className="empty-state">No planner token usage recorded in this conversation yet.</div>
      )}

      {(hasUsageData || mcpInfo || (rulesInfo && skillsInfo)) && (
        <ul className="rows rows-secondary" role="list">
          {hasUsageData && exact && (
            <MetricRow
              swatchClass="swatch-muted"
              label="Prompt cache hit"
              tipId="tip-cache-hit"
              tipText={`Exact transcript counter: ${formatExactNumber(exact.cacheReadTokens)} cached + ${formatExactNumber(exact.inputTokens)} uncached input = ${formatExactNumber(exact.activeTokens)} active tokens (${exact.cacheHitPercent}% cached).`}
              tokensSlot="cache-tok"
              tokensText={formatTokens(exact.cacheReadTokens)}
              pctText="—"
              pctMuted
            />
          )}
          {mcpInfo && (
            <MetricRow
              swatchClass="swatch-muted"
              label="MCP tools (deferred est.)"
              tipId="tip-mcp-deferred"
              tipText={mcpScopeLabel}
              tokensSlot="mcp-tok"
              tokensText={formatTokens(mcpEst)}
              pctText="—"
              pctMuted
            />
          )}
          {rulesInfo && skillsInfo && (
            <MetricRow
              swatchClass="swatch-muted"
              label="Rules & skill index (est.)"
              tipId="tip-rules-skills"
              tipText={`Local estimate (~bytes/4) for ${rulesInfo.count} rule files (${formatTokens(rulesInfo.estTokens)}) plus progressive-disclosure headers of ${skillsInfo.count} discovered skills (${formatTokens(skillsInfo.estIndexTokens)}).`}
              tokensSlot="rules-skills-tok"
              tokensText={formatTokens(rulesInfo.estTokens + skillsInfo.estIndexTokens)}
              pctText="—"
              pctMuted
            />
          )}
        </ul>
      )}
    </>
  );
}
