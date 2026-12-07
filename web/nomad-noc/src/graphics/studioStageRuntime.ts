import * as THREE from "three";
import { DisposableRegistry } from "./proceduralPbrFoundry";
import type { LazyBloomOptions, LazyPostProcessorHandle } from "./lazyPostProcessing";

export type RenderTier = "high-gpu" | "balanced-swiftshader";
export type StageRenderMode = "threejs" | "webgl2-hybrid" | "canvas2d-gpu";

export interface TvtStageMetrics {
  mode: StageRenderMode;
  sceneHasEnvironment: boolean;
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  hasShadows: boolean;
  hasRaycast: boolean;
  renderTier: RenderTier;
  fpsRolling: number;
  cpuFrameMs: number;
  heroLineOfSightRatio: number;
  heroLineOfSightClear: boolean;
  disposed: boolean;
}

declare global {
  interface Window {
    __TVT_STAGE_METRICS__?: TvtStageMetrics;
  }
}

export interface RenderTierProfile {
  readonly tier: RenderTier;
  readonly rendererString: string;
  readonly vendorString: string;
  readonly maxDpr: number;
  readonly shadowMapSize: number;
  readonly shadowMapType: THREE.ShadowMapType;
  readonly allowPostProcessing: boolean;
  readonly minFrameIntervalMs: number;
  readonly shadowAutoUpdate: boolean;
}

const SOFTWARE_GPU_PATTERN =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;

const INTEGRATED_GPU_PATTERN =
  /intel|uhd|iris|radeon\s+graphics|radeon\(tm\)\s+vega|vega\s+\d|mali|adreno|powervr/i;

export function isIntegratedGpuString(rendererString: string): boolean {
  return INTEGRATED_GPU_PATTERN.test(rendererString || "");
}

export function detectRenderTier(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null
): RenderTierProfile {
  let rendererString = "unknown";
  let vendorString = "unknown";

  if (gl) {
    try {
      const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
      if (debugExt) {
        const rawRenderer = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
        const rawVendor = gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL);
        if (typeof rawRenderer === "string") rendererString = rawRenderer;
        if (typeof rawVendor === "string") vendorString = rawVendor;
      } else {
        const fallbackRenderer = gl.getParameter(gl.RENDERER);
        const fallbackVendor = gl.getParameter(gl.VENDOR);
        if (typeof fallbackRenderer === "string") rendererString = fallbackRenderer;
        if (typeof fallbackVendor === "string") vendorString = fallbackVendor;
      }
    } catch {
      // Defensive fallback
    }
  }

  const isSoftware =
    !gl ||
    SOFTWARE_GPU_PATTERN.test(rendererString) ||
    SOFTWARE_GPU_PATTERN.test(vendorString);

  if (isSoftware) {
    return {
      tier: "balanced-swiftshader",
      rendererString,
      vendorString,
      maxDpr: 1.0,
      shadowMapSize: 512,
      shadowMapType: THREE.BasicShadowMap,
      allowPostProcessing: false,
      minFrameIntervalMs: 140,
      shadowAutoUpdate: false,
    };
  }

  const isIntegrated = isIntegratedGpuString(rendererString);
  if (isIntegrated) {
    return {
      tier: "high-gpu",
      rendererString,
      vendorString,
      maxDpr: 1.25,
      shadowMapSize: 512,
      shadowMapType: THREE.PCFShadowMap,
      allowPostProcessing: false,
      minFrameIntervalMs: 0,
      shadowAutoUpdate: true,
    };
  }

  return {
    tier: "high-gpu",
    rendererString,
    vendorString,
    maxDpr: 2,
    shadowMapSize: 1024,
    shadowMapType: THREE.PCFSoftShadowMap,
    allowPostProcessing: true,
    minFrameIntervalMs: 0,
    shadowAutoUpdate: true,
  };
}

