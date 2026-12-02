import { ChevronDown, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import type {
  ConversationDetail,
  LocalInventory,
  McpServerInventoryEntry,
  ServiceStatus,
} from "../../contracts.ts";
import {
  formatExactNumber,
  formatPercent,
  formatRelativeTime,
  formatServiceStatus,
  formatSkillsScope,
  formatTokens,
} from "../format.ts";
import { cn } from "../lib/utils.ts";
import { TrajectoryChart } from "./TrajectoryChart.tsx";
import { Badge } from "./ui/badge.tsx";
import { Button } from "./ui/button.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./ui/collapsible.tsx";
import { Skeleton } from "./ui/skeleton.tsx";

export type DrawerId = "trajectory" | "top-tools" | "artifacts" | "mcp" | "rules" | "exact";

interface DrawerSectionProps {
  drawerId: DrawerId;
  title: string;
  countLabel: string;
  countSlot?: string;
  card?: boolean;
  flushBody?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

function DrawerSection({
  drawerId,
  title,
  countLabel,
  countSlot,
  card = false,
  flushBody = false,
  open,
  onOpenChange,
  children,
}: DrawerSectionProps) {
  return (
    <Collapsible
      className={cn(card && "drawer-card")}
      data-drawer-id={drawerId}
      open={open}
      onOpenChange={onOpenChange}
    >
      <h2 className="drawer-heading">
        <CollapsibleTrigger>
          <ChevronDown className="drawer-chevron" aria-hidden="true" />
          <span>{title}</span>
          <span className="drawer-count" data-slot={countSlot}>
            {countLabel}
          </span>
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent>
        <div className={cn("drawer-body", flushBody && "drawer-body-flush")}>{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function McpGroup({
  heading,
  servers,
  active = false,
}: {
  heading: string;
  servers: readonly McpServerInventoryEntry[];
  active?: boolean;
}) {
  if (servers.length === 0) return null;
  return (
    <div className="drawer-group">
      <h3 className={cn("drawer-subhead", active && "drawer-subhead-active")}>
        {heading} ({servers.length})
      </h3>
      <ul className="sub-list" role="list">
        {servers.map((srv) => {
          const totalEst = formatTokens(srv.estSchemaTokens + srv.estInstructionTokens);
          const instrNote = srv.hasInstructions ? " · instructions" : "";
          return (
            <li className="sub-row" key={srv.name}>
              <span className="sub-row-name">{srv.name}</span>
              <span className="sub-row-meta" data-slot={`mcp-srv-${srv.name}`}>
                {srv.toolCount} tools · ~{totalEst}
                {instrNote}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface InspectorDrawersProps {
  current: ConversationDetail | null;
  inventory: LocalInventory | null | undefined;
  serviceStatus: ServiceStatus | null | undefined;
  allowOpenFile: boolean;
  isDrawerOpen: (id: DrawerId) => boolean;
  onToggleDrawer: (id: DrawerId, open: boolean) => void;
  onOpenFile: (uri: string) => void;
  onScrubActiveChange: (scrubbing: boolean) => void;
}

export function InspectorDrawers({
  current,
  inventory,
  serviceStatus,
  allowOpenFile,
  isDrawerOpen,
  onToggleDrawer,
  onOpenFile,
  onScrubActiveChange,
}: InspectorDrawersProps) {
  const exact = current?.exact;
  const model = current?.model;
  const mcpInfo = inventory?.mcp;
  const mcpHeaderCount =
    mcpInfo && mcpInfo.activeToolCount > 0
      ? `${mcpInfo.activeToolCount} / ${mcpInfo.totalCachedToolCount}`
      : String(mcpInfo?.totalCachedToolCount ?? 0);

  const allMcpServers = mcpInfo?.servers ?? [];
  const configuredServers = allMcpServers.filter((s) => s.active);
  const cachedServers = allMcpServers.filter((s) => !s.active);

  const rulesInfo = inventory?.rules;
  const skillsInfo = inventory?.skills;
  const topTools = current?.topTools ?? [];
  const maxToolShare = Math.max(...topTools.map((t) => t.sharePercent || 0), 1);
  const artifacts = current?.artifacts;

  return (
    <div className="drawers">
      {current?.hasUsageData && (
        <DrawerSection
          drawerId="trajectory"
          title="Trajectory"
          countLabel={
            current.trajectory ? `${current.trajectory.totalTurnCount} turns` : "Loading…"
          }
          card
          flushBody
          open={isDrawerOpen("trajectory")}
          onOpenChange={(open) => onToggleDrawer("trajectory", open)}
        >
          {current.trajectory ? (
            <TrajectoryChart
              conversationId={current.conversationId}
              trajectory={current.trajectory}
              contextWindow={model?.contextWindow}
              onScrubActiveChange={onScrubActiveChange}
            />
          ) : (
            <div className="traj-wrap" role="status" aria-label="Loading trajectory">
              <div className="traj-readout" aria-hidden="true">
                <Skeleton className="skel-traj-readout" />
              </div>
              <div className="traj-chart" aria-hidden="true">
                <div className="traj-y-axis">
                  <span className="traj-y-label">1M</span>
                  <span className="traj-y-label">500k</span>
                  <span className="traj-y-label">0</span>
                </div>
                <div className="traj-plot">
                  <Skeleton className="skel-traj-plot" />
                </div>
                <div className="traj-x-axis">
                  <Skeleton className="skel-traj-x" />
                  <Skeleton className="skel-traj-x" />
                </div>
              </div>
              <div className="traj-legend" aria-hidden="true">
                <Skeleton className="skel-traj-legend" />
              </div>
              {((exact?.turnCount ?? 0) > 120 || (exact?.checkpointCount ?? 0) > 0) && (
                <p className="traj-caption" aria-hidden="true">
                  <Skeleton className="skel-traj-caption" />
                </p>
              )}
              <span className="sr-only">Loading trajectory…</span>
            </div>
          )}
        </DrawerSection>
      )}

      {(current?.hasUsageData || current) && (
        <div className="detail-pair">
          {current?.hasUsageData && (
            <DrawerSection
              drawerId="top-tools"
              title="Top tools"
              countLabel={current.topTools ? String(topTools.length) : "…"}
              card
              open={isDrawerOpen("top-tools")}
              onOpenChange={(open) => onToggleDrawer("top-tools", open)}
            >
              {!current.topTools ? (
                <div role="status" aria-label="Loading tool attribution">
                  <ul className="tool-list" aria-hidden="true">
                    {[0, 1, 2].map((idx) => (
                      <li className="tool-row" key={idx}>
                        <div className="tool-row-top">
                          <Skeleton className="skel-tool-name" />
                          <Skeleton className="skel-tool-meta" />
                        </div>
                        <Skeleton className="skel-tool-bar" />
                      </li>
                    ))}
                  </ul>
                  <span className="sr-only">Loading tool attribution…</span>
                </div>
              ) : topTools.length === 0 ? (
                <div className="sub-empty">
                  No post-anchor tool calls attributed in this window.
                </div>
              ) : (
                <ul className="tool-list" role="list">
                  {topTools.map((t) => {
                    const width = Math.max(
                      4,
                      Math.min(100, ((t.sharePercent || 0) / maxToolShare) * 100),
                    );
                    return (
                      <li className="tool-row" key={t.name}>
                        <div className="tool-row-top">
                          <span className="tool-name">{t.name}</span>
                          <span className="tool-meta" data-slot={`tool-${t.name}`}>
                            {t.calls}x · ~{formatTokens(t.estTokens)} (
                            {formatPercent(t.sharePercent)})
                          </span>
                        </div>
                        <span className="tool-bar-track" aria-hidden="true">
                          <span
                            className="tool-bar-fill"
                            style={{ width: `${width.toFixed(1)}%` }}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </DrawerSection>
          )}

          {current && (
            <DrawerSection
              drawerId="artifacts"
              title="Artifacts"
              countLabel={
                artifacts
                  ? `${artifacts.count}${artifacts.count > 0 ? ` · ~${formatTokens(artifacts.totalEstTokens)}` : ""}`
                  : "…"
              }
              card
              open={isDrawerOpen("artifacts")}
              onOpenChange={(open) => onToggleDrawer("artifacts", open)}
            >
              {!artifacts ? (
                <div role="status" aria-label="Loading artifacts">
                  <ul className="sub-list" aria-hidden="true">
                    {[0, 1].map((idx) => (
                      <li className="sub-row" key={idx}>
                        <Skeleton className="skel-sub-name" />
                        <Skeleton className="skel-sub-meta" />
                      </li>
                    ))}
                  </ul>
                  <span className="sr-only">Loading artifacts…</span>
                </div>
              ) : artifacts.items.length === 0 ? (
                <div className="sub-empty">No markdown artifacts found for this thread.</div>
              ) : (
                <ul className="sub-list" role="list">
                  {artifacts.items.map((a) => (
                    <li className="sub-row" key={a.name}>
                      <span className="sub-row-name">{a.name}</span>
                      {a.userFacing && <Badge variant="accent">user-facing</Badge>}
                      <span className="sub-row-meta">~{formatTokens(a.estTokens)}</span>
                      {allowOpenFile && a.fileUri && (
                        <Button
                          variant="open-file"
                          data-open-file-uri={a.fileUri}
                          title={`Open ${a.name} in side pane`}
                          aria-label={`Open ${a.name} in side pane`}
                          onClick={() => onOpenFile(a.fileUri)}
                        >
                          <ExternalLink aria-hidden="true" />
                        </Button>
                      )}
                      {a.summary && <span className="sub-row-note">{a.summary}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </DrawerSection>
          )}
        </div>
      )}

      <DrawerSection
        drawerId="mcp"
        title="MCP tools"
        countLabel={mcpHeaderCount}
        countSlot="mcp-count"
        open={isDrawerOpen("mcp")}
        onOpenChange={(open) => onToggleDrawer("mcp", open)}
      >
        {allMcpServers.length > 0 ? (
          <>
            <McpGroup heading="Configured" servers={configuredServers} active />
            <McpGroup heading="Cached on disk" servers={cachedServers} />
          </>
        ) : (
          <div className="sub-row">
            <span>No local MCP schemas found.</span>
          </div>
        )}
      </DrawerSection>

      <DrawerSection
        drawerId="rules"
        title="Rules & skills"
        countLabel={String((rulesInfo?.count ?? 0) + (skillsInfo?.count ?? 0))}
        countSlot="rules-count"
        open={isDrawerOpen("rules")}
        onOpenChange={(open) => onToggleDrawer("rules", open)}
      >
        {inventory?.workspace?.path ? (
          <div className="ws-active-note">
            Workspace: <span className="ws-active-path">{inventory.workspace.path}</span> (
            {inventory.workspace.source})
          </div>
        ) : (
          <div className="ws-active-note">
            Workspace: Auto (none detected — pick a workspace above to scan project rules)
          </div>
        )}

        {rulesInfo && rulesInfo.items.length > 0 ? (
          <ul className="sub-list" role="list">
            {rulesInfo.items.map((r) => (
              <li className="sub-row" key={`${r.scope}:${r.name}`}>
                <span className="sub-row-name">{r.name}</span>
                {r.overPerFileCap && (
                  <Badge variant="warn" title="Exceeds 24 KB per-file cap">
                    &gt; 24 KB
                  </Badge>
                )}
                <span className="sub-row-meta" data-slot={`rule-${r.name}`}>
                  {r.scope} · ~{formatTokens(r.estTokens)}
                </span>
                {allowOpenFile && r.fileUri && (
                  <Button
                    variant="open-file"
                    data-open-file-uri={r.fileUri}
                    title={`Open ${r.name} in side pane`}
                    aria-label={`Open ${r.name} in side pane`}
                    onClick={() => onOpenFile(r.fileUri)}
                  >
                    <ExternalLink aria-hidden="true" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="sub-row">
            <span>No global, plugin, or workspace rules found.</span>
          </div>
        )}

        {skillsInfo && (
          <div className="drawer-group">
            <div className="sub-row">
              <span className="sub-row-name">Skill headers</span>
              <span className="sub-row-meta" data-slot="skills-meta">
                {skillsInfo.count} (~{formatTokens(skillsInfo.estIndexTokens)})
              </span>
              <span className="sub-row-note" data-slot="skills-scope">
                {formatSkillsScope(skillsInfo.byScope)}
              </span>
            </div>
          </div>
        )}
      </DrawerSection>

      {current?.hasUsageData && exact && (
        <DrawerSection
          drawerId="exact"
          title="Exact transcript counters"
          countLabel={`${exact.turnCount} turns`}
          countSlot="exact-turns"
          open={isDrawerOpen("exact")}
          onOpenChange={(open) => onToggleDrawer("exact", open)}
        >
          <dl className="kv-grid">
            <dt className="kv-key">Active prompt</dt>
            <dd className="kv-val" data-slot="kv-active">
              {formatExactNumber(exact.activeTokens)}
            </dd>
            <dt className="kv-key">Cache read</dt>
            <dd className="kv-val" data-slot="kv-cache">
              {formatExactNumber(exact.cacheReadTokens)} ({exact.cacheHitPercent}%)
            </dd>
            <dt className="kv-key">Uncached input</dt>
            <dd className="kv-val" data-slot="kv-uncached">
              {formatExactNumber(exact.inputTokens)}
            </dd>
            <dt className="kv-key">Last output</dt>
            <dd className="kv-val" data-slot="kv-last-out">
              {formatExactNumber(exact.lastOutputTokens)}
            </dd>
            <dt className="kv-key">Session output</dt>
            <dd className="kv-val" data-slot="kv-total-out">
              {formatExactNumber(exact.totalOutputTokens)}
            </dd>
            <dt className="kv-key">Cumulative input</dt>
            <dd className="kv-val" data-slot="kv-cum-input">
              {formatExactNumber(exact.cumulativeInputTokens)}
            </dd>
            <dt className="kv-key">Cumulative cache read</dt>
            <dd className="kv-val" data-slot="kv-cum-cache">
              {formatExactNumber(exact.cumulativeCacheReadTokens)}
            </dd>
            <dt className="kv-key">Cache invalidations</dt>
            <dd className="kv-val" data-slot="kv-cache-inv">
              {exact.cacheInvalidationCount ?? 0}
            </dd>
            <dt className="kv-key">Compactions</dt>
            <dd className="kv-val" data-slot="kv-compactions">
              {exact.checkpointCount}
            </dd>
            <dt className="kv-key">Model ID</dt>
            <dd className="kv-val" data-slot="kv-model">
              {model?.id || "—"}
            </dd>
            <dt className="kv-key">Service</dt>
            <dd className="kv-val" data-slot="kv-service">
              {formatServiceStatus(serviceStatus)}
            </dd>
            <dt className="kv-key">Updated</dt>
            <dd className="kv-val" data-slot="updated-rel">
              {formatRelativeTime(current.lastUpdated) || current.lastUpdated}
            </dd>
          </dl>
        </DrawerSection>
      )}
    </div>
  );
}
