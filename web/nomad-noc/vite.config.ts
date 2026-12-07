import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import {
  filterEagerModulePreloadDeps,
  resolveManualChunk,
} from "./src/engine/bundlePreloadPolicy";

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2022",
    sourcemap: false,
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return filterEagerModulePreloadDeps(deps);
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          return resolveManualChunk(id);
        },
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
