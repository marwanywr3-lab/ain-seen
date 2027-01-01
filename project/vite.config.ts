import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { coversVersion } from "./scripts/covers-version.mjs";
import { deviceBank } from "./src/device-bank";
export default defineConfig({
  plugins: [{
    // The published game carries the primary categories only, never the whole bank.
    name: "device-bank",
    enforce: "pre",
    load: (id) => (/[\\/]src[\\/]questions\.json$/.test(id) ? JSON.stringify(deviceBank(JSON.parse(readFileSync(id, "utf8")))) : null),
  }],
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
