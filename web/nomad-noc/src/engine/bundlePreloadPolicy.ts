export const LAZY_PRELOAD_EXCLUDE_PATTERNS = [
  "ProjectDocsDrawer",
  "workbench-deep",
  "postprocessing",
  "three-postprocessing",
] as const;

export function filterEagerModulePreloadDeps(deps: readonly string[]): string[] {
  return deps.filter(
    (dep) => !LAZY_PRELOAD_EXCLUDE_PATTERNS.some((pattern) => dep.includes(pattern))
  );
}

export function resolveManualChunk(id: string): string | undefined {
  const n = id.split("\\").join("/");

  // Keep Vite preload helper, React runtime, and tiny T=0 BGP core helpers in the lightweight
  // react-vendor chunk so Rollup never hoists them into workbench-deep or three-core.
  if (
    n.includes("vite/preload-helper") ||
    n.includes("commonjsHelpers") ||
    n.includes("node_modules/react/") ||
    n.includes("node_modules/react-dom/") ||
    n.includes("node_modules/scheduler/") ||
    n.includes("/src/engine/topology") ||
    n.includes("/src/engine/rpkiHijack") ||
    n.includes("/src/engine/anycastFailover")
  ) {
    return "react-vendor";
  }

  // Strictly isolate optional postprocessing passes into a lazy chunk (never in three-core)
  if (
    n.includes("three/examples/jsm/postprocessing") ||
    n.includes("three/examples/jsm/shaders/") ||
    n.includes("/src/graphics/lazyPostProcessing")
  ) {
    return "three-postprocessing";
  }

  // Keep embedded project documentation drawer & raw markdown catalog strictly lazy
  if (
    n.includes("/src/components/ProjectDocsDrawer") ||
    n.includes("/src/docs/")
  ) {
    return "ProjectDocsDrawer";
  }

  if (
    n.includes("node_modules/three") ||
    n.includes("/src/graphics/") ||
    n.includes("/src/components/BgpWarTable3D")
  ) {
    return "three-core";
  }

  if (
    n.includes("/src/components/WorkbenchDeep") ||
    n.includes("/src/components/Tab02BestPathInspector") ||
    n.includes("/src/components/Tab03AnycastFailover") ||
    n.includes("/src/components/Tab04ConfigExport") ||
    n.includes("/src/components/PopTelemetryCharts") ||
    n.includes("/src/engine/configExport") ||
    n.includes("/src/engine/rfc4271") ||
    n.includes("/src/engine/bgpConvergence")
  ) {
    return "workbench-deep";
  }

  return undefined;
}