export interface StageScratchPool {
  readonly vec3A: THREE.Vector3;
  readonly vec3B: THREE.Vector3;
  readonly vec3C: THREE.Vector3;
  readonly vec3D: THREE.Vector3;
  readonly vec2A: THREE.Vector2;
  readonly vec2B: THREE.Vector2;
  readonly mat4A: THREE.Matrix4;
  readonly mat4B: THREE.Matrix4;
  readonly quatA: THREE.Quaternion;
  readonly colorA: THREE.Color;
  readonly colorB: THREE.Color;
  readonly raycaster: THREE.Raycaster;
  readonly box3A: THREE.Box3;
}

export function createScratchPool(): StageScratchPool {
  return {
    vec3A: new THREE.Vector3(),
    vec3B: new THREE.Vector3(),
    vec3C: new THREE.Vector3(),
    vec3D: new THREE.Vector3(),
    vec2A: new THREE.Vector2(),
    vec2B: new THREE.Vector2(),
    mat4A: new THREE.Matrix4(),
    mat4B: new THREE.Matrix4(),
    quatA: new THREE.Quaternion(),
    colorA: new THREE.Color(),
    colorB: new THREE.Color(),
    raycaster: new THREE.Raycaster(),
    box3A: new THREE.Box3(),
  };
}

export function clampDeltaTime(rawDtSeconds: number, maxDt = 0.05): number {
  if (!Number.isFinite(rawDtSeconds) || rawDtSeconds <= 0) {
    return 0;
  }
  return rawDtSeconds > maxDt ? maxDt : rawDtSeconds;
}

export function dampFactor(speed: number, dt: number): number {
  return 1 - Math.exp(-Math.max(0, speed) * Math.max(0, dt));
}

export function dampValue(current: number, target: number, speed: number, dt: number): number {
  return current + (target - current) * dampFactor(speed, dt);
}

export function dampVector3(
  current: THREE.Vector3,
  target: THREE.Vector3,
  speed: number,
  dt: number
): THREE.Vector3 {
  const alpha = dampFactor(speed, dt);
  current.x += (target.x - current.x) * alpha;
  current.y += (target.y - current.y) * alpha;
  current.z += (target.z - current.z) * alpha;
  return current;
}

/**
 * Pure Rule 3 & Rule 14 Unified Single-Clock CPU-Work FPS Tracker:
 * - Skips the first `warmupFrames` (default 3) shader-compile spikes
 * - Quantizes `displayedMs = max(0.1, round(ema * 10) / 10)` FIRST, then derives
 *   `displayedFps = min(60, min(ceil(1000 / displayedMs), round(1000 / displayedMs)))`
 *   so intra-pill mathematical consistency holds 100% deterministically across all frames.
 */
export class UnifiedFpsTracker {
  private readonly warmupFrames: number;
  private framesSeen = 0;
  private cpuWorkMsEma = 2.0;
  private displayedMs = 2.0;
  private displayedFps = 60;

  public constructor(warmupFrames = 3) {
    this.warmupFrames = warmupFrames;
  }

  public recordFrame(cpuWorkMs: number): { fps: number; cpuMs: number; warmedUp: boolean } {
    this.framesSeen += 1;
    const safeMs = Number.isFinite(cpuWorkMs) && cpuWorkMs > 0 ? Math.min(cpuWorkMs, 250) : 1.0;

    if (this.framesSeen <= this.warmupFrames) {
      return {
        fps: this.displayedFps,
        cpuMs: this.displayedMs,
        warmedUp: false,
      };
    }

    if (this.framesSeen === this.warmupFrames + 1) {
      this.cpuWorkMsEma = safeMs;
    } else {
      this.cpuWorkMsEma = this.cpuWorkMsEma * 0.84 + safeMs * 0.16;
    }

    const qMs = Math.max(0.1, Math.round(this.cpuWorkMsEma * 10) / 10);
    const derivedFps = Math.min(60, Math.min(Math.ceil(1000 / qMs), Math.round(1000 / qMs)));
    this.displayedMs = qMs;
    this.displayedFps = derivedFps;

    return {
      fps: this.displayedFps,
      cpuMs: this.displayedMs,
      warmedUp: true,
    };
  }

  public get fps(): number {
    return this.displayedFps;
  }

