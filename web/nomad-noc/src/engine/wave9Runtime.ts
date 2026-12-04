export const MAX_FRAME_DT = 0.05;

export type StudioShortcutAction =
  | { type: "tab"; index: 0 | 1 | 2 | 3 }
  | { type: "togglePause" }
  | { type: "resetCamera" }
  | { type: "toggleLang" }
  | { type: "toggleHelp" }
  | { type: "closeHelp" };

export function clampFrameDelta(
  nowMs: number,
  lastMs: number,
  maxDt: number = MAX_FRAME_DT
): number {
  const rawSec = (nowMs - lastMs) / 1000;
  if (!Number.isFinite(rawSec) || rawSec <= 0) {
    return 0;
  }
  return Math.min(rawSec, maxDt);
}

export function expLerpAlpha(speed: number, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  if (!Number.isFinite(speed) || speed <= 0) return 0;
  return 1 - Math.exp(-speed * dt);
}

export function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (el.isContentEditable === true) {
    return true;
  }
  if (typeof el.getAttribute === "function") {
    const ce = el.getAttribute("contenteditable");
    if (ce === "" || ce === "true") return true;
  }
  return false;
}

export function resolveStudioShortcut(event: {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target: unknown;
}): StudioShortcutAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  if (isEditableEventTarget(event.target)) {
    return null;
  }

  const key = event.key;
  if (key === "1") return { type: "tab", index: 0 };
  if (key === "2") return { type: "tab", index: 1 };
  if (key === "3") return { type: "tab", index: 2 };
  if (key === "4") return { type: "tab", index: 3 };
  if (key === " " || event.code === "Space") return { type: "togglePause" };
  if (key === "r" || key === "R") return { type: "resetCamera" };
  if (key === "l" || key === "L") return { type: "toggleLang" };
  if (key === "?") return { type: "toggleHelp" };
  if (key === "Escape") return { type: "closeHelp" };
  return null;
}

export function formatFpsTelemetry(
  fps: number,
  avgFrameMs: number,
  mode: "live" | "paused" | "reduced"
): string {
  const safeFps = Math.max(0, Math.round(fps));
  const safeMs = Math.max(0, avgFrameMs).toFixed(1);
  if (mode === "paused") {
    return `PAUSED | ${safeFps} FPS`;
  }
  if (mode === "reduced") {
    return `REDUCED | ${safeFps} FPS`;
  }
  return `${safeFps} FPS | ${safeMs}ms`;
}

const MATERIAL_TEXTURE_KEYS = [
  "map",
  "alphaMap",
  "aoMap",
  "bumpMap",
  "displacementMap",
  "emissiveMap",
  "envMap",
  "lightMap",
  "metalnessMap",
  "normalMap",
  "roughnessMap",
  "specularMap",
] as const;

interface DisposableResource {
  dispose: () => void;
}

export interface DisposeStats {
  geometries: number;
  materials: number;
  textures: number;
}

export function disposeThreeSceneGraph(root: {
  traverse: (callback: (obj: unknown) => void) => void;
}): DisposeStats {
  const geometries = new Set<DisposableResource>();
  const materials = new Set<DisposableResource>();
  const textures = new Set<DisposableResource>();

  const collectMaterial = (mat: unknown) => {
    if (!mat || typeof mat !== "object") return;
    const record = mat as Record<string, unknown>;
    for (const texKey of MATERIAL_TEXTURE_KEYS) {
      const candidate = record[texKey];
      if (
        candidate &&
        typeof candidate === "object" &&
        typeof (candidate as DisposableResource).dispose === "function"
      ) {
        textures.add(candidate as DisposableResource);
      }
    }
    if (typeof record.dispose === "function") {
      materials.add(mat as DisposableResource);
    }
  };

  root.traverse((obj: unknown) => {
    if (!obj || typeof obj !== "object") return;
    const node = obj as {
      geometry?: DisposableResource;
      material?: unknown;
    };
    if (node.geometry && typeof node.geometry.dispose === "function") {
      geometries.add(node.geometry);
    }
    if (Array.isArray(node.material)) {
      for (const m of node.material) {
        collectMaterial(m);
      }
    } else if (node.material) {
      collectMaterial(node.material);
    }
  });

  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();

  return {
    geometries: geometries.size,
    materials: materials.size,
    textures: textures.size,
  };
}
