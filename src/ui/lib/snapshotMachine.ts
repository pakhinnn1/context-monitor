// xstate-version: 6
import { setup, types, type FSMSnapshot } from "xstate/fsm";
import type { ContextSnapshot } from "../../contracts.ts";

export type SnapshotRequestReason = "hydrate" | "manual" | "thread" | "prefs" | "poll";
export type SelectionSource = "default" | "host" | "user";

export interface SnapshotAnnouncement {
  seq: number;
  message: string;
}

export interface SnapshotMachineContext {
  snapshot: ContextSnapshot | null;
  selectedConversationId: string | null;
  selectionSource: SelectionSource;
  hasHydratedDetails: boolean;
  seq: number;
  activeReason: SnapshotRequestReason;
  activeSilent: boolean;
  hydrateInFlightKey: string | null;
  hydrateInFlightSeq: number | null;
  lastError: string | null;
  lastSucceeded: boolean;
  spinRemainingMs: number;
  pendingAnnouncement: string | null;
  lastAnnouncement: SnapshotAnnouncement | null;
}

export type SnapshotMachineEvent =
  | { type: "HOST_TOOL_INPUT"; conversationId: string | null }
  | { type: "HOST_TOOL_RESULT"; snapshot: ContextSnapshot }
  | { type: "HOST_TOOL_CANCELLED" }
  | { type: "USER_SELECT_CONVERSATION"; conversationId: string }
  | {
      type: "START_REQUEST";
      reason: SnapshotRequestReason;
      silent: boolean;
      hydrateKey: string | null;
    }
  | {
      type: "REQUEST_SUCCEEDED";
      seq: number;
      snapshot: ContextSnapshot;
      spinRemainingMs: number;
    }
  | {
      type: "REQUEST_FAILED";
      seq: number;
      message: string;
      spinRemainingMs: number;
    }
  | { type: "SPIN_FLOOR_DONE"; seq: number }
  | { type: "FEEDBACK_TIMEOUT"; seq: number }
  | { type: "SET_ERROR"; message: string | null };

export type SnapshotStateValue = "idle" | "fetching" | "spinning" | "refreshed";

function buildSuccessAnnouncement(
  context: SnapshotMachineContext,
  nextSnapshot: ContextSnapshot,
): string | null {
  if (context.activeSilent) return null;
  if (context.activeReason === "thread") {
    const title = nextSnapshot.current?.title ?? context.snapshot?.current?.title;
    return title ? `Switched to ${title}` : "Conversation updated";
  }
  if (context.activeReason !== "hydrate" && context.activeReason !== "prefs") {
    return "Context metrics refreshed";
  }
  return null;
}

function handleStartRequest({
  context,
  event,
}: {
  context: SnapshotMachineContext;
  event: Extract<SnapshotMachineEvent, { type: "START_REQUEST" }>;
}) {
  const nextSeq = context.seq + 1;
  const isHydrate = event.reason === "hydrate";
  return {
    target: "fetching" as const,
    context: {
      seq: nextSeq,
      activeReason: event.reason,
      activeSilent: event.silent,
      lastSucceeded: false,
      spinRemainingMs: 0,
      pendingAnnouncement: null,
      ...(isHydrate
        ? {
            hydrateInFlightKey: event.hydrateKey,
            hydrateInFlightSeq: nextSeq,
          }
        : {}),
      ...(!event.silent ? { lastError: null } : {}),
    },
  };
}

