import { defineConfig } from "vite";
import path from "node:path";

// Static single-page app. `npm run web:build` writes web/dist, which Vercel serves (vercel.json rewrites every path to index.html).
export default defineConfig({
  root: path.resolve(__dirname),
  publicDir: path.resolve(__dirname, "public"),
  build: { outDir: path.resolve(__dirname, "dist"), emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 4000 },
  // the shared code was written for Node too: use the npm `buffer` package in the browser, and give libraries the globals they expect
  define: { "process.env": {}, global: "globalThis" },
  resolve: { alias: { buffer: "buffer/" } },
  server: { port: 5173 },
  preview: { port: 4173 },
});
