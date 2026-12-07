import * as THREE from "three";
import type { RenderTier } from "./studioStageRuntime";

export interface LazyBloomOptions {
  readonly strength?: number;
  readonly radius?: number;
  readonly threshold?: number;
}

export interface LazyPostProcessorHandle {
  render(): void;
  setSize(width: number, height: number, dpr: number): void;
  dispose(): void;
}

const INTEGRATED_GPU_RE =
  /intel|uhd|iris|radeon\s+graphics|radeon\(tm\)\s+vega|vega\s+\d|mali|adreno|powervr/i;

/**
 * Strictly bypasses heavy postprocessing bloom on SwiftShader/software renderers
 * and integrated GPUs so T=0 bundle and frame latency stay zero-lag.
 */
export function shouldEnableLazyBloom(
  tier: RenderTier,
  rendererString: string
): boolean {
  if (tier !== "high-gpu") {
    return false;
  }
  if (!rendererString || INTEGRATED_GPU_RE.test(rendererString)) {
    return false;
  }
  return true;
}

/**
 * Dynamically imports Three.js postprocessing passes on demand (NEVER statically imported
 * into the T=0 bundle) and wires EffectComposer + RenderPass + UnrealBloomPass + OutputPass.
 */
export async function createLazyBloomPipeline(params: {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly tier: RenderTier;
  readonly rendererString: string;
  readonly bloom?: LazyBloomOptions;
}): Promise<LazyPostProcessorHandle | null> {
  if (!shouldEnableLazyBloom(params.tier, params.rendererString)) {
    return null;
  }

  const [
    { EffectComposer },
    { RenderPass },
    { UnrealBloomPass },
    { OutputPass },
  ] = await Promise.all([
    import("three/examples/jsm/postprocessing/EffectComposer.js"),
    import("three/examples/jsm/postprocessing/RenderPass.js"),
    import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
    import("three/examples/jsm/postprocessing/OutputPass.js"),
  ]);

  const composer = new EffectComposer(params.renderer);
  composer.setPixelRatio(params.dpr);
  composer.setSize(params.width, params.height);

  const renderPass = new RenderPass(params.scene, params.camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, params.width), Math.max(1, params.height)),
    params.bloom?.strength ?? 0.22,
    params.bloom?.radius ?? 0.32,
    params.bloom?.threshold ?? 0.9
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  let disposed = false;

  return {
    render() {
      if (disposed) return;
      composer.render();
    },
    setSize(width: number, height: number, dpr: number) {
      if (disposed) return;
      composer.setPixelRatio(dpr);
      composer.setSize(Math.max(1, width), Math.max(1, height));
      bloomPass.resolution.set(Math.max(1, width), Math.max(1, height));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose();
    },
  };
}