function handleRequestSucceeded({
  context,
  event,
}: {
  context: SnapshotMachineContext;
  event: Extract<SnapshotMachineEvent, { type: "REQUEST_SUCCEEDED" }>;
}) {
  const clearsHydrate =
    context.hydrateInFlightSeq !== null && event.seq === context.hydrateInFlightSeq;
  const hydrateReset = clearsHydrate ? { hydrateInFlightKey: null, hydrateInFlightSeq: null } : {};

  if (event.seq !== context.seq) {
    return clearsHydrate ? { context: hydrateReset } : undefined;
  }

  const nextId = event.snapshot.selectedConversationId || context.selectedConversationId;
  const announcement = buildSuccessAnnouncement(context, event.snapshot);
  const basePatch: Partial<SnapshotMachineContext> = {
    ...hydrateReset,
    snapshot: event.snapshot,
    selectedConversationId: nextId,
    hasHydratedDetails: true,
    lastError: null,
    lastSucceeded: true,
  };

  if (context.activeSilent) {
    return {
      target: "idle" as const,
      context: {
        ...basePatch,
        spinRemainingMs: 0,
        pendingAnnouncement: null,
      },
    };
  }

  if (event.spinRemainingMs > 0) {
    return {
      target: "spinning" as const,
      context: {
        ...basePatch,
        spinRemainingMs: event.spinRemainingMs,
        pendingAnnouncement: announcement,
      },
    };
  }

  return {
    target: "refreshed" as const,
    context: {
      ...basePatch,
      spinRemainingMs: 0,
      pendingAnnouncement: null,
      ...(announcement ? { lastAnnouncement: { seq: event.seq, message: announcement } } : {}),
    },
  };
}

function handleRequestFailed({
  context,
  event,
}: {
  context: SnapshotMachineContext;
  event: Extract<SnapshotMachineEvent, { type: "REQUEST_FAILED" }>;
}) {
  const clearsHydrate =
    context.hydrateInFlightSeq !== null && event.seq === context.hydrateInFlightSeq;
  const hydrateReset = clearsHydrate ? { hydrateInFlightKey: null, hydrateInFlightSeq: null } : {};

  if (event.seq !== context.seq) {
    return clearsHydrate ? { context: hydrateReset } : undefined;
  }

  const announcement = !context.activeSilent ? `Refresh failed: ${event.message}` : null;
  const basePatch: Partial<SnapshotMachineContext> = {
    ...hydrateReset,
    lastError: event.message,
    lastSucceeded: false,
  };

  if (!context.activeSilent && event.spinRemainingMs > 0) {
    return {
      target: "spinning" as const,
      context: {
        ...basePatch,
        spinRemainingMs: event.spinRemainingMs,
        pendingAnnouncement: announcement,
      },
    };
  }

  return {
    target: "idle" as const,
    context: {
      ...basePatch,
      spinRemainingMs: 0,
      pendingAnnouncement: null,
      ...(announcement ? { lastAnnouncement: { seq: event.seq, message: announcement } } : {}),
    },
  };
}

function handleHostToolInput({
  context,
  event,
}: {
  context: SnapshotMachineContext;
  event: Extract<SnapshotMachineEvent, { type: "HOST_TOOL_INPUT" }>;
}) {
  if (event.conversationId) {
    return {
      context: {
        selectedConversationId: event.conversationId,
        selectionSource: "host" as const,
      },
    };
  }
  if (context.selectionSource !== "default") {
    return {
      context: {
        selectionSource: "default" as const,
      },
    };
  }
  return undefined;
}

function handleHostToolResult({
  context,
  event,
}: {
  context: SnapshotMachineContext;
  event: Extract<SnapshotMachineEvent, { type: "HOST_TOOL_RESULT" }>;
}) {
  if (context.selectionSource === "user") {
    return undefined;
  }
  const curSnap = context.snapshot;
  if (
    context.selectionSource === "default" &&
    context.hasHydratedDetails &&
    curSnap?.generatedAt &&
    event.snapshot.generatedAt &&
    event.snapshot.generatedAt <= curSnap.generatedAt
  ) {
    return undefined;
  }
  const nextId = event.snapshot.selectedConversationId || context.selectedConversationId;
  return {
    context: {
      snapshot: event.snapshot,
      selectedConversationId: nextId,
      lastError: null,
    },
  };
}

function handleUserSelectConversation({
  event,
}: {
  context: SnapshotMachineContext;
  event: Extract<SnapshotMachineEvent, { type: "USER_SELECT_CONVERSATION" }>;
}) {
  return {
    context: {
      selectedConversationId: event.conversationId,
      selectionSource: "user" as const,
    },
  };
}

