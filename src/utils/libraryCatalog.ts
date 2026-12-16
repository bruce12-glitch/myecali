export type LibraryCategory =
  | "All"
  | "Diagrams & Flow"
  | "UI & Wireframes"
  | "Cloud & Tech"
  | "Icons & Shapes"
  | "Notes & Planning";

export const LIBRARY_CATEGORIES: readonly LibraryCategory[] = [
  "All",
  "Diagrams & Flow",
  "UI & Wireframes",
  "Cloud & Tech",
  "Icons & Shapes",
  "Notes & Planning",
] as const;

export interface LibraryCatalogAuthor {
  name: string;
  url?: string;
}

export interface LibraryCatalogEntry {
  id: string;
  name: string;
  description: string;
  authors: LibraryCatalogAuthor[];
  source: string;
  preview: string;
  created: string;
  updated: string;
  version: number;
  itemNames: string[];
  category: Exclude<LibraryCategory, "All">;
}

export interface NormalizedLibraryItem {
  id: string;
  status: "published" | "unpublished";
  elements: Record<string, unknown>[];
  created: number;
  name?: string;
}

export interface NormalizedLibraryPack {
  type: "excalidrawlib";
  version: 2;
  libraryItems: NormalizedLibraryItem[];
}

export function categorizeLibrary(
  name: string,
  description: string,
  itemNames: string[] = []
): Exclude<LibraryCategory, "All"> {
  const haystack = `${name} ${description} ${itemNames.join(" ")}`.toLowerCase();

  if (
    /\b(aws|azure|gcp|google cloud|kubernetes|k8s|docker|cloud|network|server|database|sql|kafka|terraform|microservice|architecture|cisco|rack|devops|linux|snowflake|git|api)\b/.test(
      haystack
    )
  ) {
    return "Cloud & Tech";
  }

  if (
    /\b(ui|ux|wireframe|mockup|browser|mobile|ios|android|component|dashboard|form|button|modal|web|figma|bootstrap|tailwind|material|navbar|table|chart)\b/.test(
      haystack
    )
  ) {
    return "UI & Wireframes";
  }

  if (
    /\b(note|sticky|kanban|calendar|timeline|roadmap|gantt|todo|checklist|meeting|agile|scrum|sprint|mindmap|mind map|callout|annotation|cornell)\b/.test(
      haystack
    )
  ) {
    return "Notes & Planning";
  }

  if (
    /\b(flow|flowchart|uml|erd|sequence|state|diagram|graph|tree|bpmn|circuit|logic|gate|math|geometry|chart|process|venn|matrix)\b/.test(
      haystack
    )
  ) {
    return "Diagrams & Flow";
  }

  return "Icons & Shapes";
}

export function filterLibraryCatalog(
  libraries: readonly LibraryCatalogEntry[],
  query: string,
  category: LibraryCategory
): LibraryCatalogEntry[] {
  const trimmed = query.trim().toLowerCase();

  return libraries.filter((lib) => {
    if (category !== "All" && lib.category !== category) {
      return false;
    }
    if (!trimmed) {
      return true;
    }
    if (lib.name.toLowerCase().includes(trimmed)) return true;
    if (lib.description.toLowerCase().includes(trimmed)) return true;
    if (lib.authors.some((a) => a.name.toLowerCase().includes(trimmed))) return true;
    if (lib.itemNames.some((n) => n.toLowerCase().includes(trimmed))) return true;
    return false;
  });
}

export function normalizeLibraryItemsPayload(raw: unknown): NormalizedLibraryPack {
  if (!raw || typeof raw !== "object") {
    return { type: "excalidrawlib", version: 2, libraryItems: [] };
  }

  const record = raw as Record<string, unknown>;
  const items: NormalizedLibraryItem[] = [];

  if (Array.isArray(record.libraryItems)) {
    record.libraryItems.forEach((entry, index) => {
      if (!entry || typeof entry !== "object") return;
      const item = entry as Record<string, unknown>;
      if (!Array.isArray(item.elements) || item.elements.length === 0) return;

      items.push({
        id: typeof item.id === "string" && item.id ? item.id : `lib-item-${index}-${Date.now()}`,
        status: item.status === "unpublished" ? "unpublished" : "published",
        elements: item.elements.filter(
          (el): el is Record<string, unknown> => Boolean(el && typeof el === "object")
        ),
        created: typeof item.created === "number" ? item.created : Date.now(),
        name: typeof item.name === "string" ? item.name : undefined,
      });
    });
  } else if (Array.isArray(record.library)) {
    // Legacy v1 .excalidrawlib format: array of element arrays
    record.library.forEach((group, index) => {
      if (!Array.isArray(group) || group.length === 0) return;
      const validElements = group.filter(
        (el): el is Record<string, unknown> => Boolean(el && typeof el === "object")
      );
      if (validElements.length === 0) return;
      items.push({
        id: `lib-v1-${index}`,
        status: "published",
        elements: validElements,
        created: Date.now(),
      });
    });
  }

  return {
    type: "excalidrawlib",
    version: 2,
    libraryItems: items,
  };
}