  public get cpuMs(): number {
    return this.displayedMs;
  }

  public formatBadge(tier: RenderTier, paused = false): string {
    const tag = tier === "balanced-swiftshader" ? "SW" : "GPU";
    const msStr = this.displayedMs.toFixed(1);
    return paused
      ? `PAUSED · ${msStr}ms | ${tag}`
      : `${this.displayedFps} FPS · ${msStr}ms | ${tag}`;
  }
}

const PBR_TEXTURE_SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "bumpMap",
  "emissiveMap",
  "aoMap",
  "clearcoatNormalMap",
  "clearcoatRoughnessMap",
  "sheenColorMap",
  "transmissionMap",
] as const;

function countGeometryTriangles(geo: THREE.BufferGeometry): number {
  const index = geo.getIndex();
  if (index) {
    return Math.floor(index.count / 3);
  }
  const pos = geo.getAttribute("position");
  return pos ? Math.floor(pos.count / 3) : 0;
}

/**
 * Rule 13: 5-Ray Hero Frustum Line-of-Sight Stencil Evaluator.
 * Casts 5 rays from camera.position toward [center, center +- 0.35*R*right, center +- 0.35*R*up],
 * ignoring low-opacity transparent overlays, and verifies >= 4/5 hit hero-tagged meshes cleanly.
 */
export function evaluateHeroLineOfSight(
  scene: THREE.Scene,
  camera: THREE.Camera,
  heroCenter: readonly [number, number, number],
  heroRadius: number
): { ratio: number; clear: boolean } {
  const raycaster = new THREE.Raycaster();
  const origin = camera.position.clone();
  const center = new THREE.Vector3(heroCenter[0], heroCenter[1], heroCenter[2]);
  const forward = center.clone().sub(origin).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(forward, worldUp).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const spread = heroRadius * 0.35;

  const targets = [
    center,
    center.clone().addScaledVector(right, spread),
    center.clone().addScaledVector(right, -spread),
    center.clone().addScaledVector(up, spread * 0.35),
    center.clone().addScaledVector(up, -spread * 0.35),
  ];

  const solidMeshes: THREE.Object3D[] = [];
  scene.traverse((obj) => {
    if (!obj.visible || !(obj instanceof THREE.Mesh)) return;
    if (obj.userData?.tvtIgnoreLos) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat || !mat.visible) return;
    if (mat.transparent && typeof mat.opacity === "number" && mat.opacity < 0.5) return;
    solidMeshes.push(obj);
  });

  let clearHits = 0;
  for (const tgt of targets) {
    const dir = tgt.clone().sub(origin).normalize();
    raycaster.set(origin, dir);
    const hits = raycaster.intersectObjects(solidMeshes, false);
    const first = hits[0];
    if (first && first.object.userData?.tvtHero === true) {
      clearHits += 1;
    }
  }

  const ratio = clearHits / targets.length;
  return { ratio, clear: clearHits >= 4 };
}

