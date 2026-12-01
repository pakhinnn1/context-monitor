import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  SCHEMA_VERSION,
  type AnalyzerPaths,
  type ArtifactItem,
  type ArtifactsSummary,
  type ContextSegment,
  type ContextSnapshot,
  type ConversationDetail,
  type ConversationFilter,
  type ConversationKind,
  type ConversationListResponse,
  type ConversationSort,
  type ConversationSummary,
  type KnownWorkspace,
  type ListKindFilter,
  type LocalInventory,
  type McpServerInventoryEntry,
  type ModelInfo,
  type RuleItem,
  type ServiceStatus,
  type SkillItem,
  type TopToolEntry,
  type TrajectoryData,
  type TrajectoryPoint,
  type TrajectoryPointKind,
  type WorkspaceResolution,
} from "./contracts.ts";

interface ModelCatalogEntry {
  prefix: string;
  label: string;
  limit: number | null;
  source: string;
  verified: boolean;
}

interface ServiceConversationInfo {
  title: string | null;
  runState: string | null;
  updateTime: string | null;
  projectId: string | null;
  parentConversationId: string | null;
  rootConversationId: string | null;
}

interface RawToolCall {
  name?: string;
  [key: string]: unknown;
}

export interface RawTranscriptRow {
  type?: string;
  content?: string;
  thinking?: string;
  model?: string;
  input_tokens?: number;
  cache_read_tokens?: number;
  output_tokens?: number;
  step_index?: number;
  created_at?: string;
  tool_calls?: RawToolCall[];
  [key: string]: unknown;
}

interface PlannerTurn {
  rowIndex: number;
  turn: number;
  row: RawTranscriptRow;
  inputTokens: number;
  cacheReadTokens: number;
  activeTokens: number;
  outputTokens: number;
}

interface CachedSummaryBase {
  requestTitle: string | null;
  modelId: string | null;
  modelName: string;
  activeTokens: number;
  contextWindow: number | null;
  usedPercent: number | null;
  turnCount: number;
  checkpointCount: number;
  lastUpdated: string;
}

interface SummaryCacheEntry {
  mtimeMs: number;
  base: CachedSummaryBase;
}

const MODEL_CATALOG: readonly ModelCatalogEntry[] = [
  {
    prefix: "gemini-4-neon",
    label: "Gemini 4 Neon",
    limit: 512_000,
    source: "Antigravity docs (up to 512k)",
    verified: true,
  },
  {
    prefix: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    limit: 1_000_000,
    source: "Model native spec (1M)",
    verified: false,
  },
  {
    prefix: "gemini-4-argon",
    label: "Gemini 4 Argon",
    limit: 1_000_000,
    source: "Model native spec (1M)",
    verified: false,
  },
  {
    prefix: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    limit: 1_000_000,
    source: "Model native spec (1M)",
    verified: false,
  },
  {
    prefix: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    limit: 1_000_000,
    source: "Model native spec (1M)",
    verified: false,
  },
  {
    prefix: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    limit: 1_000_000,
    source: "Model native spec (1M)",
    verified: false,
  },
  {
    prefix: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    limit: 1_000_000,
    source: "Model native spec (1M)",
    verified: false,
  },
  {
    prefix: "gemini-3.1-pro",
    label: "Gemini 3.1 Pro",
    limit: 1_000_000,
    source: "Model native spec (1M)",
    verified: false,
  },
  {
    prefix: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    limit: 1_000_000,
    source: "Anthropic docs (1M)",
    verified: true,
  },
  {
    prefix: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    limit: 1_000_000,
    source: "Anthropic docs (1M)",
    verified: true,
  },
  {
    prefix: "claude-opus-4-6",
    label: "Claude Opus 4.6",
    limit: 200_000,
    source: "Anthropic standard window (200k)",
    verified: true,
  },
  {
    prefix: "claude-sonnet-4-6",
    label: "Claude Sonnet 4.6",
    limit: 200_000,
    source: "Anthropic standard window (200k)",
    verified: true,
  },
  {
    prefix: "gpt-oss-120b",
    label: "GPT-OSS 120B",
    limit: null,
    source: "Window not verified locally",
    verified: false,
  },
];

const WORKSPACE_CUSTOMIZATION_DIRS = [".agents", ".agent", "_agents", "_agent"] as const;
const PER_FILE_RULE_BYTE_CAP = 24_000;
const SKILL_HEAD_READ_BYTES = 4096;
const TRAJECTORY_ACTIVE_EPOCH_CAP = 120;

// Lightweight mtime cache for parsed conversation summaries, keyed by resolved transcriptPath
const summaryCache = new Map<string, SummaryCacheEntry>();

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function resolvePaths({ geminiHome }: { geminiHome?: string } = {}): AnalyzerPaths {
  const resolvedGeminiHome =
    geminiHome || process.env.CONTEXT_MONITOR_GEMINI_HOME || path.join(os.homedir(), ".gemini");
  const antigravityDir = path.join(resolvedGeminiHome, "antigravity");
  const configDir = path.join(resolvedGeminiHome, "config");
  return {
    geminiHome: resolvedGeminiHome,
    antigravityDir,
    brainDir: path.join(antigravityDir, "brain"),
    annotationsDir: path.join(antigravityDir, "annotations"),
    mcpSchemasDir: path.join(antigravityDir, "mcp"),
    configDir,
    pluginsDir: path.join(configDir, "plugins"),
    projectsDir: path.join(configDir, "projects"),
    builtinSkillsDir: path.join(antigravityDir, "builtin", "skills"),
  };
}

export function isSafeSingleSegment(id: unknown): id is string {
  if (typeof id !== "string" || id.length === 0 || id === ".") return false;
  if (id.includes("..") || id.includes("/") || id.includes("\\") || id.includes("\0")) {
    return false;
  }
  return true;
}

export function validateWorkspaceDir(candidatePath: unknown): string | null {
  if (typeof candidatePath !== "string" || !candidatePath.trim()) return null;
  try {
    const real = fs.realpathSync(candidatePath.trim());
    const st = fs.statSync(real);
    if (!st.isDirectory()) return null;

    let realHome: string;
    try {
      realHome = fs.realpathSync(os.homedir());
    } catch {
      realHome = path.resolve(os.homedir());
    }

    if (real === path.parse(real).root || real === realHome) return null;
    return real;
  } catch {
    return null;
  }
}

export function resolveModelInfo(modelId: string | null | undefined): ModelInfo {
  if (!modelId || typeof modelId !== "string") {
    return {
      id: null,
      displayName: "Unknown model",
      contextWindow: null,
      windowSource: "No planner turns recorded yet",
      windowVerified: false,
    };
  }

  const lower = modelId.toLowerCase();
  const match = MODEL_CATALOG.find((entry) => lower.startsWith(entry.prefix));

  let effort = "";
  if (lower.endsWith("-xhigh")) effort = "Extra";
  else if (lower.endsWith("-high")) effort = "High";
  else if (lower.endsWith("-medium")) effort = "Medium";
  else if (lower.endsWith("-low")) effort = "Low";

  if (!match) {
    return {
      id: modelId,
      displayName: modelId,
      contextWindow: null,
      windowSource: "Unknown model window",
      windowVerified: false,
    };
  }

  return {
    id: modelId,
    displayName: effort ? `${match.label} (${effort})` : match.label,
    contextWindow: match.limit,
    windowSource: match.source,
    windowVerified: match.verified,
  };
}

function unescapePbtxtString(raw: string): string {
  return raw
    .replace(/\\"/g, '"')
    .replace(/\\n/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\\/g, "\\")
    .trim();
}

function readAnnotationInfo(
  conversationId: string,
  paths: AnalyzerPaths = resolvePaths(),
): { exists: boolean; title: string | null } {
  if (!isSafeSingleSegment(conversationId)) {
    return { exists: false, title: null };
  }
  const filePath = path.join(paths.annotationsDir, `${conversationId}.pbtxt`);
  try {
    const text = fs.readFileSync(filePath, "utf8");
    const m = text.match(/title:\s*"((?:[^"\\]|\\.)*)"/);
    const cleaned = m?.[1] ? unescapePbtxtString(m[1]) : "";
    return { exists: true, title: cleaned || null };
  } catch {
    return { exists: false, title: null };
  }
}

function classifyConversationKind(
  hasAnnotation: boolean,
  serviceInfo: ServiceConversationInfo | undefined,
): ConversationKind {
  if (serviceInfo?.parentConversationId) return "subagent";
  if (hasAnnotation || Boolean(serviceInfo)) return "interactive";
  return "background";
}

function extractRequestSnippet(content: unknown): string | null {
  if (!content || typeof content !== "string") return null;
  let body = content;
  const tagMatch = content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  if (tagMatch?.[1] !== undefined) {
    body = tagMatch[1];
  } else {
    body = body.replace(/^<USER_REQUEST>\s*/i, "").replace(/<\/USER_REQUEST>$/i, "");
  }
  const firstLine = body
    .split(/\r?\n/)
    .map((ln) => ln.trim())
    .find((ln) => ln.length > 0 && !ln.startsWith("<"));
  if (!firstLine) return null;
  const normalized = firstLine.replace(/\s+/g, " ");
  return normalized.length > 240 ? `${normalized.slice(0, 239)}…` : normalized;
}

