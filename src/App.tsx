import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Blocks, BookOpen, FilePlus2, Layers } from "lucide-react";
import {
  Excalidraw,
  MainMenu,
  WelcomeScreen,
  mergeLibraryItems,
  restoreElements,
  viewportCoordsToSceneCoords,
} from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  LibraryItems,
} from "@excalidraw/excalidraw/types";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { LibraryComponentsDrawer } from "./components/LibraryComponentsDrawer";
import { NotesDrawer } from "./components/NotesDrawer";
import {
  prepareElementsForInsertion,
  type NormalizedLibraryItem,
} from "./utils/libraryCatalog";
import {
  buildExcalidrawFileExport,
  countNonDeletedElements,
  createNewNoteRecord,
  parseImportedExcalidrawFile,
  sanitizeNoteTitle,
  sortNotesByUpdated,
  type NoteDocument,
} from "./utils/noteHelpers";
import {
  loadAllNotes,
  loadInstalledLibraryItems,
  removeNoteDocument,
  saveActiveNoteId,
  saveInstalledLibraryItems,
  saveNoteDocument,
  saveNoteSnapshotSync,
  savePreferredTheme,
} from "./utils/noteStorage";

export default function App() {
  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawImperativeAPI | null>(null);
  const [notes, setNotes] = useState<NoteDocument[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string>("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [installedLibraryItems, setInstalledLibraryItems] = useState<LibraryItems>([]);
  const [ready, setReady] = useState(false);

  const [notesOpen, setNotesOpen] = useState(false);
  const [componentsOpen, setComponentsOpen] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<(() => void) | null>(null);
  const activeNoteIdRef = useRef<string>("");
  const notesRef = useRef<NoteDocument[]>([]);
  const skipNextOnChangeRef = useRef<boolean>(false);

  useEffect(() => {
    activeNoteIdRef.current = activeNoteId;
  }, [activeNoteId]);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadAllNotes(), loadInstalledLibraryItems()])
      .then(([notesState, libItems]) => {
        if (cancelled) return;
        setNotes(notesState.notes);
        setActiveNoteId(notesState.activeNoteId);
        setTheme(notesState.theme);
        setInstalledLibraryItems(libItems);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        const fallback = createNewNoteRecord("Quick Notes", [], "light");
        setNotes([fallback]);
        setActiveNoteId(fallback.id);
        setReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || notes[0] || null,
    [notes, activeNoteId]
  );

  const initialData = useMemo(() => {
    if (!activeNote) return null;
    return {
      elements: activeNote.elements as OrderedExcalidrawElement[],
      appState: {
        ...activeNote.appState,
        gridSize: activeNote.appState.gridSize ?? undefined,
        zoom: activeNote.appState.zoom as AppState["zoom"] | undefined,
        theme,
        name: activeNote.title,
      },
      files: activeNote.files as BinaryFiles,
      libraryItems: installedLibraryItems,
    };
  }, [ready]); // initial mount snapshot; note switches use excalidrawAPI.updateScene

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingSaveRef.current) {
      const runSave = pendingSaveRef.current;
      pendingSaveRef.current = null;
      runSave();
    }
  }, []);

  useEffect(() => {
    const handleVisibilityOrHide = () => {
      if (document.visibilityState === "hidden") {
        flushPendingSave();
      }
    };
    window.addEventListener("pagehide", flushPendingSave);
    window.addEventListener("beforeunload", flushPendingSave);
    document.addEventListener("visibilitychange", handleVisibilityOrHide);
    return () => {
      window.removeEventListener("pagehide", flushPendingSave);
      window.removeEventListener("beforeunload", flushPendingSave);
      document.removeEventListener("visibilitychange", handleVisibilityOrHide);
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const handleSceneChange = useCallback(
    (
      elements: readonly OrderedExcalidrawElement[],
      appState: AppState,
      files: BinaryFiles
    ) => {
      if (appState.theme !== theme) {
        setTheme(appState.theme);
        void savePreferredTheme(appState.theme);
      }

      if (skipNextOnChangeRef.current) {
        skipNextOnChangeRef.current = false;
        return;
      }

      const currentId = activeNoteIdRef.current;
      if (!currentId) return;

      const snapshotElements = elements.map((el) => ({ ...el }));
      const snapshotFiles = { ...files };
      const snapshotAppState = {
        viewBackgroundColor: appState.viewBackgroundColor,
        gridSize: appState.gridSize,
        gridStep: appState.gridStep,
        gridModeEnabled: appState.gridModeEnabled,
        theme: appState.theme,
        scrollX: appState.scrollX,
        scrollY: appState.scrollY,
        zoom: appState.zoom,
        name: appState.name || undefined,
      };

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const commitSave = (syncBackup = false) => {
        pendingSaveRef.current = null;
        const currentNotes = notesRef.current;
        const target = currentNotes.find((n) => n.id === currentId);
        if (!target) return;

        const updated: NoteDocument = {
          ...target,
          updatedAt: Date.now(),
          elementCount: countNonDeletedElements(snapshotElements),
          elements: snapshotElements,
          appState: snapshotAppState,
          files: snapshotFiles,
        };

        const nextList = sortNotesByUpdated(
          currentNotes.map((n) => (n.id === currentId ? updated : n))
        );
        notesRef.current = nextList;
        setNotes(nextList);
        if (syncBackup) {
          saveNoteSnapshotSync(updated);
        }
        void saveNoteDocument(updated);
      };

      pendingSaveRef.current = () => commitSave(true);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        commitSave(false);
      }, 200);
    },
    [theme]
  );

  const loadNoteIntoCanvas = useCallback(
    (note: NoteDocument) => {
      if (!excalidrawAPI) return;
      flushPendingSave();
      skipNextOnChangeRef.current = true;
      excalidrawAPI.history.clear();
      if (note.files && Object.keys(note.files).length > 0) {
        excalidrawAPI.addFiles(Object.values(note.files) as Parameters<ExcalidrawImperativeAPI["addFiles"]>[0]);
      }
      excalidrawAPI.updateScene({
        elements: restoreElements(
          note.elements as OrderedExcalidrawElement[],
          null
        ),
        appState: {
          viewBackgroundColor:
            note.appState.viewBackgroundColor || (theme === "dark" ? "#121212" : "#ffffff"),
          gridSize: typeof note.appState.gridSize === "number" ? note.appState.gridSize : 20,
          gridModeEnabled: Boolean(note.appState.gridModeEnabled),
          scrollX: note.appState.scrollX ?? 0,
          scrollY: note.appState.scrollY ?? 0,
          name: note.title,
          theme,
        },
      });
    },
    [excalidrawAPI, flushPendingSave, theme]
  );

  const handleSelectNote = useCallback(
    (id: string) => {
      if (id === activeNoteId) return;
      flushPendingSave();
      const target = notesRef.current.find((n) => n.id === id);
      if (!target) return;
      setActiveNoteId(id);
      void saveActiveNoteId(id);
      loadNoteIntoCanvas(target);
    },
    [activeNoteId, flushPendingSave, loadNoteIntoCanvas]
  );

  const handleCreateNote = useCallback(
    (title?: string) => {
      flushPendingSave();
      const current = notesRef.current;
      const created = createNewNoteRecord(title, current, theme);
      const next = sortNotesByUpdated([created, ...current]);
      notesRef.current = next;
      setNotes(next);
      setActiveNoteId(created.id);
      void saveNoteDocument(created);
      void saveActiveNoteId(created.id);
      loadNoteIntoCanvas(created);
    },
    [flushPendingSave, loadNoteIntoCanvas, theme]
  );

  const handleRenameNote = useCallback(
    (id: string, title: string) => {
      const clean = sanitizeNoteTitle(title);
      setNotes((prev) => {
        const next = prev.map((n) => {
          if (n.id !== id) return n;
          const updated = { ...n, title: clean, updatedAt: Date.now() };
          void saveNoteDocument(updated);
          return updated;
        });
        notesRef.current = next;
        return next;
      });
      if (id === activeNoteId && excalidrawAPI) {
        excalidrawAPI.updateScene({ appState: { name: clean } });
      }
    },
    [activeNoteId, excalidrawAPI]
  );

  const handleDuplicateNote = useCallback(
    (id: string) => {
      flushPendingSave();
      const current = notesRef.current;
      const source = current.find((n) => n.id === id);
      if (!source) return;
      const copy = createNewNoteRecord(`${source.title} Copy`, current, theme);
      const duplicated: NoteDocument = {
        ...copy,
        elements: structuredClone(source.elements),
        appState: structuredClone(source.appState),
        files: structuredClone(source.files),
        elementCount: source.elementCount,
      };
      const next = sortNotesByUpdated([duplicated, ...current]);
      notesRef.current = next;
      setNotes(next);
      setActiveNoteId(duplicated.id);
      void saveNoteDocument(duplicated);
      void saveActiveNoteId(duplicated.id);
      loadNoteIntoCanvas(duplicated);
    },
    [flushPendingSave, loadNoteIntoCanvas, theme]
  );

  const handleDeleteNote = useCallback(
    (id: string) => {
      if (notesRef.current.length <= 1) return;
      const remaining = notesRef.current.filter((n) => n.id !== id);
      notesRef.current = remaining;
      setNotes(remaining);
      void removeNoteDocument(id);
      if (id === activeNoteId && remaining.length > 0) {
        const nextActive = remaining[0];
        setActiveNoteId(nextActive.id);
        void saveActiveNoteId(nextActive.id);
        loadNoteIntoCanvas(nextActive);
      }
    },
    [activeNoteId, loadNoteIntoCanvas]
  );

  const handleExportNote = useCallback(
    (id: string) => {
      flushPendingSave();
      const target = notesRef.current.find((n) => n.id === id);
      if (!target) return;
      const json = buildExcalidrawFileExport(target);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${target.title.replace(/[^a-z0-9-_ ]/gi, "_") || "note"}.excalidraw`;
      a.click();
      URL.revokeObjectURL(url);
    },
    [flushPendingSave]
  );

  const handleImportNoteFile = useCallback(
    async (file: File) => {
      try {
        flushPendingSave();
        const text = await file.text();
        const fallbackTitle = file.name.replace(/\.excalidraw$/i, "");
        const imported = parseImportedExcalidrawFile(text, fallbackTitle);
        const current = notesRef.current;
        const created = createNewNoteRecord(imported.title, current, theme);
        const doc: NoteDocument = {
          ...created,
          elements: imported.elements,
          appState: { ...created.appState, ...imported.appState },
          files: imported.files,
          elementCount: imported.elementCount,
        };
        const next = sortNotesByUpdated([doc, ...current]);
        notesRef.current = next;
        setNotes(next);
        setActiveNoteId(doc.id);
        void saveNoteDocument(doc);
        void saveActiveNoteId(doc.id);
        loadNoteIntoCanvas(doc);
        excalidrawAPI?.setToast({ message: `Opened "${doc.title}"`, duration: 2500 });
      } catch {
        excalidrawAPI?.setToast({ message: "Invalid .excalidraw file", duration: 3000 });
      }
    },
    [excalidrawAPI, flushPendingSave, loadNoteIntoCanvas, theme]
  );

  const handleLibraryChange = useCallback((items: LibraryItems) => {
    setInstalledLibraryItems(items);
    void saveInstalledLibraryItems(items);
  }, []);

  const handleInsertComponent = useCallback(
    (item: NormalizedLibraryItem, label: string) => {
      if (!excalidrawAPI) return;
      const appState = excalidrawAPI.getAppState();
      const viewportCenter = viewportCoordsToSceneCoords(
        {
          clientX: appState.offsetLeft + appState.width / 2,
          clientY: appState.offsetTop + appState.height / 2,
        },
        appState
      );

      const prepared = prepareElementsForInsertion(item.elements, viewportCenter);
      const restored = restoreElements(
        prepared as unknown as OrderedExcalidrawElement[],
        null
      );

      const existing = excalidrawAPI.getSceneElementsIncludingDeleted();
      const selectedIds: Record<string, true> = {};
      for (const el of restored) {
        selectedIds[el.id] = true;
      }

      excalidrawAPI.updateScene({
        elements: [...existing, ...restored],
        appState: {
          selectedElementIds: selectedIds,
          activeTool: { type: "selection", customType: null, locked: false, lastActiveTool: null },
        },
      });
      excalidrawAPI.setToast({ message: `Inserted "${label}"`, duration: 1800 });
    },
    [excalidrawAPI]
  );

  const handleAddPackToTray = useCallback(
    async (items: NormalizedLibraryItem[], packName: string) => {
      if (!excalidrawAPI) return;
      const merged = mergeLibraryItems(
        installedLibraryItems,
        items as unknown as LibraryItems
      );
      await excalidrawAPI.updateLibrary({
        libraryItems: merged,
        merge: false,
        openLibraryMenu: false,
      });
      setInstalledLibraryItems(merged);
      void saveInstalledLibraryItems(merged);
      excalidrawAPI.setToast({
        message: `Added ${items.length} components from "${packName}" to Library tray`,
        duration: 2500,
      });
    },
    [excalidrawAPI, installedLibraryItems]
  );

  if (!ready || !activeNote) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-white text-sm text-neutral-600 dark:bg-neutral-950 dark:text-neutral-300">
        Loading workspace...
      </div>
    );
  }

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-white dark:bg-neutral-950"
      data-theme={theme}
    >
      <div className="h-full w-full" data-testid="excalidraw-canvas-shell">
        <Excalidraw
          excalidrawAPI={(api) => setExcalidrawAPI(api)}
          initialData={initialData}
          onChange={handleSceneChange}
          onLibraryChange={handleLibraryChange}
          theme={theme}
          name={activeNote.title}
          isCollaborating={false}
          aiEnabled={false}
          UIOptions={{
            canvasActions: {
              changeViewBackgroundColor: true,
              clearCanvas: true,
              export: { saveFileToDisk: true },
              loadScene: true,
              saveToActiveFile: true,
              toggleTheme: true,
              saveAsImage: true,
            },
          }}
          renderTopRightUI={() => (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNotesOpen((prev) => !prev);
                  setComponentsOpen(false);
                }}
                aria-expanded={notesOpen}
                aria-label="Open Local Notes"
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none ${
                  notesOpen
                    ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/70 dark:text-indigo-200"
                    : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[120px] truncate">{activeNote.title}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setComponentsOpen((prev) => !prev);
                  setNotesOpen(false);
                }}
                aria-expanded={componentsOpen}
                aria-label="Open Library Components"
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none ${
                  componentsOpen
                    ? "border-indigo-500 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500"
                    : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                }`}
              >
                <Blocks className="h-3.5 w-3.5 shrink-0" />
                <span>Components</span>
              </button>
            </div>
          )}
        >
          <MainMenu>
            <MainMenu.Item
              icon={<BookOpen className="h-4 w-4" />}
              onSelect={() => {
                setNotesOpen(true);
                setComponentsOpen(false);
              }}
            >
              Local Notes ({notes.length})
            </MainMenu.Item>
            <MainMenu.Item
              icon={<FilePlus2 className="h-4 w-4" />}
              onSelect={() => handleCreateNote()}
            >
              New Note
            </MainMenu.Item>
            <MainMenu.Item
              icon={<Blocks className="h-4 w-4" />}
              onSelect={() => {
                setComponentsOpen(true);
                setNotesOpen(false);
              }}
            >
              Library Components
            </MainMenu.Item>
            <MainMenu.Separator />
            <MainMenu.DefaultItems.LoadScene />
            <MainMenu.DefaultItems.SaveToActiveFile />
            <MainMenu.DefaultItems.Export />
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.SearchMenu />
            <MainMenu.DefaultItems.CommandPalette />
            <MainMenu.DefaultItems.Help />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.Separator />
            <MainMenu.DefaultItems.ToggleTheme />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
          </MainMenu>

          <WelcomeScreen>
            <WelcomeScreen.Hints.MenuHint />
            <WelcomeScreen.Hints.ToolbarHint />
            <WelcomeScreen.Hints.HelpHint />
            <WelcomeScreen.Center>
              <WelcomeScreen.Center.Heading>
                Unrestricted Excalidraw Notes
              </WelcomeScreen.Center.Heading>
              <WelcomeScreen.Center.Menu>
                <WelcomeScreen.Center.MenuItem
                  icon={<Blocks className="h-4 w-4" />}
                  onSelect={() => setComponentsOpen(true)}
                >
                  Browse Library Components
                </WelcomeScreen.Center.MenuItem>
                <WelcomeScreen.Center.MenuItem
                  icon={<Layers className="h-4 w-4" />}
                  onSelect={() => setNotesOpen(true)}
                >
                  Open Local Notes
                </WelcomeScreen.Center.MenuItem>
                <WelcomeScreen.Center.MenuItemLoadScene />
                <WelcomeScreen.Center.MenuItemHelp />
              </WelcomeScreen.Center.Menu>
            </WelcomeScreen.Center>
          </WelcomeScreen>
        </Excalidraw>
      </div>

      <NotesDrawer
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        notes={notes}
        activeNoteId={activeNoteId}
        onSelectNote={handleSelectNote}
        onCreateNote={handleCreateNote}
        onRenameNote={handleRenameNote}
        onDuplicateNote={handleDuplicateNote}
        onDeleteNote={handleDeleteNote}
        onExportNote={handleExportNote}
        onImportNoteFile={handleImportNoteFile}
      />

      <LibraryComponentsDrawer
        open={componentsOpen}
        onClose={() => setComponentsOpen(false)}
        theme={theme}
        installedItems={installedLibraryItems}
        onInsertItem={handleInsertComponent}
        onAddPackToTray={handleAddPackToTray}
      />
    </main>
  );
}