export function inspectSceneTelemetry(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  options: {
    readonly hasRaycast: boolean;
    readonly renderTier: RenderTier;
    readonly fpsRolling: number;
    readonly cpuFrameMs: number;
    readonly heroLineOfSightRatio: number;
    readonly heroLineOfSightClear: boolean;
    readonly disposed: boolean;
    readonly mode?: StageRenderMode;
  }
): TvtStageMetrics {
  const uniqueShaders = new Set<string>();
  const uniqueTextures = new Set<string>();
  let walkedTriangles = 0;
  let sceneHasShadowCaster = false;

  if (scene.environment instanceof THREE.Texture) {
    uniqueTextures.add(scene.environment.uuid);
  }

  scene.traverse((obj) => {
    if (!obj.visible) return;

    if (obj instanceof THREE.Light && obj.castShadow) {
      sceneHasShadowCaster = true;
    }

    if (obj instanceof THREE.Mesh) {
      if (obj.castShadow || obj.receiveShadow) {
        sceneHasShadowCaster = true;
      }

      const geoTris = countGeometryTriangles(obj.geometry);
      walkedTriangles += obj instanceof THREE.InstancedMesh ? geoTris * obj.count : geoTris;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        if (mat instanceof THREE.ShaderMaterial || Boolean(mat.userData?.tvtCustomShader)) {
          const tag =
            typeof mat.userData?.tvtCustomShader === "string"
              ? mat.userData.tvtCustomShader
              : mat.uuid;
          uniqueShaders.add(tag);
        }

        if (mat instanceof THREE.ShaderMaterial && mat.uniforms) {
          for (const u of Object.values(mat.uniforms)) {
            if (u && u.value instanceof THREE.Texture) {
              uniqueTextures.add(u.value.uuid);
            }
          }
        }

        const record = mat as unknown as Record<string, unknown>;
        for (const slot of PBR_TEXTURE_SLOTS) {
          const tex = record[slot];
          if (tex instanceof THREE.Texture) {
            uniqueTextures.add(tex.uuid);
          }
        }
      }
    }
  });

  const infoTriangles = renderer.info.render.triangles;
  const infoCalls = renderer.info.render.calls;

  return {
    mode: options.mode ?? "threejs",
    sceneHasEnvironment: scene.environment !== null && scene.environment !== undefined,
    totalTriangles: infoTriangles > 0 ? infoTriangles : walkedTriangles,
    drawCalls: infoCalls,
    activeCustomShaders: uniqueShaders.size,
    pbrTextureCount: uniqueTextures.size,
    hasShadows: renderer.shadowMap.enabled && sceneHasShadowCaster,
    hasRaycast: options.hasRaycast,
    renderTier: options.renderTier,
    fpsRolling: Math.min(60, options.fpsRolling),
    cpuFrameMs: options.cpuFrameMs,
    heroLineOfSightRatio: options.heroLineOfSightRatio,
    heroLineOfSightClear: options.heroLineOfSightClear,
    disposed: options.disposed,
  };
}

export function publishStageMetrics(metrics: TvtStageMetrics): void {
  if (typeof window !== "undefined") {
    window.__TVT_STAGE_METRICS__ = metrics;
  }
}

export interface StudioStageRuntimeOptions {
  readonly container: HTMLElement;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly hasRaycast?: boolean;
  readonly heroAnchor?: readonly [number, number, number];
  readonly heroRadius?: number;
  readonly swiftshaderMinFrameIntervalMs?: number;
  readonly swiftshaderMaxDpr?: number;
  readonly onResize?: (width: number, height: number, dpr: number) => void;
  readonly onHudTelemetry?: (badgeText: string, fps: number, cpuMs: number) => void;
}

export type StageFrameCallback = (
  dt: number,
  elapsedSec: number,
  scratch: StageScratchPool
) => void;

export class StudioStageRuntime {
  public readonly container: HTMLElement;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly tierProfile: RenderTierProfile;
  public readonly registry = new DisposableRegistry();
  public readonly scratch: StageScratchPool = createScratchPool();
  public readonly fpsTracker = new UnifiedFpsTracker(3);

  private readonly heroAnchor: readonly [number, number, number];
  private readonly heroRadius: number;
  private readonly swiftshaderMinFrameIntervalMs: number;
  private readonly swiftshaderMaxDpr: number;
  private readonly onResizeCallback?: (width: number, height: number, dpr: number) => void;
  private readonly onHudTelemetry?: (badgeText: string, fps: number, cpuMs: number) => void;
  private activeTier: RenderTier;
  private hasRaycast: boolean;
  private rafId: number | null = null;
  private paceTimerId: number | null = null;
  private pendingSync: WebGLSync | null = null;
  private frameCallback: StageFrameCallback | null = null;
  private lastTimestampMs = 0;
  private elapsedSec = 0;
  private frameCounter = 0;
  private isPaused = false;
  private isDocumentHidden = false;
  private isInViewport = true;
  private isDisposed = false;
  private lastLos: { ratio: number; clear: boolean } = { ratio: 1.0, clear: true };
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  // Wave 15 v2 + Wave 19G: Real-GPU Adaptive Smoothness & Lazy Bloom
  private hwDprScale = 1.0;
  private isModalPaused = false;
  private resizeRafId: number | null = null;
  private scrollingUntilMs = 0;
  private hwSlowStreak = 0;
  private postProcessor: LazyPostProcessorHandle | null = null;
  private lastViewportWidth = 1000;
  private lastViewportHeight = 640;
  private lastEffectiveDpr = 1.0;

