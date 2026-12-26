import { buildSurface } from "@ponpoko-app/surface-sdk/build";

await buildSurface({
  backends: ["backend/backend.ts"],
  styles: ["tokens", "components"],
  pages: [
    { id: "editor", html: "pages/editor/index.html", entry: "pages/editor/main.ts" },
    { id: "library", html: "pages/library/index.html", entry: "pages/library/main.ts" },
  ],
});
