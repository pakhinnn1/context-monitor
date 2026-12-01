import {
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import { useApp, useHostStyles } from "@modelcontextprotocol/ext-apps/react";
import { Info, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ConversationFilter,
  ConversationSort,
  ListKindFilter,
  PreferencesPatch,
  PreferencesPayload,
} from "../contracts.ts";
import { InspectorDrawers, type DrawerId } from "./components/InspectorDrawers.tsx";
import { SkeletonShell } from "./components/SkeletonShell.tsx";
import { ThreadRail, type RailState } from "./components/ThreadRail.tsx";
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
import {
  ToggleAuxPaneResultSchema,
  isContextSnapshot,
  isConversationListResponse,
} from "./lib/guards.ts";
import {
  isSnapshotRefreshed,
  isSnapshotRefreshing,
  snapshotMachine,
  type SnapshotMachineEvent,
  type SnapshotMachineSnapshot,
  type SnapshotRequestReason,
} from "./lib/snapshotMachine.ts";
import { cn } from "./lib/utils.ts";

const INITIAL_RAIL_STATE: RailState = {
  query: "",
  kind: "interactive",
  filter: "all",
  sort: "recent",
  offset: 0,
  limit: 35,
  items: [],
  fleet: null,
  totalMatching: 0,
  hasMore: false,
  loading: false,
  loadingMore: false,
  error: null,
};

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

function measureHostWidth(): number {
  const host = document.getElementById("app");
  const rectWidth = host?.getBoundingClientRect?.().width || 0;
  if (rectWidth > 0) return rectWidth;
  return document.documentElement?.clientWidth || window.innerWidth || 0;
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
  const [isWideMode, setIsWideMode] = useState(() => measureHostWidth() >= 760);
  const [railState, setRailState] = useState<RailState>(INITIAL_RAIL_STATE);
  const [userToggledDrawers, setUserToggledDrawers] = useState<Record<string, boolean>>({});
  const [isScrubbing, setIsScrubbing] = useState(false);

  const snapshot = snapState.context.snapshot;
  const selectedConversationId = snapState.context.selectedConversationId;
  const lastError = snapState.context.lastError;
  const isRefreshing = isSnapshotRefreshing(snapState);
  const refreshedFeedback = isSnapshotRefreshed(snapState);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const snapStateRef = useRef<SnapshotMachineSnapshot>(snapState);
  snapStateRef.current = snapState;
  const workspaceSelectionRef = useRef<WorkspaceSelection>(workspaceSelection);
  workspaceSelectionRef.current = workspaceSelection;
  const includeSubagentsRef = useRef(includeSubagents);
  includeSubagentsRef.current = includeSubagents;
  const attachedConversationIdRef = useRef<string | null>(attachedConversationId);
  attachedConversationIdRef.current = attachedConversationId;
  const isWideModeRef = useRef(isWideMode);
  isWideModeRef.current = isWideMode;
  const isScrubbingRef = useRef(isScrubbing);
  isScrubbingRef.current = isScrubbing;
  const railStateRef = useRef<RailState>(railState);
  railStateRef.current = railState;

  const hasSyncedPrefsRef = useRef(false);
  const railLoadedRef = useRef(false);
  const railSeqRef = useRef(0);
  const inFlightCallsRef = useRef(0);
  const callQueueRef = useRef<(() => void)[]>([]);
  const searchDebounceTimerRef = useRef<number | null>(null);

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
      setRailState((prev) => {
        if (!railLoadedRef.current) {
          const nextKind: ListKindFilter = nextInclude ? "all" : "interactive";
          return prev.kind === nextKind ? prev : { ...prev, kind: nextKind };
        }
        if (nextInclude && prev.kind === "interactive") {
          return { ...prev, kind: "all" };
        }
        return prev;
      });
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

  const refreshRail = useCallback(
    async (
      { silent = false, resetOffset = true }: { silent?: boolean; resetOffset?: boolean } = {},
      overrides: Partial<Pick<RailState, "query" | "kind" | "filter" | "sort">> = {},
    ) => {
      if (!app || !isConnected || !app.getHostCapabilities()?.serverTools) return;

      const curRail = { ...railStateRef.current, ...overrides };
      const wasRailLoaded = railLoadedRef.current;
      const mySeq = ++railSeqRef.current;
      const nextOffset = resetOffset ? 0 : curRail.items.length;

      setRailState((prev) => ({
        ...prev,
        ...overrides,
        loading: resetOffset ? !silent || prev.items.length === 0 : prev.loading,
        loadingMore: !resetOffset,
        error: null,
      }));

      try {
        const result = await enqueueToolCall(() =>
          app.callServerTool({
            name: "list_conversations",
            arguments: {
              query: curRail.query,
              kind: curRail.kind,
              filter: curRail.filter,
              sort: curRail.sort,
              offset: nextOffset,
              limit: curRail.limit,
            },
          }),
        );

        if (mySeq !== railSeqRef.current) return;

        if (isConversationListResponse(result?.structuredContent)) {
          const data = result.structuredContent;
          railLoadedRef.current = true;
          setRailState((prev) => ({
            ...prev,
            fleet: data.fleet,
            totalMatching: data.totalMatching,
            hasMore: Boolean(data.hasMore),
            offset: nextOffset,
            items: resetOffset ? data.items : [...prev.items, ...data.items],
            loading: false,
            loadingMore: false,
          }));

          const snapStateCur = snapStateRef.current;
          const snapCtx = snapStateCur.context;
          if (
            !wasRailLoaded &&
            snapCtx.selectionSource === "default" &&
            !snapCtx.hydrateInFlightKey &&
            !isSnapshotRefreshing(snapStateCur) &&
            !curRail.query &&
            curRail.filter === "all" &&
            curRail.sort === "recent" &&
            data.items.length > 0 &&
            data.items[0] &&
            snapCtx.selectedConversationId !== data.items[0].conversationId
          ) {
            void refreshSnapshot(data.items[0].conversationId, {
              silent: true,
              reason: "hydrate",
            });
          }
        }
      } catch (err) {
        if (mySeq !== railSeqRef.current) return;
        const message = err instanceof Error ? err.message : "Failed to load conversations";
        setRailState((prev) => ({
          ...prev,
          loading: false,
          loadingMore: false,
          error: message,
        }));
      } finally {
        if (mySeq === railSeqRef.current) {
          setRailState((prev) =>
            prev.loading || prev.loadingMore
              ? { ...prev, loading: false, loadingMore: false }
              : prev,
          );
        }
      }
    },
    [app, enqueueToolCall, isConnected, refreshSnapshot],
  );

  // Hydrate initial snapshot & rail on connect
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
    if (isWideModeRef.current && !railLoadedRef.current) {
      void refreshRail({ silent: true, resetOffset: true });
    }
  }, [canCallServerTools, isConnected, refreshRail, refreshSnapshot, snapshot]);

  // Clear aria-busy on #app once mounted data or error exists
  useEffect(() => {
    const host = document.getElementById("app");
    if (!host) return;
    if (snapshot || lastError || connectError) {
      host.removeAttribute("aria-busy");
    }
  }, [connectError, lastError, snapshot]);

  // ResizeObserver for 760px dual-surface threshold
  useEffect(() => {
    const host = document.getElementById("app");
    const updateWidth = (width: number) => {
      if (!width || width <= 0) return;
      const nextWide = width >= 760;
      if (nextWide !== isWideModeRef.current) {
        isWideModeRef.current = nextWide;
        setIsWideMode(nextWide);
        if (nextWide && !railLoadedRef.current && isConnected) {
          void refreshRail({ silent: true, resetOffset: true });
        }
      }
    };

    updateWidth(measureHostWidth());
    if (host && typeof ResizeObserver === "function") {
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          updateWidth(entry.contentRect.width);
        }
      });
      ro.observe(host);
      return () => ro.disconnect();
    }
    return undefined;
  }, [isConnected, refreshRail]);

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
        if (isWideModeRef.current) {
          void refreshRail({ silent: true, resetOffset: true });
        }
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isConnected, refreshRail, refreshSnapshot]);

  // Global IME-safe keyboard shortcuts ('/' search, 'r' refresh)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const active = document.activeElement;
      const inTextControl =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement;

      if (
        event.key === "/" &&
        !inTextControl &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        if (isWideModeRef.current && searchInputRef.current) {
          event.preventDefault();
          searchInputRef.current.focus();
          searchInputRef.current.select();
        }
        return;
      }

      if (
        (event.key === "r" || event.key === "R") &&
        !inTextControl &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        void refreshSnapshot(snapStateRef.current.context.selectedConversationId, {
          silent: false,
          reason: "manual",
        });
        if (isWideModeRef.current) {
          void refreshRail({ silent: false, resetOffset: true });
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [refreshRail, refreshSnapshot]);

  const savePrefsAndRefresh = useCallback(
    async (
      patch: PreferencesPatch,
      {
        refreshSnap = true,
        refreshList = false,
        onError,
      }: { refreshSnap?: boolean; refreshList?: boolean; onError?: () => void } = {},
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
      if (refreshList && isWideModeRef.current) {
        void refreshRail({ silent: false, resetOffset: true });
      }
    },
    [app, dispatchSnapshot, enqueueToolCall, isConnected, refreshRail, refreshSnapshot],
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
    (drawerId: DrawerId): boolean => {
      if (drawerId in userToggledDrawers) {
        return Boolean(userToggledDrawers[drawerId]);
      }
      if (
        isWideMode &&
        (drawerId === "trajectory" || drawerId === "top-tools" || drawerId === "artifacts")
      ) {
        return true;
      }
      return false;
    },
    [isWideMode, userToggledDrawers],
  );

  const handleToggleDrawer = useCallback((drawerId: DrawerId, open: boolean) => {
    setUserToggledDrawers((prev) => ({ ...prev, [drawerId]: open }));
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
        <Alert>
          <AlertDescription>{fatalError}</AlertDescription>
        </Alert>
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
      <ThreadRail
        railState={railState}
        selectedConversationId={selectedConversationId}
        searchInputRef={searchInputRef}
        onSearchChange={(query) => {
          setRailState((prev) => ({ ...prev, query }));
          if (searchDebounceTimerRef.current !== null) {
            window.clearTimeout(searchDebounceTimerRef.current);
          }
          searchDebounceTimerRef.current = window.setTimeout(() => {
            void refreshRail({ silent: false, resetOffset: true }, { query });
          }, 180);
        }}
        onClearSearch={() => {
          if (searchDebounceTimerRef.current !== null) {
            window.clearTimeout(searchDebounceTimerRef.current);
          }
          void refreshRail({ silent: false, resetOffset: true }, { query: "" });
        }}
        onKindChange={(nextKind) => {
          if (nextKind === "interactive" || nextKind === "all") {
            const prevInclude = includeSubagentsRef.current;
            const nextInclude = nextKind === "all";
            if (prevInclude !== nextInclude) {
              includeSubagentsRef.current = nextInclude;
              setIncludeSubagents(nextInclude);
              hasSyncedPrefsRef.current = true;
              void savePrefsAndRefresh(
                { includeSubagents: nextInclude },
                {
                  refreshSnap: true,
                  refreshList: false,
                  onError: () => {
                    if (includeSubagentsRef.current === nextInclude) {
                      includeSubagentsRef.current = prevInclude;
                      setIncludeSubagents(prevInclude);
                      const rollbackKind: ListKindFilter = prevInclude ? "all" : "interactive";
                      setRailState((prev) =>
                        prev.kind === nextKind ? { ...prev, kind: rollbackKind } : prev,
                      );
                    }
                  },
                },
              );
            }
          }
          void refreshRail({ silent: false, resetOffset: true }, { kind: nextKind });
        }}
        onSortChange={(sort: ConversationSort) => {
          void refreshRail({ silent: false, resetOffset: true }, { sort });
        }}
        onFilterChange={(filter: ConversationFilter) => {
          void refreshRail({ silent: false, resetOffset: true }, { filter });
        }}
        onSelectConversation={handleSelectConversation}
        onLoadMore={() => {
          void refreshRail({ silent: false, resetOffset: false });
        }}
      />

      <section className="inspector" id="inspector">
        <div className="inspector-inner">
          <header className="header">
            <div className="header-left">
              <h1 className="title">Context</h1>
              {current?.title && (
                <span className="header-thread-title" title={current.title}>
                  {current.title}
                </span>
              )}
            </div>
            <div className="header-actions">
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
                <>
                  <Button
                    id="attach-context-btn"
                    className={cn(isAttached && "is-attached")}
                    onClick={() => void handleAttachContext()}
                  >
                    {isAttached ? "Attached" : "Attach context"}
                  </Button>
                  {isAttached && (
                    <Button
                      id="clear-context-btn"
                      variant="quiet"
                      onClick={() => void handleClearAttachedContext()}
                    >
                      Clear
                    </Button>
                  )}
                </>
              )}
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
                  void refreshSnapshot(snapStateRef.current.context.selectedConversationId, {
                    silent: false,
                    reason: "manual",
                  });
                  if (isWideMode) {
                    void refreshRail({ silent: false, resetOffset: true });
                  }
                }}
              >
                <RefreshCw aria-hidden="true" />
              </Button>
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
                    const nextKind: ListKindFilter = nextInclude ? "all" : "interactive";
                    setRailState((prev) => ({ ...prev, kind: nextKind }));
                    void savePrefsAndRefresh(
                      { includeSubagents: nextInclude },
                      {
                        refreshSnap: true,
                        refreshList: true,
                        onError: () => {
                          if (includeSubagentsRef.current === nextInclude) {
                            includeSubagentsRef.current = prevInclude;
                            setIncludeSubagents(prevInclude);
                            const rollbackKind: ListKindFilter = prevInclude
                              ? "all"
                              : "interactive";
                            setRailState((prev) =>
                              prev.kind === nextKind ? { ...prev, kind: rollbackKind } : prev,
                            );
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
                <span className="meta-source" data-slot="meta-source">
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
            onScrubActiveChange={setIsScrubbing}
          />
        </div>
      </section>
    </div>
  );
}
