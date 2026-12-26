import { defineConfig } from "vite";
import { coversVersion } from "./scripts/covers-version.mjs";
export default defineConfig({
  define: { __COVERS__: JSON.stringify(coversVersion("public")) },
  build: {
    rollupOptions: { input: { game: "index.html", admin: "admin.html" } },
  },
  server: {
    allowedHosts: ["terminal.local"],
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