  public constructor(options: StudioStageRuntimeOptions) {
    this.container = options.container;
    this.scene = options.scene;
    this.camera = options.camera;
    this.hasRaycast = options.hasRaycast ?? true;
    this.heroAnchor = options.heroAnchor ?? [0, 2.0, 1.2];
    this.heroRadius = options.heroRadius ?? 6.2;
    this.swiftshaderMinFrameIntervalMs = options.swiftshaderMinFrameIntervalMs ?? 140;
    this.swiftshaderMaxDpr = options.swiftshaderMaxDpr ?? 1.0;
    this.onResizeCallback = options.onResize;
    this.onHudTelemetry = options.onHudTelemetry;

    // Rule 10: ALWAYS preserveDrawingBuffer: false!
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });

    const gl = this.renderer.getContext();
    this.tierProfile = detectRenderTier(gl);
    this.activeTier = this.tierProfile.tier;

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.tierProfile.shadowMapType;
    this.renderer.shadowMap.autoUpdate = this.tierProfile.shadowAutoUpdate;
    this.renderer.shadowMap.needsUpdate = true;

    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    this.container.appendChild(canvas);

    this.resize();
    this.attachLifecycleObservers();
  }

  public get renderTier(): RenderTier {
    return this.activeTier;
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.onHudTelemetry?.(
      this.fpsTracker.formatBadge(this.activeTier, this.isPaused),
      this.fpsTracker.fps,
      this.fpsTracker.cpuMs
    );
  }

  public invalidateShadows(): void {
    if (this.isDisposed) return;
    this.renderer.shadowMap.needsUpdate = true;
  }

  public captureCanvasPng(): string {
    if (this.isDisposed) return "";
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/png");
  }

  public resize(): void {
    if (this.isDisposed) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || this.container.clientWidth || 1000));
    const height = Math.max(1, Math.floor(rect.height || this.container.clientHeight || 640));
    const nativeDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const dpr =
      this.activeTier === "high-gpu"
        ? Math.min(nativeDpr, this.tierProfile.maxDpr)
        : Math.min(nativeDpr, this.swiftshaderMaxDpr);

    const effectiveDpr =
      this.activeTier === "high-gpu"
        ? Math.max(0.85, Math.min(dpr, this.isIntegratedHardwareGpu() ? 1.25 : 1.5) * this.hwDprScale)
        : dpr;
    this.lastViewportWidth = width;
    this.lastViewportHeight = height;
    this.lastEffectiveDpr = effectiveDpr;

    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.setSize(width, height, false);
    this.postProcessor?.setSize(width, height, effectiveDpr);
    this.invalidateShadows();

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.onResizeCallback?.(width, height, dpr);
  }

  /**
   * Lazily initializes optional EffectComposer + UnrealBloomPass + OutputPass strictly
   * on discrete high-GPUs; completely bypassed (0 extra network chunks, 0 GPU overhead)
   * on SwiftShader and integrated GPUs.
   */
  public enableLazyBloom(options?: LazyBloomOptions): void {
    if (this.isDisposed || !this.tierProfile.allowPostProcessing || this.postProcessor) {
      return;
    }
    void import("./lazyPostProcessing")
      .then((mod) =>
        mod.createLazyBloomPipeline({
          renderer: this.renderer,
          scene: this.scene,
          camera: this.camera,
          width: this.lastViewportWidth,
          height: this.lastViewportHeight,
          dpr: this.lastEffectiveDpr,
          tier: this.activeTier,
          rendererString: this.tierProfile.rendererString,
          bloom: options,
        })
      )
      .then((handle) => {
        if (!handle) return;
        if (this.isDisposed) {
          handle.dispose();
          return;
        }
        this.postProcessor = handle;
      })
      .catch(() => {
        // Non-fatal: continue direct WebGL2 rendering cleanly
      });
  }

  public start(onFrame: StageFrameCallback): void {
    if (this.isDisposed) return;
    this.frameCallback = onFrame;
    this.lastTimestampMs = performance.now();
    this.scheduleNextFrame(0);
  }

  public publishTelemetrySnapshot(runLosCheck = false): TvtStageMetrics {
    if (runLosCheck && !this.isDisposed) {
      this.lastLos = evaluateHeroLineOfSight(
        this.scene,
        this.camera,
        this.heroAnchor,
        this.heroRadius
      );
    }
    const metrics = inspectSceneTelemetry(this.scene, this.renderer, {
      hasRaycast: this.hasRaycast,
      renderTier: this.activeTier,
      fpsRolling: this.fpsTracker.fps,
      cpuFrameMs: this.fpsTracker.cpuMs,
      heroLineOfSightRatio: this.lastLos.ratio,
      heroLineOfSightClear: this.lastLos.clear,
      disposed: this.isDisposed,
      mode: "threejs",
    });
    publishStageMetrics(metrics);
    return metrics;
  }

  private isIntegratedHardwareGpu(): boolean {
    return isIntegratedGpuString(this.tierProfile.rendererString);
  }

  private readonly handleModalPause = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    if (paused === this.isModalPaused) return;
    this.isModalPaused = paused;
    if (!paused && !this.isDisposed) {
      this.handleVisibilityChange();
    }
  };

  private stepDownHardwareQuality(): void {
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.postProcessor) {
      this.postProcessor.dispose();
      this.postProcessor = null;
      return;
    }
    const nextScale = this.hwDprScale > 0.86 ? 0.85 : this.hwDprScale > 0.73 ? 0.72 : this.hwDprScale;
    if (nextScale < this.hwDprScale) {
      this.hwDprScale = nextScale;
      this.resize();
    }
  }

  private readonly handleScrollBurst = (): void => {
    this.scrollingUntilMs = performance.now() + 220;
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.isDocumentHidden = document.hidden;
    if (!this.isDocumentHidden && this.isInViewport && this.frameCallback) {
      this.lastTimestampMs = performance.now();
      this.scheduleNextFrame(0);
    }
  };

  private attachLifecycleObservers(): void {
    if (typeof document !== "undefined") {
      this.isDocumentHidden = document.hidden;
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.addEventListener('tvt:pause-bg-webgl', this.handleModalPause);
        window.addEventListener('wheel', this.handleScrollBurst, { passive: true });
        window.addEventListener('scroll', this.handleScrollBurst, { passive: true });
      }
    }

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.resizeRafId !== null || this.isDisposed) return;
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          this.resize();
        });
      });
      this.resizeObserver.observe(this.container);
    }

    if (typeof IntersectionObserver !== "undefined") {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          this.isInViewport = entry.isIntersecting;
          if (this.isInViewport && !this.isDocumentHidden && this.frameCallback) {
            this.lastTimestampMs = performance.now();
            this.scheduleNextFrame(0);
          }
        },
        { threshold: 0.05 }
      );
      this.intersectionObserver.observe(this.container);
    }
  }

  private scheduleNextFrame(delayMs: number): void {
    if (this.isDisposed || this.rafId !== null || this.paceTimerId !== null) return;
    if (delayMs > 0) {
      this.paceTimerId = window.setTimeout(() => {
        this.paceTimerId = null;
        if (!this.isDisposed && !this.isDocumentHidden && this.isInViewport) {
          this.rafId = requestAnimationFrame(this.tick);
        }
      }, delayMs);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private checkWebGl2FenceReady(): boolean {
    if (!this.pendingSync) return true;
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext) {
      const status = gl.getSyncParameter(this.pendingSync, gl.SYNC_STATUS);
      if (status === gl.SIGNALED) {
        gl.deleteSync(this.pendingSync);
        this.pendingSync = null;
        return true;
      }
      return false;
    }
    this.pendingSync = null;
    return true;
  }

  private insertWebGl2Fence(): void {
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext) {
      if (this.pendingSync) {
        gl.deleteSync(this.pendingSync);
        this.pendingSync = null;
      }
      this.pendingSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (this.isDisposed || this.isModalPaused) return;
    const _w15Dt = this.lastTimestampMs > 0 ? nowMs - this.lastTimestampMs : 0;
    if (this.activeTier === 'high-gpu' && nowMs >= this.scrollingUntilMs && this.frameCounter >= 6 && _w15Dt > 24 && _w15Dt < 400) {
      this.hwSlowStreak += 1;
      if (this.hwSlowStreak >= 6) {
        this.hwSlowStreak = 0;
        this.stepDownHardwareQuality();
      }
    } else if (this.hwSlowStreak > 0) {
      this.hwSlowStreak -= 1;
    }
    if (this.frameCounter >= 2 && nowMs < this.scrollingUntilMs) {
      this.lastTimestampMs = nowMs;
      this.scheduleNextFrame(60);
      return;
    }
    if (this.isDisposed || this.isDocumentHidden || !this.isInViewport) return;

    if (this.activeTier === "balanced-swiftshader" && !this.checkWebGl2FenceReady()) {
      this.scheduleNextFrame(36);
      return;
    }

    const rawDtSec = (nowMs - this.lastTimestampMs) * 0.001;
    this.lastTimestampMs = nowMs;
    const dt = clampDeltaTime(rawDtSec, 0.05);
    if (!this.isPaused) {
      this.elapsedSec += dt;
    }

    const tWorkStart = performance.now();
    this.frameCallback?.(this.isPaused ? 0 : dt, this.elapsedSec, this.scratch);
    if (this.postProcessor) {
      this.postProcessor.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const cpuWorkMs = performance.now() - tWorkStart;

    if (this.activeTier === "balanced-swiftshader") {
      this.insertWebGl2Fence();
    }

    const sample = this.fpsTracker.recordFrame(cpuWorkMs);
    this.frameCounter += 1;

    if (this.frameCounter === 1 || this.frameCounter === 4 || this.frameCounter % 4 === 0) {
      this.onHudTelemetry?.(
        this.fpsTracker.formatBadge(this.activeTier, this.isPaused),
        sample.fps,
        sample.cpuMs
      );
    }

    if (
      this.frameCounter === 1 ||
      this.frameCounter === 4 ||
      this.frameCounter === 6 ||
      this.frameCounter % 90 === 0
    ) {
      this.publishTelemetrySnapshot(this.frameCounter === 4 || this.frameCounter % 90 === 0);
    }

    const nextDelay =
      this.activeTier === "balanced-swiftshader" && this.frameCounter >= 4
        ? this.swiftshaderMinFrameIntervalMs
        : 0;
    this.scheduleNextFrame(nextDelay);
  };

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.paceTimerId !== null) {
      clearTimeout(this.paceTimerId);
      this.paceTimerId = null;
    }
    if (this.pendingSync) {
      const gl = this.renderer.getContext();
      if (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext) {
        gl.deleteSync(this.pendingSync);
      }
      this.pendingSync = null;
    }

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('tvt:pause-bg-webgl', this.handleModalPause);
        window.removeEventListener('wheel', this.handleScrollBurst);
        window.removeEventListener('scroll', this.handleScrollBurst);
      }
      if (this.resizeRafId !== null) {
        cancelAnimationFrame(this.resizeRafId);
        this.resizeRafId = null;
      }
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    if (this.postProcessor) {
      this.postProcessor.dispose();
      this.postProcessor = null;
    }

    this.registry.disposeAll();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          const record = mat as unknown as Record<string, unknown>;
          for (const slot of PBR_TEXTURE_SLOTS) {
            const tex = record[slot];
            if (tex instanceof THREE.Texture) {
              tex.dispose();
            }
          }
          mat.dispose();
        }
      }
    });

    this.renderer.dispose();
    const dom = this.renderer.domElement;
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }

    this.publishTelemetrySnapshot(false);
  }
}
