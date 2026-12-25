# Excalidraw Notes (`myecali`)

Web-based Excalidraw note-taking workspace with integrated component libraries and notes management.

**Live demo:** https://bruce12-glitch.github.io/myecali/

## Stack

- React 19, TypeScript, Vite 8, Tailwind CSS 4
- `@excalidraw/excalidraw`
- Express 4 (`server.ts`) with optional `@google/genai` server-side support

## Scripts

```bash
npm install
npm run dev      # run dev server (tsx server.ts)
npm run build    # build static bundle (vite build)
npm run preview  # preview built bundle
npm run lint     # TypeScript check (tsc --noEmit)
```

## Structure

- `src/App.tsx` — main workspace
- `src/components/NotesDrawer.tsx` — notes sidebar
- `src/components/LibraryComponentsDrawer.tsx` & `LibraryItemThumb.tsx` — Excalidraw component library browser
- `src/data/fallbackLibraries.ts` — bundled fallback library entries
- `src/utils/` — library catalog helpers, note helpers, storage, and tests
- `server.ts` — Express server

## License

All rights reserved — see [LICENSE](LICENSE) for details.
