import test from "node:test";
import assert from "node:assert/strict";
import {
  buildExcalidrawFileExport,
  countNonDeletedElements,
  createNewNoteRecord,
  parseImportedExcalidrawFile,
  sanitizeNoteTitle,
  sortNotesByUpdated,
} from "./noteHelpers";

test("sanitizeNoteTitle trims whitespace and falls back cleanly", () => {
  assert.equal(sanitizeNoteTitle("   Architecture   Notes  "), "Architecture Notes");
  assert.equal(sanitizeNoteTitle("   "), "Untitled Note");
});

test("createNewNoteRecord generates non-colliding sequential default titles", () => {
  const first = createNewNoteRecord(undefined, [], "light");
  assert.equal(first.title, "Note 1");

  const second = createNewNoteRecord(undefined, [first], "dark");
  assert.equal(second.title, "Note 2");
  assert.equal(second.appState.theme, "dark");
});

test("countNonDeletedElements ignores deleted elements", () => {
  assert.equal(
    countNonDeletedElements([
      { id: "1", isDeleted: false },
      { id: "2", isDeleted: true },
      { id: "3" },
    ]),
    2
  );
});

test("export and import roundtrip preserves elements and appState", () => {
  const note = createNewNoteRecord("Sprint Plan", [], "light");
  note.elements = [{ id: "el-1", type: "rectangle", isDeleted: false }];
  note.elementCount = 1;

  const exported = buildExcalidrawFileExport(note);
  const parsed = parseImportedExcalidrawFile(exported, "Fallback");
  assert.equal(parsed.elementCount, 1);
  assert.equal(parsed.elements.length, 1);
  assert.equal(parsed.title, "Fallback");
});

test("sortNotesByUpdated orders most recent first", () => {
  const older = createNewNoteRecord("Older", [], "light");
  older.updatedAt = 1000;
  const newer = createNewNoteRecord("Newer", [], "light");
  newer.updatedAt = 2000;

  const sorted = sortNotesByUpdated([older, newer]);
  assert.equal(sorted[0].title, "Newer");
  assert.equal(sorted[1].title, "Older");
});