export async function fetchConversationServiceTitles(
  maxCount = 200,
): Promise<{ map: Map<string, ServiceConversationInfo>; status: ServiceStatus }> {
  const lsAddress = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!lsAddress || !csrfToken) {
    return {
      map: new Map(),
      status: { reachable: false, reason: "missing_env", enrichedCount: 0 },
    };
  }

  const targetCount = Math.max(1, Math.min(200, Number(maxCount) || 200));
  const map = new Map<string, ServiceConversationInfo>();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 350);
  let page1Succeeded = false;
  let pageToken = "";

  try {
    for (let page = 0; page < 2 && map.size < targetCount; page += 1) {
      const body: { pageSize: number; includeArchived: boolean; pageToken?: string } = {
        pageSize: Math.min(100, targetCount - map.size),
        includeArchived: false,
      };
      if (pageToken) body.pageToken = pageToken;

      const res = await fetch(
        `http://${lsAddress}/product.v1.ConversationService/ListConversations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Connect-Protocol-Version": "1",
            "x-antigravity-csrf-token": csrfToken,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        },
      );

      if (!res.ok) {
        return page1Succeeded
          ? { map, status: { reachable: true, reason: "partial", enrichedCount: map.size } }
          : {
              map: new Map(),
              status: { reachable: false, reason: "http_error", enrichedCount: 0 },
            };
      }

      const data = asRecord(await res.json());
      const conversations = Array.isArray(data?.conversations) ? data.conversations : [];
      for (const rawConv of conversations) {
        const conv = asRecord(rawConv);
        if (!conv || typeof conv.id !== "string" || !conv.id) continue;
        const annotations = asRecord(conv.annotations);
        const state = asRecord(conv.state);
        const metadata = asRecord(conv.metadata);
        const annTitle = typeof annotations?.title === "string" ? annotations.title.trim() : "";
        const sumTitle = typeof state?.summary === "string" ? state.summary.trim() : "";
        const title = annTitle || sumTitle || null;
        map.set(conv.id, {
          title,
          runState: typeof state?.runState === "string" ? state.runState : null,
          updateTime: typeof state?.updateTime === "string" ? state.updateTime : null,
          projectId: typeof metadata?.projectId === "string" ? metadata.projectId : null,
          parentConversationId:
            typeof metadata?.parentConversationId === "string"
              ? metadata.parentConversationId
              : null,
          rootConversationId:
            typeof metadata?.rootConversationId === "string" ? metadata.rootConversationId : null,
        });
      }

      page1Succeeded = true;
      pageToken = typeof data?.nextPageToken === "string" ? data.nextPageToken : "";
      if (!pageToken) break;
    }

    return {
      map,
      status: { reachable: true, reason: "ok", enrichedCount: map.size },
    };
  } catch {
    return page1Succeeded
      ? { map, status: { reachable: true, reason: "partial", enrichedCount: map.size } }
      : {
          map: new Map(),
          status: { reachable: false, reason: "timeout_or_network", enrichedCount: 0 },
        };
  } finally {
    clearTimeout(timeout);
  }
}

function parseJsonlFile(filePath: string): RawTranscriptRow[] {
  const text = fs.readFileSync(filePath, "utf8");
  const rows: RawTranscriptRow[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed: unknown = JSON.parse(line);
      const record = asRecord(parsed);
      if (record) rows.push(record as RawTranscriptRow);
    } catch {
      // Skip partial trailing line if currently being written
    }
  }
  return rows;
}

function serializedToolCallChars(call: unknown): number {
  try {
    return JSON.stringify(call).length;
  } catch {
    return 120;
  }
}

function estimateAgentTextChars(row: RawTranscriptRow): number {
  let chars = 0;
  if (typeof row.content === "string") chars += row.content.length;
  if (typeof row.thinking === "string") chars += row.thinking.length;
  return chars;
}

function estimateToolCallsChars(row: RawTranscriptRow): number {
  if (!Array.isArray(row.tool_calls) || row.tool_calls.length === 0) return 0;
  let chars = 0;
  for (const call of row.tool_calls) {
    chars += serializedToolCallChars(call);
  }
  return chars;
}

function estimateRowChars(row: RawTranscriptRow): number {
  return estimateAgentTextChars(row) + estimateToolCallsChars(row);
}

function allocateProportionally<K extends string>(
  total: number,
  weights: Record<K, number>,
): Record<K, number> {
  const keys = Object.keys(weights) as K[];
  const result = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  const entries = keys.filter((k) => weights[k] > 0).map((k) => [k, weights[k]] as const);
  if (total <= 0 || entries.length === 0) {
    return result;
  }
  const weightSum = entries.reduce((acc, [, w]) => acc + w, 0);
  const remainders: { key: K; frac: number }[] = [];
  let assigned = 0;

  for (const [key, w] of entries) {
    const exact = (total * w) / weightSum;
    const floored = Math.floor(exact);
    result[key] = floored;
    assigned += floored;
    remainders.push({ key, frac: exact - floored });
  }

  const leftover = total - assigned;
  remainders.sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < leftover && i < remainders.length; i += 1) {
    const rem = remainders[i];
    if (rem) {
      result[rem.key] += 1;
    }
  }
  return result;
}

function allocatePercentageTenths<K extends string>(
  items: readonly { key: K; rawTenths: number }[],
  totalTenths: number,
): Record<K, number> {
  const result = Object.fromEntries(items.map((item) => [item.key, 0])) as Record<K, number>;
  const positive = items.filter((item) => item.rawTenths > 0);
  if (totalTenths <= 0 || positive.length === 0) return result;

  const remainders: { key: K; frac: number; rawTenths: number; idx: number }[] = [];
  let assigned = 0;
  for (let i = 0; i < positive.length; i += 1) {
    const item = positive[i];
    if (!item) continue;
    const floored = Math.floor(item.rawTenths);
    result[item.key] = floored;
    assigned += floored;
    remainders.push({
      key: item.key,
      frac: item.rawTenths - floored,
      rawTenths: item.rawTenths,
      idx: i,
    });
  }

  const leftover = Math.max(0, totalTenths - assigned);
  remainders.sort((a, b) => b.frac - a.frac || b.rawTenths - a.rawTenths || a.idx - b.idx);
  for (let i = 0; i < leftover; i += 1) {
    const target = remainders[i % remainders.length];
    if (target) {
      result[target.key] += 1;
    }
  }
  return result;
}

function loadBestTranscriptRows(
  conversationId: string,
  compactPath: string,
  paths: AnalyzerPaths = resolvePaths(),
): { rows: RawTranscriptRow[]; usedFullTranscript: boolean } {
  if (isSafeSingleSegment(conversationId)) {
    const fullPath = path.join(
      paths.brainDir,
      conversationId,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    try {
      const stat = fs.statSync(fullPath);
      // Use full transcript for better proportional weights when size is modest (<= 4 MiB)
      if (stat.isFile() && stat.size > 0 && stat.size <= 4 * 1024 * 1024) {
        return {
          rows: parseJsonlFile(fullPath),
          usedFullTranscript: true,
        };
      }
    } catch {
      // Fall back to compact transcript.jsonl
    }
  }
  return {
    rows: parseJsonlFile(compactPath),
    usedFullTranscript: false,
  };
}

const TRAJECTORY_KIND_PRIORITY: Record<TrajectoryPointKind, number> = {
  checkpoint_peak: 3,
  checkpoint_baseline: 2,
  turn: 1,
};

function toTrajectoryPoint(pt: PlannerTurn, kind: TrajectoryPointKind): TrajectoryPoint {
  return {
    turn: pt.turn,
    stepIndex: typeof pt.row.step_index === "number" ? pt.row.step_index : pt.rowIndex,
    activeTokens: pt.activeTokens,
    inputTokens: pt.inputTokens,
    cacheReadTokens: pt.cacheReadTokens,
    outputTokens: pt.outputTokens,
    kind,
    createdAt: typeof pt.row.created_at === "string" ? pt.row.created_at : null,
  };
}

function buildTrajectory(
  plannerTurns: readonly PlannerTurn[],
  checkpointIndices: readonly number[],
): TrajectoryData {
  const totalTurnCount = plannerTurns.length;
  const checkpointCount = checkpointIndices.length;

  if (totalTurnCount === 0) {
    return {
      points: [],
      totalTurnCount: 0,
      checkpointCount,
      isBounded: false,
    };
  }

  if (checkpointCount === 0) {
    let isBounded = false;
    let points = plannerTurns.map((pt) => toTrajectoryPoint(pt, "turn"));
    if (points.length > TRAJECTORY_ACTIVE_EPOCH_CAP) {
      isBounded = true;
      const firstPt = points[0];
      points = firstPt
        ? [firstPt, ...points.slice(-(TRAJECTORY_ACTIVE_EPOCH_CAP - 1))]
        : points.slice(-TRAJECTORY_ACTIVE_EPOCH_CAP);
    }
    return {
      points,
      totalTurnCount,
      checkpointCount: 0,
      isBounded,
    };
  }

  const byTurn = new Map<number, TrajectoryPoint>();
  const upsertPoint = (point: TrajectoryPoint) => {
    const existing = byTurn.get(point.turn);
    if (
      !existing ||
      TRAJECTORY_KIND_PRIORITY[point.kind] > TRAJECTORY_KIND_PRIORITY[existing.kind]
    ) {
      byTurn.set(point.turn, point);
    }
  };

  const firstTurn = plannerTurns[0];
  if (firstTurn) {
    upsertPoint(toTrajectoryPoint(firstTurn, "turn"));
  }

  for (const cpIdx of checkpointIndices) {
    let peak: PlannerTurn | null = null;
    let baseline: PlannerTurn | null = null;
    for (const pt of plannerTurns) {
      if (pt.rowIndex < cpIdx) {
        peak = pt;
      } else if (pt.rowIndex > cpIdx && !baseline) {
        baseline = pt;
        break;
      }
    }
    if (peak) upsertPoint(toTrajectoryPoint(peak, "checkpoint_peak"));
    if (baseline) upsertPoint(toTrajectoryPoint(baseline, "checkpoint_baseline"));
  }

  const lastCpIdx = checkpointIndices[checkpointIndices.length - 1] ?? -1;
  const activeEpochTurns = plannerTurns.filter((pt) => pt.rowIndex > lastCpIdx);
  let isBounded = false;

  if (activeEpochTurns.length > 0) {
    let activePoints = activeEpochTurns.map((pt, idx) =>
      toTrajectoryPoint(pt, idx === 0 ? "checkpoint_baseline" : "turn"),
    );
    if (activePoints.length > TRAJECTORY_ACTIVE_EPOCH_CAP) {
      isBounded = true;
      const firstActive = activePoints[0];
      activePoints = firstActive
        ? [firstActive, ...activePoints.slice(-(TRAJECTORY_ACTIVE_EPOCH_CAP - 1))]
        : activePoints.slice(-TRAJECTORY_ACTIVE_EPOCH_CAP);
    }
    for (const point of activePoints) {
      upsertPoint(point);
    }
  }

  const points = Array.from(byTurn.values()).sort((a, b) => a.turn - b.turn);
  return {
    points,
    totalTurnCount,
    checkpointCount,
    isBounded,
  };
}

function buildTopTools(
  rows: readonly RawTranscriptRow[],
  anchorIdx: number,
  latestPlannerIdx: number,
  toolCallsTokens: number,
): TopToolEntry[] {
  if (toolCallsTokens <= 0 || latestPlannerIdx <= anchorIdx) return [];

  const statsByTool = new Map<string, { calls: number; weight: number }>();
  const ensureTool = (name: string) => {
    let entry = statsByTool.get(name);
    if (!entry) {
      entry = { calls: 0, weight: 0 };
      statsByTool.set(name, entry);
    }
    return entry;
  };

  for (let i = anchorIdx; i < latestPlannerIdx; i += 1) {
    const row = rows[i];
    if (
      !row ||
      row.type !== "PLANNER_RESPONSE" ||
      !Array.isArray(row.tool_calls) ||
      row.tool_calls.length === 0
    ) {
      continue;
    }

    const genericChars: number[] = [];
    for (let j = i + 1; j <= latestPlannerIdx; j += 1) {
      const r = rows[j];
      if (
        !r ||
        r.type === "PLANNER_RESPONSE" ||
        r.type === "USER_INPUT" ||
        r.type === "CHECKPOINT"
      ) {
        break;
      }
      if (r.type === "SYSTEM_MESSAGE" || r.type === "ERROR_MESSAGE") continue;
      if (r.type === "GENERIC") {
        genericChars.push(Math.max(1, estimateRowChars(r)));
      }
    }

    const callSizes = row.tool_calls.map((tc) => Math.max(1, serializedToolCallChars(tc)));

    if (genericChars.length === row.tool_calls.length) {
      for (let k = 0; k < row.tool_calls.length; k += 1) {
        const name = row.tool_calls[k]?.name || "unknown";
        const entry = ensureTool(name);
        entry.calls += 1;
        entry.weight += (callSizes[k] ?? 1) + (genericChars[k] ?? 1);
      }
    } else {
      const totalGeneric = genericChars.reduce((acc, v) => acc + v, 0);
      const totalCallSize = callSizes.reduce((acc, v) => acc + v, 0);
      for (let k = 0; k < row.tool_calls.length; k += 1) {
        const name = row.tool_calls[k]?.name || "unknown";
        const entry = ensureTool(name);
        const callSize = callSizes[k] ?? 1;
        const genShare = totalCallSize > 0 ? (totalGeneric * callSize) / totalCallSize : 0;
        entry.calls += 1;
        entry.weight += callSize + genShare;
      }
    }
  }

  const weightMap = Object.fromEntries(
    Array.from(statsByTool.entries()).map(([name, s]) => [name, s.weight]),
  );
  if (Object.keys(weightMap).length === 0) return [];

  const allocated = allocateProportionally(toolCallsTokens, weightMap);
  return Array.from(statsByTool.entries())
    .map(([name, s]) => {
      const estTokens = allocated[name] ?? 0;
      const sharePercent =
        toolCallsTokens > 0 ? Math.round((estTokens / toolCallsTokens) * 1000) / 10 : 0;
      return {
        name,
        calls: s.calls,
        estTokens,
        sharePercent,
      };
    })
    .sort((a, b) => {
      if (b.estTokens !== a.estTokens) return b.estTokens - a.estTokens;
      if (b.calls !== a.calls) return b.calls - a.calls;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 10);
}

export function scanConversationArtifacts(
  conversationId: string,
  paths: AnalyzerPaths = resolvePaths(),
): ArtifactsSummary {
  if (!isSafeSingleSegment(conversationId)) {
    return { count: 0, totalBytes: 0, totalEstTokens: 0, items: [] };
  }

  const convDir = path.join(paths.brainDir, conversationId);
  const allItems: ArtifactItem[] = [];
  let totalBytes = 0;

  try {
    for (const dirent of fs.readdirSync(convDir, { withFileTypes: true })) {
      if (!dirent.name.endsWith(".md")) continue;
      const fullPath = path.join(convDir, dirent.name);
      try {
        const st = fs.statSync(fullPath);
        if (!st.isFile()) continue;
        const fileUri = safeRealFileUri(fullPath, convDir);
        if (!fileUri) continue;

        const meta = asRecord(readJsonSafe(`${fullPath}.metadata.json`));
        const userFacing = Boolean(meta?.userFacing ?? meta?.UserFacing);
        const rawSummary = meta?.summary ?? meta?.Summary;
        let summary: string | null = null;
        if (typeof rawSummary === "string") {
          const collapsed = rawSummary.replace(/\s+/g, " ").trim();
          if (collapsed) {
            summary = collapsed.length > 160 ? `${collapsed.slice(0, 159)}…` : collapsed;
          }
        }

        totalBytes += st.size;
        allItems.push({
          name: dirent.name,
          bytes: st.size,
          estTokens: Math.round(st.size / 4),
          mtimeMs: st.mtimeMs,
          userFacing,
          summary,
          fileUri,
        });
      } catch {
        // Skip unreadable entries
      }
    }
  } catch {
    return { count: 0, totalBytes: 0, totalEstTokens: 0, items: [] };
  }

  allItems.sort((a, b) => {
    if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
    return a.name.localeCompare(b.name);
  });

  return {
    count: allItems.length,
    totalBytes,
    totalEstTokens: Math.round(totalBytes / 4),
    items: allItems.slice(0, 20),
  };
}

export interface AnalyzeTranscriptOptions {
  includeDetails?: boolean;
  kind?: ConversationKind;
  annotationTitle?: string | null;
  paths?: AnalyzerPaths;
}

export function analyzeTranscriptRows(
  conversationId: string,
  rows: readonly RawTranscriptRow[],
  mtimeIso: string,
  titleOverride: string | null,
  runState: string | null,
  usedFullTranscript: boolean,
  {
    includeDetails = true,
    kind = "interactive",
    annotationTitle,
    paths,
  }: AnalyzeTranscriptOptions = {},
): ConversationDetail {
  let firstUserRow: RawTranscriptRow | null = null;
  const checkpointIndices: number[] = [];
  const plannerTurns: PlannerTurn[] = [];
  let totalOutputTokens = 0;
  let cumulativeInputTokens = 0;
  let cumulativeCacheReadTokens = 0;
  let cacheInvalidationCount = 0;
  let prevPlannerCacheRead: number | null = null;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    if (row.type === "USER_INPUT" && !firstUserRow) {
      firstUserRow = row;
    } else if (row.type === "CHECKPOINT") {
      checkpointIndices.push(i);
      prevPlannerCacheRead = null;
    } else if (row.type === "PLANNER_RESPONSE") {
      const hasTokens =
        typeof row.input_tokens === "number" || typeof row.cache_read_tokens === "number";
      const outputTokens = typeof row.output_tokens === "number" ? row.output_tokens : 0;
      if (typeof row.output_tokens === "number") {
        totalOutputTokens += row.output_tokens;
      }
      if (hasTokens) {
        const turnInput = Number(row.input_tokens || 0);
        const turnCacheRead = Number(row.cache_read_tokens || 0);
        cumulativeInputTokens += turnInput;
        cumulativeCacheReadTokens += turnCacheRead;

        if (
          prevPlannerCacheRead !== null &&
          prevPlannerCacheRead > 0 &&
          (turnCacheRead === 0 || turnCacheRead <= prevPlannerCacheRead * 0.5)
        ) {
          cacheInvalidationCount += 1;
        }
        prevPlannerCacheRead = turnCacheRead;

        plannerTurns.push({
          rowIndex: i,
          turn: plannerTurns.length + 1,
          row,
          inputTokens: turnInput,
          cacheReadTokens: turnCacheRead,
          activeTokens: turnInput + turnCacheRead,
          outputTokens,
        });
      }
    }
  }

  const checkpointCount = checkpointIndices.length;
  const resolvedAnnotationTitle =
    annotationTitle !== undefined
      ? annotationTitle
      : readAnnotationInfo(conversationId, paths || resolvePaths()).title;
  const requestTitle = extractRequestSnippet(firstUserRow?.content);
  const title =
    titleOverride ||
    resolvedAnnotationTitle ||
    requestTitle ||
    `Thread ${conversationId.slice(0, 8)}`;

  const firstTurn = plannerTurns[0];
  const latestTurn = plannerTurns[plannerTurns.length - 1];
  if (!firstTurn || !latestTurn) {
    const model = resolveModelInfo(null);
    const emptyResult: ConversationDetail = {
      conversationId,
      title,
      kind,
      runState: runState || null,
      model,
      lastUpdated: mtimeIso,
      usedFullTranscript,
      exact: {
        activeTokens: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        cacheHitPercent: 0,
        lastOutputTokens: 0,
        totalOutputTokens: 0,
        postCheckpointOutputTokens: 0,
        turnCount: 0,
        checkpointCount,
        cumulativeInputTokens: 0,
        cumulativeCacheReadTokens: 0,
        cacheInvalidationCount: 0,
        freeTokens: null,
        freePercent: null,
        usedPercent: null,
      },
      segments: [],
      hasUsageData: false,
    };
    if (includeDetails) {
      emptyResult.trajectory = {
        points: [],
        totalTurnCount: 0,
        checkpointCount,
        isBounded: false,
      };
      emptyResult.topTools = [];
    }
    return emptyResult;
  }

  const firstPlannerIdx = firstTurn.rowIndex;
  const latestPlannerIdx = latestTurn.rowIndex;
  const latestPlanner = latestTurn.row;
  const lastCheckpointIdx =
    checkpointCount > 0 ? (checkpointIndices[checkpointCount - 1] ?? -1) : -1;

  let effectiveCheckpointIdx = -1;
  for (let i = checkpointIndices.length - 1; i >= 0; i -= 1) {
    const cpIdx = checkpointIndices[i];
    if (cpIdx !== undefined && cpIdx < latestPlannerIdx) {
      effectiveCheckpointIdx = cpIdx;
      break;
    }
  }

  const inputTokens = latestTurn.inputTokens;
  const cacheReadTokens = latestTurn.cacheReadTokens;
  const activeTokens = latestTurn.activeTokens;
  const lastOutputTokens = latestTurn.outputTokens;
  const cacheHitPercent =
    activeTokens > 0 ? Math.round((cacheReadTokens / activeTokens) * 1000) / 10 : 0;

  let postCheckpointOutputTokens = 0;
  for (let i = Math.max(0, lastCheckpointIdx + 1); i < rows.length; i += 1) {
    const r = rows[i];
    if (r && r.type === "PLANNER_RESPONSE" && typeof r.output_tokens === "number") {
      postCheckpointOutputTokens += r.output_tokens;
    }
  }

  const model = resolveModelInfo(latestPlanner.model);
  const contextWindow = model.contextWindow;
  const freeTokens = contextWindow !== null ? Math.max(0, contextWindow - activeTokens) : null;
  const usedPercent =
    contextWindow !== null && contextWindow > 0
      ? Math.round((activeTokens / contextWindow) * 1000) / 10
      : null;

  // Honest local category breakdown summing exactly to activeTokens
  const firstTotal = firstTurn.activeTokens;
  const firstUserRawEst = Math.round(estimateRowChars(firstUserRow || {}) / 4);
  const firstUserEst = Math.min(firstUserRawEst, Math.floor(firstTotal * 0.6));
  const turn1Baseline = Math.max(0, firstTotal - firstUserEst);

  let baselineEst = 0;
  let checkpointBufferEst = 0;
  let initialMessagesEst = 0;
  let anchorIdx = firstPlannerIdx;
  let anchorTotal = 0;

  if (effectiveCheckpointIdx === -1) {
    anchorIdx = firstPlannerIdx;
    baselineEst = Math.min(turn1Baseline, activeTokens);
    initialMessagesEst = Math.min(firstUserEst, Math.max(0, activeTokens - baselineEst));
    checkpointBufferEst = 0;
    anchorTotal = baselineEst + initialMessagesEst;
  } else {
    const postCpTurn = plannerTurns.find((t) => t.rowIndex > effectiveCheckpointIdx) ?? latestTurn;
    anchorIdx = postCpTurn.rowIndex;
    const postCpTotal = postCpTurn.activeTokens;
    baselineEst = Math.min(turn1Baseline, postCpTotal, activeTokens);
    checkpointBufferEst = Math.min(
      Math.max(0, postCpTotal - baselineEst),
      Math.max(0, activeTokens - baselineEst),
    );
    initialMessagesEst = 0;
    anchorTotal = baselineEst + checkpointBufferEst;
  }

  let toolCallChars = 0;
  let userMessageChars = 0;
  let agentResponseChars = 0;
  let systemMessageChars = 0;

  // A planner turn's output enters prompt context only on subsequent turns ([anchorIdx, latestPlannerIdx))
  for (let i = anchorIdx; i < latestPlannerIdx; i += 1) {
    const row = rows[i];
    if (!row) continue;
    if (row.type === "PLANNER_RESPONSE") {
      agentResponseChars += estimateAgentTextChars(row);
      toolCallChars += estimateToolCallsChars(row);
    } else if (i > anchorIdx) {
      const chars = Math.max(1, estimateRowChars(row));
      if (row.type === "GENERIC") {
        toolCallChars += chars;
      } else if (row.type === "USER_INPUT") {
        userMessageChars += chars;
      } else if (row.type === "SYSTEM_MESSAGE" || row.type === "ERROR_MESSAGE") {
        systemMessageChars += chars;
      }
    }
  }

  const deltaTokens = Math.max(0, activeTokens - anchorTotal);
  const hasWeights = toolCallChars + userMessageChars + agentResponseChars + systemMessageChars > 0;
  const deltaWeights = hasWeights
    ? {
        toolCalls: toolCallChars,
        userMessages: userMessageChars,
        agentResponses: agentResponseChars,
        systemMessages: systemMessageChars,
      }
    : {
        toolCalls: 0,
        userMessages: 0,
        agentResponses: deltaTokens > 0 ? 1 : 0,
        systemMessages: 0,
      };

  const allocated = allocateProportionally(deltaTokens, deltaWeights);
  const toolCallsTokens = allocated.toolCalls;
  const userMessagesTokens = initialMessagesEst + allocated.userMessages;
  const agentResponsesTokens = allocated.agentResponses;
  const systemMessagesTokens = allocated.systemMessages;

  const rawSegments: ContextSegment[] = [
    {
      id: "baseline",
      label: "System and baseline",
      tokens: baselineEst,
      percent: null,
      colorKey: "blue",
      kind: "estimated",
      detail:
        "Local estimate derived from Turn 1 prompt size minus the first user prompt. Covers system prompt, built-in tools, MCP index, rules, and skill headers.",
    },
    {
      id: "tool_calls",
      label: "Tool calls",
      tokens: toolCallsTokens,
      percent: null,
      colorKey: "orange",
      kind: "estimated",
      detail:
        effectiveCheckpointIdx >= 0
          ? "Local estimate allocating post-checkpoint prompt growth by tool call arguments and tool output character share."
          : "Local estimate allocating prompt growth since Turn 1 by tool call arguments and tool output character share.",
    },
    {
      id: "user_messages",
      label: "User messages",
      tokens: userMessagesTokens,
      percent: null,
      colorKey: "green",
      kind: "estimated",
      detail: "Local estimate covering user prompt text in the active context window.",
    },
    {
      id: "agent_responses",
      label: "Agent responses",
      tokens: agentResponsesTokens,
      percent: null,
      colorKey: "amber",
      kind: "estimated",
      detail:
        "Local estimate covering assistant replies and thinking content in the active context window.",
    },
  ];

  if (checkpointBufferEst > 0) {
    rawSegments.push({
      id: "checkpoint_buffer",
      label: "Checkpoint buffer",
      tokens: checkpointBufferEst,
      percent: null,
      colorKey: "violet",
      kind: "estimated",
      detail: `Local estimate of compacted conversation history carried forward after ${checkpointCount} checkpoint${checkpointCount === 1 ? "" : "s"}.`,
    });
  }

  if (systemMessagesTokens > 0) {
    rawSegments.push({
      id: "system_messages",
      label: "System messages",
      tokens: systemMessagesTokens,
      percent: null,
      colorKey: "slate",
      kind: "estimated",
      detail:
        "Local estimate allocating transcript system notifications and error messages in the active window.",
    });
  }

  let freePercent: number | null = null;
  let adjustedUsedPercent = usedPercent;
  if (contextWindow !== null && contextWindow > 0) {
    if (activeTokens <= contextWindow) {
      const allocItems: { key: string; rawTenths: number }[] = [
        ...rawSegments.map((seg) => ({
          key: seg.id,
          rawTenths: (seg.tokens / contextWindow) * 1000,
        })),
        { key: "free", rawTenths: ((freeTokens || 0) / contextWindow) * 1000 },
      ];
      const tenths = allocatePercentageTenths(allocItems, 1000);
      for (const seg of rawSegments) {
        seg.percent = (tenths[seg.id] ?? 0) / 10;
      }
      const freeTenths = tenths.free ?? 0;
      freePercent = freeTenths / 10;
      adjustedUsedPercent = (1000 - freeTenths) / 10;
    } else {
      const usedTenths = Math.round((activeTokens / contextWindow) * 1000);
      const allocItems = rawSegments.map((seg) => ({
        key: seg.id,
        rawTenths: (seg.tokens / contextWindow) * 1000,
      }));
      const tenths = allocatePercentageTenths(allocItems, usedTenths);
      for (const seg of rawSegments) {
        seg.percent = (tenths[seg.id] ?? 0) / 10;
      }
      freePercent = 0;
      adjustedUsedPercent = usedTenths / 10;
    }
  }

  const result: ConversationDetail = {
    conversationId,
    title,
    kind,
    runState: runState || null,
    model,
    lastUpdated: typeof latestPlanner.created_at === "string" ? latestPlanner.created_at : mtimeIso,
    usedFullTranscript,
    exact: {
      activeTokens,
      inputTokens,
      cacheReadTokens,
      cacheHitPercent,
      lastOutputTokens,
      totalOutputTokens,
      postCheckpointOutputTokens,
      turnCount: plannerTurns.length,
      checkpointCount,
      cumulativeInputTokens,
      cumulativeCacheReadTokens,
      cacheInvalidationCount,
      freeTokens,
      freePercent,
      usedPercent: adjustedUsedPercent,
    },
    segments: rawSegments,
    hasUsageData: true,
  };

  if (includeDetails) {
    result.trajectory = buildTrajectory(plannerTurns, checkpointIndices);
    result.topTools = buildTopTools(rows, anchorIdx, latestPlannerIdx, toolCallsTokens);
  }

  return result;
}

function summarizeConversationFast(
  conversationId: string,
  transcriptPath: string,
  mtimeMs: number,
  serviceInfo: ServiceConversationInfo | undefined,
  paths: AnalyzerPaths = resolvePaths(),
): ConversationSummary | null {
  const cacheKey = path.resolve(transcriptPath);
  const cached = summaryCache.get(cacheKey);
  let base: CachedSummaryBase | null = cached && cached.mtimeMs === mtimeMs ? cached.base : null;

  if (!base) {
    let firstUserRow: RawTranscriptRow | null = null;
    let latestPlanner: RawTranscriptRow | null = null;
    let checkpointCount = 0;
    let turnCount = 0;

    try {
      const text = fs.readFileSync(transcriptPath, "utf8");
      const lines = text.split("\n");
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (!line) continue;
        if (!firstUserRow && line.includes('"USER_INPUT"')) {
          try {
            const obj = asRecord(JSON.parse(line)) as RawTranscriptRow | null;
            if (obj?.type === "USER_INPUT") firstUserRow = obj;
          } catch {}
        } else if (line.includes('"CHECKPOINT"')) {
          try {
            const obj = asRecord(JSON.parse(line)) as RawTranscriptRow | null;
            if (obj?.type === "CHECKPOINT") checkpointCount += 1;
          } catch {}
        } else if (line.includes('"PLANNER_RESPONSE"')) {
          try {
            const obj = asRecord(JSON.parse(line)) as RawTranscriptRow | null;
            if (
              obj?.type === "PLANNER_RESPONSE" &&
              (typeof obj.input_tokens === "number" || typeof obj.cache_read_tokens === "number")
            ) {
              latestPlanner = obj;
              turnCount += 1;
            }
          } catch {}
        }
      }
    } catch {
      return null;
    }

    const activeTokens = latestPlanner
      ? Number(latestPlanner.input_tokens || 0) + Number(latestPlanner.cache_read_tokens || 0)
      : 0;
    const model = resolveModelInfo(latestPlanner?.model || null);
    const usedPercent =
      model.contextWindow && activeTokens > 0
        ? Math.round((activeTokens / model.contextWindow) * 1000) / 10
        : null;

    base = {
      requestTitle: extractRequestSnippet(firstUserRow?.content),
      modelId: model.id,
      modelName: model.displayName,
      activeTokens,
      contextWindow: model.contextWindow,
      usedPercent,
      turnCount,
      checkpointCount,
      lastUpdated:
        typeof latestPlanner?.created_at === "string"
          ? latestPlanner.created_at
          : new Date(mtimeMs).toISOString(),
    };
    summaryCache.set(cacheKey, { mtimeMs, base });
  }

  // Evaluate annotation outside transcript mtimeMs cache so newly flushed .pbtxt updates kind/title immediately
  const ann = readAnnotationInfo(conversationId, paths);
  const kind = classifyConversationKind(ann.exists, serviceInfo);
  const title =
    serviceInfo?.title || ann.title || base.requestTitle || `Thread ${conversationId.slice(0, 8)}`;

  return {
    conversationId,
    title,
    kind,
    modelId: base.modelId,
    modelName: base.modelName,
    activeTokens: base.activeTokens,
    contextWindow: base.contextWindow,
    usedPercent: base.usedPercent,
    turnCount: base.turnCount,
    checkpointCount: base.checkpointCount,
    runState: serviceInfo?.runState || null,
    projectId: serviceInfo?.projectId || null,
    parentConversationId: serviceInfo?.parentConversationId || null,
    lastUpdated: base.lastUpdated,
    mtimeMs,
  };
}

function readJsonSafe(filePath: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function resolveFileUriWorkspace(uri: unknown): string | null {
  if (typeof uri !== "string" || !uri.startsWith("file://")) return null;
  try {
    const fsPath = fileURLToPath(uri);
    return validateWorkspaceDir(fsPath);
  } catch {
    return null;
  }
}

function safeRealFileUri(filePath: string, allowedRoot: string | null = null): string | null {
  try {
    const real = fs.realpathSync(filePath);
    const st = fs.statSync(real);
    if (!st.isFile()) return null;
    if (allowedRoot) {
      const rootReal = fs.realpathSync(allowedRoot);
      if (real !== rootReal && !real.startsWith(rootReal + path.sep)) {
        return null;
      }
    }
    return pathToFileURL(real).href;
  } catch {
    return null;
  }
}

function resolveProjectWorkspacePath(projectJson: unknown): string | null {
  const root = asRecord(projectJson);
  const projectResources = asRecord(root?.projectResources);
  const resources = projectResources?.resources;
  if (!Array.isArray(resources)) return null;
  for (const rawRes of resources) {
    const res = asRecord(rawRes);
    const gitFolder = asRecord(res?.gitFolder);
    const localFolder = asRecord(res?.localFolder);
    const uri = gitFolder?.folderUri || localFolder?.folderUri || res?.folderUri || null;
    const resolved = resolveFileUriWorkspace(uri);
    if (resolved) return resolved;
  }
  return null;
}

export function listKnownWorkspaces(paths: AnalyzerPaths = resolvePaths()): KnownWorkspace[] {
  const byPath = new Map<string, KnownWorkspace & { hasExplicitName: boolean }>();
  try {
    for (const dirent of fs.readdirSync(paths.projectsDir, { withFileTypes: true })) {
      if (!dirent.isFile() || !dirent.name.endsWith(".json")) continue;
      const projectJson = asRecord(readJsonSafe(path.join(paths.projectsDir, dirent.name)));
      if (!projectJson) continue;
      const resolvedPath = resolveProjectWorkspacePath(projectJson);
      if (!resolvedPath) continue;

      const id =
        typeof projectJson.id === "string" && projectJson.id.trim()
          ? projectJson.id.trim()
          : dirent.name.replace(/\.json$/, "");
      const explicitName =
        typeof projectJson.name === "string" && projectJson.name.trim()
          ? projectJson.name.trim()
          : "";
      const hasExplicitName = Boolean(explicitName);
      const name = explicitName || path.basename(resolvedPath) || resolvedPath;

      const existing = byPath.get(resolvedPath);
      if (!existing || (!existing.hasExplicitName && hasExplicitName)) {
        byPath.set(resolvedPath, { id, name, path: resolvedPath, hasExplicitName });
      }
    }
  } catch {
    // Missing or unreadable projects directory
  }

  return Array.from(byPath.values())
    .sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
    .slice(0, 50)
    .map(({ id, name, path: wsPath }) => ({ id, name, path: wsPath }));
}

function resolveWorkspaceRoot(
  {
    workspacePath,
    mcpRoots,
    projectId,
    savedWorkspacePath,
  }: {
    workspacePath?: string;
    mcpRoots?: readonly string[];
    projectId?: string | null;
    savedWorkspacePath?: string | null;
  },
  paths: AnalyzerPaths,
): WorkspaceResolution {
  const argWorkspace = validateWorkspaceDir(workspacePath);
  if (argWorkspace) {
    return { path: argWorkspace, source: "arg" };
  }

  if (isSafeSingleSegment(projectId)) {
    const projectJson = readJsonSafe(path.join(paths.projectsDir, `${projectId}.json`));
    const resolved = resolveProjectWorkspacePath(projectJson);
    if (resolved) {
      return { path: resolved, source: "project_id" };
    }
  }

  if (Array.isArray(mcpRoots)) {
    for (const uri of mcpRoots) {
      const resolved = resolveFileUriWorkspace(uri);
      if (resolved) {
        return { path: resolved, source: "mcp_roots" };
      }
    }
  }

  const savedWorkspace = validateWorkspaceDir(savedWorkspacePath);
  if (savedWorkspace) {
    return { path: savedWorkspace, source: "saved" };
  }

  return { path: null, source: "none" };
}

function resolveInsideWorkspace(
  wsRoot: string,
  candidatePath: string,
): { real: string; size: number } | null {
  try {
    const real = fs.realpathSync(candidatePath);
    if (real !== wsRoot && !real.startsWith(wsRoot + path.sep)) return null;
    const st = fs.statSync(real);
    if (!st.isFile()) return null;
    return { real, size: st.size };
  } catch {
    return null;
  }
}

function inspectSkillMetadata(skillMdPath: string, fallbackName: string, scope: string): SkillItem {
  let text = "";
  let fd: number | null = null;
  try {
    fd = fs.openSync(skillMdPath, "r");
    const buf = Buffer.allocUnsafe(SKILL_HEAD_READ_BYTES);
    const bytesRead = fs.readSync(fd, buf, 0, SKILL_HEAD_READ_BYTES, 0);
    text = buf.toString("utf8", 0, bytesRead);
  } catch {
    text = "";
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }

  let headerBytes = Math.min(text.length, 320);
  let name = fallbackName;
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fm?.[1] !== undefined) {
    headerBytes = fm[1].length + 64;
    const nm = fm[1].match(/^name:\s*(.+)$/m);
    if (nm?.[1]) name = nm[1].trim().replace(/^["']|["']$/g, "");
  }
  return {
    name,
    scope,
    estIndexTokens: Math.max(12, Math.round(headerBytes / 4)),
  };
}

export interface ScanLocalInventoryOptions {
  workspacePath?: string;
  mcpRoots?: readonly string[];
  projectId?: string | null;
  savedWorkspacePath?: string | null;
  geminiHome?: string;
}

export function scanLocalInventory({
  workspacePath,
  mcpRoots,
  projectId,
  savedWorkspacePath,
  geminiHome,
}: ScanLocalInventoryOptions = {}): LocalInventory {
  const paths = resolvePaths({ geminiHome });
  const configJson = asRecord(readJsonSafe(path.join(paths.configDir, "config.json"))) || {};
  const pluginConfigs = asRecord(configJson.plugins) || {};

  // 1. Discover configured MCP server names from global config + installed plugins
  const configuredServers = new Set<string>();
  const globalMcp = asRecord(readJsonSafe(path.join(paths.configDir, "mcp_config.json")));
  const globalServers = asRecord(globalMcp?.mcpServers);
  if (globalServers) {
    for (const [name, rawCfg] of Object.entries(globalServers)) {
      const cfg = asRecord(rawCfg);
      if (!cfg?.disabled) configuredServers.add(name);
    }
  }

  const pluginRules: RuleItem[] = [];
  const skills: SkillItem[] = [];

  try {
    for (const entry of fs.readdirSync(paths.pluginsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pluginDir = path.join(paths.pluginsDir, entry.name);
      const pluginJson = asRecord(readJsonSafe(path.join(pluginDir, "plugin.json")));

      // config.json plugins[dirName].enabled -> plugins[pluginJson.name].enabled -> !pluginJson.disabled
      const dirCfg = asRecord(pluginConfigs[entry.name]);
      const namedCfg =
        typeof pluginJson?.name === "string" ? asRecord(pluginConfigs[pluginJson.name]) : null;
      let enabled: boolean;
      if (typeof dirCfg?.enabled === "boolean") {
        enabled = dirCfg.enabled;
      } else if (typeof namedCfg?.enabled === "boolean") {
        enabled = namedCfg.enabled;
      } else {
        enabled = !pluginJson?.disabled;
      }
      if (!enabled) continue;

      const pluginMcp = asRecord(readJsonSafe(path.join(pluginDir, "mcp_config.json")));
      const pluginServers = asRecord(pluginMcp?.mcpServers);
      if (pluginServers) {
        for (const [srvName, rawCfg] of Object.entries(pluginServers)) {
          const cfg = asRecord(rawCfg);
          if (!cfg?.disabled) {
            configuredServers.add(srvName);
            configuredServers.add(`${entry.name}_${srvName}`);
          }
        }
      }

      // Plugin rules
      const rulesDir = path.join(pluginDir, "rules");
      if (fs.existsSync(rulesDir)) {
        for (const rf of fs.readdirSync(rulesDir)) {
          if (!rf.endsWith(".md")) continue;
          const full = path.join(rulesDir, rf);
          try {
            const st = fs.statSync(full);
            if (st.isFile()) {
              const fileUri = safeRealFileUri(full, pluginDir);
              if (!fileUri) continue;
              pluginRules.push({
                name: `${entry.name}/${rf}`,
                scope: "plugin",
                bytes: st.size,
                estTokens: Math.round(st.size / 4),
                overPerFileCap: st.size > PER_FILE_RULE_BYTE_CAP,
                fileUri,
              });
            }
          } catch {}
        }
      }

      // Plugin skills
      const skillsDir = path.join(pluginDir, "skills");
      if (fs.existsSync(skillsDir)) {
        for (const sd of fs.readdirSync(skillsDir, { withFileTypes: true })) {
          if (!sd.isDirectory()) continue;
          const skillMd = path.join(skillsDir, sd.name, "SKILL.md");
          if (fs.existsSync(skillMd)) {
            skills.push(inspectSkillMetadata(skillMd, sd.name, `plugin:${entry.name}`));
          }
        }
      }
    }
  } catch {
    // Ignore missing plugins directory
  }

  // Global user skills
  const globalSkillsDir = path.join(paths.configDir, "skills");
  try {
    for (const sd of fs.readdirSync(globalSkillsDir, { withFileTypes: true })) {
      if (!sd.isDirectory()) continue;
      const skillMd = path.join(globalSkillsDir, sd.name, "SKILL.md");
      if (fs.existsSync(skillMd)) {
        skills.push(inspectSkillMetadata(skillMd, sd.name, "global"));
      }
    }
  } catch {}

  // Builtin skills
  try {
    for (const sd of fs.readdirSync(paths.builtinSkillsDir, { withFileTypes: true })) {
      if (!sd.isDirectory()) continue;
      const skillMd = path.join(paths.builtinSkillsDir, sd.name, "SKILL.md");
      if (fs.existsSync(skillMd)) {
        skills.push(inspectSkillMetadata(skillMd, sd.name, "builtin"));
      }
    }
  } catch {}

  // Global rule files
  const rules: RuleItem[] = [...pluginRules];
  for (const candidate of [
    {
      name: "~/.gemini/GEMINI.md",
      filePath: path.join(paths.geminiHome, "GEMINI.md"),
      scope: "global" as const,
    },
    {
      name: "~/.gemini/config/AGENTS.md",
      filePath: path.join(paths.configDir, "AGENTS.md"),
      scope: "global" as const,
    },
  ]) {
    try {
      const st = fs.statSync(candidate.filePath);
      if (st.isFile()) {
        const fileUri = safeRealFileUri(candidate.filePath, paths.geminiHome);
        if (!fileUri) continue;
        rules.push({
          name: candidate.name,
          scope: candidate.scope,
          bytes: st.size,
          estTokens: Math.round(st.size / 4),
          overPerFileCap: st.size > PER_FILE_RULE_BYTE_CAP,
          fileUri,
        });
      }
    } catch {}
  }

  // Workspace rules and skills
  const workspace = resolveWorkspaceRoot(
    { workspacePath, mcpRoots, projectId, savedWorkspacePath },
    paths,
  );
  if (workspace.path) {
    const seenRuleRealPaths = new Set<string>();
    const seenSkillRealPaths = new Set<string>();

    for (const rootRuleName of ["GEMINI.md", "AGENTS.md"]) {
      const resolved = resolveInsideWorkspace(
        workspace.path,
        path.join(workspace.path, rootRuleName),
      );
      if (resolved && !seenRuleRealPaths.has(resolved.real)) {
        seenRuleRealPaths.add(resolved.real);
        rules.push({
          name: rootRuleName,
          scope: "workspace",
          bytes: resolved.size,
          estTokens: Math.round(resolved.size / 4),
          overPerFileCap: resolved.size > PER_FILE_RULE_BYTE_CAP,
          fileUri: pathToFileURL(resolved.real).href,
        });
      }
    }

    for (const customDir of WORKSPACE_CUSTOMIZATION_DIRS) {
      const wsRulesDir = path.join(workspace.path, customDir, "rules");
      try {
        for (const rf of fs.readdirSync(wsRulesDir)) {
          if (!rf.endsWith(".md")) continue;
          const resolved = resolveInsideWorkspace(workspace.path, path.join(wsRulesDir, rf));
          if (resolved && !seenRuleRealPaths.has(resolved.real)) {
            seenRuleRealPaths.add(resolved.real);
            rules.push({
              name: `${customDir}/rules/${rf}`,
              scope: "workspace",
              bytes: resolved.size,
              estTokens: Math.round(resolved.size / 4),
              overPerFileCap: resolved.size > PER_FILE_RULE_BYTE_CAP,
              fileUri: pathToFileURL(resolved.real).href,
            });
          }
        }
      } catch {}

      const wsSkillsDir = path.join(workspace.path, customDir, "skills");
      try {
        for (const sd of fs.readdirSync(wsSkillsDir, { withFileTypes: true })) {
          if (!sd.isDirectory() && !sd.isSymbolicLink()) continue;
          const resolved = resolveInsideWorkspace(
            workspace.path,
            path.join(wsSkillsDir, sd.name, "SKILL.md"),
          );
          if (resolved && !seenSkillRealPaths.has(resolved.real)) {
            seenSkillRealPaths.add(resolved.real);
            skills.push(inspectSkillMetadata(resolved.real, sd.name, "workspace"));
          }
        }
      } catch {}
    }
  }

  // 2. Scan cached MCP tool schema files under ~/.gemini/antigravity/mcp/
  const mcpServers: McpServerInventoryEntry[] = [];
  let totalMcpTools = 0;
  let totalMcpSchemaBytes = 0;
  let totalMcpInstructionBytes = 0;

  try {
    for (const entry of fs.readdirSync(paths.mcpSchemasDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const srvDir = path.join(paths.mcpSchemasDir, entry.name);
      let toolCount = 0;
      let schemaBytes = 0;
      let instructionBytes = 0;

      for (const file of fs.readdirSync(srvDir)) {
        const full = path.join(srvDir, file);
        try {
          const st = fs.statSync(full);
          if (!st.isFile()) continue;
          if (file.endsWith(".json")) {
            toolCount += 1;
            schemaBytes += st.size;
          } else if (file === "instructions.md") {
            instructionBytes += st.size;
          }
        } catch {}
      }

      const active = configuredServers.has(entry.name);
      totalMcpTools += toolCount;
      totalMcpSchemaBytes += schemaBytes;
      totalMcpInstructionBytes += instructionBytes;

      mcpServers.push({
        name: entry.name,
        toolCount,
        hasInstructions: instructionBytes > 0,
        active,
        estSchemaTokens: Math.round(schemaBytes / 4),
        estInstructionTokens: Math.round(instructionBytes / 4),
      });
    }
  } catch {
    // Ignore missing MCP schema directory
  }

  // Sort active servers first, then by tool count descending
  mcpServers.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (b.toolCount !== a.toolCount) return b.toolCount - a.toolCount;
    return a.name.localeCompare(b.name);
  });

  const activeMcpServers = mcpServers.filter((s) => s.active);
  const activeMcpTools = activeMcpServers.reduce((acc, s) => acc + s.toolCount, 0);
  const activeMcpEstTokens = activeMcpServers.reduce(
    (acc, s) => acc + s.estSchemaTokens + s.estInstructionTokens,
    0,
  );

  // Compute aggregate totals before slicing
  const totalRuleCount = rules.length;
  const totalRuleTokens = rules.reduce((acc, r) => acc + r.estTokens, 0);
  rules.sort((a, b) => b.estTokens - a.estTokens || a.name.localeCompare(b.name));

  const totalSkillCount = skills.length;
  const totalSkillIndexTokens = skills.reduce((acc, s) => acc + s.estIndexTokens, 0);
  const byScope = {
    workspace: skills.filter((s) => s.scope === "workspace").length,
    plugin: skills.filter((s) => s.scope.startsWith("plugin:")).length,
    global: skills.filter((s) => s.scope === "global").length,
    builtin: skills.filter((s) => s.scope === "builtin").length,
  };
  skills.sort((a, b) => b.estIndexTokens - a.estIndexTokens || a.name.localeCompare(b.name));

  return {
    workspace,
    knownWorkspaces: listKnownWorkspaces(paths),
    mcp: {
      servers: mcpServers.slice(0, 100),
      activeServerCount: activeMcpServers.length,
      cachedServerCount: mcpServers.length,
      activeToolCount: activeMcpTools,
      totalCachedToolCount: totalMcpTools,
      activeEstTokens: activeMcpEstTokens,
      totalCachedEstTokens: Math.round((totalMcpSchemaBytes + totalMcpInstructionBytes) / 4),
      instructionEstTokens: Math.round(totalMcpInstructionBytes / 4),
    },
    rules: {
      items: rules.slice(0, 80),
      count: totalRuleCount,
      estTokens: totalRuleTokens,
    },
    skills: {
      count: totalSkillCount,
      estIndexTokens: totalSkillIndexTokens,
      byScope,
      items: skills.slice(0, 80),
    },
  };
}

interface TranscriptEntry {
  conversationId: string;
  transcriptPath: string;
  mtimeMs: number;
}

function scanBrainTranscripts(paths: AnalyzerPaths): TranscriptEntry[] {
  const transcriptEntries: TranscriptEntry[] = [];
  const seenTranscriptPaths = new Set<string>();
  try {
    for (const dirent of fs.readdirSync(paths.brainDir, { withFileTypes: true })) {
      if (!dirent.isDirectory()) continue;
      const cid = dirent.name;
      if (!isSafeSingleSegment(cid)) continue;
      const tPath = path.join(paths.brainDir, cid, ".system_generated", "logs", "transcript.jsonl");
      try {
        const st = fs.statSync(tPath);
        if (st.isFile() && st.size > 0) {
          const resolvedTPath = path.resolve(tPath);
          seenTranscriptPaths.add(resolvedTPath);
          transcriptEntries.push({
            conversationId: cid,
            transcriptPath: tPath,
            mtimeMs: st.mtimeMs,
          });
        }
      } catch {
        // Not a conversation with a transcript
      }
    }
  } catch {
    // Brain directory missing
  }

  // Evict deleted brain directories from summaryCache for this brain root
  const brainPrefix = path.resolve(paths.brainDir) + path.sep;
  for (const cachedKey of summaryCache.keys()) {
    if (cachedKey.startsWith(brainPrefix) && !seenTranscriptPaths.has(cachedKey)) {
      summaryCache.delete(cachedKey);
    }
  }

  transcriptEntries.sort(
    (a, b) => b.mtimeMs - a.mtimeMs || a.conversationId.localeCompare(b.conversationId),
  );
  return transcriptEntries;
}

export interface GetContextSnapshotOptions {
  conversationId?: string;
  limit?: number;
  includeSubagents?: boolean;
  includeDetails?: boolean;
  workspacePath?: string;
  savedWorkspacePath?: string | null;
  mcpRoots?: Promise<readonly string[] | undefined> | readonly string[];
  geminiHome?: string;
}

export async function getContextSnapshot({
  conversationId,
  limit = 35,
  includeSubagents = false,
  includeDetails = true,
  workspacePath,
  savedWorkspacePath,
  mcpRoots,
  geminiHome,
}: GetContextSnapshotOptions = {}): Promise<ContextSnapshot> {
  const paths = resolvePaths({ geminiHome });
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 35));
  const { map: serviceMap, status: serviceStatus } = await fetchConversationServiceTitles(200);
  const transcriptEntries = scanBrainTranscripts(paths);

  const candidateEntries: TranscriptEntry[] = [];
  if (includeSubagents) {
    for (const entry of transcriptEntries) {
      if (candidateEntries.length >= safeLimit) break;
      candidateEntries.push(entry);
    }
  } else {
    for (const entry of transcriptEntries) {
      const pbtxtPath = path.join(paths.annotationsDir, `${entry.conversationId}.pbtxt`);
      const hasAnnotation = fs.existsSync(pbtxtPath);
      const kind = classifyConversationKind(hasAnnotation, serviceMap.get(entry.conversationId));
      if (kind !== "interactive") continue;
      candidateEntries.push(entry);
      if (candidateEntries.length >= safeLimit) break;
    }
  }

  const conversations: ConversationSummary[] = [];
  for (const entry of candidateEntries) {
    const summary = summarizeConversationFast(
      entry.conversationId,
      entry.transcriptPath,
      entry.mtimeMs,
      serviceMap.get(entry.conversationId),
      paths,
    );
    if (summary) conversations.push(summary);
  }

  const validRequestedId = isSafeSingleSegment(conversationId);
  let selectedEntry: TranscriptEntry | null = null;
  let requestedConversationFound = true;

  if (conversationId !== undefined) {
    if (!validRequestedId) {
      requestedConversationFound = false;
    } else {
      selectedEntry = transcriptEntries.find((e) => e.conversationId === conversationId) || null;
      if (!selectedEntry) {
        requestedConversationFound = false;
      }
    }
  }

  if (!selectedEntry) {
    selectedEntry = candidateEntries[0] || transcriptEntries[0] || null;
  }

  let current: ConversationDetail | null = null;
  let selectedProjectId: string | null = null;
  if (selectedEntry) {
    const { rows, usedFullTranscript } = loadBestTranscriptRows(
      selectedEntry.conversationId,
      selectedEntry.transcriptPath,
      paths,
    );
    const svc = serviceMap.get(selectedEntry.conversationId);
    const ann = readAnnotationInfo(selectedEntry.conversationId, paths);
    const selectedKind = classifyConversationKind(ann.exists, svc);
    selectedProjectId = svc?.projectId || null;

    current = analyzeTranscriptRows(
      selectedEntry.conversationId,
      rows,
      new Date(selectedEntry.mtimeMs).toISOString(),
      svc?.title || null,
      svc?.runState || null,
      usedFullTranscript,
      {
        includeDetails,
        kind: selectedKind,
        annotationTitle: ann.title,
        paths,
      },
    );
    if (includeDetails) {
      current.artifacts = scanConversationArtifacts(selectedEntry.conversationId, paths);
    }
  }

  const resolvedMcpRoots = await mcpRoots;
  const inventory = scanLocalInventory({
    workspacePath,
    mcpRoots: resolvedMcpRoots,
    projectId: selectedProjectId,
    savedWorkspacePath,
    geminiHome,
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    serviceStatus,
    totalTrackedConversations: transcriptEntries.length,
    selectedConversationId: current?.conversationId || null,
    requestedConversationFound,
    current,
    conversations,
    inventory,
  };
}

export interface ListConversationsOptions {
  query?: string;
  kind?: ListKindFilter;
  filter?: ConversationFilter;
  sort?: ConversationSort;
  offset?: number;
  limit?: number;
  geminiHome?: string;
}

export async function listConversations({
  query = "",
  kind = "interactive",
  filter = "all",
  sort = "recent",
  offset = 0,
  limit = 35,
  geminiHome,
}: ListConversationsOptions = {}): Promise<ConversationListResponse> {
  const paths = resolvePaths({ geminiHome });
  const { map: serviceMap, status: serviceStatus } = await fetchConversationServiceTitles(200);
  const transcriptEntries = scanBrainTranscripts(paths);

  const q = typeof query === "string" ? query.trim().toLowerCase() : "";
  const safeKind: ListKindFilter = (
    ["interactive", "all", "subagent", "background"] as const
  ).includes(kind)
    ? kind
    : "interactive";
  const safeFilter: ConversationFilter = (
    ["all", "high_usage", "checkpointed", "running"] as const
  ).includes(filter)
    ? filter
    : "all";
  const safeSort: ConversationSort = (
    ["recent", "usage_desc", "tokens_desc", "checkpoints_desc"] as const
  ).includes(sort)
    ? sort
    : "recent";
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 35)));

  const interactiveEntries: {
    entry: TranscriptEntry;
    entryKind: ConversationKind;
    svc: ServiceConversationInfo | undefined;
  }[] = [];
  const nonInteractiveEntries: {
    entry: TranscriptEntry;
    entryKind: ConversationKind;
    svc: ServiceConversationInfo | undefined;
  }[] = [];
  for (const entry of transcriptEntries) {
    const pbtxtPath = path.join(paths.annotationsDir, `${entry.conversationId}.pbtxt`);
    const hasAnnotation = fs.existsSync(pbtxtPath);
    const svc = serviceMap.get(entry.conversationId);
    const entryKind = classifyConversationKind(hasAnnotation, svc);
    if (entryKind === "interactive") {
      interactiveEntries.push({ entry, entryKind, svc });
    } else {
      nonInteractiveEntries.push({ entry, entryKind, svc });
    }
  }

  const interactiveSummaries: ConversationSummary[] = [];
  let highUsageInteractiveCount = 0;
  let checkpointedInteractiveCount = 0;
  let runningCount = 0;

  for (const item of interactiveEntries) {
    const summary = summarizeConversationFast(
      item.entry.conversationId,
      item.entry.transcriptPath,
      item.entry.mtimeMs,
      item.svc,
      paths,
    );
    if (!summary) continue;
    interactiveSummaries.push(summary);
    if (summary.usedPercent !== null && summary.usedPercent >= 70) {
      highUsageInteractiveCount += 1;
    }
    if (summary.checkpointCount > 0) {
      checkpointedInteractiveCount += 1;
    }
    if (summary.runState === "RUN_STATE_RUNNING") {
      runningCount += 1;
    }
  }

  const fleet = {
    totalTracked: transcriptEntries.length,
    interactiveCount: interactiveEntries.length,
    nonInteractiveCount: transcriptEntries.length - interactiveEntries.length,
    highUsageInteractiveCount,
    checkpointedInteractiveCount,
    runningCount,
    fleetScope: "interactive" as const,
  };

  let pool: ConversationSummary[] = [];
  if (safeKind === "interactive") {
    pool = interactiveSummaries;
  } else {
    if (safeKind === "all") {
      pool = [...interactiveSummaries];
    }
    for (const item of nonInteractiveEntries) {
      if (safeKind === "subagent" && item.entryKind !== "subagent") continue;
      if (safeKind === "background" && item.entryKind !== "background") continue;
      if (safeFilter === "running" && item.svc?.runState !== "RUN_STATE_RUNNING") {
        continue;
      }
      const summary = summarizeConversationFast(
        item.entry.conversationId,
        item.entry.transcriptPath,
        item.entry.mtimeMs,
        item.svc,
        paths,
      );
      if (summary) pool.push(summary);
    }
  }

  if (safeFilter === "high_usage") {
    pool = pool.filter((item) => item.usedPercent !== null && item.usedPercent >= 70);
  } else if (safeFilter === "checkpointed") {
    pool = pool.filter((item) => item.checkpointCount > 0);
  } else if (safeFilter === "running") {
    pool = pool.filter((item) => item.runState === "RUN_STATE_RUNNING");
  }

  if (q) {
    pool = pool.filter((item) => {
      const fields = [item.title, item.conversationId, item.modelName, item.modelId];
      return fields.some((f) => typeof f === "string" && f.toLowerCase().includes(q));
    });
  }

  if (safeSort === "usage_desc") {
    pool.sort((a, b) => {
      const aNull = a.usedPercent === null;
      const bNull = b.usedPercent === null;
      if (aNull !== bNull) return aNull ? 1 : -1;
      if (
        !aNull &&
        b.usedPercent !== null &&
        a.usedPercent !== null &&
        b.usedPercent !== a.usedPercent
      ) {
        return b.usedPercent - a.usedPercent;
      }
      return b.mtimeMs - a.mtimeMs || a.conversationId.localeCompare(b.conversationId);
    });
  } else if (safeSort === "tokens_desc") {
    pool.sort(
      (a, b) =>
        b.activeTokens - a.activeTokens ||
        b.mtimeMs - a.mtimeMs ||
        a.conversationId.localeCompare(b.conversationId),
    );
  } else if (safeSort === "checkpoints_desc") {
    pool.sort(
      (a, b) =>
        b.checkpointCount - a.checkpointCount ||
        b.mtimeMs - a.mtimeMs ||
        a.conversationId.localeCompare(b.conversationId),
    );
  } else {
    pool.sort((a, b) => b.mtimeMs - a.mtimeMs || a.conversationId.localeCompare(b.conversationId));
  }

  const items = pool.slice(safeOffset, safeOffset + safeLimit);
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    serviceStatus,
    fleet,
    totalMatching: pool.length,
    offset: safeOffset,
    limit: safeLimit,
    hasMore: safeOffset + items.length < pool.length,
    items,
  };
}
