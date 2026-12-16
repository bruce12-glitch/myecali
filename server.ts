import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { z } from "zod";
import { FALLBACK_LIBRARY_CATALOG, getFallbackLibraryPack } from "./src/data/fallbackLibraries.ts";
import { categorizeLibrary, normalizeLibraryItemsPayload } from "./src/utils/libraryCatalog.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GITHUB_LIBRARIES_BASE = "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main";
const CATALOG_TTL_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

const sourceQuerySchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+\.excalidrawlib$/, "Invalid library source path");

const previewQuerySchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+\.(png|jpg|jpeg|svg|webp)$/i, "Invalid preview path");

interface CatalogCacheEntry {
  fetchedAt: number;
  source: "github" | "fallback";
  items: ReturnType<typeof enrichCatalog>;
}

let catalogCache: CatalogCacheEntry | null = null;
const packCache = new Map<string, { fetchedAt: number; payload: unknown }>();
const MAX_PACK_CACHE = 160;

interface RawCatalogItem {
  id?: string;
  name: string;
  description?: string;
  authors?: Array<{ name: string; url?: string }>;
  source: string;
  preview?: string;
  created?: string;
  updated?: string;
  version?: number;
  itemNames?: string[];
}

function enrichCatalog(rawList: RawCatalogItem[]) {
  return rawList.map((item, idx) => {
    const id = item.id || `${item.source}#${idx}`;
    return {
      id,
      name: item.name,
      description: item.description || "",
      authors: Array.isArray(item.authors) ? item.authors : [],
      source: item.source,
      preview: item.preview || "",
      created: item.created || "",
      updated: item.updated || "",
      version: item.version || 1,
      itemNames: Array.isArray(item.itemNames) ? item.itemNames : [],
      category: categorizeLibrary(item.name, item.description || "", item.itemNames || []),
    };
  });
}

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Excalidraw-Notes-Workspace/1.0",
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function loadLibraryCatalog(): Promise<CatalogCacheEntry> {
  const now = Date.now();
  if (catalogCache && now - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return catalogCache;
  }

  try {
    const response = await fetchWithTimeout(`${GITHUB_LIBRARIES_BASE}/libraries.json`);
    if (!response.ok) {
      throw new Error(`GitHub catalog responded ${response.status}`);
    }
    const raw = (await response.json()) as RawCatalogItem[];
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new Error("Invalid catalog payload");
    }
    const entry: CatalogCacheEntry = {
      fetchedAt: now,
      source: "github",
      items: enrichCatalog(raw),
    };
    catalogCache = entry;
    return entry;
  } catch {
    if (catalogCache) {
      return catalogCache;
    }
    return {
      fetchedAt: now,
      source: "fallback",
      items: enrichCatalog(FALLBACK_LIBRARY_CATALOG),
    };
  }
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");

  const excalidrawProdDir = path.resolve(__dirname, "node_modules/@excalidraw/excalidraw/dist/prod");
  if (fs.existsSync(excalidrawProdDir)) {
    app.use(
      "/excalidraw-assets",
      express.static(excalidrawProdDir, {
        maxAge: "7d",
        immutable: true,
      })
    );
  }

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/libraries", async (_req, res) => {
    const entry = await loadLibraryCatalog();
    res.json({
      source: entry.source,
      count: entry.items.length,
      libraries: entry.items,
    });
  });

  app.get("/api/libraries/pack", async (req, res) => {
    const parsed = sourceQuerySchema.safeParse(req.query.source);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid library source parameter" });
      return;
    }

    const source = parsed.data;
    const cached = packCache.get(source);
    if (cached && Date.now() - cached.fetchedAt < CATALOG_TTL_MS) {
      res.json(cached.payload);
      return;
    }

    const fallbackPack = getFallbackLibraryPack(source);
    try {
      const url = `${GITHUB_LIBRARIES_BASE}/libraries/${source}`;
      const response = await fetchWithTimeout(url);
      if (!response.ok) {
        if (fallbackPack) {
          res.json(fallbackPack);
          return;
        }
        res.status(response.status).json({ error: `Failed to fetch library pack (${response.status})` });
        return;
      }
      const rawJson = (await response.json()) as unknown;
      const normalized = normalizeLibraryItemsPayload(rawJson);
      if (packCache.size >= MAX_PACK_CACHE) {
        const oldestKey = packCache.keys().next().value;
        if (oldestKey) packCache.delete(oldestKey);
      }
      packCache.set(source, { fetchedAt: Date.now(), payload: normalized });
      res.json(normalized);
    } catch {
      if (fallbackPack) {
        res.json(fallbackPack);
        return;
      }
      res.status(502).json({ error: "Unable to load library components from repository" });
    }
  });

  app.get("/api/libraries/preview", async (req, res) => {
    const parsed = previewQuerySchema.safeParse(req.query.preview);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid preview path" });
      return;
    }
    const previewPath = parsed.data;
    try {
      const response = await fetchWithTimeout(`${GITHUB_LIBRARIES_BASE}/libraries/${previewPath}`);
      if (!response.ok) {
        res.status(404).end();
        return;
      }
      const contentType = response.headers.get("content-type") || "image/png";
      const buf = Buffer.from(await response.arrayBuffer());
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.send(buf);
    } catch {
      res.status(404).end();
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Excalidraw Notes server listening on http://localhost:${PORT}`);
    void loadLibraryCatalog();
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
