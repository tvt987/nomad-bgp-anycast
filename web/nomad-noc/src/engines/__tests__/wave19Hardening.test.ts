/// <reference types="vite/client" />
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import viteConfigRaw from "../../../vite.config.ts?raw";
import appSrcRaw from "../../App.tsx?raw";
import stageSrcRaw from "../../components/BgpWarTable3D.tsx?raw";
import tab02SrcRaw from "../../components/Tab02BestPathInspector.tsx?raw";
import tab04SrcRaw from "../../components/Tab04ConfigExport.tsx?raw";
import workbenchSrcRaw from "../../components/WorkbenchDeep.tsx?raw";
import runtimeSrcRaw from "../../graphics/studioStageRuntime.ts?raw";
import livingActorsSrcRaw from "../../graphics/livingNocActors.ts?raw";
import directorSrcRaw from "../nocActivityDirector.ts?raw";
import tourSrcRaw from "../bgpGuidedTour.ts?raw";
import translationsSrcRaw from "../../i18n/translations.ts?raw";
import cssSrcRaw from "../../index.css?raw";
import { GLOBAL_POPS } from "../../engine/topology";
import { createLivingNocActors } from "../../graphics/livingNocActors";
import { DisposableRegistry } from "../../graphics/proceduralPbrFoundry";
import { latLonToWarTable } from "../../graphics/warTableReliefTexture";
import {
  filterEagerModulePreloadDeps,
  LAZY_PRELOAD_EXCLUDE_PATTERNS,
  resolveManualChunk,
} from "../../engine/bundlePreloadPolicy";
import {
  createLazyBloomPipeline,
  shouldEnableLazyBloom,
} from "../../graphics/lazyPostProcessing";
import {
  detectRenderTier,
  isIntegratedGpuString,
} from "../../graphics/studioStageRuntime";
import { TRANSLATIONS } from "../../i18n/translations";
import {
  BgpAudioFoleyEngine,
  type MinimalAudioContext,
  type MinimalAudioParam,
  type MinimalBiquadFilterNode,
  type MinimalGainNode,
  type MinimalOscillatorNode,
} from "../bgpAudioFoley";
import {
  advanceGuidedTour,
  c2Smoothstep,
  cancelGuidedTour,
  cartesianToSphericalOffset,
  createInitialGuidedTourState,
  evaluateGuidedTourPose,
  GUIDED_TOUR_STOPS,
  jumpToGuidedTourStop,
  shortestAngleDelta,
  sphericalOffsetToCartesian,
  startGuidedTour,
  type GuidedTourPoseOut,
} from "../bgpGuidedTour";

function createMockWebGlContext(renderer: string, vendor = "MockVendor"): WebGLRenderingContext {
  const debugExt = {
    UNMASKED_RENDERER_WEBGL: 0x9246,
    UNMASKED_VENDOR_WEBGL: 0x9245,
  };
  return {
    RENDERER: 0x1f01,
    VENDOR: 0x1f00,
    getExtension(name: string) {
      return name === "WEBGL_debug_renderer_info" ? debugExt : null;
    },
    getParameter(param: number) {
      if (param === debugExt.UNMASKED_RENDERER_WEBGL || param === 0x1f01) return renderer;
      if (param === debugExt.UNMASKED_VENDOR_WEBGL || param === 0x1f00) return vendor;
      return "";
    },
  } as unknown as WebGLRenderingContext;
}

interface FakeAudioContextStats {
  suspendCalls: number;
  resumeCalls: number;
  closeCalls: number;
  oscCount: number;
  stoppedOscs: number;
}

