import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Loader2,
  Package,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import { loadLibraryFromBlob } from "@excalidraw/excalidraw";
import type { LibraryItems } from "@excalidraw/excalidraw/types";
import {
  FALLBACK_LIBRARY_CATALOG,
  getFallbackLibraryPack,
} from "../data/fallbackLibraries";
import {
  LIBRARY_CATEGORIES,
  categorizeLibrary,
  filterLibraryCatalog,
  normalizeLibraryItemsPayload,
  type LibraryCatalogEntry,
  type LibraryCategory,
  type NormalizedLibraryItem,
} from "../utils/libraryCatalog";
import { LibraryItemThumb } from "./LibraryItemThumb";

interface LibraryComponentsDrawerProps {
  open: boolean;
  onClose: () => void;
  theme: "light" | "dark";
  installedItems: LibraryItems;
  onInsertItem: (item: NormalizedLibraryItem, label: string) => void;
  onAddPackToTray: (items: NormalizedLibraryItem[], packName: string) => Promise<void>;
}

export function LibraryComponentsDrawer({
  open,
  onClose,
  theme,
  installedItems,
  onInsertItem,
  onAddPackToTray,
}: LibraryComponentsDrawerProps) {
  const [catalog, setCatalog] = useState<LibraryCatalogEntry[]>([]);
  const [catalogSource, setCatalogSource] = useState<"github" | "fallback" | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<LibraryCategory>("All");
  const [viewMode, setViewMode] = useState<"catalog" | "installed">("catalog");

  const [expandedSource, setExpandedSource] = useState<string | null>(null);
  const [packCache, setPackCache] = useState<Record<string, NormalizedLibraryItem[]>>({});
  const [loadingPackSource, setLoadingPackSource] = useState<string | null>(null);
  const [packError, setPackError] = useState<Record<string, string>>({});
  const [addedPackSources, setAddedPackSources] = useState<Record<string, boolean>>({});
  const [addingPackSource, setAddingPackSource] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fetchAttemptedRef = useRef(false);

  useEffect(() => {
    if (!open || catalog.length > 0 || fetchAttemptedRef.current) return;

    fetchAttemptedRef.current = true;
    let cancelled = false;
    setLoadingCatalog(true);
    setCatalogError(null);

    const enrichDirectCatalog = (
      rawList: Array<Record<string, unknown>>
    ): LibraryCatalogEntry[] =>
      rawList.map((item, idx) => {
        const name = String(item.name || "Untitled Library");
        const description = String(item.description || "");
        const itemNames = Array.isArray(item.itemNames)
          ? item.itemNames.map(String)
          : [];
        return {
          id: typeof item.id === "string" ? item.id : `${String(item.source || idx)}#${idx}`,
          name,
          description,
          authors: Array.isArray(item.authors)
            ? (item.authors as Array<{ name: string; url?: string }>)
            : [],
          source: String(item.source || ""),
          preview: String(item.preview || ""),
          created: String(item.created || ""),
          updated: String(item.updated || ""),
          version: typeof item.version === "number" ? item.version : 1,
          itemNames,
          category: categorizeLibrary(name, description, itemNames),
        };
      });

    const loadCatalog = async () => {
      try {
        const res = await fetch("/api/libraries");
        const contentType = res.headers.get("content-type") || "";
        if (res.ok && contentType.includes("application/json")) {
          const data = (await res.json()) as {
            source: "github" | "fallback";
            libraries: LibraryCatalogEntry[];
          };
          if (!cancelled && Array.isArray(data.libraries)) {
            setCatalog(data.libraries);
            setCatalogSource(data.source);
            return;
          }
        }
      } catch {
        // Static deployment fallback below
      }

      try {
        const ghRes = await fetch(
          "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/libraries.json"
        );
        if (ghRes.ok) {
          const raw = (await ghRes.json()) as Array<Record<string, unknown>>;
          if (!cancelled && Array.isArray(raw) && raw.length > 0) {
            setCatalog(enrichDirectCatalog(raw));
            setCatalogSource("github");
            return;
          }
        }
      } catch {
        // Offline fallback below
      }

      if (!cancelled) {
        setCatalog(
          enrichDirectCatalog(
            FALLBACK_LIBRARY_CATALOG as unknown as Array<Record<string, unknown>>
          )
        );
        setCatalogSource("fallback");
      }
    };

    loadCatalog()
      .catch((err: unknown) => {
        if (cancelled) return;
        fetchAttemptedRef.current = false;
        setCatalogError(err instanceof Error ? err.message : "Failed to load libraries");
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });

    return () => {
      cancelled = true;
      fetchAttemptedRef.current = false;
    };
  }, [open, catalog.length]);

  const filteredLibraries = useMemo(
    () => filterLibraryCatalog(catalog, query, category),
    [catalog, query, category]
  );

  const filteredInstalled = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const list = installedItems.map(
      (item, idx): NormalizedLibraryItem => ({
        id: item.id || `installed-${idx}`,
        status: item.status || "published",
        elements: item.elements as unknown as Record<string, unknown>[],
        created: item.created || Date.now(),
        name: item.name || `Component ${idx + 1}`,
      })
    );
    if (!trimmed) return list;
    return list.filter((it) => (it.name || "").toLowerCase().includes(trimmed));
  }, [installedItems, query]);

  async function fetchPack(source: string): Promise<NormalizedLibraryItem[]> {
    if (packCache[source]) return packCache[source];

    setLoadingPackSource(source);
    setPackError((prev) => {
      const next = { ...prev };
      delete next[source];
      return next;
    });

    try {
      let rawPayload: unknown = null;

      try {
        const res = await fetch(`/api/libraries/pack?source=${encodeURIComponent(source)}`);
        const contentType = res.headers.get("content-type") || "";
        if (res.ok && contentType.includes("application/json")) {
          rawPayload = await res.json();
        }
      } catch {
        // Fall through to direct GitHub raw fetch
      }

      if (!rawPayload && !source.startsWith("starter/")) {
        const ghRes = await fetch(
          `https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/libraries/${source}`
        );
        if (ghRes.ok) {
          rawPayload = await ghRes.json();
        }
      }

      if (!rawPayload) {
        rawPayload = getFallbackLibraryPack(source);
      }

      if (!rawPayload) {
        throw new Error("Unable to fetch library components");
      }

      const normalized = normalizeLibraryItemsPayload(rawPayload);
      setPackCache((prev) => ({ ...prev, [source]: normalized.libraryItems }));
      return normalized.libraryItems;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load pack";
      setPackError((prev) => ({ ...prev, [source]: msg }));
      return [];
    } finally {
      setLoadingPackSource((curr) => (curr === source ? null : curr));
    }
  }

  async function handleToggleExpand(entry: LibraryCatalogEntry) {
    if (expandedSource === entry.source) {
      setExpandedSource(null);
      return;
    }
    setExpandedSource(entry.source);
    if (!packCache[entry.source]) {
      await fetchPack(entry.source);
    }
  }

  async function handleAddPack(entry: LibraryCatalogEntry) {
    setAddingPackSource(entry.source);
    try {
      const items = await fetchPack(entry.source);
      if (items.length > 0) {
        await onAddPackToTray(items, entry.name);
        setAddedPackSources((prev) => ({ ...prev, [entry.source]: true }));
      }
    } finally {
      setAddingPackSource(null);
    }
  }

  async function handleImportLibraryFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const items = await loadLibraryFromBlob(file);
      const normalized = normalizeLibraryItemsPayload({ libraryItems: items });
      if (normalized.libraryItems.length === 0) {
        setImportStatus("No valid components found in that library file.");
        return;
      }
      await onAddPackToTray(normalized.libraryItems, file.name.replace(/\.excalidrawlib$/i, ""));
      setImportStatus(`Imported ${normalized.libraryItems.length} components from ${file.name}`);
      setViewMode("installed");
    } catch {
      setImportStatus("Could not parse .excalidrawlib file.");
    }
  }

  if (!open) return null;

  return (
    <aside
      aria-label="Library Components"
      data-testid="library-components-drawer"
      className="fixed top-0 right-0 z-40 flex h-full w-full flex-col border-l border-neutral-200 bg-white text-neutral-900 shadow-lg sm:w-[440px] dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-4 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div className="min-w-0">
          <h2 className="font-display truncate text-base font-semibold text-neutral-900 dark:text-neutral-100">
            Library Components
          </h2>
          <p className="font-mono-tabular truncate text-xs text-neutral-500 dark:text-neutral-400">
            {catalog.length > 0
              ? `${catalog.length} packs · ${installedItems.length} in tray`
              : `${installedItems.length} in tray`}
            {catalogSource === "fallback" ? " · Offline starter set" : ""}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".excalidrawlib,.json"
            className="hidden"
            onChange={handleImportLibraryFile}
            aria-label="Import .excalidrawlib file"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            title="Import local .excalidrawlib file"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library components"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mode Switch + Search */}
      <div className="space-y-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div className="flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900">
          <button
            type="button"
            onClick={() => setViewMode("catalog")}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              viewMode === "catalog"
                ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-800 dark:text-neutral-100"
                : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
            }`}
          >
            All Libraries ({catalog.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("installed")}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              viewMode === "installed"
                ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-800 dark:text-neutral-100"
                : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
            }`}
          >
            In My Tray ({installedItems.length})
          </button>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              viewMode === "catalog"
                ? "Search 230+ libraries & components..."
                : "Filter components in your tray..."
            }
            aria-label="Search library components"
            className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 pr-3 pl-9 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-neutral-900"
          />
        </div>

        {viewMode === "catalog" && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Library categories">
            {LIBRARY_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  category === cat
                    ? "bg-indigo-600 text-white dark:bg-indigo-500"
                    : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {importStatus && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            <span>{importStatus}</span>
            <button
              type="button"
              onClick={() => setImportStatus(null)}
              aria-label="Dismiss import message"
              className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {viewMode === "installed" ? (
          filteredInstalled.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Package className="mb-3 h-8 w-8 text-neutral-400" />
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                {installedItems.length === 0
                  ? "No components in your tray yet"
                  : "No matching components in tray"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-neutral-500 dark:text-neutral-400">
                Switch to All Libraries to browse 230+ component packs and add them to your note or tray.
              </p>
              {installedItems.length === 0 && (
                <button
                  type="button"
                  onClick={() => setViewMode("catalog")}
                  className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  Browse All Libraries
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {filteredInstalled.map((item, idx) => {
                const itemLabel = item.name || `Component ${idx + 1}`;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onInsertItem(item, itemLabel)}
                    aria-label={`Insert ${itemLabel} onto note`}
                    className="group flex flex-col rounded-lg border border-neutral-200 bg-white p-2 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/30"
                  >
                    <LibraryItemThumb item={item} theme={theme} label={itemLabel} />
                    <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                      <span className="truncate text-xs font-medium text-neutral-800 dark:text-neutral-200">
                        {itemLabel}
                      </span>
                      <Plus className="h-3.5 w-3.5 shrink-0 text-neutral-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : loadingCatalog ? (
          <div className="space-y-3 py-4" aria-label="Loading library packs">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse rounded-lg border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900"
              />
            ))}
          </div>
        ) : catalogError ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-red-600 dark:text-red-400">{catalogError}</p>
            <button
              type="button"
              onClick={() => {
                fetchAttemptedRef.current = false;
                setCatalog([]);
                setCatalogError(null);
              }}
              className="mt-3 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-800 dark:hover:bg-neutral-800"
            >
              Retry
            </button>
          </div>
        ) : filteredLibraries.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              No libraries match &ldquo;{query}&rdquo;
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Try a broader term or switch back to All categories.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {filteredLibraries.map((entry) => {
              const isExpanded = expandedSource === entry.source;
              const items = packCache[entry.source];
              const isLoadingPack = loadingPackSource === entry.source;
              const isAdded = addedPackSources[entry.source];
              const isAdding = addingPackSource === entry.source;
              const authorLabel = entry.authors.map((a) => a.name).join(", ") || "Community";

              return (
                <div key={entry.id} className="py-3 first:pt-1">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleExpand(entry)}
                      aria-expanded={isExpanded}
                      aria-label={`Inspect components in ${entry.name}`}
                      className="flex min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline-none"
                    >
                      <span className="mt-0.5 shrink-0 text-neutral-400">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                          {entry.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          <span>{entry.category}</span>
                          <span aria-hidden="true"> · </span>
                          <span>by {authorLabel}</span>
                          {entry.itemNames.length > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono-tabular">{entry.itemNames.length} items</span>
                            </>
                          )}
                        </p>
                        {entry.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                            {entry.description}
                          </p>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddPack(entry)}
                      disabled={isAdding}
                      aria-label={`Add ${entry.name} to tray`}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none ${
                        isAdded
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      }`}
                    >
                      {isAdding ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isAdded ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <FolderPlus className="h-3.5 w-3.5" />
                      )}
                      <span>{isAdded ? "Added" : "Add Pack"}</span>
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pl-6">
                      {isLoadingPack ? (
                        <div className="flex items-center gap-2 py-4 text-xs text-neutral-500 dark:text-neutral-400">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Loading components...</span>
                        </div>
                      ) : packError[entry.source] ? (
                        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                          {packError[entry.source]}
                        </div>
                      ) : !items || items.length === 0 ? (
                        <p className="py-2 text-xs text-neutral-500 dark:text-neutral-400">
                          No renderable items found in this library pack.
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          {items.map((item, idx) => {
                            const label =
                              item.name || entry.itemNames[idx] || `${entry.name} #${idx + 1}`;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => onInsertItem(item, label)}
                                aria-label={`Insert ${label} onto note`}
                                className="group flex flex-col rounded-lg border border-neutral-200 bg-white p-2 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/30"
                              >
                                <LibraryItemThumb item={item} theme={theme} label={label} />
                                <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                                  <span className="truncate text-xs font-medium text-neutral-800 dark:text-neutral-200">
                                    {label}
                                  </span>
                                  <Plus className="h-3.5 w-3.5 shrink-0 text-neutral-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
