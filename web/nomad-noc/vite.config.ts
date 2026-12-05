import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const n = id.split("\\").join("/");
          if (
            n.includes("node_modules/three") ||
            n.includes("/src/graphics/") ||
            n.includes("/src/components/BgpWarTable3D")
          ) {
            return "three-core";
          }
          if (
            n.includes("node_modules/react/") ||
            n.includes("node_modules/react-dom/") ||
            n.includes("node_modules/scheduler/")
          ) {
            return "react-vendor";
          }
          if (
            n.includes("/src/components/WorkbenchDeep") ||
            n.includes("/src/components/Tab02BestPathInspector") ||
            n.includes("/src/components/Tab03AnycastFailover") ||
            n.includes("/src/components/Tab04ConfigExport") ||
            n.includes("/src/components/PopTelemetryCharts") ||
            n.includes("/src/engine/configExport")
          ) {
            return "workbench-deep";
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
