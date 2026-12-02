// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ContextSnapshot } from "../contracts.ts";
import { App } from "./App.tsx";
import { InspectorDrawers } from "./components/InspectorDrawers.tsx";
import { SkeletonShell } from "./components/SkeletonShell.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface FakeApp {
  ontoolinput?: (params: { arguments?: Record<string, unknown> }) => void;
  ontoolresult?: (result: { structuredContent?: unknown }) => void;
  ontoolcancelled?: () => void;
  onhostcontextchanged?: (ctx: unknown) => void;
  getHostContext: () => Record<string, unknown>;
  getHostCapabilities: () => Record<string, unknown>;
  callServerTool: ReturnType<typeof vi.fn>;
  updateModelContext: ReturnType<typeof vi.fn>;
  request: ReturnType<typeof vi.fn>;
}

let currentFakeApp: FakeApp;

vi.mock("@modelcontextprotocol/ext-apps/react", () => ({
  useApp: ({ onAppCreated }: { onAppCreated?: (app: FakeApp) => void }) => {
    const refKey = "__cmTestCalled";
    if (!(currentFakeApp as unknown as Record<string, boolean>)[refKey]) {
      (currentFakeApp as unknown as Record<string, boolean>)[refKey] = true;
      onAppCreated?.(currentFakeApp);
    }
    return { app: currentFakeApp, isConnected: true, error: null };
  },
  useHostStyles: () => {},
}));

function makeSnapshot(overrides: Partial<ContextSnapshot> = {}): ContextSnapshot {
  const base: ContextSnapshot = {
    schemaVersion: 2,
    generatedAt: "2026-12-01T10:00:00.000Z",
    serviceStatus: { reachable: true, reason: "ok", enrichedCount: 1 },
    totalTrackedConversations: 1,
    selectedConversationId: "conv-1",
    requestedConversationFound: true,
    current: {
      conversationId: "conv-1",
      title: "Thread One",
      kind: "interactive",
      runState: null,
      model: {
        id: "gemini-4-neon",
        displayName: "Gemini 4 Neon",
        contextWindow: 1_000_000,
        windowSource: "Model native spec (1M)",
        windowVerified: true,
      },
      lastUpdated: "2026-12-01T10:00:00.000Z",
      usedFullTranscript: false,
      exact: {
        activeTokens: 100_000,
        inputTokens: 20_000,
        cacheReadTokens: 80_000,
        cacheHitPercent: 80,
        lastOutputTokens: 500,
        totalOutputTokens: 2_000,
        postCheckpointOutputTokens: 2_000,
        turnCount: 4,
        checkpointCount: 0,
        cumulativeInputTokens: 200_000,
        cumulativeCacheReadTokens: 160_000,
        cacheInvalidationCount: 0,
        freeTokens: 900_000,
        freePercent: 90,
        usedPercent: 10,
      },
      segments: [],
      hasUsageData: true,
      trajectory: {
        points: [],
        totalTurnCount: 0,
        checkpointCount: 0,
        isBounded: false,
      },
      topTools: [],
      artifacts: {
        count: 0,
        totalBytes: 0,
        totalEstTokens: 0,
        items: [],
      },
    },
    conversations: [
      {
        conversationId: "conv-1",
        title: "Thread One",
        kind: "interactive",
        modelId: "gemini-4-neon",
        modelName: "Gemini 4 Neon",
        activeTokens: 100_000,
        contextWindow: 1_000_000,
        usedPercent: 10,
        turnCount: 4,
        checkpointCount: 0,
        runState: null,
        projectId: null,
        parentConversationId: null,
        lastUpdated: "2026-12-01T10:00:00.000Z",
        mtimeMs: 1_700_000_000_000,
      },
    ],
    inventory: {
      workspace: { path: "/ws/alpha", source: "saved" },
      knownWorkspaces: [{ id: "alpha", name: "Alpha", path: "/ws/alpha" }],
      mcp: {
        servers: [],
        activeServerCount: 0,
        cachedServerCount: 0,
        activeToolCount: 0,
        totalCachedToolCount: 0,
        activeEstTokens: 0,
        totalCachedEstTokens: 0,
        instructionEstTokens: 0,
      },
      rules: { items: [], count: 0, estTokens: 0 },
      skills: {
        count: 0,
        estIndexTokens: 0,
        byScope: { workspace: 0, plugin: 0, global: 0, builtin: 0 },
        items: [],
      },
    },
    preferences: {
      workspacePath: "/ws/alpha",
      includeSubagents: false,
      persisted: true,
    },
  };
  return { ...base, ...overrides };
}

