import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { createNewNoteRecord, sortNotesByUpdated, type NoteDocument } from "./noteHelpers";

const DB_NAME = "excalidraw-notes-db";
const DB_VERSION = 1;
const NOTES_STORE = "notes";
const META_STORE = "meta";
const ACTIVE_NOTE_KEY = "activeNoteId";
const THEME_KEY = "preferredTheme";
const LIBRARY_KEY = "installedLibraryItems";

const LS_NOTES_KEY = "excalidraw_notes_v1_docs";
const LS_ACTIVE_KEY = "excalidraw_notes_v1_active";
const LS_THEME_KEY = "excalidraw_notes_v1_theme";
const LS_LIBRARY_KEY = "excalidraw_notes_v1_library";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(NOTES_STORE)) {
        db.createObjectStore(NOTES_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Failed to open IndexedDB"));
  });
}

async function idbGetAllNotes(): Promise<NoteDocument[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(NOTES_STORE, "readonly");
    const store = tx.objectStore(NOTES_STORE);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as NoteDocument[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutNote(note: NoteDocument): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(NOTES_STORE, "readwrite");
    tx.objectStore(NOTES_STORE).put(note);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDeleteNote(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(NOTES_STORE, "readwrite");
    tx.objectStore(NOTES_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetMeta<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, "readonly");
    const req = tx.objectStore(META_STORE).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSetMeta(key: string, value: unknown): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, "readwrite");
    tx.objectStore(META_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const LS_PENDING_KEY = "excalidraw_notes_v1_pending_sync";

export function saveNoteSnapshotSync(note: NoteDocument): void {
  try {
    localStorage.setItem(LS_PENDING_KEY, JSON.stringify(note));
  } catch {
    // Ignore quota errors on oversized embedded images; IndexedDB handles full payload
  }
}

export async function loadAllNotes(): Promise<{
  notes: NoteDocument[];
  activeNoteId: string;
  theme: "light" | "dark";
}> {
  try {
    let notes = await idbGetAllNotes();
    let theme = (await idbGetMeta<"light" | "dark">(THEME_KEY)) || "light";
    let activeNoteId = await idbGetMeta<string>(ACTIVE_NOTE_KEY);

    try {
      const pendingRaw = localStorage.getItem(LS_PENDING_KEY);
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw) as NoteDocument;
        if (pending && pending.id) {
          const existingIdx = notes.findIndex((n) => n.id === pending.id);
          if (existingIdx >= 0) {
            if (pending.updatedAt >= notes[existingIdx].updatedAt) {
              notes[existingIdx] = pending;
              await idbPutNote(pending);
            }
          } else {
            notes.push(pending);
            await idbPutNote(pending);
          }
        }
        localStorage.removeItem(LS_PENDING_KEY);
      }
    } catch {
      // Ignore malformed pending snapshot
    }

    if (notes.length === 0) {
      const first = createNewNoteRecord("Quick Notes", [], theme);
      await idbPutNote(first);
      notes = [first];
      activeNoteId = first.id;
      await idbSetMeta(ACTIVE_NOTE_KEY, activeNoteId);
    }

    const sorted = sortNotesByUpdated(notes);
    if (!activeNoteId || !sorted.some((n) => n.id === activeNoteId)) {
      activeNoteId = sorted[0].id;
      await idbSetMeta(ACTIVE_NOTE_KEY, activeNoteId);
    }

    return { notes: sorted, activeNoteId, theme };
  } catch {
    // localStorage fallback
    const raw = localStorage.getItem(LS_NOTES_KEY);
    let notes: NoteDocument[] = raw ? (JSON.parse(raw) as NoteDocument[]) : [];
    const theme = (localStorage.getItem(LS_THEME_KEY) as "light" | "dark") || "light";
    if (notes.length === 0) {
      notes = [createNewNoteRecord("Quick Notes", [], theme)];
      localStorage.setItem(LS_NOTES_KEY, JSON.stringify(notes));
    }
    const sorted = sortNotesByUpdated(notes);
    let activeNoteId = localStorage.getItem(LS_ACTIVE_KEY) || sorted[0].id;
    if (!sorted.some((n) => n.id === activeNoteId)) {
      activeNoteId = sorted[0].id;
    }
    localStorage.setItem(LS_ACTIVE_KEY, activeNoteId);
    return { notes: sorted, activeNoteId, theme };
  }
}

export async function saveNoteDocument(note: NoteDocument): Promise<void> {
  try {
    await idbPutNote(note);
    try {
      const pendingRaw = localStorage.getItem(LS_PENDING_KEY);
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw) as NoteDocument;
        if (pending.id === note.id && pending.updatedAt <= note.updatedAt) {
          localStorage.removeItem(LS_PENDING_KEY);
        }
      }
    } catch {
      // ignore
    }
  } catch {
    const raw = localStorage.getItem(LS_NOTES_KEY);
    const notes: NoteDocument[] = raw ? (JSON.parse(raw) as NoteDocument[]) : [];
    const idx = notes.findIndex((n) => n.id === note.id);
    if (idx >= 0) notes[idx] = note;
    else notes.push(note);
    localStorage.setItem(LS_NOTES_KEY, JSON.stringify(notes));
  }
}

export async function removeNoteDocument(id: string): Promise<void> {
  try {
    await idbDeleteNote(id);
  } catch {
    const raw = localStorage.getItem(LS_NOTES_KEY);
    const notes: NoteDocument[] = raw ? (JSON.parse(raw) as NoteDocument[]) : [];
    localStorage.setItem(LS_NOTES_KEY, JSON.stringify(notes.filter((n) => n.id !== id)));
  }
}

export async function saveActiveNoteId(id: string): Promise<void> {
  try {
    await idbSetMeta(ACTIVE_NOTE_KEY, id);
  } catch {
    localStorage.setItem(LS_ACTIVE_KEY, id);
  }
}

export async function savePreferredTheme(theme: "light" | "dark"): Promise<void> {
  try {
    await idbSetMeta(THEME_KEY, theme);
  } catch {
    localStorage.setItem(LS_THEME_KEY, theme);
  }
}

export async function loadInstalledLibraryItems(): Promise<LibraryItems> {
  try {
    const items = await idbGetMeta<LibraryItems>(LIBRARY_KEY);
    return Array.isArray(items) ? items : [];
  } catch {
    const raw = localStorage.getItem(LS_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LibraryItems) : [];
  }
}

export async function saveInstalledLibraryItems(items: LibraryItems): Promise<void> {
  try {
    await idbSetMeta(LIBRARY_KEY, items);
  } catch {
    localStorage.setItem(LS_LIBRARY_KEY, JSON.stringify(items));
  }
}