function createFakeAudioContextFactory() {
  let createdCount = 0;
  let lastCtx: FakeAudioContextStats | null = null;

  const makeParam = (initial = 0): MinimalAudioParam => ({
    value: initial,
    setValueAtTime(v: number) {
      this.value = v;
    },
    linearRampToValueAtTime(v: number) {
      this.value = v;
    },
    exponentialRampToValueAtTime(v: number) {
      this.value = v;
    },
  });

  class FakeAudioContext implements MinimalAudioContext, FakeAudioContextStats {
    public currentTime = 1.0;
    public state: AudioContextState = "running";
    public readonly destination = {};
    public suspendCalls = 0;
    public resumeCalls = 0;
    public closeCalls = 0;
    public oscCount = 0;
    public stoppedOscs = 0;

    public constructor() {
      createdCount += 1;
      lastCtx = this;
    }

    public createGain(): MinimalGainNode {
      return {
        gain: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    }

    public createOscillator(): MinimalOscillatorNode {
      this.oscCount += 1;
      return {
        type: "sine",
        frequency: makeParam(440),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: () => {
          this.stoppedOscs += 1;
        },
      };
    }

    public createBiquadFilter(): MinimalBiquadFilterNode {
      return {
        type: "lowpass",
        frequency: makeParam(200),
        Q: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    }

    public async resume(): Promise<void> {
      this.resumeCalls += 1;
      this.state = "running";
    }

    public async suspend(): Promise<void> {
      this.suspendCalls += 1;
      this.state = "suspended";
    }

    public async close(): Promise<void> {
      this.closeCalls += 1;
      this.state = "closed";
    }
  }

  return {
    Ctor: FakeAudioContext,
    getCreatedCount: () => createdCount,
    getLastCtx: () => lastCtx,
  };
}

describe("Wave 19G: Lean T=0 Bundle & Preload Hygiene", () => {
  it("excludes lazy ProjectDocsDrawer, workbench-deep, and postprocessing chunks from modulePreload", () => {
    expect(LAZY_PRELOAD_EXCLUDE_PATTERNS).toContain("ProjectDocsDrawer");
    expect(LAZY_PRELOAD_EXCLUDE_PATTERNS).toContain("workbench-deep");
    expect(LAZY_PRELOAD_EXCLUDE_PATTERNS).toContain("postprocessing");

    const sampleDeps = [
      "assets/react-vendor-abc123.js",
      "assets/three-core-def456.js",
      "assets/workbench-deep-ghi789.js",
      "assets/ProjectDocsDrawer-jkl012.js",
      "assets/three-postprocessing-mno345.js",
      "assets/index-css-pqr678.css",
    ];
    const filtered = filterEagerModulePreloadDeps(sampleDeps);
    expect(filtered).toEqual([
      "assets/react-vendor-abc123.js",
      "assets/three-core-def456.js",
      "assets/index-css-pqr678.css",
    ]);
  });

  it("keeps vite/preload-helper & T=0 shared BGP modules in react-vendor and isolates lazy chunks", () => {
    expect(resolveManualChunk("\0vite/preload-helper.js")).toBe("react-vendor");
    expect(resolveManualChunk("C:\\repo\\src\\engine\\rpkiHijack.ts")).toBe("react-vendor");
    expect(resolveManualChunk("C:\\repo\\src\\engine\\topology.ts")).toBe("react-vendor");
    expect(resolveManualChunk("C:\\repo\\src\\engine\\anycastFailover.ts")).toBe("react-vendor");

    expect(
      resolveManualChunk("node_modules/three/examples/jsm/postprocessing/UnrealBloomPass.js")
    ).toBe("three-postprocessing");
    expect(resolveManualChunk("/src/graphics/lazyPostProcessing.ts")).toBe("three-postprocessing");
    expect(resolveManualChunk("/src/components/ProjectDocsDrawer.tsx")).toBe("ProjectDocsDrawer");
    expect(resolveManualChunk("/src/components/WorkbenchDeep.tsx")).toBe("workbench-deep");
    expect(resolveManualChunk("node_modules/three/build/three.module.js")).toBe("three-core");
  });

  it("enforces modulePreload.resolveDependencies, zero PointLights, zero backdrop-filter, and zero static postprocessing imports", () => {
    expect(viteConfigRaw).toContain("modulePreload");
    expect(viteConfigRaw).toContain("resolveDependencies");

    expect(stageSrcRaw).not.toMatch(/^\s*import\s+[^;]*(?:EffectComposer|UnrealBloomPass|OutputPass)/m);
    expect(runtimeSrcRaw).not.toMatch(/^\s*import\s+[^;]*(?:EffectComposer|UnrealBloomPass|OutputPass)/m);
    expect(stageSrcRaw).not.toMatch(/new\s+(?:THREE\.)?PointLight\s*\(/);
    expect(runtimeSrcRaw).not.toMatch(/new\s+(?:THREE\.)?PointLight\s*\(/);
    expect(cssSrcRaw).not.toMatch(/backdrop-filter\s*:(?!\s*none)/i);
  });
});

describe("Wave 19G: Shadow Map Downscaling, Lazy Bloom Bypass & React Concurrency", () => {
  it("clamps SwiftShader shadows to 512 BasicShadowMap, integrated GPU <= 1024, discrete GPU <= 1024", () => {
    const swNull = detectRenderTier(null);
    expect(swNull.tier).toBe("balanced-swiftshader");
    expect(swNull.shadowMapSize).toBe(512);
    expect(swNull.shadowMapType).toBe(THREE.BasicShadowMap);
    expect(swNull.allowPostProcessing).toBe(false);

    const swGl = detectRenderTier(createMockWebGlContext("ANGLE (Google, Vulkan 1.3 SwiftShader)"));
    expect(swGl.tier).toBe("balanced-swiftshader");
    expect(swGl.shadowMapSize).toBe(512);
    expect(swGl.shadowMapType).toBe(THREE.BasicShadowMap);
    expect(swGl.allowPostProcessing).toBe(false);

    const igpu = detectRenderTier(createMockWebGlContext("ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)"));
    expect(isIntegratedGpuString(igpu.rendererString)).toBe(true);
    expect(igpu.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(igpu.allowPostProcessing).toBe(false);

    const dgpu = detectRenderTier(createMockWebGlContext("ANGLE (NVIDIA, NVIDIA GeForce RTX 4070)"));
    expect(dgpu.tier).toBe("high-gpu");
    expect(dgpu.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(dgpu.shadowMapSize).toBe(1024);
    expect(dgpu.allowPostProcessing).toBe(true);
  });

  it("bypasses lazy EffectComposer/UnrealBloomPass cleanly on SwiftShader and integrated GPUs", async () => {
    expect(shouldEnableLazyBloom("balanced-swiftshader", "SwiftShader")).toBe(false);
    expect(shouldEnableLazyBloom("high-gpu", "Intel(R) UHD Graphics 630")).toBe(false);
    expect(shouldEnableLazyBloom("high-gpu", "AMD Radeon(TM) Vega 8 Graphics")).toBe(false);
    expect(shouldEnableLazyBloom("high-gpu", "NVIDIA GeForce RTX 4080")).toBe(true);

    const bypassed = await createLazyBloomPipeline({
      renderer: {} as THREE.WebGLRenderer,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      width: 960,
      height: 640,
      dpr: 1,
      tier: "balanced-swiftshader",
      rendererString: "Google SwiftShader",
    });
    expect(bypassed).toBeNull();
  });

  it("wraps non-urgent React BGP/RPKI/failover/slider/preset paths in useDeferredValue + startTransition", () => {
    const sources: readonly (readonly [string, string])[] = [
      ["src/App.tsx", appSrcRaw],
      ["src/components/WorkbenchDeep.tsx", workbenchSrcRaw],
      ["src/components/Tab02BestPathInspector.tsx", tab02SrcRaw],
      ["src/components/Tab04ConfigExport.tsx", tab04SrcRaw],
    ];
    for (const [label, content] of sources) {
      expect(content, `${label} should use useDeferredValue`).toContain("useDeferredValue");
      expect(content, `${label} should use startTransition`).toContain("startTransition");
    }
  });
});

describe("Wave 19G: 4-Stop Guided Cinematic Camera Tour (C2 Smoothstep Spherical Glides)", () => {
  it("defines 4 bespoke viewpoints with complete EN/VI labels and valid non-NaN vectors", () => {
    expect(GUIDED_TOUR_STOPS).toHaveLength(4);
    for (const stop of GUIDED_TOUR_STOPS) {
      expect(TRANSLATIONS.en[stop.labelKey].length).toBeGreaterThan(8);
      expect(TRANSLATIONS.vi[stop.labelKey].length).toBeGreaterThan(8);
      for (const n of [...stop.pos, ...stop.look]) {
        expect(Number.isFinite(n)).toBe(true);
      }
      expect(stop.glideDurationSec).toBeGreaterThan(0.5);
      expect(stop.dwellDurationSec).toBeGreaterThan(2.0);
    }
  });

  it("satisfies C2 smoothstep boundary, monotonicity, and zero 1st/2nd endpoint derivatives", () => {
    expect(c2Smoothstep(-0.5)).toBe(0);
    expect(c2Smoothstep(0)).toBe(0);
    expect(c2Smoothstep(0.5)).toBeCloseTo(0.5, 6);
    expect(c2Smoothstep(1)).toBe(1);
    expect(c2Smoothstep(1.5)).toBe(1);

    let prev = -1;
    for (let i = 0; i <= 50; i++) {
      const val = c2Smoothstep(i / 50);
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }

    const h = 1e-4;
    const d1Start = (c2Smoothstep(h) - c2Smoothstep(0)) / h;
    const d1End = (c2Smoothstep(1) - c2Smoothstep(1 - h)) / h;
    const d2Start = (c2Smoothstep(2 * h) - 2 * c2Smoothstep(h) + c2Smoothstep(0)) / (h * h);
    const d2End = (c2Smoothstep(1) - 2 * c2Smoothstep(1 - h) + c2Smoothstep(1 - 2 * h)) / (h * h);
    expect(Math.abs(d1Start)).toBeLessThan(1e-5);
    expect(Math.abs(d1End)).toBeLessThan(1e-5);
    expect(Math.abs(d2Start)).toBeLessThan(0.01);
    expect(Math.abs(d2End)).toBeLessThan(0.01);
  });

  it("round-trips spherical coordinates cleanly and uses shortest azimuth delta across PI wrap", () => {
    const look: readonly [number, number, number] = [1.2, 2.4, -0.5];
    const pos: readonly [number, number, number] = [-4.5, 6.2, 8.9];
    const sph = cartesianToSphericalOffset(pos, look);
    const rebuilt = sphericalOffsetToCartesian(look, sph);
    expect(rebuilt[0]).toBeCloseTo(pos[0], 5);
    expect(rebuilt[1]).toBeCloseTo(pos[1], 5);
    expect(rebuilt[2]).toBeCloseTo(pos[2], 5);

    const wrapDelta = shortestAngleDelta(Math.PI * 0.95, -Math.PI * 0.95);
    expect(Math.abs(wrapDelta)).toBeLessThan(0.35);
    expect(wrapDelta).toBeGreaterThan(0);
  });

  it("cycles cleanly across all 4 viewpoints, clamps dt, supports jump, and cancels immediately", () => {
    const init = createInitialGuidedTourState();
    expect(init.active).toBe(false);

    let state = startGuidedTour([0, 9.5, 17.6], [0, 1.9, 1.4], 0);
    expect(state.active).toBe(true);
    expect(state.stopIndex).toBe(0);

    const out: GuidedTourPoseOut = {
      posX: 0,
      posY: 0,
      posZ: 0,
      lookX: 0,
      lookY: 0,
      lookZ: 0,
      glideProgress: 0,
    };

    evaluateGuidedTourPose(state, out);
    expect(out.posX).toBeCloseTo(0, 4);
    expect(out.posY).toBeCloseTo(9.5, 4);
    expect(out.posZ).toBeCloseTo(17.6, 4);

    const clampedStep = advanceGuidedTour(state, 3.0);
    expect(clampedStep.state.segmentElapsedSec).toBeCloseTo(0.05, 6);

    const visited: number[] = [state.stopIndex];
    for (let i = 0; i < 650; i++) {
      const res = advanceGuidedTour(state, 0.05);
      state = res.state;
      if (res.stopChanged) {
        visited.push(res.activeStop.index);
      }
      evaluateGuidedTourPose(state, out);
      expect(Number.isFinite(out.posX)).toBe(true);
      expect(Number.isFinite(out.posY)).toBe(true);
      expect(Number.isFinite(out.posZ)).toBe(true);
    }
    expect(visited.slice(0, 5)).toEqual([0, 1, 2, 3, 0]);

    const jumped = jumpToGuidedTourStop(
      state,
      [out.posX, out.posY, out.posZ],
      [out.lookX, out.lookY, out.lookZ],
      2
    );
    expect(jumped.stopIndex).toBe(2);
    expect(jumped.segmentElapsedSec).toBe(0);

    const cancelled = cancelGuidedTour(jumped);
    expect(cancelled.active).toBe(false);
    const frozen = advanceGuidedTour(cancelled, 0.05);
    expect(frozen.state).toBe(cancelled);
    expect(frozen.stopChanged).toBe(false);
  });
});

describe("Wave 19G: Opt-In Procedural Web Audio Global BGP NOC Foley", () => {
  it("starts muted with ZERO AudioContext allocation until explicitly toggled ON", () => {
    const mock = createFakeAudioContextFactory();
    const audio = new BgpAudioFoleyEngine({ audioContextCtor: mock.Ctor });

    expect(audio.isEnabled).toBe(false);
    expect(audio.isSupported).toBe(true);
    expect(audio.isContextCreated).toBe(false);
    expect(mock.getCreatedCount()).toBe(0);

    audio.playBgpUpdatePing("cyan");
    audio.playRpkiValidationSweep();
    audio.playHijackAlertChime();
    audio.playFailoverConvergenceChime();
    audio.playPhaseTransition("hijack_cut");
    expect(mock.getCreatedCount()).toBe(0);

    expect(audio.toggle()).toBe(true);
    expect(audio.isEnabled).toBe(true);
    expect(audio.isContextCreated).toBe(true);
    expect(mock.getCreatedCount()).toBe(1);

    const beforeOscs = mock.getLastCtx()!.oscCount;
    audio.playPhaseTransition("hijack_cut");
    audio.playPhaseTransition("bgp_reroute");
    audio.playPhaseTransition("rpki_valid");
    audio.playRpkiLaserFenceLock();
    audio.playLeoSatelliteReroute();
    audio.playTourStopCue(1);
    expect(mock.getLastCtx()!.oscCount).toBeGreaterThan(beforeOscs + 10);

    audio.dispose();
  });

  it("auto-silences immediately on docs drawer open, hidden tab, modal pause, and closes cleanly on dispose", () => {
    const mock = createFakeAudioContextFactory();
    const audio = new BgpAudioFoleyEngine({ audioContextCtor: mock.Ctor });
    audio.setEnabled(true);
    const fakeCtx = mock.getLastCtx()!;
    expect(audio.isSilenced).toBe(false);

    audio.setSilenceReason("docs", true);
    expect(audio.isSilenced).toBe(true);
    expect(fakeCtx.suspendCalls).toBe(1);

    const oscSnapshot = fakeCtx.oscCount;
    audio.playHijackAlertChime();
    expect(fakeCtx.oscCount).toBe(oscSnapshot);

    audio.setSilenceReason("modal", true);
    audio.setSilenceReason("docs", false);
    expect(audio.isSilenced).toBe(true);

    audio.setSilenceReason("modal", false);
    expect(audio.isSilenced).toBe(false);
    expect(fakeCtx.resumeCalls).toBeGreaterThanOrEqual(1);

    audio.dispose();
    expect(audio.getSnapshot().disposed).toBe(true);
    expect(fakeCtx.closeCalls).toBe(1);
    expect(fakeCtx.stoppedOscs).toBeGreaterThanOrEqual(3);
    expect(audio.setEnabled(true)).toBe(false);
  });

  it("falls back safely to a no-op when AudioContext is unavailable", () => {
    const audio = new BgpAudioFoleyEngine({ audioContextCtor: null });
    expect(audio.isSupported).toBe(false);
    expect(audio.setEnabled(true)).toBe(false);
    expect(audio.isEnabled).toBe(false);
    expect(() => {
      audio.playBgpUpdatePing("amber");
      audio.playRpkiValidationSweep();
      audio.playHijackAlertChime();
      audio.playFailoverConvergenceChime();
      audio.playRpkiLaserFenceLock();
      audio.playLeoSatelliteReroute();
      audio.playTourStopCue(2);
      audio.setSilenceReason("hidden", true);
      audio.dispose();
    }).not.toThrow();
  });
});

describe("Wave 21D: Context-Authentic Non-Human Backbone Actors & Zero Human Remnants", () => {
  it("contains ZERO human figure builders, anatomy meshes, or human NOC officer references across stage/director/tour/i18n", () => {
    const forbiddenHumanCodeRe =
      /HumanActorRig|HumanBuildSpec|buildNocHumanActor|CommanderGestureMode|commanderGestureMode|chief_architect|Chief Network Architect|Chỉ Huy Mạng|Chuyên Viên|cranium|sclera|leftBrow|rightBrow|torsoPivot|headsetLedMat/i;

    expect(livingActorsSrcRaw).not.toMatch(forbiddenHumanCodeRe);
    expect(directorSrcRaw).not.toMatch(forbiddenHumanCodeRe);
    expect(tourSrcRaw).not.toMatch(forbiddenHumanCodeRe);
    expect(translationsSrcRaw).not.toMatch(forbiddenHumanCodeRe);
    expect(livingActorsSrcRaw).not.toMatch(/new\s+(?:THREE\.)?PointLight\s*\(/);
  });

  it("frames RPKI Laser-Fence Optical Turret, Route Console & Interceptor Drone on Tour Stop 01", () => {
    const stop0 = GUIDED_TOUR_STOPS[0];
    expect(stop0.id).toBe("rpki_turret_console");
    expect(stop0.phase).toBe("bgp_reroute");
    expect(TRANSLATIONS.en[stop0.labelKey]).toContain("RPKI Turret");
    expect(TRANSLATIONS.en[stop0.labelKey]).toContain("Interceptor Drone");
    expect(TRANSLATIONS.vi[stop0.labelKey]).toContain("Tháp Laser RPKI");
  });

  it("instantiates Twin RPKI Turrets, Route Console, Laser Fence, 3 LEO Satellites & 3 Interceptor Drones and updates across all 4 phases cleanly", () => {
    const registry = new DisposableRegistry();
    const popWorldPositions = new Map<string, THREE.Vector3>();
    for (const pop of GLOBAL_POPS) {
      const surf = latLonToWarTable(pop.latitude, pop.longitude, 0.03);
      popWorldPositions.set(pop.code, new THREE.Vector3(surf.x, surf.y, surf.z));
    }

    const rig = createLivingNocActors({ registry, popWorldPositions });

    expect(rig.floorGroup.getObjectByName("rpki-turret-nw")).toBeDefined();
    expect(rig.floorGroup.getObjectByName("rpki-turret-ne")).toBeDefined();
    expect(rig.floorGroup.getObjectByName("rpki-route-console")).toBeDefined();
    expect(rig.floorGroup.getObjectByName("leo-satellite-0")).toBeDefined();
    expect(rig.floorGroup.getObjectByName("leo-satellite-1")).toBeDefined();
    expect(rig.floorGroup.getObjectByName("leo-satellite-2")).toBeDefined();
    expect(rig.floorGroup.getObjectByName("leo-isl-west")).toBeDefined();
    expect(rig.floorGroup.getObjectByName("leo-isl-east")).toBeDefined();

    expect(rig.deckOverlayGroup.getObjectByName("rpki-laser-fence")).toBeDefined();
    expect(rig.deckOverlayGroup.getObjectByName("interceptor-drone-0")).toBeDefined();
    expect(rig.deckOverlayGroup.getObjectByName("interceptor-drone-1")).toBeDefined();
    expect(rig.deckOverlayGroup.getObjectByName("interceptor-drone-2")).toBeDefined();

    const phases = ["anycast_flow", "hijack_cut", "bgp_reroute", "rpki_valid"] as const;
    let t = 0;
    for (const phase of phases) {
      for (let step = 0; step < 12; step++) {
        t += 0.05;
        rig.update(
          0.05,
          t,
          phase,
          step * 0.25,
          step % 2 === 0 ? "nocturne" : "daylight",
          phase === "bgp_reroute" ? ["FRA"] : [],
          phase === "hijack_cut" ? 0.45 : 0
        );
      }
    }

    const drone0 = rig.deckOverlayGroup.getObjectByName("interceptor-drone-0")!;
    const sat1 = rig.floorGroup.getObjectByName("leo-satellite-1")!;
    expect(Number.isFinite(drone0.position.x)).toBe(true);
    expect(Number.isFinite(drone0.position.y)).toBe(true);
    expect(Number.isFinite(drone0.position.z)).toBe(true);
    expect(Number.isFinite(sat1.position.y)).toBe(true);
    expect(sat1.position.y).toBeGreaterThan(4.5);

    rig.dispose();
    registry.disposeAll();
  });
});