let idCounter = 0;
function createUniqueId(prefix: string): string {
  idCounter += 1;
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${idCounter}-${rand}`;
}

export function computeElementsBounds(elements: readonly Record<string, unknown>[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const x = typeof el.x === "number" ? el.x : 0;
    const y = typeof el.y === "number" ? el.y : 0;
    const w = typeof el.width === "number" ? Math.abs(el.width) : 0;
    const h = typeof el.height === "number" ? Math.abs(el.height) : 0;

    // Linear elements may carry points relative to (x, y)
    if (Array.isArray(el.points) && el.points.length > 0) {
      for (const pt of el.points) {
        if (Array.isArray(pt) && pt.length >= 2) {
          const px = x + Number(pt[0] || 0);
          const py = y + Number(pt[1] || 0);
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
        }
      }
    } else {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x + w > maxX) maxX = x + w;
      if (y + h > maxY) maxY = y + h;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, centerX: 0, centerY: 0 };
  }

  const width = maxX - minX;
  const height = maxY - minY;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    centerX: minX + width / 2,
    centerY: minY + height / 2,
  };
}

/**
 * Clones library item elements with fresh unique IDs, remapped groupIds,
 * remapped containerId / boundElements / startBinding / endBinding references,
 * and translates them to center around targetCenter.
 */
export function prepareElementsForInsertion(
  sourceElements: readonly Record<string, unknown>[],
  targetCenter: { x: number; y: number }
): Record<string, unknown>[] {
  if (sourceElements.length === 0) return [];

  const bounds = computeElementsBounds(sourceElements);
  const dx = targetCenter.x - bounds.centerX;
  const dy = targetCenter.y - bounds.centerY;

  const elementIdMap = new Map<string, string>();
  const groupIdMap = new Map<string, string>();

  for (const el of sourceElements) {
    if (typeof el.id === "string" && el.id) {
      elementIdMap.set(el.id, createUniqueId("el"));
    }
    if (Array.isArray(el.groupIds)) {
      for (const gid of el.groupIds) {
        if (typeof gid === "string" && !groupIdMap.has(gid)) {
          groupIdMap.set(gid, createUniqueId("grp"));
        }
      }
    }
  }

  return sourceElements.map((el) => {
    const cloned = structuredClone(el);
    if (typeof cloned.id === "string" && elementIdMap.has(cloned.id)) {
      cloned.id = elementIdMap.get(cloned.id);
    } else {
      cloned.id = createUniqueId("el");
    }

    cloned.x = (typeof cloned.x === "number" ? cloned.x : 0) + dx;
    cloned.y = (typeof cloned.y === "number" ? cloned.y : 0) + dy;
    cloned.isDeleted = false;
    cloned.seed = Math.floor(Math.random() * 2_000_000_000);
    cloned.versionNonce = Math.floor(Math.random() * 2_000_000_000);
    cloned.updated = Date.now();

    if (Array.isArray(cloned.groupIds)) {
      cloned.groupIds = cloned.groupIds.map((gid) =>
        typeof gid === "string" ? groupIdMap.get(gid) || gid : gid
      );
    }

    if (typeof cloned.containerId === "string" && elementIdMap.has(cloned.containerId)) {
      cloned.containerId = elementIdMap.get(cloned.containerId);
    }

    if (Array.isArray(cloned.boundElements)) {
      cloned.boundElements = cloned.boundElements.map((be) => {
        if (be && typeof be === "object" && typeof (be as Record<string, unknown>).id === "string") {
          const rec = be as Record<string, unknown>;
          const mappedId = elementIdMap.get(rec.id as string);
          return mappedId ? { ...rec, id: mappedId } : rec;
        }
        return be;
      });
    }

    for (const bindingKey of ["startBinding", "endBinding"] as const) {
      const binding = cloned[bindingKey];
      if (binding && typeof binding === "object") {
        const b = binding as Record<string, unknown>;
        if (typeof b.elementId === "string" && elementIdMap.has(b.elementId)) {
          cloned[bindingKey] = {
            ...b,
            elementId: elementIdMap.get(b.elementId),
          };
        }
      }
    }

    if (typeof cloned.frameId === "string" && elementIdMap.has(cloned.frameId)) {
      cloned.frameId = elementIdMap.get(cloned.frameId);
    }

    return cloned;
  });
}
