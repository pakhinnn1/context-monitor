import {
  SCHEMA_VERSION,
  type ContextSnapshot,
  type ConversationListResponse,
  type PreferencesPayload,
} from "../../contracts.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isContextSnapshot(value: unknown): value is ContextSnapshot {
  if (!isRecord(value)) return false;
  return (
    value.schemaVersion === SCHEMA_VERSION &&
    typeof value.generatedAt === "string" &&
    Array.isArray(value.conversations) &&
    isRecord(value.inventory)
  );
}

export function isConversationListResponse(value: unknown): value is ConversationListResponse {
  if (!isRecord(value)) return false;
  return (
    value.schemaVersion === SCHEMA_VERSION &&
    isRecord(value.fleet) &&
    Array.isArray(value.items) &&
    typeof value.totalMatching === "number"
  );
}

export function isPreferencesPayload(value: unknown): value is PreferencesPayload {
  if (!isRecord(value)) return false;
  return (
    (value.workspacePath === null || typeof value.workspacePath === "string") &&
    typeof value.includeSubagents === "boolean" &&
    typeof value.persisted === "boolean"
  );
}

/**
 * Standard Schema v1 validator for `com.google.antigravity/toggle-aux-pane` responses,
 * avoiding runtime `zod` imports in UI client code.
 */
export const ToggleAuxPaneResultSchema = {
  "~standard": {
    version: 1 as const,
    vendor: "context-monitor",
    validate(value: unknown): { value: { isError?: boolean } } | { issues: { message: string }[] } {
      if (isRecord(value)) {
        if (value.isError === undefined || typeof value.isError === "boolean") {
          return { value: value as { isError?: boolean } };
        }
        return { issues: [{ message: "Expected boolean isError" }] };
      }
      return { issues: [{ message: "Expected object result" }] };
    },
  },
};