function handleSetError({
  event,
}: {
  context: SnapshotMachineContext;
  event: Extract<SnapshotMachineEvent, { type: "SET_ERROR" }>;
}) {
  return {
    context: {
      lastError: event.message,
    },
  };
}

const sharedHostAndRequestTransitions = {
  HOST_TOOL_INPUT: handleHostToolInput,
  HOST_TOOL_RESULT: handleHostToolResult,
  USER_SELECT_CONVERSATION: handleUserSelectConversation,
  START_REQUEST: handleStartRequest,
  REQUEST_SUCCEEDED: handleRequestSucceeded,
  REQUEST_FAILED: handleRequestFailed,
  SET_ERROR: handleSetError,
};

const snapshotMachineSetup = setup({
  schemas: {
    context: types<SnapshotMachineContext>(),
    events: {
      HOST_TOOL_INPUT: types<{ conversationId: string | null }>(),
      HOST_TOOL_RESULT: types<{ snapshot: ContextSnapshot }>(),
      HOST_TOOL_CANCELLED: types<{}>(),
      USER_SELECT_CONVERSATION: types<{ conversationId: string }>(),
      START_REQUEST: types<{
        reason: SnapshotRequestReason;
        silent: boolean;
        hydrateKey: string | null;
      }>(),
      REQUEST_SUCCEEDED: types<{
        seq: number;
        snapshot: ContextSnapshot;
        spinRemainingMs: number;
      }>(),
      REQUEST_FAILED: types<{
        seq: number;
        message: string;
        spinRemainingMs: number;
      }>(),
      SPIN_FLOOR_DONE: types<{ seq: number }>(),
      FEEDBACK_TIMEOUT: types<{ seq: number }>(),
      SET_ERROR: types<{ message: string | null }>(),
    },
  },
});

/**
 * Coordinates snapshot fetch, hydration, spin-floor feedback, and selection
 * precedence so superseded requests and stale host pushes cannot corrupt UI state.
 */
export const snapshotMachine = snapshotMachineSetup.createFSM({
  id: "snapshotCoordinator",
  initial: "idle",
  context: {
    snapshot: null,
    selectedConversationId: null,
    selectionSource: "default",
    hasHydratedDetails: false,
    seq: 0,
    activeReason: "hydrate",
    activeSilent: true,
    hydrateInFlightKey: null,
    hydrateInFlightSeq: null,
    lastError: null,
    lastSucceeded: false,
    spinRemainingMs: 0,
    pendingAnnouncement: null,
    lastAnnouncement: null,
  },
  states: {
    idle: {
      on: sharedHostAndRequestTransitions,
    },
    fetching: {
      on: sharedHostAndRequestTransitions,
    },
    spinning: {
      on: {
        ...sharedHostAndRequestTransitions,
        SPIN_FLOOR_DONE: ({ context, event }) => {
          if (event.seq !== context.seq) return undefined;
          const announcementPatch = context.pendingAnnouncement
            ? {
                lastAnnouncement: { seq: context.seq, message: context.pendingAnnouncement },
                pendingAnnouncement: null,
              }
            : { pendingAnnouncement: null };
          return {
            target: context.lastSucceeded ? ("refreshed" as const) : ("idle" as const),
            context: {
              ...announcementPatch,
              spinRemainingMs: 0,
            },
          };
        },
      },
    },
    refreshed: {
      on: {
        ...sharedHostAndRequestTransitions,
        HOST_TOOL_CANCELLED: { target: "idle" as const },
        FEEDBACK_TIMEOUT: ({ context, event }) => {
          if (event.seq !== context.seq) return undefined;
          return { target: "idle" as const };
        },
      },
    },
  },
});

export type SnapshotMachineSnapshot = FSMSnapshot<SnapshotMachineContext, SnapshotStateValue>;

export function isSnapshotRefreshing(state: SnapshotMachineSnapshot): boolean {
  return state.value === "fetching" || state.value === "spinning";
}

export function isSnapshotRefreshed(state: SnapshotMachineSnapshot): boolean {
  return state.value === "refreshed";
}
