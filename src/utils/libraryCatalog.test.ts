import test from "node:test";
import assert from "node:assert/strict";
import {
  categorizeLibrary,
  computeElementsBounds,
  filterLibraryCatalog,
  normalizeLibraryItemsPayload,
  prepareElementsForInsertion,
  type LibraryCatalogEntry,
} from "./libraryCatalog";

test("categorizeLibrary maps cloud, UI, diagrams, notes, and fallback categories", () => {
  assert.equal(categorizeLibrary("AWS Architecture Icons", "Cloud compute icons"), "Cloud & Tech");
  assert.equal(categorizeLibrary("Mobile Wireframes", "iOS & Android UI kit"), "UI & Wireframes");
  assert.equal(categorizeLibrary("UML Sequence", "Diagram arrows and nodes"), "Diagrams & Flow");
  assert.equal(categorizeLibrary("Sticky Notes", "Kanban and meeting notes"), "Notes & Planning");
  assert.equal(categorizeLibrary("Animal Sketches", "Cute drawings"), "Icons & Shapes");
});

test("filterLibraryCatalog searches across name, description, authors, and itemNames", () => {
  const sample: LibraryCatalogEntry[] = [
    {
      id: "1",
      name: "Dashboard Charts",
      description: "Reusable KPI charts",
      authors: [{ name: "datavizfairy" }],
      source: "a/charts.excalidrawlib",
      preview: "",
      created: "",
      updated: "",
      version: 2,
      itemNames: ["Gantt Timeline", "Waterfall Bar"],
      category: "UI & Wireframes",
    },
    {
      id: "2",
      name: "Polygons",
      description: "Regular polygons",
      authors: [{ name: "Lipis" }],
      source: "b/polygons.excalidrawlib",
      preview: "",
      created: "",
      updated: "",
      version: 1,
      itemNames: ["Hexagon", "Octagon"],
      category: "Icons & Shapes",
    },
  ];

  assert.equal(filterLibraryCatalog(sample, "waterfall", "All").length, 1);
  assert.equal(filterLibraryCatalog(sample, "lipis", "All").length, 1);
  assert.equal(filterLibraryCatalog(sample, "", "UI & Wireframes").length, 1);
  assert.equal(filterLibraryCatalog(sample, "nonexistent", "All").length, 0);
});

test("normalizeLibraryItemsPayload supports both v1 and v2 excalidrawlib payloads", () => {
  const v1 = normalizeLibraryItemsPayload({
    type: "excalidrawlib",
    version: 1,
    library: [[{ id: "a", type: "rectangle", x: 0, y: 0, width: 10, height: 10 }]],
  });
  assert.equal(v1.version, 2);
  assert.equal(v1.libraryItems.length, 1);
  assert.equal(v1.libraryItems[0].elements.length, 1);

  const v2 = normalizeLibraryItemsPayload({
    type: "excalidrawlib",
    version: 2,
    libraryItems: [
      {
        id: "item-1",
        status: "published",
        created: 123,
        elements: [{ id: "b", type: "ellipse", x: 5, y: 5, width: 20, height: 20 }],
      },
      { id: "empty", status: "published", created: 123, elements: [] },
    ],
  });
  assert.equal(v2.libraryItems.length, 1);
  assert.equal(v2.libraryItems[0].id, "item-1");
});

test("prepareElementsForInsertion remaps IDs, groupIds, bindings, and centers on target", () => {
  const source = [
    {
      id: "rect-1",
      type: "rectangle",
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      groupIds: ["grp-old"],
      boundElements: [{ type: "text", id: "txt-1" }],
    },
    {
      id: "txt-1",
      type: "text",
      x: 150,
      y: 135,
      width: 100,
      height: 30,
      containerId: "rect-1",
      groupIds: ["grp-old"],
    },
  ];

  const inserted = prepareElementsForInsertion(source, { x: 0, y: 0 });
  assert.equal(inserted.length, 2);
  assert.notEqual(inserted[0].id, "rect-1");
  assert.notEqual(inserted[1].id, "txt-1");
  assert.equal(inserted[1].containerId, inserted[0].id);
  assert.deepEqual(inserted[0].boundElements, [{ type: "text", id: inserted[1].id }]);

  const newGrp0 = (inserted[0].groupIds as string[])[0];
  const newGrp1 = (inserted[1].groupIds as string[])[0];
  assert.notEqual(newGrp0, "grp-old");
  assert.equal(newGrp0, newGrp1);

  const bounds = computeElementsBounds(inserted);
  assert.ok(Math.abs(bounds.centerX) < 0.001);
  assert.ok(Math.abs(bounds.centerY) < 0.001);
});
