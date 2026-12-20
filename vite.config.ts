import { defineConfig } from "vite";

export default defineConfig({
  // Relative paths, so the build can be hosted in any folder.
  base: "./",
  // Pre-bundling would break the relative path Havok uses to find its .wasm file.
  optimizeDeps: { exclude: ["@babylonjs/havok"] },
  build: { chunkSizeWarningLimit: 3000 },
});