async function flushEffects() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("App preferences sync parity (Rank 3)", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    const appHost = document.createElement("div");
    appHost.id = "app";
    appHost.setAttribute("aria-busy", "true");
    const statusLive = document.createElement("div");
    statusLive.id = "status-live";
    container = document.createElement("div");
    appHost.appendChild(container);
    document.body.appendChild(appHost);
    document.body.appendChild(statusLive);

    if (typeof globalThis.requestAnimationFrame !== "function") {
      vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });
    }
    if (typeof globalThis.ResizeObserver !== "function") {
      vi.stubGlobal(
        "ResizeObserver",
        class {
          observe() {}
          disconnect() {}
        },
      );
    }

    currentFakeApp = {
      getHostContext: () => ({}),
      getHostCapabilities: () => ({ serverTools: {} }),
      callServerTool: vi.fn(),
      updateModelContext: vi.fn().mockResolvedValue({}),
      request: vi.fn().mockResolvedValue({}),
    };
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    vi.useRealTimers();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("preserves explicit Auto workspace selection across stale snapshots and refreshes", async () => {
    vi.useFakeTimers();
    const savedSnap = makeSnapshot({
      generatedAt: "2026-12-01T10:00:00.000Z",
      preferences: { workspacePath: "/ws/alpha", includeSubagents: false, persisted: true },
      inventory: {
        ...makeSnapshot().inventory,
        workspace: { path: "/ws/alpha", source: "saved" },
      },
    });
    const autoSnap = makeSnapshot({
      generatedAt: "2026-12-01T10:00:05.000Z",
      preferences: { workspacePath: null, includeSubagents: false, persisted: true },
      inventory: {
        ...makeSnapshot().inventory,
        workspace: { path: null, source: "none" },
      },
    });

    currentFakeApp.callServerTool.mockImplementation(
      async ({ name }: { name: string; arguments?: Record<string, unknown> }) => {
        if (name === "set_context_preferences") {
          return {
            structuredContent: {
              workspacePath: null,
              includeSubagents: false,
              persisted: true,
            },
          };
        }
        if (name === "get_context_snapshot") {
          return { structuredContent: savedSnap };
        }
        return { structuredContent: {} };
      },
    );

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    // Verify initial saved workspace is shown
    const wsTriggerBefore = container.querySelector("#workspace-select");
    expect(wsTriggerBefore?.textContent).toContain("Alpha");

    // Open Base UI Select and click "Workspace: Auto"
    await act(async () => {
      (wsTriggerBefore as HTMLElement).click();
    });
    const options = Array.from(document.body.querySelectorAll('[role="option"]'));
    const autoOption = options.find((el) => el.textContent?.includes("Workspace: Auto"));
    expect(autoOption).toBeTruthy();

    currentFakeApp.callServerTool.mockImplementation(
      async ({ name }: { name: string; arguments?: Record<string, unknown> }) => {
        if (name === "set_context_preferences") {
          return {
            structuredContent: {
              workspacePath: null,
              includeSubagents: false,
              persisted: true,
            },
          };
        }
        if (name === "get_context_snapshot") {
          return { structuredContent: autoSnap };
        }
        return { structuredContent: {} };
      },
    );

    await act(async () => {
      (autoOption as HTMLElement).click();
    });
    await flushEffects();

    expect(currentFakeApp.callServerTool).toHaveBeenCalledWith({
      name: "set_context_preferences",
      arguments: { workspacePath: null },
    });
    expect(container.querySelector("#workspace-select")?.textContent).toContain("Workspace: Auto");

    // Deliver a stale snapshot carrying saved /ws/alpha via ontoolresult
    await act(async () => {
      currentFakeApp.ontoolresult?.({
        structuredContent: makeSnapshot({
          generatedAt: "2026-12-01T10:00:10.000Z",
          preferences: { workspacePath: "/ws/alpha", includeSubagents: false, persisted: true },
          inventory: {
            ...makeSnapshot().inventory,
            workspace: { path: "/ws/alpha", source: "saved" },
          },
        }),
      });
    });
    await flushEffects();

    expect(container.querySelector("#workspace-select")?.textContent).toContain("Workspace: Auto");

    // Let the 350ms spin-floor from preference refresh settle before clicking #refresh-btn
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    await flushEffects();

    // Trigger manual refresh and verify get_context_snapshot does NOT send workspacePath: "/ws/alpha"
    currentFakeApp.callServerTool.mockClear();
    const refreshBtn = container.querySelector("#refresh-btn") as HTMLButtonElement;
    await act(async () => {
      refreshBtn.click();
    });
    await flushEffects();

    const snapCalls = currentFakeApp.callServerTool.mock.calls.filter(
      ([req]) => req.name === "get_context_snapshot",
    );
    expect(snapCalls.length).toBe(1);
    expect(snapCalls[0]?.[0]?.arguments?.workspacePath).toBeUndefined();
  });

  it("surfaces error and rolls back toggle when set_context_preferences resolves isError: true", async () => {
    const initialSnap = makeSnapshot({
      preferences: { workspacePath: null, includeSubagents: false, persisted: true },
      inventory: {
        ...makeSnapshot().inventory,
        workspace: { path: null, source: "none" },
      },
    });

    currentFakeApp.callServerTool.mockImplementation(async ({ name }: { name: string }) => {
      if (name === "get_context_snapshot") {
        return { structuredContent: initialSnap };
      }
      if (name === "set_context_preferences") {
        return {
          isError: true,
          content: [{ type: "text", text: "Invalid workspace path" }],
        };
      }
      return { structuredContent: {} };
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    currentFakeApp.callServerTool.mockClear();

    const toggle = container.querySelector("#compact-subagents-toggle") as HTMLInputElement;
    expect(toggle.checked).toBe(false);

    await act(async () => {
      toggle.click();
    });
    await flushEffects();

    const alertEl = container.querySelector('[role="alert"]');
    expect(alertEl?.textContent).toContain("Invalid workspace path");
    expect((container.querySelector("#compact-subagents-toggle") as HTMLInputElement).checked).toBe(
      false,
    );

    const snapCallsAfterError = currentFakeApp.callServerTool.mock.calls.filter(
      ([req]) => req.name === "get_context_snapshot",
    );
    expect(snapCallsAfterError.length).toBe(0);
  });
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeTwoThreadSnapshot(
  activeId: "conv-a" | "conv-b",
  {
    hydrated = true,
    generatedAt = "2026-12-01T10:00:00.000Z",
  }: { hydrated?: boolean; generatedAt?: string } = {},
): ContextSnapshot {
  const base = makeSnapshot({ generatedAt });
  const title = activeId === "conv-a" ? "Thread A" : "Thread B";
  const convA = {
    ...base.conversations[0]!,
    conversationId: "conv-a",
    title: "Thread A",
    mtimeMs: 1_700_000_000_200,
  };
  const convB = {
    ...base.conversations[0]!,
    conversationId: "conv-b",
    title: "Thread B",
    mtimeMs: 1_700_000_000_100,
  };
  const current = {
    ...base.current!,
    conversationId: activeId,
    title,
    trajectory: hydrated ? base.current!.trajectory : undefined,
    topTools: hydrated ? base.current!.topTools : undefined,
    artifacts: hydrated ? base.current!.artifacts : undefined,
  };
  return {
    ...base,
    generatedAt,
    totalTrackedConversations: 2,
    selectedConversationId: activeId,
    current,
    conversations: [convA, convB],
  };
}

async function selectThreadOption(container: HTMLElement, titleText: string) {
  const trigger = container.querySelector("#thread-select") as HTMLElement;
  await act(async () => {
    trigger.click();
  });
  const options = Array.from(document.body.querySelectorAll('[role="option"]'));
  const target = options.find((el) => el.textContent?.includes(titleText));
  expect(target).toBeTruthy();
  await act(async () => {
    (target as HTMLElement).click();
  });
}

describe("App Rank 1 characterization", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    const appHost = document.createElement("div");
    appHost.id = "app";
    appHost.setAttribute("aria-busy", "true");
    const statusLive = document.createElement("div");
    statusLive.id = "status-live";
    container = document.createElement("div");
    appHost.appendChild(container);
    document.body.appendChild(appHost);
    document.body.appendChild(statusLive);

    if (typeof globalThis.requestAnimationFrame !== "function") {
      vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });
    }
    if (typeof globalThis.ResizeObserver !== "function") {
      vi.stubGlobal(
        "ResizeObserver",
        class {
          observe() {}
          disconnect() {}
        },
      );
    }

    currentFakeApp = {
      getHostContext: () => ({}),
      getHostCapabilities: () => ({ serverTools: {} }),
      callServerTool: vi.fn(),
      updateModelContext: vi.fn().mockResolvedValue({}),
      request: vi.fn().mockResolvedValue({}),
    };
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    vi.useRealTimers();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("hydrates silently on connect, renders thread title, model, single-column grid, and clears aria-busy", async () => {
    const snapA = makeTwoThreadSnapshot("conv-a");
    currentFakeApp.callServerTool.mockResolvedValue({ structuredContent: snapA });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    expect(container.querySelector("#thread-rail")).toBeNull();
    expect(container.querySelector("#thread-select")).toBeTruthy();
    expect(container.querySelector('[data-slot="context-grid"]')).toBeTruthy();
    expect(container.querySelector(".header-thread-title")?.textContent).toBe("Thread A");
    expect(container.querySelector('[data-slot="meta-model"]')?.textContent).toBe("Gemini 4 Neon");
    expect(document.getElementById("app")?.hasAttribute("aria-busy")).toBe(false);
  });

  it("applies host ontoolinput conversationId followed by matching ontoolresult", async () => {
    const deferredInit = createDeferred<{ structuredContent: ContextSnapshot }>();
    currentFakeApp.callServerTool.mockReturnValue(deferredInit.promise);

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    await act(async () => {
      currentFakeApp.ontoolinput?.({ arguments: { conversationId: "conv-b" } });
      currentFakeApp.ontoolresult?.({
        structuredContent: makeTwoThreadSnapshot("conv-b"),
      });
    });
    await flushEffects();

    expect(container.querySelector(".header-thread-title")?.textContent).toBe("Thread B");
  });

  it("auto-hydrates details when ontoolresult delivers an unhydrated snapshot", async () => {
    const snapA = makeTwoThreadSnapshot("conv-a", {
      hydrated: true,
      generatedAt: "2026-12-01T10:00:00.000Z",
    });
    const hydratedSnapB = makeTwoThreadSnapshot("conv-b", {
      hydrated: true,
      generatedAt: "2026-12-01T10:00:10.000Z",
    });
    currentFakeApp.callServerTool.mockImplementation(
      async ({ arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
        if (args?.conversationId === "conv-b") return { structuredContent: hydratedSnapB };
        return { structuredContent: snapA };
      },
    );

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    const callsBefore = currentFakeApp.callServerTool.mock.calls.filter(
      ([req]) => req.name === "get_context_snapshot",
    ).length;

    await act(async () => {
      currentFakeApp.ontoolinput?.({ arguments: { conversationId: "conv-b" } });
      currentFakeApp.ontoolresult?.({
        structuredContent: makeTwoThreadSnapshot("conv-b", {
          hydrated: false,
          generatedAt: "2026-12-01T10:00:05.000Z",
        }),
      });
    });
    await flushEffects();

    const snapCalls = currentFakeApp.callServerTool.mock.calls.filter(
      ([req]) => req.name === "get_context_snapshot",
    );
    expect(snapCalls.length).toBeGreaterThan(callsBefore);
    expect(snapCalls[snapCalls.length - 1]?.[0]?.arguments?.conversationId).toBe("conv-b");
  });

  it("switches conversation when user selects another thread in #thread-select", async () => {
    const snapA = makeTwoThreadSnapshot("conv-a");
    const snapB = makeTwoThreadSnapshot("conv-b", { generatedAt: "2026-12-01T10:00:05.000Z" });

    currentFakeApp.callServerTool.mockImplementation(
      async ({ arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
        if (args?.conversationId === "conv-b") {
          return { structuredContent: snapB };
        }
        return { structuredContent: snapA };
      },
    );

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    expect(container.querySelector(".header-thread-title")?.textContent).toBe("Thread A");

    await selectThreadOption(container, "Thread B");
    await flushEffects();

    expect(container.querySelector(".header-thread-title")?.textContent).toBe("Thread B");
    expect(currentFakeApp.callServerTool).toHaveBeenCalledWith({
      name: "get_context_snapshot",
      arguments: expect.objectContaining({ conversationId: "conv-b" }),
    });
  });
});

describe("App Rank 1 invariant regressions", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    const appHost = document.createElement("div");
    appHost.id = "app";
    appHost.setAttribute("aria-busy", "true");
    const statusLive = document.createElement("div");
    statusLive.id = "status-live";
    container = document.createElement("div");
    appHost.appendChild(container);
    document.body.appendChild(appHost);
    document.body.appendChild(statusLive);

    if (typeof globalThis.requestAnimationFrame !== "function") {
      vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });
    }
    if (typeof globalThis.ResizeObserver !== "function") {
      vi.stubGlobal(
        "ResizeObserver",
        class {
          observe() {}
          disconnect() {}
        },
      );
    }

    currentFakeApp = {
      getHostContext: () => ({}),
      getHostCapabilities: () => ({ serverTools: {} }),
      callServerTool: vi.fn(),
      updateModelContext: vi.fn().mockResolvedValue({}),
      request: vi.fn().mockResolvedValue({}),
    };
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    vi.useRealTimers();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("R1-1 NoLeakedHydrateKey: superseded hydrate clears its in-flight key on settlement", async () => {
    const deferredHydrate = createDeferred<{ structuredContent: ContextSnapshot }>();
    const snapA = makeTwoThreadSnapshot("conv-a", {
      hydrated: true,
      generatedAt: "2026-12-01T10:00:00.000Z",
    });
    const snapB = makeTwoThreadSnapshot("conv-b", {
      hydrated: true,
      generatedAt: "2026-12-01T10:00:05.000Z",
    });

    let snapCallIdx = 0;
    currentFakeApp.callServerTool.mockImplementation(() => {
      snapCallIdx += 1;
      if (snapCallIdx === 1) return deferredHydrate.promise;
      return Promise.resolve({ structuredContent: snapB });
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });

    // Deliver hydrated tool result so thread select is rendered while hydrate #1 is still in flight
    await act(async () => {
      currentFakeApp.ontoolresult?.({ structuredContent: snapA });
    });
    await flushEffects();

    // Supersede hydrate #1 with user thread selection
    await selectThreadOption(container, "Thread B");
    await flushEffects();

    // Now reject superseded hydrate #1
    await act(async () => {
      deferredHydrate.reject(new Error("superseded network failure"));
      await Promise.resolve();
    });
    await flushEffects();

    const snapCallsBeforeUnhydrated = currentFakeApp.callServerTool.mock.calls.filter(
      ([req]) => req.name === "get_context_snapshot",
    ).length;

    // Host opens with empty args and unhydrated snapshot -> should trigger fresh default hydrate
    await act(async () => {
      currentFakeApp.ontoolinput?.({ arguments: {} });
      currentFakeApp.ontoolresult?.({
        structuredContent: makeTwoThreadSnapshot("conv-a", {
          hydrated: false,
          generatedAt: "2026-12-01T10:00:10.000Z",
        }),
      });
    });
    await flushEffects();

    const snapCallsAfterUnhydrated = currentFakeApp.callServerTool.mock.calls.filter(
      ([req]) => req.name === "get_context_snapshot",
    ).length;
    expect(snapCallsAfterUnhydrated).toBeGreaterThan(snapCallsBeforeUnhydrated);
  });

  it("R1-2 NoPrematureRefreshedFeedback: spin-floor expiry from superseded request does not clear active refresh", async () => {
    vi.useFakeTimers();
    const snapA = makeTwoThreadSnapshot("conv-a", {
      hydrated: true,
      generatedAt: "2026-12-01T10:00:00.000Z",
    });
    const deferredReq2 = createDeferred<{ structuredContent: ContextSnapshot }>();

    currentFakeApp.callServerTool.mockImplementation(
      ({ arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
        if (args?.conversationId === "conv-b") {
          return deferredReq2.promise;
        }
        return Promise.resolve({ structuredContent: snapA });
      },
    );

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    // Click refresh (req1) -> resolves fast (<350ms), entering spin-floor sleep
    const refreshBtn = container.querySelector("#refresh-btn") as HTMLButtonElement;
    await act(async () => {
      refreshBtn.click();
    });
    await flushEffects();

    // Advance 50ms, then select Thread B (req2, still pending)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    await selectThreadOption(container, "Thread B");
    await flushEffects();

    // Advance past req1's 350ms spin-floor while req2 is still pending
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350);
    });
    await flushEffects();

    const btnAfterTimer = container.querySelector("#refresh-btn");
    expect(btnAfterTimer?.classList.contains("spinning")).toBe(true);
    expect(btnAfterTimer?.classList.contains("refreshed")).toBe(false);
  });

  it("R1-3 RefreshingTrueWhileInFlight: host ontoolcancelled does not clear spinning while app fetch is in flight", async () => {
    const snapA = makeTwoThreadSnapshot("conv-a");
    const deferredManual = createDeferred<{ structuredContent: ContextSnapshot }>();

    let snapCallIdx = 0;
    currentFakeApp.callServerTool.mockImplementation(() => {
      snapCallIdx += 1;
      if (snapCallIdx === 1) return Promise.resolve({ structuredContent: snapA });
      return deferredManual.promise;
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    const refreshBtn = container.querySelector("#refresh-btn") as HTMLButtonElement;
    await act(async () => {
      refreshBtn.click();
    });
    await flushEffects();

    expect(container.querySelector("#refresh-btn")?.classList.contains("spinning")).toBe(true);

    await act(async () => {
      currentFakeApp.ontoolcancelled?.();
    });
    await flushEffects();

    expect(container.querySelector("#refresh-btn")?.classList.contains("spinning")).toBe(true);
  });

  it("R1-4 ToolIsErrorSetsLastError: surfaces lastError when get_context_snapshot resolves isError: true", async () => {
    const snapA = makeTwoThreadSnapshot("conv-a");
    let snapCallIdx = 0;
    currentFakeApp.callServerTool.mockImplementation(async () => {
      snapCallIdx += 1;
      if (snapCallIdx === 1) return { structuredContent: snapA };
      return {
        isError: true,
        content: [{ type: "text", text: "Transcript disk read failed" }],
      };
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    const refreshBtn = container.querySelector("#refresh-btn") as HTMLButtonElement;
    await act(async () => {
      refreshBtn.click();
    });
    await flushEffects();

    const alertEl = container.querySelector('[role="alert"]');
    expect(alertEl?.textContent).toContain("Transcript disk read failed");
  });

  it("R1-5 ExplicitSelectionPreservedAfterHydrate: stale host ontoolresult never overwrites user-selected thread", async () => {
    const snapA = makeTwoThreadSnapshot("conv-a", {
      hydrated: true,
      generatedAt: "2026-12-01T10:00:00.000Z",
    });
    const snapB = makeTwoThreadSnapshot("conv-b", {
      hydrated: true,
      generatedAt: "2026-12-01T10:00:05.000Z",
    });

    currentFakeApp.callServerTool.mockImplementation(
      async ({ arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
        if (args?.conversationId === "conv-b") {
          return { structuredContent: snapB };
        }
        return { structuredContent: snapA };
      },
    );

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    await selectThreadOption(container, "Thread B");
    await flushEffects();
    expect(container.querySelector(".header-thread-title")?.textContent).toBe("Thread B");

    // Stale host ontoolresult arrives for Thread A
    await act(async () => {
      currentFakeApp.ontoolresult?.({ structuredContent: snapA });
    });
    await flushEffects();

    expect(container.querySelector(".header-thread-title")?.textContent).toBe("Thread B");
  });

  it("R1-6 NoTimerActiveAfterUnmount: clears refreshed feedback timer on unmount", async () => {
    vi.useFakeTimers();
    const snapA = makeTwoThreadSnapshot("conv-a");
    currentFakeApp.callServerTool.mockResolvedValue({ structuredContent: snapA });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    const refreshBtn = container.querySelector("#refresh-btn") as HTMLButtonElement;
    await act(async () => {
      refreshBtn.click();
    });
    await flushEffects();

    // Advance past 350ms spin floor so 900ms feedback timer is armed, plus 20ms for status rAF
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    await flushEffects();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
    });

    expect(container.querySelector("#refresh-btn")?.classList.contains("refreshed")).toBe(true);

    await act(async () => {
      root?.unmount();
    });
    root = null;

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Layout shift stability invariants", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    const appHost = document.createElement("div");
    appHost.id = "app";
    const statusLive = document.createElement("div");
    statusLive.id = "status-live";
    container = document.createElement("div");
    appHost.appendChild(container);
    document.body.appendChild(appHost);
    document.body.appendChild(statusLive);

    if (typeof globalThis.requestAnimationFrame !== "function") {
      vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });
    }

    currentFakeApp = {
      getHostContext: () => ({}),
      getHostCapabilities: () => ({ serverTools: {}, updateModelContext: { text: {} } }),
      callServerTool: vi.fn(),
      updateModelContext: vi.fn().mockResolvedValue({}),
      request: vi.fn().mockResolvedValue({}),
    };
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("avoids cyclic --font-sans fallback and reserves scrollbar gutter in styles.css", () => {
    const css = readFileSync(resolve(import.meta.dirname, "styles.css"), "utf8");
    expect(css).not.toContain("--font-sans: var(--font-sans");
    expect(css).toContain("--cm-font-sans:");
    expect(css).toContain("font-family: var(--font-sans, var(--cm-font-sans))");
    expect(css).toContain("scrollbar-gutter: stable");
  });

  it("renders SkeletonShell with geometry-matched header, 20x5 grid matrix, rows, and drawers", async () => {
    root = createRoot(container);
    await act(async () => {
      root?.render(<SkeletonShell />);
    });

    expect(container.querySelector(".header-top .skel-title")).toBeTruthy();
    expect(container.querySelectorAll(".header-icon-actions .skel-icon").length).toBe(2);
    expect(container.querySelector(".header-toolbar .skel-ws")).toBeTruthy();
    expect(container.querySelector(".header-toolbar .skel-attach")).toBeTruthy();
    expect(container.querySelectorAll(".skel-grid-matrix .skel-grid-spacer").length).toBe(5);
    expect(container.querySelector(".skel-grid-matrix .skel-grid-fill")).toBeTruthy();
    expect(container.querySelectorAll(".rows:not(.rows-secondary) .skel-row").length).toBe(6);
    expect(container.querySelectorAll(".rows.rows-secondary .skel-row").length).toBe(3);
    expect(container.querySelectorAll(".drawers .detail-pair .drawer-card").length).toBe(2);
  });

  it("renders height-matched Stage-2 skeletons in open InspectorDrawers while details are undefined", async () => {
    const snap = makeSnapshot();
    const unhydrated = snap.current
      ? {
          ...snap.current,
          exact: { ...snap.current.exact, turnCount: 150, checkpointCount: 2 },
          trajectory: undefined,
          topTools: undefined,
          artifacts: undefined,
        }
      : null;

    root = createRoot(container);
    await act(async () => {
      root?.render(
        <InspectorDrawers
          current={unhydrated}
          inventory={snap.inventory}
          serviceStatus={snap.serviceStatus}
          allowOpenFile={false}
          isDrawerOpen={(id) => id === "trajectory" || id === "top-tools" || id === "artifacts"}
          onToggleDrawer={() => {}}
          onOpenFile={() => {}}
          onScrubActiveChange={() => {}}
        />,
      );
    });

    expect(container.querySelector('[data-drawer-id="trajectory"] .skel-traj-plot')).toBeTruthy();
    expect(
      container.querySelector('[data-drawer-id="trajectory"] .skel-traj-caption'),
    ).toBeTruthy();
    expect(container.querySelectorAll('[data-drawer-id="top-tools"] .tool-row').length).toBe(3);
    expect(container.querySelectorAll('[data-drawer-id="artifacts"] .sub-row').length).toBe(2);
  });

  it("pins icon actions in header-top and mounts Clear left of Attach context inside attach-controls", async () => {
    const snap = makeSnapshot();
    currentFakeApp.callServerTool.mockResolvedValue({ structuredContent: snap });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    expect(container.querySelector(".header-top .header-icon-actions #info-btn")).toBeTruthy();
    expect(container.querySelector(".header-top .header-icon-actions #refresh-btn")).toBeTruthy();

    const attachBtn = container.querySelector(
      ".attach-controls #attach-context-btn",
    ) as HTMLButtonElement;
    expect(attachBtn).toBeTruthy();
    expect(container.querySelector("#clear-context-btn")).toBeNull();

    await act(async () => {
      attachBtn.click();
    });
    await flushEffects();

    const controls = container.querySelectorAll(".attach-controls button");
    expect(Array.from(controls).map((el) => el.id)).toEqual([
      "clear-context-btn",
      "attach-context-btn",
    ]);
  });
});

describe("App audit remediation behavior", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    const appHost = document.createElement("div");
    appHost.id = "app";
    appHost.setAttribute("aria-busy", "true");
    const statusLive = document.createElement("div");
    statusLive.id = "status-live";
    container = document.createElement("div");
    appHost.appendChild(container);
    document.body.appendChild(appHost);
    document.body.appendChild(statusLive);

    if (typeof globalThis.requestAnimationFrame !== "function") {
      vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });
    }
    if (typeof globalThis.ResizeObserver !== "function") {
      vi.stubGlobal(
        "ResizeObserver",
        class {
          observe() {}
          disconnect() {}
        },
      );
    }

    currentFakeApp = {
      getHostContext: () => ({}),
      getHostCapabilities: () => ({ serverTools: {} }),
      callServerTool: vi.fn(),
      updateModelContext: vi.fn().mockResolvedValue({}),
      request: vi.fn().mockResolvedValue({}),
    };
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    vi.useRealTimers();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("blocks duplicate #refresh-btn clicks and 'r'/'R' shortcuts while refreshing", async () => {
    vi.useFakeTimers();
    const snap = makeSnapshot();
    const deferredRefresh = createDeferred<{ structuredContent: ContextSnapshot }>();
    let snapCallIdx = 0;
    currentFakeApp.callServerTool.mockImplementation(() => {
      snapCallIdx += 1;
      if (snapCallIdx === 1) return Promise.resolve({ structuredContent: snap });
      if (snapCallIdx === 2) return deferredRefresh.promise;
      return Promise.resolve({ structuredContent: snap });
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    currentFakeApp.callServerTool.mockClear();
    const refreshBtn = container.querySelector("#refresh-btn") as HTMLButtonElement;

    // First manual refresh enters fetching state
    await act(async () => {
      refreshBtn.click();
    });
    await flushEffects();

    expect(refreshBtn.getAttribute("aria-disabled")).toBe("true");
    expect(currentFakeApp.callServerTool).toHaveBeenCalledTimes(1);

    // Second click and 'r'/'R' shortcuts are ignored while fetching
    await act(async () => {
      refreshBtn.click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "R", bubbles: true }));
    });
    await flushEffects();
    expect(currentFakeApp.callServerTool).toHaveBeenCalledTimes(1);

    // Resolving enters spinning floor; shortcut and click remain blocked until idle
    await act(async () => {
      deferredRefresh.resolve({ structuredContent: snap });
      await Promise.resolve();
    });
    await flushEffects();
    expect(refreshBtn.classList.contains("spinning")).toBe(true);
    expect(refreshBtn.getAttribute("aria-disabled")).toBe("true");

    await act(async () => {
      refreshBtn.click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }));
    });
    await flushEffects();
    expect(currentFakeApp.callServerTool).toHaveBeenCalledTimes(1);

    // Advance past 350ms spin floor and 900ms feedback timeout -> shortcut works again
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    await flushEffects();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }));
    });
    await flushEffects();
    expect(currentFakeApp.callServerTool).toHaveBeenCalledTimes(2);
  });

  it("renders fatal error inside shell with h1 Context and a working Retry button", async () => {
    const snap = makeSnapshot();
    let attempt = 0;
    currentFakeApp.callServerTool.mockImplementation(async () => {
      attempt += 1;
      if (attempt === 1) {
        return {
          isError: true,
          content: [{ type: "text", text: "Snapshot service unavailable" }],
        };
      }
      return { structuredContent: snap };
    });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    const heading = container.querySelector(
      ".shell > section.inspector > .inspector-inner > header.header h1.title",
    );
    expect(heading?.textContent).toBe("Context");
    expect(
      container.querySelector(".shell > section.inspector > .inspector-inner [role='alert']")
        ?.textContent,
    ).toContain("Snapshot service unavailable");

    const retryBtn = container.querySelector(
      ".fatal-error-actions #retry-btn",
    ) as HTMLButtonElement;
    expect(retryBtn).toBeTruthy();
    expect(retryBtn.textContent).toBe("Retry");

    await act(async () => {
      retryBtn.click();
    });
    await flushEffects();

    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('[data-slot="context-grid"]')).toBeTruthy();
    expect(container.querySelector(".header-thread-title")?.textContent).toBe("Thread One");
  });

  it("uses h2.drawer-heading for drawer triggers and h3.drawer-subhead for MCP groups", async () => {
    const base = makeSnapshot();
    const snapWithMcp: ContextSnapshot = {
      ...base,
      inventory: {
        ...base.inventory,
        mcp: {
          servers: [
            {
              name: "configured-srv",
              active: true,
              toolCount: 3,
              estSchemaTokens: 400,
              estInstructionTokens: 50,
              hasInstructions: true,
            },
            {
              name: "cached-srv",
              active: false,
              toolCount: 2,
              estSchemaTokens: 200,
              estInstructionTokens: 0,
              hasInstructions: false,
            },
          ],
          activeServerCount: 1,
          cachedServerCount: 1,
          activeToolCount: 3,
          totalCachedToolCount: 5,
          activeEstTokens: 450,
          totalCachedEstTokens: 650,
          instructionEstTokens: 50,
        },
      },
    };

    root = createRoot(container);
    await act(async () => {
      root?.render(
        <InspectorDrawers
          current={snapWithMcp.current}
          inventory={snapWithMcp.inventory}
          serviceStatus={snapWithMcp.serviceStatus}
          allowOpenFile={false}
          isDrawerOpen={(id) => id === "mcp"}
          onToggleDrawer={() => {}}
          onOpenFile={() => {}}
          onScrubActiveChange={() => {}}
        />,
      );
    });

    const drawers = Array.from(container.querySelectorAll(".drawer"));
    expect(drawers.length).toBeGreaterThan(0);
    for (const drawer of drawers) {
      const heading = drawer.querySelector("h2.drawer-heading");
      expect(heading).toBeTruthy();
      expect(heading?.querySelector("button.drawer-summary")).toBeTruthy();
    }

    const mcpDrawer = container.querySelector('[data-drawer-id="mcp"]');
    expect(mcpDrawer?.querySelectorAll("h2.drawer-subhead").length).toBe(0);
    const subheads = Array.from(mcpDrawer?.querySelectorAll("h3.drawer-subhead") ?? []);
    expect(subheads.map((el) => el.textContent?.trim())).toEqual([
      "Configured (1)",
      "Cached on disk (1)",
    ]);
  });

  it("omits .attach-controls when updateModelContext capability is unavailable", async () => {
    const snap = makeSnapshot();
    currentFakeApp.callServerTool.mockResolvedValue({ structuredContent: snap });

    root = createRoot(container);
    await act(async () => {
      root?.render(<App />);
    });
    await flushEffects();

    expect(container.querySelector(".header-toolbar")).toBeTruthy();
    expect(container.querySelector(".attach-controls")).toBeNull();
    expect(container.querySelector("#attach-context-btn")).toBeNull();
  });
});
