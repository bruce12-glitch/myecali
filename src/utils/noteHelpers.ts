export interface NoteDocument {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  elementCount: number;
  elements: unknown[];
  appState: {
    viewBackgroundColor?: string;
    gridSize?: number | null;
    gridStep?: number;
    gridModeEnabled?: boolean;
    theme?: "light" | "dark";
    scrollX?: number;
    scrollY?: number;
    zoom?: { value: number };
    name?: string;
  };
  files: Record<string, unknown>;
}

export function sanitizeNoteTitle(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 80) : "Untitled Note";
}

export function createNewNoteRecord(
  title: string | undefined,
  existingNotes: readonly Pick<NoteDocument, "title">[],
  theme: "light" | "dark" = "light"
): NoteDocument {
  const now = Date.now();
  let finalTitle = title ? sanitizeNoteTitle(title) : "";

  if (!finalTitle) {
    let idx = existingNotes.length + 1;
    const existingSet = new Set(existingNotes.map((n) => n.title.toLowerCase()));
    while (existingSet.has(`note ${idx}`)) {
      idx += 1;
    }
    finalTitle = `Note ${idx}`;
  }

  return {
    id: `note-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: finalTitle,
    createdAt: now,
    updatedAt: now,
    elementCount: 0,
    elements: [],
    appState: {
      viewBackgroundColor: theme === "dark" ? "#121212" : "#ffffff",
      theme,
    },
    files: {},
  };
}

export function sortNotesByUpdated(notes: readonly NoteDocument[]): NoteDocument[] {
  return [...notes].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function countNonDeletedElements(elements: readonly unknown[]): number {
  let count = 0;
  for (const el of elements) {
    if (el && typeof el === "object" && (el as Record<string, unknown>).isDeleted !== true) {
      count += 1;
    }
  }
  return count;
}

export function buildExcalidrawFileExport(note: NoteDocument): string {
  const payload = {
    type: "excalidraw",
    version: 2,
    source: "excalidraw-notes-local",
    elements: note.elements,
    appState: {
      gridSize: note.appState.gridSize ?? null,
      viewBackgroundColor: note.appState.viewBackgroundColor ?? "#ffffff",
    },
    files: note.files || {},
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedExcalidrawFile(
  rawJson: string,
  fallbackTitle = "Imported Note"
): Pick<NoteDocument, "title" | "elements" | "appState" | "files" | "elementCount"> {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid Excalidraw file");
  }
  const elements = Array.isArray(parsed.elements) ? parsed.elements : [];
  const rawAppState =
    parsed.appState && typeof parsed.appState === "object"
      ? (parsed.appState as Record<string, unknown>)
      : {};
  const files =
    parsed.files && typeof parsed.files === "object"
      ? (parsed.files as Record<string, unknown>)
      : {};

  const title =
    typeof rawAppState.name === "string" && rawAppState.name.trim()
      ? sanitizeNoteTitle(rawAppState.name)
      : sanitizeNoteTitle(fallbackTitle);

  return {
    title,
    elements,
    appState: {
      viewBackgroundColor:
        typeof rawAppState.viewBackgroundColor === "string"
          ? rawAppState.viewBackgroundColor
          : "#ffffff",
      gridSize: typeof rawAppState.gridSize === "number" ? rawAppState.gridSize : null,
      gridModeEnabled: Boolean(rawAppState.gridModeEnabled),
    },
    files,
    elementCount: countNonDeletedElements(elements),
  };
}
