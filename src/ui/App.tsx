import {
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import { useApp, useHostStyles } from "@modelcontextprotocol/ext-apps/react";
import { Info, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PreferencesPatch, PreferencesPayload } from "../contracts.ts";
import { InspectorDrawers, type DrawerId } from "./components/InspectorDrawers.tsx";
import { SkeletonShell } from "./components/SkeletonShell.tsx";
import { UsageSummary } from "./components/UsageSummary.tsx";
import { WorkspacePicker } from "./components/WorkspacePicker.tsx";
import { Alert, AlertDescription } from "./components/ui/alert.tsx";
import { Badge } from "./components/ui/badge.tsx";
import { Button } from "./components/ui/button.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type SelectItemOption,
} from "./components/ui/select.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./components/ui/tooltip.tsx";
import { formatAttachedContextSummary, formatRelativeTime } from "./format.ts";
import { ToggleAuxPaneResultSchema, isContextSnapshot } from "./lib/guards.ts";
import {
  isSnapshotRefreshed,
  isSnapshotRefreshing,
  snapshotMachine,
  type SnapshotMachineEvent,
  type SnapshotMachineSnapshot,
  type SnapshotRequestReason,
} from "./lib/snapshotMachine.ts";
import { cn } from "./lib/utils.ts";

function syncDocumentTheme(ctx: McpUiHostContext | null | undefined) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    document.documentElement.dataset.theme = ctx.theme;
    document.documentElement.style.colorScheme = ctx.theme;
    document.documentElement.classList.toggle("dark", ctx.theme === "dark");
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

function announceStatus(message: string) {
  const statusLiveEl = document.getElementById("status-live");
  if (!statusLiveEl || !message) return;
  statusLiveEl.textContent = "";
  requestAnimationFrame(() => {
    statusLiveEl.textContent = message;
  });
}

type WorkspaceSelection =
  | { mode: "unsynced" }
  | { mode: "auto" }
  | { mode: "explicit"; path: string };

function extractToolErrorMessage(result: unknown, fallback: string): string {
  if (result && typeof result === "object" && "content" in result) {
    const content = (result as { content?: unknown }).content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (
          block &&
          typeof block === "object" &&
          "type" in block &&
          (block as { type?: unknown }).type === "text" &&
          "text" in block &&
          typeof (block as { text?: unknown }).text === "string"
        ) {
          const trimmed = (block as { text: string }).text.trim();
          if (trimmed) return trimmed;
        }
      }
    }
  }
  return fallback;
}

