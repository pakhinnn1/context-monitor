import type { LocalInventory } from "../../contracts.ts";
import { formatWorkspaceLabel, shortenPath } from "../format.ts";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type SelectItemOption,
} from "./ui/select.tsx";

export interface WorkspacePickerProps {
  inventory: LocalInventory | null | undefined;
  selectedWorkspacePath: string | null | undefined;
  onSelectWorkspace: (workspacePath: string | null) => void;
}

export function WorkspacePicker({
  inventory,
  selectedWorkspacePath,
  onSelectWorkspace,
}: WorkspacePickerProps) {
  const known = inventory?.knownWorkspaces ?? [];
  const ws = inventory?.workspace ?? { path: null, source: "none" as const };
  const activeSelection =
    selectedWorkspacePath !== undefined
      ? (selectedWorkspacePath ?? "")
      : (ws.source === "saved" || ws.source === "arg" ? ws.path : "") || "";

  const knownPaths = new Set(known.map((k) => k.path));
  const items: SelectItemOption[] = [
    { value: "", label: "Workspace: Auto" },
    ...known.map((w) => ({
      value: w.path,
      label: `${w.name} (${shortenPath(w.path)})`,
    })),
  ];

  if (activeSelection && !knownPaths.has(activeSelection)) {
    items.push({
      value: activeSelection,
      label: `${formatWorkspaceLabel(activeSelection, known)} (${shortenPath(activeSelection)})`,
    });
  }

  return (
    <div className="ws-picker">
      <span id="workspace-select-label" className="sr-only">
        Active workspace
      </span>
      <Select
        items={items}
        value={activeSelection}
        onValueChange={(next) => {
          onSelectWorkspace(next ? next : null);
        }}
      >
        <SelectTrigger
          id="workspace-select"
          className="cm-select-trigger-ws"
          aria-labelledby="workspace-select-label"
          title={ws.path || "Automatic workspace resolution"}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value || "__auto"} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {ws.path && ws.source && ws.source !== "none" && (
        <span className="ws-source" title={ws.path}>
          {ws.source}
        </span>
      )}
    </div>
  );
}
