import { useEffect, useRef, useState } from "react";
import { exportToSvg } from "@excalidraw/excalidraw";
import type { NonDeletedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { NormalizedLibraryItem } from "../utils/libraryCatalog";

const svgCache = new Map<string, string>();

interface LibraryItemThumbProps {
  item: NormalizedLibraryItem;
  theme: "light" | "dark";
  label: string;
}

export function LibraryItemThumb({ item, theme, label }: LibraryItemThumbProps) {
  const cacheKey = `${item.id}:${theme}:${item.elements.length}`;
  const [svgMarkup, setSvgMarkup] = useState<string | null>(() => svgCache.get(cacheKey) || null);
  const [isVisible, setIsVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const cached = svgCache.get(cacheKey);
    if (cached) {
      setSvgMarkup(cached);
      return;
    }

    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [cacheKey]);

  useEffect(() => {
    if (!isVisible || svgCache.has(cacheKey)) return;

    let cancelled = false;
    (async () => {
      try {
        const svgEl = await exportToSvg({
          elements: item.elements as unknown as NonDeletedExcalidrawElement[],
          appState: {
            exportBackground: false,
            exportWithDarkMode: theme === "dark",
            viewBackgroundColor: "transparent",
            theme,
          },
          files: null,
          exportPadding: 8,
        });
        svgEl.removeAttribute("width");
        svgEl.removeAttribute("height");
        svgEl.setAttribute("preserveAspectRatio", "xMidYMid meet");
        const serialized = svgEl.outerHTML;
        svgCache.set(cacheKey, serialized);
        if (!cancelled) {
          setSvgMarkup(serialized);
        }
      } catch {
        if (!cancelled) {
          setSvgMarkup("");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isVisible, cacheKey, item.elements, theme]);

  return (
    <div
      ref={containerRef}
      className="library-svg-preview flex h-20 w-full items-center justify-center overflow-hidden rounded-md bg-neutral-50 p-2 dark:bg-neutral-900"
      aria-hidden="true"
    >
      {svgMarkup ? (
        <div
          className="flex h-full w-full items-center justify-center"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : (
        <span className="text-xs text-neutral-400 dark:text-neutral-500">
          {svgMarkup === "" ? label.slice(0, 2).toUpperCase() : "..."}
        </span>
      )}
    </div>
  );
}