export function App() {
  const [snapState, setSnapState] = useState<SnapshotMachineSnapshot>(
    () => snapshotMachine.initialState,
  );
  const [workspaceSelection, setWorkspaceSelection] = useState<WorkspaceSelection>({
    mode: "unsynced",
  });
  const [includeSubagents, setIncludeSubagents] = useState(false);
  const [attachedConversationId, setAttachedConversationId] = useState<string | null>(null);
  const [auxPaneOpenUnsupported, setAuxPaneOpenUnsupported] = useState(false);
  const [userToggledDrawers, setUserToggledDrawers] = useState<Record<string, boolean>>({});

  const snapshot = snapState.context.snapshot;
  const lastError = snapState.context.lastError;
  const isRefreshing = isSnapshotRefreshing(snapState);
  const refreshedFeedback = isSnapshotRefreshed(snapState);

  const snapStateRef = useRef<SnapshotMachineSnapshot>(snapState);
  snapStateRef.current = snapState;
  const workspaceSelectionRef = useRef<WorkspaceSelection>(workspaceSelection);
  workspaceSelectionRef.current = workspaceSelection;
  const includeSubagentsRef = useRef(includeSubagents);
  includeSubagentsRef.current = includeSubagents;
  const attachedConversationIdRef = useRef<string | null>(attachedConversationId);
  attachedConversationIdRef.current = attachedConversationId;
  const isScrubbingRef = useRef(false);

  const hasSyncedPrefsRef = useRef(false);
  const inFlightCallsRef = useRef(0);
  const callQueueRef = useRef<(() => void)[]>([]);

  const dispatchSnapshot = useCallback((event: SnapshotMachineEvent): SnapshotMachineSnapshot => {
    const [next] = snapshotMachine.transition(snapStateRef.current, event);
    snapStateRef.current = next;
    setSnapState(next);
    return next;
  }, []);

  const enqueueToolCall = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const run = async () => {
        inFlightCallsRef.current += 1;
        try {
          resolve(await fn());
        } catch (err) {
          reject(err);
        } finally {
          inFlightCallsRef.current -= 1;
          const next = callQueueRef.current.shift();
          if (next) next();
        }
      };

      if (inFlightCallsRef.current < 2) {
        void run();
      } else {
        callQueueRef.current.push(() => void run());
      }
    });
  }, []);

  const syncPreferencesFromSnapshot = useCallback((prefs: PreferencesPayload | undefined) => {
    if (!prefs) return;
    const wasSynced = hasSyncedPrefsRef.current;
    hasSyncedPrefsRef.current = true;
    if (workspaceSelectionRef.current.mode === "unsynced") {
      const nextWs: WorkspaceSelection = prefs.workspacePath
        ? { mode: "explicit", path: prefs.workspacePath }
        : { mode: "auto" };
      workspaceSelectionRef.current = nextWs;
      setWorkspaceSelection(nextWs);
    }
    if (!wasSynced) {
      const nextInclude = Boolean(prefs.includeSubagents);
      includeSubagentsRef.current = nextInclude;
      setIncludeSubagents(nextInclude);
    }
  }, []);

  const {
    app,
    isConnected,
    error: connectError,
  } = useApp({
    appInfo: { name: "Context Monitor", version: "0.2.0" },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolinput = (params) => {
        const args = params?.arguments;
        const incomingConversationId =
          args && typeof args.conversationId === "string" && args.conversationId
            ? args.conversationId
            : null;
        dispatchSnapshot({ type: "HOST_TOOL_INPUT", conversationId: incomingConversationId });
        if (args && typeof args.workspacePath === "string" && args.workspacePath.trim()) {
          const trimmed = args.workspacePath.trim();
          const nextWs: WorkspaceSelection = { mode: "explicit", path: trimmed };
          workspaceSelectionRef.current = nextWs;
          setWorkspaceSelection(nextWs);
        }
      };

      createdApp.ontoolresult = (result) => {
        if (isContextSnapshot(result?.structuredContent)) {
          const snap = result.structuredContent;
          const prevState = snapStateRef.current;
          const prevId = prevState.context.selectedConversationId;
          const nextState = dispatchSnapshot({ type: "HOST_TOOL_RESULT", snapshot: snap });
          if (nextState !== prevState) {
            const nextId = nextState.context.selectedConversationId;
            if (prevId && nextId !== prevId && attachedConversationIdRef.current) {
              setAttachedConversationId(null);
            }
            syncPreferencesFromSnapshot(snap.preferences);
          }
        }
      };

      createdApp.ontoolcancelled = () => {
        dispatchSnapshot({ type: "HOST_TOOL_CANCELLED" });
      };

      createdApp.onhostcontextchanged = (ctx) => {
        syncDocumentTheme(ctx);
      };
    },
  });

  useHostStyles(app, app?.getHostContext());

  useEffect(() => {
    if (isConnected && app) {
      syncDocumentTheme(app.getHostContext());
    }
  }, [app, isConnected]);

  const hostCaps = isConnected && app ? app.getHostCapabilities() : null;
  const canAttachModelContext = Boolean(hostCaps?.updateModelContext);
  const canOpenAuxFile =
    Boolean(hostCaps?.updateModelContext || hostCaps?.message) && !auxPaneOpenUnsupported;
  const canCallServerTools = Boolean(hostCaps?.serverTools);

  useEffect(() => {
    if (snapState.value !== "spinning") return undefined;
    const seq = snapState.context.seq;
    const delayMs = Math.max(0, snapState.context.spinRemainingMs);
    const timer = window.setTimeout(() => {
      dispatchSnapshot({ type: "SPIN_FLOOR_DONE", seq });
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [dispatchSnapshot, snapState.context.seq, snapState.context.spinRemainingMs, snapState.value]);

  useEffect(() => {
    if (snapState.value !== "refreshed") return undefined;
    const seq = snapState.context.seq;
    const timer = window.setTimeout(() => {
      dispatchSnapshot({ type: "FEEDBACK_TIMEOUT", seq });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [dispatchSnapshot, snapState.context.seq, snapState.value]);

  useEffect(() => {
    const announcement = snapState.context.lastAnnouncement;
    if (announcement) {
      announceStatus(announcement.message);
    }
  }, [snapState.context.lastAnnouncement]);

  const refreshSnapshot = useCallback(
    async (
      conversationId: string | null,
      {
        silent = false,
        reason = "manual",
      }: { silent?: boolean; reason?: SnapshotRequestReason } = {},
    ) => {
      if (!app || !isConnected || !app.getHostCapabilities()?.serverTools) return;

      const hydrateKey = reason === "hydrate" ? conversationId || "__default__" : null;
      const startedAt = performance.now();
      const startedState = dispatchSnapshot({
        type: "START_REQUEST",
        reason,
        silent,
        hydrateKey,
      });
      const mySeq = startedState.context.seq;

      try {
        const args: Record<string, unknown> = {};
        if (conversationId) args.conversationId = conversationId;
        if (workspaceSelectionRef.current.mode === "explicit") {
          args.workspacePath = workspaceSelectionRef.current.path;
        }
        if (hasSyncedPrefsRef.current) {
          args.includeSubagents = includeSubagentsRef.current;
        }

        const result = await enqueueToolCall(() =>
          app.callServerTool({
            name: "get_context_snapshot",
            arguments: args,
          }),
        );

        const spinRemainingMs = silent ? 0 : Math.max(0, 350 - (performance.now() - startedAt));
        if (result?.isError) {
          dispatchSnapshot({
            type: "REQUEST_FAILED",
            seq: mySeq,
            message: extractToolErrorMessage(result, "Failed to refresh context snapshot"),
            spinRemainingMs,
          });
          return;
        }

        if (isContextSnapshot(result?.structuredContent)) {
          const nextState = dispatchSnapshot({
            type: "REQUEST_SUCCEEDED",
            seq: mySeq,
            snapshot: result.structuredContent,
            spinRemainingMs,
          });
          if (nextState.context.seq === mySeq) {
            syncPreferencesFromSnapshot(result.structuredContent.preferences);
          }
          return;
        }

        dispatchSnapshot({
          type: "REQUEST_FAILED",
          seq: mySeq,
          message: "Invalid context snapshot response",
          spinRemainingMs,
        });
      } catch (err) {
        const spinRemainingMs = silent ? 0 : Math.max(0, 350 - (performance.now() - startedAt));
        dispatchSnapshot({
          type: "REQUEST_FAILED",
          seq: mySeq,
          message: err instanceof Error ? err.message : "Failed to refresh context snapshot",
          spinRemainingMs,
        });
      }
    },
    [app, dispatchSnapshot, enqueueToolCall, isConnected, syncPreferencesFromSnapshot],
  );

  // Hydrate initial snapshot on connect
  useEffect(() => {
    if (!isConnected || !canCallServerTools) return;
    const snapStateCur = snapStateRef.current;
    const snapCtx = snapStateCur.context;
    const cur = snapCtx.snapshot?.current;
    if (!snapCtx.snapshot) {
      if (snapCtx.hydrateInFlightKey === null && !isSnapshotRefreshing(snapStateCur)) {
        void refreshSnapshot(
          snapCtx.selectionSource !== "default" ? snapCtx.selectedConversationId : null,
          {
            silent: true,
            reason: "hydrate",
          },
        );
      }
    } else if (cur && cur.trajectory === undefined) {
      const hydrateCid =
        snapCtx.selectionSource !== "default" ? snapCtx.selectedConversationId : null;
      const nextKey = hydrateCid || "__default__";
      if (snapCtx.hydrateInFlightKey !== nextKey) {
        void refreshSnapshot(hydrateCid, { silent: true, reason: "hydrate" });
      }
    }
  }, [canCallServerTools, isConnected, refreshSnapshot, snapshot]);

  // Clear aria-busy on #app once mounted data or error exists
  useEffect(() => {
    const host = document.getElementById("app");
    if (!host) return;
    if (snapshot || lastError || connectError) {
      host.removeAttribute("aria-busy");
    }
  }, [connectError, lastError, snapshot]);

  // 15-second visibility-gated polling
  useEffect(() => {
    if (!isConnected) return;
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        !isSnapshotRefreshing(snapStateRef.current) &&
        !isScrubbingRef.current
      ) {
        void refreshSnapshot(snapStateRef.current.context.selectedConversationId, {
          silent: true,
          reason: "poll",
        });
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isConnected, refreshSnapshot]);

  // Global IME-safe keyboard shortcut ('r' refresh)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const active = document.activeElement;
      const inTextControl =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement;

      if (
        (event.key === "r" || event.key === "R") &&
        !inTextControl &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        if (isSnapshotRefreshing(snapStateRef.current)) return;
        void refreshSnapshot(snapStateRef.current.context.selectedConversationId, {
          silent: false,
          reason: "manual",
        });
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [refreshSnapshot]);

  const savePrefsAndRefresh = useCallback(
    async (
      patch: PreferencesPatch,
      { refreshSnap = true, onError }: { refreshSnap?: boolean; onError?: () => void } = {},
    ) => {
      if (!app || !isConnected || !app.getHostCapabilities()?.serverTools) return;
      try {
        const result = await enqueueToolCall(() =>
          app.callServerTool({
            name: "set_context_preferences",
            arguments: patch as Record<string, unknown>,
          }),
        );
        if (result?.isError) {
          const msg = extractToolErrorMessage(result, "Failed to save preference");
          onError?.();
          dispatchSnapshot({ type: "SET_ERROR", message: msg });
          announceStatus(msg);
          return;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to save preference";
        onError?.();
        dispatchSnapshot({ type: "SET_ERROR", message: msg });
        announceStatus(msg);
        return;
      }
      if (refreshSnap) {
        void refreshSnapshot(snapStateRef.current.context.selectedConversationId, {
          silent: false,
          reason: "prefs",
        });
      }
    },
    [app, dispatchSnapshot, enqueueToolCall, isConnected, refreshSnapshot],
  );

  const handleAttachContext = async () => {
    if (!app || !canAttachModelContext || !snapshot?.current?.hasUsageData) return;
    const text = formatAttachedContextSummary(snapshot);
    if (!text) return;
    try {
      await app.updateModelContext({ content: [{ type: "text", text }] });
      setAttachedConversationId(snapshot.current.conversationId);
      announceStatus("Context summary attached to next prompt");
    } catch (err) {
      announceStatus(err instanceof Error ? err.message : "Failed to attach context");
    }
  };

  const handleClearAttachedContext = async () => {
    if (!app || !canAttachModelContext) return;
    try {
      await app.updateModelContext({ content: [] });
      setAttachedConversationId(null);
      announceStatus("Attached context cleared");
    } catch (err) {
      announceStatus(err instanceof Error ? err.message : "Failed to clear attached context");
    }
  };

  const handleOpenFile = async (uri: string) => {
    if (!app || !uri || !canOpenAuxFile) return;
    try {
      const res: unknown = await app.request(
        {
          method: "com.google.antigravity/toggle-aux-pane",
          params: { tabType: "fileView", uri },
        },
        ToggleAuxPaneResultSchema,
      );
      if (
        res &&
        typeof res === "object" &&
        "isError" in res &&
        (res as { isError?: unknown }).isError === true
      ) {
        announceStatus("Could not open file in side pane");
      }
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? (err as { code?: unknown }).code
          : undefined;
      const msg =
        err instanceof Error
          ? err.message
          : err &&
              typeof err === "object" &&
              "message" in err &&
              typeof (err as { message?: unknown }).message === "string"
            ? (err as { message: string }).message
            : "";
      if (
        code === -32601 ||
        msg.includes("-32601") ||
        msg.toLowerCase().includes("method not found")
      ) {
        setAuxPaneOpenUnsupported(true);
      } else {
        announceStatus("Could not open file in side pane");
      }
    }
  };

  const isDrawerOpen = useCallback(
    (drawerId: DrawerId): boolean => Boolean(userToggledDrawers[drawerId]),
    [userToggledDrawers],
  );

  const handleToggleDrawer = useCallback((drawerId: DrawerId, open: boolean) => {
    setUserToggledDrawers((prev) => ({ ...prev, [drawerId]: open }));
  }, []);

  const handleScrubActiveChange = useCallback((active: boolean) => {
    isScrubbingRef.current = active;
  }, []);

  const handleSelectConversation = useCallback(
    (nextId: string) => {
      if (!nextId) return;
      dispatchSnapshot({ type: "USER_SELECT_CONVERSATION", conversationId: nextId });
      if (attachedConversationIdRef.current && attachedConversationIdRef.current !== nextId) {
        setAttachedConversationId(null);
      }
      void refreshSnapshot(nextId, { silent: false, reason: "thread" });
    },
    [dispatchSnapshot, refreshSnapshot],
  );

  const threadSelectItems = useMemo<SelectItemOption[]>(() => {
    const convs = snapshot?.conversations ?? [];
    if (convs.length === 0) {
      return [{ value: "", label: "No interactive transcripts found" }];
    }
    return convs.map((conv) => {
      const pctSuffix = conv.usedPercent !== null ? ` (${Math.round(conv.usedPercent)}%)` : "";
      const rel = formatRelativeTime(conv.lastUpdated);
      const kindPrefix = conv.kind && conv.kind !== "interactive" ? `[${conv.kind}] ` : "";
      return {
        value: conv.conversationId,
        label: `${kindPrefix}${conv.title}${pctSuffix}${rel ? ` · ${rel}` : ""}`,
      };
    });
  }, [snapshot?.conversations]);

  if (!snapshot) {
    const fatalError = lastError || connectError?.message;
    if (fatalError) {
      return (
        <div className="shell">
          <section className="inspector" id="inspector">
            <div className="inspector-inner">
              <header className="header">
                <div className="header-top">
                  <div className="header-left">
                    <h1 className="title">Context</h1>
                  </div>
                </div>
              </header>
              <Alert>
                <AlertDescription>{fatalError}</AlertDescription>
              </Alert>
              {canCallServerTools && (
                <div className="fatal-error-actions">
                  <Button
                    id="retry-btn"
                    aria-disabled={isRefreshing ? "true" : undefined}
                    onClick={() => {
                      if (isSnapshotRefreshing(snapStateRef.current)) return;
                      void refreshSnapshot(snapStateRef.current.context.selectedConversationId, {
                        silent: false,
                        reason: "manual",
                      });
                    }}
                  >
                    Retry
                  </Button>
                </div>
              )}
            </div>
          </section>
        </div>
      );
    }
    return <SkeletonShell />;
  }

  const { current, conversations, inventory, serviceStatus } = snapshot;
  const exact = current?.exact;
  const model = current?.model;
  const isAttached =
    Boolean(attachedConversationId) && attachedConversationId === current?.conversationId;
  const selectedThreadValue = conversations.length > 0 ? (current?.conversationId ?? "") : "";

  return (
    <div className="shell">
      <section className="inspector" id="inspector">
        <div className="inspector-inner">
          <header className="header">
            <div className="header-top">
              <div className="header-left">
                <h1 className="title">Context</h1>
                {current?.title && (
                  <span className="header-thread-title" title={current.title}>
                    {current.title}
                  </span>
                )}
              </div>
              <div className="header-icon-actions">
                <Tooltip>
                  <TooltipTrigger
                    id="info-btn"
                    className="icon-btn icon-btn-quiet"
                    aria-label="About exact and estimated metrics"
                  >
                    <Info aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipContent id="tip-methodology" align="end">
                    Total active tokens, cache split, output tokens, and checkpoints are exact from
                    local transcript.jsonl. Category splits, tool attribution, and MCP/rule/artifact
                    footprints are local estimates.
                  </TooltipContent>
                </Tooltip>
                <Button
                  id="refresh-btn"
                  variant="icon"
                  className={cn(isRefreshing && "spinning", refreshedFeedback && "refreshed")}
                  aria-label="Refresh context metrics"
                  title="Refresh (r)"
                  aria-disabled={isRefreshing ? "true" : undefined}
                  onClick={() => {
                    if (isSnapshotRefreshing(snapStateRef.current)) return;
                    void refreshSnapshot(snapStateRef.current.context.selectedConversationId, {
                      silent: false,
                      reason: "manual",
                    });
                  }}
                >
                  <RefreshCw aria-hidden="true" />
                </Button>
              </div>
            </div>
            <div className="header-toolbar header-actions">
              <WorkspacePicker
                inventory={inventory}
                selectedWorkspacePath={
                  workspaceSelection.mode === "unsynced"
                    ? undefined
                    : workspaceSelection.mode === "explicit"
                      ? workspaceSelection.path
                      : null
                }
                onSelectWorkspace={(nextWs) => {
                  const prevSelection = workspaceSelectionRef.current;
                  const nextSelection: WorkspaceSelection = nextWs
                    ? { mode: "explicit", path: nextWs }
                    : { mode: "auto" };
                  workspaceSelectionRef.current = nextSelection;
                  setWorkspaceSelection(nextSelection);
                  void savePrefsAndRefresh(
                    { workspacePath: nextWs },
                    {
                      refreshSnap: true,
                      onError: () => {
                        const cur = workspaceSelectionRef.current;
                        const stillOptimistic =
                          nextSelection.mode === "auto"
                            ? cur.mode === "auto"
                            : cur.mode === "explicit" && cur.path === nextSelection.path;
                        if (stillOptimistic) {
                          workspaceSelectionRef.current = prevSelection;
                          setWorkspaceSelection(prevSelection);
                        }
                      },
                    },
                  );
                  announceStatus(nextWs ? `Workspace set to ${nextWs}` : "Workspace set to Auto");
                }}
              />
              {canAttachModelContext && current?.hasUsageData && (
                <div className="attach-controls">
                  {isAttached && (
                    <Button
                      id="clear-context-btn"
                      variant="quiet"
                      onClick={() => void handleClearAttachedContext()}
                    >
                      Clear
                    </Button>
                  )}
                  <Button
                    id="attach-context-btn"
                    className={cn(isAttached && "is-attached")}
                    onClick={() => void handleAttachContext()}
                  >
                    {isAttached ? "Attached" : "Attach context"}
                  </Button>
                </div>
              )}
            </div>
          </header>

          {lastError && (
            <Alert>
              <AlertDescription>{lastError}</AlertDescription>
            </Alert>
          )}

          <div className="thread-bar">
            <div className="thread-select-row">
              <span id="thread-select-label" className="sr-only">
                Conversation
              </span>
              <Select
                items={threadSelectItems}
                disabled={conversations.length === 0}
                value={selectedThreadValue}
                onValueChange={(nextId) => {
                  if (nextId) handleSelectConversation(nextId);
                }}
              >
                <SelectTrigger
                  id="thread-select"
                  className="cm-select-trigger-thread"
                  aria-labelledby="thread-select-label"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {threadSelectItems.map((item) => (
                      <SelectItem key={item.value || "__empty"} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <label
                className="toggle-chip"
                htmlFor="compact-subagents-toggle"
                title="Include subagent and background worker transcripts"
              >
                <input
                  id="compact-subagents-toggle"
                  type="checkbox"
                  checked={includeSubagents}
                  onChange={(e) => {
                    const prevInclude = includeSubagentsRef.current;
                    const nextInclude = e.currentTarget.checked;
                    includeSubagentsRef.current = nextInclude;
                    setIncludeSubagents(nextInclude);
                    hasSyncedPrefsRef.current = true;
                    void savePrefsAndRefresh(
                      { includeSubagents: nextInclude },
                      {
                        refreshSnap: true,
                        onError: () => {
                          if (includeSubagentsRef.current === nextInclude) {
                            includeSubagentsRef.current = prevInclude;
                            setIncludeSubagents(prevInclude);
                          }
                        },
                      },
                    );
                  }}
                />
                <span>Show all</span>
              </label>
            </div>
            <div className="thread-meta">
              {current?.kind && current.kind !== "interactive" && (
                <Badge variant="muted">{current.kind}</Badge>
              )}
              {model?.displayName && (
                <span className="meta-model" data-slot="meta-model">
                  {model.displayName}
                </span>
              )}
              {model?.windowSource && (
                <span className="meta-source" data-slot="meta-source" title={model.windowSource}>
                  {model.windowSource}
                </span>
              )}
              {exact && exact.checkpointCount > 0 && (
                <span className="meta-compactions" data-slot="meta-compactions">
                  {exact.checkpointCount} compaction{exact.checkpointCount === 1 ? "" : "s"}
                </span>
              )}
            </div>
          </div>

          <UsageSummary current={current} inventory={inventory} />

          <InspectorDrawers
            current={current}
            inventory={inventory}
            serviceStatus={serviceStatus}
            allowOpenFile={canOpenAuxFile}
            isDrawerOpen={isDrawerOpen}
            onToggleDrawer={handleToggleDrawer}
            onOpenFile={(uri) => void handleOpenFile(uri)}
            onScrubActiveChange={handleScrubActiveChange}
          />
        </div>
      </section>
    </div>
  );
}
