import { useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { NoteDocument } from "../utils/noteHelpers";

interface NotesDrawerProps {
  open: boolean;
  onClose: () => void;
  notes: NoteDocument[];
  activeNoteId: string;
  onSelectNote: (id: string) => void;
  onCreateNote: (title?: string) => void;
  onRenameNote: (id: string, title: string) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onExportNote: (id: string) => void;
  onImportNoteFile: (file: File) => void;
}

function formatUpdatedAt(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

export function NotesDrawer({
  open,
  onClose,
  notes,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onRenameNote,
  onDuplicateNote,
  onDeleteNote,
  onExportNote,
  onImportNoteFile,
}: NotesDrawerProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => n.title.toLowerCase().includes(q));
  }, [notes, searchQuery]);

  if (!open) return null;

  function startEditing(note: NoteDocument) {
    setEditingId(note.id);
    setDraftTitle(note.title);
    setConfirmDeleteId(null);
  }

  function commitRename(id: string) {
    onRenameNote(id, draftTitle);
    setEditingId(null);
  }

  return (
    <aside
      aria-label="Local Notes"
      data-testid="notes-drawer"
      className="fixed top-0 left-0 z-40 flex h-full w-full flex-col border-r border-neutral-200 bg-white text-neutral-900 shadow-lg sm:w-[340px] dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div className="min-w-0">
          <h2 className="font-display truncate text-base font-semibold text-neutral-900 dark:text-neutral-100">
            Local Notes
          </h2>
          <p className="font-mono-tabular text-xs text-neutral-500 dark:text-neutral-400">
            {notes.length} {notes.length === 1 ? "note" : "notes"} · Saved locally
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close local notes"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onCreateNote()}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>New Note</span>
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".excalidraw,.json"
            className="hidden"
            aria-label="Import .excalidraw note file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onImportNoteFile(file);
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium whitespace-nowrap text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Open File</span>
          </button>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter notes..."
            aria-label="Filter local notes"
            className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 pr-3 pl-9 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2">
        {filteredNotes.length === 0 ? (
          <div className="py-12 text-center text-xs text-neutral-500 dark:text-neutral-400">
            No matching notes found.
          </div>
        ) : (
          <ul className="space-y-1">
            {filteredNotes.map((note) => {
              const isActive = note.id === activeNoteId;
              const isEditing = editingId === note.id;
              const isConfirmingDelete = confirmDeleteId === note.id;

              return (
                <li
                  key={note.id}
                  className={`rounded-lg border p-2.5 transition-colors ${
                    isActive
                      ? "border-indigo-300 bg-indigo-50/70 dark:border-indigo-700 dark:bg-indigo-950/40"
                      : "border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-900"
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(note.id);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        autoFocus
                        aria-label={`Rename ${note.title}`}
                        className="h-8 flex-1 rounded-md border border-indigo-400 bg-white px-2 text-sm text-neutral-900 focus:outline-none dark:bg-neutral-900 dark:text-neutral-100"
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingId(null);
                        }}
                      />
                      <button
                        type="submit"
                        aria-label="Save note title"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectNote(note.id)}
                        aria-label={`Open note ${note.title}`}
                        aria-current={isActive ? "page" : undefined}
                        className="min-w-0 flex-1 text-left focus-visible:outline-none"
                      >
                        <div className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                          {note.title}
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          {note.elementCount === 1 ? "1 item" : `${note.elementCount} items`} ·{" "}
                          {formatUpdatedAt(note.updatedAt)}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => startEditing(note)}
                          aria-label={`Rename '${note.title}'`}
                          title="Rename"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateNote(note.id)}
                          aria-label={`Duplicate '${note.title}'`}
                          title="Duplicate"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onExportNote(note.id)}
                          aria-label={`Export '${note.title}'`}
                          title="Export .excalidraw"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {notes.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId(isConfirmingDelete ? null : note.id)
                            }
                            aria-label={`Delete '${note.title}'`}
                            title="Delete"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:bg-red-100 hover:text-red-700 dark:text-neutral-400 dark:hover:bg-red-950 dark:hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
                      <span>Delete this note?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded px-2 py-0.5 font-medium hover:bg-red-100 dark:hover:bg-red-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteNote(note.id);
                          }}
                          className="rounded bg-red-600 px-2 py-0.5 font-medium text-white hover:bg-red-700"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
