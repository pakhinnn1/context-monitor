import {
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import { useApp, useHostStyles } from "@modelcontextprotocol/ext-apps/react";
import { Info, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ContextSnapshot,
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

export function App() {
  const [snapshot, setSnapshot] = useState<ContextSnapshot | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedWorkspacePath, setSelectedWorkspacePath] = useState<string | null>(null);
  const [includeSubagents, setIncludeSubagents] = useState(false);
  const [attachedConversationId, setAttachedConversationId] = useState<string | null>(null);
  const [auxPaneOpenUnsupported, setAuxPaneOpenUnsupported] = useState(false);
  const [isWideMode, setIsWideMode] = useState(() => measureHostWidth() >= 760);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshedFeedback, setRefreshedFeedback] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [railState, setRailState] = useState<RailState>(INITIAL_RAIL_STATE);
  const [userToggledDrawers, setUserToggledDrawers] = useState<Record<string, boolean>>({});
  const [isScrubbing, setIsScrubbing] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const snapshotRef = useRef<ContextSnapshot | null>(null);
  snapshotRef.current = snapshot;
  const selectedConversationIdRef = useRef<string | null>(selectedConversationId);
  selectedConversationIdRef.current = selectedConversationId;
  const selectedWorkspacePathRef = useRef<string | null>(selectedWorkspacePath);
  selectedWorkspacePathRef.current = selectedWorkspacePath;
  const includeSubagentsRef = useRef(includeSubagents);
  includeSubagentsRef.current = includeSubagents;
  const attachedConversationIdRef = useRef<string | null>(attachedConversationId);
  attachedConversationIdRef.current = attachedConversationId;
  const isWideModeRef = useRef(isWideMode);
  isWideModeRef.current = isWideMode;
  const isRefreshingRef = useRef(isRefreshing);
  isRefreshingRef.current = isRefreshing;
  const isScrubbingRef = useRef(isScrubbing);
  isScrubbingRef.current = isScrubbing;
  const railStateRef = useRef<RailState>(railState);
  railStateRef.current = railState;

  const hasExplicitSelectionRef = useRef(false);
  const hasSyncedPrefsRef = useRef(false);
  const hasHydratedDetailsRef = useRef(false);
  const hydrateInFlightKeyRef = useRef<string | null>(null);
  const railLoadedRef = useRef(false);
  const snapshotSeqRef = useRef(0);
  const railSeqRef = useRef(0);
  const inFlightCallsRef = useRef(0);
  const callQueueRef = useRef<(() => void)[]>([]);
  const refreshDoneTimerRef = useRef<number | null>(null);
  const searchDebounceTimerRef = useRef<number | null>(null);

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
    hasSyncedPrefsRef.current = true;
    if (selectedWorkspacePathRef.current === null && prefs.workspacePath) {
      selectedWorkspacePathRef.current = prefs.workspacePath;
      setSelectedWorkspacePath(prefs.workspacePath);
    }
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
        if (args && typeof args.conversationId === "string" && args.conversationId) {
          selectedConversationIdRef.current = args.conversationId;
          setSelectedConversationId(args.conversationId);
          hasExplicitSelectionRef.current = true;
        } else {
          hasExplicitSelectionRef.current = false;
        }
        if (args && typeof args.workspacePath === "string" && args.workspacePath.trim()) {
          const trimmed = args.workspacePath.trim();
          selectedWorkspacePathRef.current = trimmed;
          setSelectedWorkspacePath(trimmed);
        }
      };

      createdApp.ontoolresult = (result) => {
        if (isContextSnapshot(result?.structuredContent)) {
          const snap = result.structuredContent;
          const curSnap = snapshotRef.current;
          if (
            !hasExplicitSelectionRef.current &&
            hasHydratedDetailsRef.current &&
            curSnap?.generatedAt &&
            snap.generatedAt &&
            snap.generatedAt <= curSnap.generatedAt
          ) {
            return;
          }

          const prevId = selectedConversationIdRef.current;
          const nextId = snap.selectedConversationId || prevId;
          selectedConversationIdRef.current = nextId;
          setSelectedConversationId(nextId);
          if (prevId && nextId !== prevId && attachedConversationIdRef.current) {
            setAttachedConversationId(null);
          }

          syncPreferencesFromSnapshot(snap.preferences);
          setLastError(null);
          setSnapshot(snap);
        }
      };

      createdApp.ontoolcancelled = () => {
        setIsRefreshing(false);
        setRefreshedFeedback(false);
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

  const refreshSnapshot = useCallback(
    async (
      conversationId: string | null,
      { silent = false, reason = "manual" }: { silent?: boolean; reason?: string } = {},
    ) => {
      if (!app || !isConnected || !app.getHostCapabilities()?.serverTools) return;

      const isHydrate = reason === "hydrate";
      const myHydrateKey = isHydrate ? conversationId || "__default__" : null;
      if (isHydrate) {
        hydrateInFlightKeyRef.current = myHydrateKey;
      }

      const mySeq = ++snapshotSeqRef.current;
      isRefreshingRef.current = true;
      setIsRefreshing(true);
      const startedAt = performance.now();
      if (!silent) {
        setLastError(null);
        if (refreshDoneTimerRef.current !== null) {
          window.clearTimeout(refreshDoneTimerRef.current);
          refreshDoneTimerRef.current = null;
        }
        setRefreshedFeedback(false);
      }

      let succeeded = false;
      let errMsg: string | null = null;
      let nextSnap: ContextSnapshot | null = null;

      try {
        const args: Record<string, unknown> = {};
        if (conversationId) args.conversationId = conversationId;
        if (selectedWorkspacePathRef.current) args.workspacePath = selectedWorkspacePathRef.current;
        if (hasSyncedPrefsRef.current) {
          args.includeSubagents = includeSubagentsRef.current;
        }

        const result = await enqueueToolCall(() =>
          app.callServerTool({
            name: "get_context_snapshot",
            arguments: args,
          }),
        );

        if (mySeq !== snapshotSeqRef.current) return;

        if (isContextSnapshot(result?.structuredContent)) {
          nextSnap = result.structuredContent;
          const nextId = nextSnap.selectedConversationId || selectedConversationIdRef.current;
          selectedConversationIdRef.current = nextId;
          setSelectedConversationId(nextId);
          hasHydratedDetailsRef.current = true;
          syncPreferencesFromSnapshot(nextSnap.preferences);
          setLastError(null);
          setSnapshot(nextSnap);
          succeeded = true;
        }
      } catch (err) {
        if (mySeq !== snapshotSeqRef.current) return;
        errMsg = err instanceof Error ? err.message : "Failed to refresh context snapshot";
        setLastError(errMsg);
      } finally {
        if (mySeq === snapshotSeqRef.current) {
          if (isHydrate && hydrateInFlightKeyRef.current === myHydrateKey) {
            hydrateInFlightKeyRef.current = null;
          }
          if (!silent) {
            const elapsed = performance.now() - startedAt;
            if (elapsed < 350) {
              await new Promise((r) => setTimeout(r, 350 - elapsed));
            }
          }
          isRefreshingRef.current = false;
          setIsRefreshing(false);
          setRefreshedFeedback(!silent && succeeded);
          if (!silent && succeeded) {
            refreshDoneTimerRef.current = window.setTimeout(() => {
              setRefreshedFeedback(false);
            }, 900);
            if (reason === "thread") {
              const title = nextSnap?.current?.title ?? snapshotRef.current?.current?.title;
              announceStatus(title ? `Switched to ${title}` : "Conversation updated");
            } else if (reason !== "hydrate" && reason !== "prefs") {
              announceStatus("Context metrics refreshed");
            }
          } else if (!silent && errMsg) {
            announceStatus(`Refresh failed: ${errMsg}`);
          }
        }
      }
    },
    [app, enqueueToolCall, isConnected, syncPreferencesFromSnapshot],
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

          if (
            !wasRailLoaded &&
            !hasExplicitSelectionRef.current &&
            !hydrateInFlightKeyRef.current &&
            !isRefreshingRef.current &&
            !curRail.query &&
            curRail.filter === "all" &&
            curRail.sort === "recent" &&
            data.items.length > 0 &&
            data.items[0] &&
            selectedConversationIdRef.current !== data.items[0].conversationId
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
    const cur = snapshotRef.current?.current;
    if (!snapshotRef.current) {
      void refreshSnapshot(
        hasExplicitSelectionRef.current ? selectedConversationIdRef.current : null,
        {
          silent: true,
          reason: "hydrate",
        },
      );
    } else if (cur && cur.trajectory === undefined) {
      const hydrateCid = hasExplicitSelectionRef.current ? selectedConversationIdRef.current : null;
      const nextKey = hydrateCid || "__default__";
      if (hydrateInFlightKeyRef.current !== nextKey) {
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
        !isRefreshingRef.current &&
        !isScrubbingRef.current
      ) {
        void refreshSnapshot(selectedConversationIdRef.current, { silent: true });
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
        void refreshSnapshot(selectedConversationIdRef.current, {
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
      }: { refreshSnap?: boolean; refreshList?: boolean } = {},
    ) => {
      if (!app || !isConnected || !app.getHostCapabilities()?.serverTools) return;
      try {
        await enqueueToolCall(() =>
          app.callServerTool({
            name: "set_context_preferences",
            arguments: patch as Record<string, unknown>,
          }),
        );
      } catch (err) {
        announceStatus(err instanceof Error ? err.message : "Failed to save preference");
      }
      if (refreshSnap) {
        void refreshSnapshot(selectedConversationIdRef.current, {
          silent: false,
          reason: "prefs",
        });
      }
      if (refreshList && isWideModeRef.current) {
        void refreshRail({ silent: false, resetOffset: true });
      }
    },
    [app, enqueueToolCall, isConnected, refreshRail, refreshSnapshot],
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
      selectedConversationIdRef.current = nextId;
      setSelectedConversationId(nextId);
      hasExplicitSelectionRef.current = true;
      if (attachedConversationIdRef.current && attachedConversationIdRef.current !== nextId) {
        setAttachedConversationId(null);
      }
      void refreshSnapshot(nextId, { silent: false, reason: "thread" });
    },
    [refreshSnapshot],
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
            const nextInclude = nextKind === "all";
            if (includeSubagents !== nextInclude) {
              includeSubagentsRef.current = nextInclude;
              setIncludeSubagents(nextInclude);
              hasSyncedPrefsRef.current = true;
              void savePrefsAndRefresh(
                { includeSubagents: nextInclude },
                { refreshSnap: true, refreshList: false },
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
                selectedWorkspacePath={selectedWorkspacePath}
                onSelectWorkspace={(nextWs) => {
                  selectedWorkspacePathRef.current = nextWs;
                  setSelectedWorkspacePath(nextWs);
                  void savePrefsAndRefresh({ workspacePath: nextWs }, { refreshSnap: true });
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
                  void refreshSnapshot(selectedConversationIdRef.current, {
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
                    const nextInclude = e.currentTarget.checked;
                    includeSubagentsRef.current = nextInclude;
                    setIncludeSubagents(nextInclude);
                    hasSyncedPrefsRef.current = true;
                    const nextKind: ListKindFilter = nextInclude ? "all" : "interactive";
                    setRailState((prev) => ({ ...prev, kind: nextKind }));
                    void savePrefsAndRefresh(
                      { includeSubagents: nextInclude },
                      { refreshSnap: true, refreshList: true },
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
