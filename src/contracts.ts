export const SCHEMA_VERSION = 2 as const;

export type ConversationKind = "interactive" | "subagent" | "background";
export type ListKindFilter = ConversationKind | "all";
export type ConversationFilter = "all" | "high_usage" | "checkpointed" | "running";
export type ConversationSort = "recent" | "usage_desc" | "tokens_desc" | "checkpoints_desc";

export type WorkspaceSource = "arg" | "project_id" | "mcp_roots" | "saved" | "none";

export type ServiceStatusReason =
  | "ok"
  | "partial"
  | "missing_env"
  | "http_error"
  | "timeout_or_network";

export interface ServiceStatus {
  reachable: boolean;
  reason: ServiceStatusReason;
  enrichedCount: number;
}

export interface ModelInfo {
  id: string | null;
  displayName: string;
  contextWindow: number | null;
  windowSource: string;
  windowVerified: boolean;
}

export interface ExactMetrics {
  activeTokens: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheHitPercent: number;
  lastOutputTokens: number;
  totalOutputTokens: number;
  postCheckpointOutputTokens: number;
  turnCount: number;
  checkpointCount: number;
  cumulativeInputTokens: number;
  cumulativeCacheReadTokens: number;
  cacheInvalidationCount: number;
  freeTokens: number | null;
  freePercent: number | null;
  usedPercent: number | null;
}

export type SegmentId =
  | "baseline"
  | "tool_calls"
  | "user_messages"
  | "agent_responses"
  | "checkpoint_buffer"
  | "system_messages";

export type SegmentColorKey = "blue" | "orange" | "green" | "amber" | "violet" | "slate";

export interface ContextSegment {
  id: SegmentId;
  label: string;
  tokens: number;
  percent: number | null;
  colorKey: SegmentColorKey;
  kind: "estimated";
  detail: string;
}

export type TrajectoryPointKind = "turn" | "checkpoint_peak" | "checkpoint_baseline";

export interface TrajectoryPoint {
  turn: number;
  stepIndex: number;
  activeTokens: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  kind: TrajectoryPointKind;
  createdAt: string | null;
}

export interface TrajectoryData {
  points: TrajectoryPoint[];
  totalTurnCount: number;
  checkpointCount: number;
  isBounded: boolean;
}

export interface TopToolEntry {
  name: string;
  calls: number;
  estTokens: number;
  sharePercent: number;
}

export interface ArtifactItem {
  name: string;
  bytes: number;
  estTokens: number;
  mtimeMs: number;
  userFacing: boolean;
  summary: string | null;
  fileUri: string;
}

export interface ArtifactsSummary {
  count: number;
  totalBytes: number;
  totalEstTokens: number;
  items: ArtifactItem[];
}

export interface ConversationSummary {
  conversationId: string;
  title: string;
  kind: ConversationKind;
  modelId: string | null;
  modelName: string;
  activeTokens: number;
  contextWindow: number | null;
  usedPercent: number | null;
  turnCount: number;
  checkpointCount: number;
  runState: string | null;
  projectId: string | null;
  parentConversationId: string | null;
  lastUpdated: string;
  mtimeMs: number;
}

export interface ConversationDetail {
  conversationId: string;
  title: string;
  kind: ConversationKind;
  runState: string | null;
  model: ModelInfo;
  lastUpdated: string;
  usedFullTranscript: boolean;
  exact: ExactMetrics;
  segments: ContextSegment[];
  hasUsageData: boolean;
  trajectory?: TrajectoryData;
  topTools?: TopToolEntry[];
  artifacts?: ArtifactsSummary;
}

export interface KnownWorkspace {
  id: string;
  name: string;
  path: string;
}

export interface WorkspaceResolution {
  path: string | null;
  source: WorkspaceSource;
}

export interface McpServerInventoryEntry {
  name: string;
  toolCount: number;
  hasInstructions: boolean;
  active: boolean;
  estSchemaTokens: number;
  estInstructionTokens: number;
}

export interface McpInventory {
  servers: McpServerInventoryEntry[];
  activeServerCount: number;
  cachedServerCount: number;
  activeToolCount: number;
  totalCachedToolCount: number;
  activeEstTokens: number;
  totalCachedEstTokens: number;
  instructionEstTokens: number;
}

export type RuleScope = "plugin" | "global" | "workspace";

export interface RuleItem {
  name: string;
  scope: RuleScope;
  bytes: number;
  estTokens: number;
  overPerFileCap: boolean;
  fileUri: string;
}

export interface RulesInventory {
  items: RuleItem[];
  count: number;
  estTokens: number;
}

export interface SkillsByScope {
  workspace: number;
  plugin: number;
  global: number;
  builtin: number;
}

export interface SkillItem {
  name: string;
  scope: string;
  estIndexTokens: number;
}

export interface SkillsInventory {
  count: number;
  estIndexTokens: number;
  byScope: SkillsByScope;
  items: SkillItem[];
}

export interface LocalInventory {
  workspace: WorkspaceResolution;
  knownWorkspaces: KnownWorkspace[];
  mcp: McpInventory;
  rules: RulesInventory;
  skills: SkillsInventory;
}

export interface PreferencesPayload {
  workspacePath: string | null;
  includeSubagents: boolean;
  persisted: boolean;
}

export interface PreferencesPatch {
  workspacePath?: string | null;
  includeSubagents?: boolean;
}

export interface ContextSnapshot {
  schemaVersion: typeof SCHEMA_VERSION;
  generatedAt: string;
  serviceStatus: ServiceStatus;
  totalTrackedConversations: number;
  selectedConversationId: string | null;
  requestedConversationFound: boolean;
  current: ConversationDetail | null;
  conversations: ConversationSummary[];
  inventory: LocalInventory;
  preferences?: PreferencesPayload;
}

export interface FleetSummary {
  totalTracked: number;
  interactiveCount: number;
  nonInteractiveCount: number;
  highUsageInteractiveCount: number;
  checkpointedInteractiveCount: number;
  runningCount: number;
  fleetScope: "interactive";
}

export interface ConversationListResponse {
  schemaVersion: typeof SCHEMA_VERSION;
  generatedAt: string;
  serviceStatus: ServiceStatus;
  fleet: FleetSummary;
  totalMatching: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  items: ConversationSummary[];
}

export interface AnalyzerPaths {
  geminiHome: string;
  antigravityDir: string;
  brainDir: string;
  annotationsDir: string;
  mcpSchemasDir: string;
  configDir: string;
  pluginsDir: string;
  projectsDir: string;
  builtinSkillsDir: string;
}
