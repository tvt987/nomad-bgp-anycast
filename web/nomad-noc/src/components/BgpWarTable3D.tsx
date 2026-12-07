import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from "react";
import * as THREE from "three";
import { BACKBONE_LINKS, DEFAULT_ROGUE_AS, GLOBAL_POPS } from "../engine/topology";
import type { HijackSimulationResult, PopFailoverState } from "../engine/types";
import type { NocActivityPhaseId } from "../engines/nocActivityDirector";
import {
  advanceGuidedTour,
  cancelGuidedTour,
  createInitialGuidedTourState,
  evaluateGuidedTourPose,
  jumpToGuidedTourStop,
  startGuidedTour,
  type GuidedTourPoseOut,
  type GuidedTourState,
} from "../engines/bgpGuidedTour";
import { createLivingNocActors } from "../graphics/livingNocActors";
import {
  createArchitecturalConcretePbr,
  createBrushedMetalPbr,
  createCopperPcbPbr,
  createForgedCarbonPbr,
  createOpticalBreadboardPbr,
} from "../graphics/proceduralPbrFoundry";
import { ClinicalDaylightPMREM, ObsidianLabPMREM } from "../graphics/proceduralPmrem";
import {
  projectSingleCalloutPin,
  type CalloutAnchor,
  type ProjectedCalloutPin,
} from "../graphics/spatialToolsOverlay";
import { dampValue, dampVector3, StudioStageRuntime } from "../graphics/studioStageRuntime";
import {
  bakeWarTableReliefDataTexture,
  createCurvedWarTableChassisGeometry,
  createCurvedWarTableGeometry,
  latLonToWarTable,
  latToTableV,
  lonToTableU,
  uvToCurvedWarTable,
  WAR_TABLE_CONFIG,
} from "../graphics/warTableReliefTexture";
import {
  createNocAmbientDomeMaterial,
  createPacketStreamBusMaterial,
  createSectionCutawayMaterial,
  createVolumetricFieldMaterial,
  createWarTableReliefMaterial,
} from "../graphics/warTableShaders";

export type CameraPreset = "WAR_TABLE" | "HIJACK_MACRO" | "PACIFIC_EU_RIM" | "TOP_DOWN";
export type StageLightingMode = "nocturne" | "daylight";

export interface BgpWarTable3DHandle {
  zoomBy: (deltaScale: number) => void;
  resetCamera: () => void;
  capturePng: () => string;
}

export interface BgpWarTable3DProps {
  hijackActive: boolean;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
  drainedPops: readonly string[];
  prepends: Readonly<Record<string, number>>;
  cameraPreset: CameraPreset;
  lightingMode: StageLightingMode;
  cutawayActive: boolean;
  selectedPopCode: string | null;
  hijackResult: HijackSimulationResult;
  popStates: readonly PopFailoverState[];
  motionPaused: boolean;
  cameraResetToken: number;
  rpkiSweepToken: number;
  activityPhase?: NocActivityPhaseId;
  tourActive?: boolean;
  tourStopIndex?: number;
  fpsPillRef?: RefObject<HTMLSpanElement | null>;
  convergencePillRef?: RefObject<HTMLSpanElement | null>;
  onClickPopTower: (popCode: string) => void;
  onClickRogueVortex: () => void;
  onTourStopChange?: (stopIndex: number) => void;
  onCancelTour?: () => void;
}

interface CameraTargetSpec {
  readonly pos: readonly [number, number, number];
  readonly look: readonly [number, number, number];
}

// Wide panoramic framing showing ALL 110 deg (SJC/IAD left -> LON/AMS/FRA/AS64512 center -> SIN/SGN/TYO right)
// plus Twin RPKI Laser-Fence Turrets, Route Console, Interceptor Drones & Orbiting LEO Relay Satellites
const CAMERA_PRESETS: Readonly<Record<CameraPreset, CameraTargetSpec>> = {
  WAR_TABLE: { pos: [0.0, 9.5, 17.6], look: [0.0, 2.15, 1.3] },
  HIJACK_MACRO: { pos: [2.4, 5.2, 6.2], look: [1.4, 2.3, -0.5] },
  PACIFIC_EU_RIM: { pos: [12.4, 6.6, 11.4], look: [1.4, 2.0, 1.4] },
  TOP_DOWN: { pos: [0.0, 18.4, 5.8], look: [0.0, 1.85, 1.5] },
};

function mergeGeometriesSimple(geos: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const idx = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    const uAttr = g.attributes.uv;
    pos.set(pAttr.array as Float32Array, vOff * 3);
    if (nAttr) norm.set(nAttr.array as Float32Array, vOff * 3);
    if (uAttr) uv.set(uAttr.array as Float32Array, vOff * 2);

    if (g.index) {
      const srcIdx = g.index.array;
      for (let i = 0; i < srcIdx.length; i++) {
        idx[iOff + i] = srcIdx[i] + vOff;
      }
      iOff += srcIdx.length;
    } else {
      for (let i = 0; i < pAttr.count; i++) {
        idx[iOff + i] = vOff + i;
      }
      iOff += pAttr.count;
    }
    vOff += pAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

function buildCurvedOpticalArc(
  start: THREE.Vector3,
  end: THREE.Vector3,
  apexLift: number
): THREE.QuadraticBezierCurve3 {
  const mid = start.clone().lerp(end, 0.5);
  const span = start.distanceTo(end);
  mid.y += Math.min(2.65, 0.58 + span * 0.145) + apexLift;
  return new THREE.QuadraticBezierCurve3(start, mid, end);
}

interface TowerRig {
  readonly code: string;
  readonly root: THREE.Group;
  readonly basePos: THREE.Vector3;
  readonly coreMesh: THREE.Mesh;
  readonly coreMat: THREE.MeshStandardMaterial;
  readonly crownMat: THREE.MeshStandardMaterial;
  readonly shieldMesh: THREE.Mesh;
}

interface LiveSceneState {
  hijackActive: boolean;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
  drainedPops: readonly string[];
  prepends: Readonly<Record<string, number>>;
  cameraPreset: CameraPreset;
  lightingMode: StageLightingMode;
  cutawayActive: boolean;
  selectedPopCode: string | null;
  hijackResult: HijackSimulationResult;
  popStates: readonly PopFailoverState[];
  motionPaused: boolean;
  activityPhase: NocActivityPhaseId;
  tourActive: boolean;
  tourStopIndex: number;
}

export const BgpWarTable3D = forwardRef<BgpWarTable3DHandle, BgpWarTable3DProps>(
  function BgpWarTable3D(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const runtimeRef = useRef<StudioStageRuntime | null>(null);
    const zoomScaleRef = useRef<number>(1.0);
    const orbitYawRef = useRef<number>(0.0);
    const orbitPitchRef = useRef<number>(0.0);
    const tourStateRef = useRef<GuidedTourState>(createInitialGuidedTourState());
    const tourLastNowMsRef = useRef<number>(0);
    const camPosCurRef = useRef<THREE.Vector3>(new THREE.Vector3(...CAMERA_PRESETS.WAR_TABLE.pos));
    const camLookCurRef = useRef<THREE.Vector3>(new THREE.Vector3(...CAMERA_PRESETS.WAR_TABLE.look));
    const sweepClockRef = useRef<{ active: boolean; elapsed: number }>({
      active: false,
      elapsed: 0,
    });
    const hoveredIdRef = useRef<string | null>(null);
    const anchorsRef = useRef<Map<string, CalloutAnchor>>(new Map());
    const syncSceneFnRef = useRef<(() => void) | null>(null);
    const updateCalloutDomRef = useRef<(() => void) | null>(null);
    const calloutLayerRef = useRef<HTMLDivElement | null>(null);
    const calloutLineRef = useRef<SVGLineElement | null>(null);
    const calloutDotRef = useRef<SVGCircleElement | null>(null);
    const calloutCardRef = useRef<HTMLDivElement | null>(null);

    const [calloutPin, setCalloutPin] = useState<ProjectedCalloutPin | null>(null);

    const stateRef = useRef<LiveSceneState>({
      hijackActive: props.hijackActive,
      enforceRpkiRov: props.enforceRpkiRov,
      enforceAspa: props.enforceAspa,
      drainedPops: props.drainedPops,
      prepends: props.prepends,
      cameraPreset: props.cameraPreset,
      lightingMode: props.lightingMode,
      cutawayActive: props.cutawayActive,
      selectedPopCode: props.selectedPopCode,
      hijackResult: props.hijackResult,
      popStates: props.popStates,
      motionPaused: props.motionPaused,
      activityPhase: props.activityPhase ?? "anycast_flow",
      tourActive: Boolean(props.tourActive),
      tourStopIndex: props.tourStopIndex ?? 0,
    });

    stateRef.current = {
      hijackActive: props.hijackActive,
      enforceRpkiRov: props.enforceRpkiRov,
      enforceAspa: props.enforceAspa,
      drainedPops: props.drainedPops,
      prepends: props.prepends,
      cameraPreset: props.cameraPreset,
      lightingMode: props.lightingMode,
      cutawayActive: props.cutawayActive,
      selectedPopCode: props.selectedPopCode,
      hijackResult: props.hijackResult,
      popStates: props.popStates,
      motionPaused: props.motionPaused,
      activityPhase: props.activityPhase ?? "anycast_flow",
      tourActive: Boolean(props.tourActive),
      tourStopIndex: props.tourStopIndex ?? 0,
    };

    const callbacksRef = useRef({
      onClickPopTower: props.onClickPopTower,
      onClickRogueVortex: props.onClickRogueVortex,
      onTourStopChange: props.onTourStopChange,
      onCancelTour: props.onCancelTour,
    });
    callbacksRef.current = {
      onClickPopTower: props.onClickPopTower,
      onClickRogueVortex: props.onClickRogueVortex,
      onTourStopChange: props.onTourStopChange,
      onCancelTour: props.onCancelTour,
    };

    useImperativeHandle(
      ref,
      () => ({
        zoomBy(deltaScale: number) {
          if (tourStateRef.current.active) {
            tourStateRef.current = cancelGuidedTour(tourStateRef.current);
            callbacksRef.current.onCancelTour?.();
          }
          zoomScaleRef.current = Math.min(1.55, Math.max(0.58, zoomScaleRef.current + deltaScale));
          updateCalloutDomRef.current?.();
        },
        resetCamera() {
          if (tourStateRef.current.active) {
            tourStateRef.current = cancelGuidedTour(tourStateRef.current);
            callbacksRef.current.onCancelTour?.();
          }
          zoomScaleRef.current = 1.0;
          orbitYawRef.current = 0.0;
          orbitPitchRef.current = 0.0;
          updateCalloutDomRef.current?.();
        },
        capturePng() {
          return runtimeRef.current?.captureCanvasPng() ?? "";
        },
      }),
      []
    );

    useEffect(() => {
      if (props.rpkiSweepToken > 0) {
        sweepClockRef.current = { active: true, elapsed: 0 };
      }
    }, [props.rpkiSweepToken]);

    useEffect(() => {
      zoomScaleRef.current = 1.0;
      orbitYawRef.current = 0.0;
      orbitPitchRef.current = 0.0;
    }, [props.cameraPreset, props.cameraResetToken]);

    useEffect(() => {
      const targetStop = props.tourStopIndex ?? 0;
      if (props.tourActive) {
        const curPos: readonly [number, number, number] = [
          camPosCurRef.current.x,
          camPosCurRef.current.y,
          camPosCurRef.current.z,
        ];
        const curLook: readonly [number, number, number] = [
          camLookCurRef.current.x,
          camLookCurRef.current.y,
          camLookCurRef.current.z,
        ];
        if (!tourStateRef.current.active) {
          tourStateRef.current = startGuidedTour(curPos, curLook, targetStop);
          tourLastNowMsRef.current = performance.now();
        } else if (tourStateRef.current.stopIndex !== targetStop) {
          tourStateRef.current = jumpToGuidedTourStop(
            tourStateRef.current,
            curPos,
            curLook,
            targetStop
          );
          tourLastNowMsRef.current = performance.now();
        }
      } else if (tourStateRef.current.active) {
        tourStateRef.current = cancelGuidedTour(tourStateRef.current);
      }
    }, [props.tourActive, props.tourStopIndex]);

    useEffect(() => {
      runtimeRef.current?.setPaused(props.motionPaused);
      syncSceneFnRef.current?.();
    }, [
      props.hijackActive,
      props.enforceRpkiRov,
      props.enforceAspa,
      props.drainedPops,
      props.prepends,
      props.lightingMode,
      props.cutawayActive,
      props.selectedPopCode,
      props.hijackResult,
      props.popStates,
      props.motionPaused,
      props.cameraPreset,
      props.activityPhase,
    ]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(44, 16 / 10, 0.15, 160);
      const initialPreset = CAMERA_PRESETS[stateRef.current.cameraPreset];
      camera.position.set(...initialPreset.pos);
      camera.lookAt(...initialPreset.look);

      const runtime = new StudioStageRuntime({
        container,
        scene,
        camera,
        hasRaycast: true,
        heroAnchor: [0.0, 1.95, 1.1],
        heroRadius: 5.5,
        swiftshaderMinFrameIntervalMs: 140,
        swiftshaderMaxDpr: 1.0,
        onHudTelemetry: (badgeText) => {
          if (props.fpsPillRef?.current) {
            props.fpsPillRef.current.textContent = badgeText;
          }
        },
      });
      runtimeRef.current = runtime;
      const registry = runtime.registry;

      // Optional lazy EffectComposer/UnrealBloomPass (strictly bypassed on SwiftShader & integrated GPUs)
      runtime.enableLazyBloom({ strength: 0.22, radius: 0.34, threshold: 0.88 });

      // Pre-bake BOTH PMREM environments ONCE at init (Rule 10: zero rAF rebuilds!)
      const nocturnePmrem = new ObsidianLabPMREM(runtime.renderer);
      const daylightPmrem = new ClinicalDaylightPMREM(runtime.renderer);
      registry.track(nocturnePmrem);
      registry.track(daylightPmrem);
      nocturnePmrem.applyToScene(scene, 1.0);

      // Lighting Rig: 1 shadow-casting Key DirectionalLight + 1 Rim DirectionalLight + 1 HemisphereLight
      const keyLight = new THREE.DirectionalLight(0xdbeafe, 2.35);
      keyLight.position.set(-8.0, 15.5, 10.5);
      keyLight.castShadow = true;
      const shadowSize = Math.min(1024, runtime.tierProfile.shadowMapSize);
      keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      keyLight.shadow.camera.near = 2.0;
      keyLight.shadow.camera.far = 40.0;
      keyLight.shadow.camera.left = -14;
      keyLight.shadow.camera.right = 14;
      keyLight.shadow.camera.top = 13;
      keyLight.shadow.camera.bottom = -13;
      keyLight.shadow.bias = -0.0008;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xf59e0b, 1.2);
      rimLight.position.set(12.0, 10.0, -9.0);
      scene.add(rimLight);

      const hemiLight = new THREE.HemisphereLight(0x4b77a8, 0x0b1220, 0.85);
      scene.add(hemiLight);

      // 7 Procedural PBR Material Stacks -> 28+ GPU textures bound cleanly (Rule 2 normalScale <= 0.28)
      const titaniumPbr = createBrushedMetalPbr({
        preset: "brushed-titanium",
        size: 256,
        repeatX: 2,
        repeatY: 2,
        registry,
      });
      const obsidianPbr = createBrushedMetalPbr({
        preset: "anodized-obsidian",
        size: 256,
        repeatX: 4,
        repeatY: 2,
        registry,
      });
      const goldPbr = createBrushedMetalPbr({
        preset: "champagne-gold",
        size: 256,
        repeatX: 5,
        repeatY: 1,
        registry,
      });
      const copperPcbPbr = createCopperPcbPbr({
        size: 256,
        repeatX: 6,
        repeatY: 3,
        registry,
      });
      const concretePbr = createArchitecturalConcretePbr({
        size: 256,
        repeatX: 8,
        repeatY: 8,
        registry,
      });
      const carbonPbr = createForgedCarbonPbr({
        size: 256,
        repeatX: 2,
        repeatY: 2,
        registry,
      });
      const breadboardPbr = createOpticalBreadboardPbr({
        size: 256,
        repeatX: 12,
        repeatY: 6,
        registry,
      });

      const normScale = new THREE.Vector2(0.22, 0.22);

      const titaniumMat = new THREE.MeshStandardMaterial({
        map: titaniumPbr.map,
        normalMap: titaniumPbr.normalMap,
        normalScale: normScale,
        roughnessMap: titaniumPbr.roughnessMap,
        metalnessMap: titaniumPbr.metalnessMap,
        metalness: 0.88,
        roughness: 0.3,
      });
      const obsidianMat = new THREE.MeshStandardMaterial({
        map: obsidianPbr.map,
        normalMap: obsidianPbr.normalMap,
        normalScale: normScale,
        roughnessMap: obsidianPbr.roughnessMap,
        metalnessMap: obsidianPbr.metalnessMap,
        metalness: 0.82,
        roughness: 0.34,
      });
      const goldMat = new THREE.MeshStandardMaterial({
        map: goldPbr.map,
        normalMap: goldPbr.normalMap,
        normalScale: normScale,
        roughnessMap: goldPbr.roughnessMap,
        metalnessMap: goldPbr.metalnessMap,
        metalness: 0.92,
        roughness: 0.22,
      });
      const copperPcbMat = new THREE.MeshStandardMaterial({
        map: copperPcbPbr.map,
        normalMap: copperPcbPbr.normalMap,
        normalScale: normScale,
        roughnessMap: copperPcbPbr.roughnessMap,
        metalnessMap: copperPcbPbr.metalnessMap,
        emissiveMap: copperPcbPbr.emissiveMap,
        emissive: new THREE.Color("#f59e0b"),
        emissiveIntensity: 1.15,
        metalness: 0.72,
        roughness: 0.32,
      });
      const floorConcreteMat = new THREE.MeshStandardMaterial({
        map: concretePbr.map,
        normalMap: concretePbr.normalMap,
        normalScale: normScale,
        roughnessMap: concretePbr.roughnessMap,
        metalness: 0.14,
        roughness: 0.74,
      });
      const carbonMat = new THREE.MeshStandardMaterial({
        map: carbonPbr.map,
        normalMap: carbonPbr.normalMap,
        normalScale: normScale,
        roughnessMap: carbonPbr.roughnessMap,
        metalnessMap: carbonPbr.metalnessMap,
        metalness: 0.5,
        roughness: 0.3,
      });
      const breadboardMat = new THREE.MeshStandardMaterial({
        map: breadboardPbr.map,
        normalMap: breadboardPbr.normalMap,
        normalScale: normScale,
        roughnessMap: breadboardPbr.roughnessMap,
        metalnessMap: breadboardPbr.metalnessMap,
        metalness: 0.78,
        roughness: 0.36,
      });

      // -----------------------------------------------------------------------
      // 1. Architectural NORAD Enclosure Dome & Stepped Command-Pit Floor Plinth
      // -----------------------------------------------------------------------
      const ambientDomeMat = createNocAmbientDomeMaterial();
      const ambientDome = new THREE.Mesh(new THREE.SphereGeometry(58, 32, 20), ambientDomeMat);
      ambientDome.userData.tvtIgnoreLos = true;
      scene.add(ambientDome);

      const floorPlinth = new THREE.Mesh(
        new THREE.CylinderGeometry(20.5, 21.4, 0.4, 72),
        floorConcreteMat
      );
      floorPlinth.position.set(0, -0.2, 2.0);
      floorPlinth.receiveShadow = true;
      scene.add(floorPlinth);

      // Subtle inner honed-slate circular command platform + inlaid gold compass rings
      const innerPlatform = new THREE.Mesh(
        new THREE.CylinderGeometry(13.8, 14.1, 0.12, 64),
        obsidianMat
      );
      innerPlatform.position.set(0, 0.04, 2.0);
      innerPlatform.receiveShadow = true;
      scene.add(innerPlatform);

      const makeFloorRing = (r: number, tube: number, yVal: number, mat: THREE.Material) => {
        const g = new THREE.TorusGeometry(r, tube, 10, 72);
        g.rotateX(Math.PI / 2);
        const m = new THREE.Mesh(g, mat);
        m.position.set(0, yVal, 2.0);
        scene.add(m);
      };
      makeFloorRing(13.95, 0.048, 0.11, goldMat);
      makeFloorRing(8.2, 0.025, 0.105, titaniumMat);

      // Sleek low curved NORAD perimeter gallery parapet strictly along rear north arc (ZERO dark sky bars!)
      const makeArcTube = (radius: number, yVal: number, tubeR: number, mat: THREE.Material) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 48; i++) {
          const u = i / 48;
          const theta = (u - 0.5) * (Math.PI * 0.78);
          pts.push(
            new THREE.Vector3(
              radius * Math.sin(theta),
              yVal,
              WAR_TABLE_CONFIG.centerZ - radius * Math.cos(theta)
            )
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        return new THREE.Mesh(new THREE.TubeGeometry(curve, 52, tubeR, 8, false), mat);
      };
      scene.add(
        makeArcTube(16.2, 0.95, 0.06, titaniumMat),
        makeArcTube(16.2, 1.38, 0.036, goldMat)
      );

      // Low perimeter balustrade stanchions (height 1.35m, well below horizon — clean open command room!)
      const stanchionGeo = new THREE.CylinderGeometry(0.08, 0.11, 1.38, 10);
      const stanchionCount = 13;
      const stanchions = new THREE.InstancedMesh(stanchionGeo, titaniumMat, stanchionCount);
      const tmpMat = new THREE.Matrix4();
      const tmpQuat = new THREE.Quaternion();
      const tmpScale = new THREE.Vector3(1, 1, 1);
      const tmpPos = new THREE.Vector3();
      for (let i = 0; i < stanchionCount; i++) {
        const u = i / (stanchionCount - 1);
        const theta = (u - 0.5) * (Math.PI * 0.78);
        const r = 16.2;
        tmpQuat.identity();
        tmpPos.set(r * Math.sin(theta), 0.69, WAR_TABLE_CONFIG.centerZ - r * Math.cos(theta));
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        stanchions.setMatrixAt(i, tmpMat);
      }
      stanchions.instanceMatrix.needsUpdate = true;
      scene.add(stanchions);

      // -----------------------------------------------------------------------
      // 2. Sculpted Titanium War-Table Support Legs, Flanges & Grounding Discs
      // -----------------------------------------------------------------------
      const legAnchorsUv: readonly (readonly [number, number])[] = [
        [0.06, 0.22],
        [0.06, 0.84],
        [0.35, 0.2],
        [0.35, 0.85],
        [0.65, 0.2],
        [0.65, 0.85],
        [0.94, 0.22],
        [0.94, 0.84],
      ];

      const legColumnGeo = new THREE.CylinderGeometry(0.14, 0.21, 1.0, 14);
      const footFlangeGeo = new THREE.CylinderGeometry(0.42, 0.5, 0.1, 18);
      const shadowDiscGeo = new THREE.CircleGeometry(0.72, 20);
      shadowDiscGeo.rotateX(-Math.PI / 2);
      const shadowDiscMat = new THREE.MeshBasicMaterial({
        color: 0x02060e,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      });

      const legInst = new THREE.InstancedMesh(legColumnGeo, titaniumMat, legAnchorsUv.length);
      const flangeInst = new THREE.InstancedMesh(footFlangeGeo, obsidianMat, legAnchorsUv.length);
      const shadowInst = new THREE.InstancedMesh(shadowDiscGeo, shadowDiscMat, legAnchorsUv.length);
      legInst.castShadow = true;
      legInst.receiveShadow = true;

      for (let i = 0; i < legAnchorsUv.length; i++) {
        const [u, v] = legAnchorsUv[i];
        const pt = uvToCurvedWarTable(u, v, -0.26);
        const legHeight = pt.y - 0.1;
        tmpQuat.identity();
        tmpPos.set(pt.x, 0.1 + legHeight * 0.5, pt.z);
        tmpScale.set(1, legHeight, 1);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        legInst.setMatrixAt(i, tmpMat);

        tmpPos.set(pt.x, 0.14, pt.z);
        tmpScale.set(1, 1, 1);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        flangeInst.setMatrixAt(i, tmpMat);

        tmpPos.set(pt.x, 0.112, pt.z);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        shadowInst.setMatrixAt(i, tmpMat);
      }
      legInst.instanceMatrix.needsUpdate = true;
      flangeInst.instanceMatrix.needsUpdate = true;
      shadowInst.instanceMatrix.needsUpdate = true;
      scene.add(legInst, flangeInst, shadowInst);

      // -----------------------------------------------------------------------
      // 3. Sub-Table Tier-1 FIB / TCAM Optical Backplane Cutaway Assembly
      // -----------------------------------------------------------------------
      const lowerChassisGeo = createCurvedWarTableChassisGeometry(84, 0.3, 0.28);
      const lowerChassis = new THREE.Mesh(lowerChassisGeo, obsidianMat);
      lowerChassis.position.y = -0.34;
      lowerChassis.castShadow = true;
      lowerChassis.receiveShadow = true;
      lowerChassis.userData.tvtHero = true;
      scene.add(lowerChassis);

      // Recessed precision optical breadboard tray beneath the copper PCB blades
      const subTrayGeo = createCurvedWarTableGeometry(18, 48, -0.36, -0.14);
      const subTray = new THREE.Mesh(subTrayGeo, breadboardMat);
      subTray.userData.tvtHero = true;
      scene.add(subTray);

      // Illuminated Copper PCB Tier-1 Routing Fabric inside the cutaway cavity
      const fibBackplaneGeo = createCurvedWarTableGeometry(26, 64, -0.31, -0.2);
      const fibBackplane = new THREE.Mesh(fibBackplaneGeo, copperPcbMat);
      fibBackplane.receiveShadow = true;
      fibBackplane.userData.tvtHero = true;
      scene.add(fibBackplane);

      // 16 Sculpted TCAM Router ASIC Heat-Spreaders mounted cleanly onto the Copper Backplane
      const asicGeo = new THREE.BoxGeometry(0.68, 0.18, 0.52);
      const asicCount = 16;
      const asicInst = new THREE.InstancedMesh(asicGeo, carbonMat, asicCount);
      for (let i = 0; i < asicCount; i++) {
        const row = i < 8 ? 0 : 1;
        const col = i % 8;
        const u = 0.09 + (col / 7) * 0.82;
        const v = row === 0 ? 0.34 : 0.72;
        const pt = uvToCurvedWarTable(u, v, -0.19);
        const theta = (u - 0.5) * WAR_TABLE_CONFIG.arcSpanRad;
        tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -theta);
        tmpPos.set(pt.x, pt.y, pt.z);
        tmpScale.set(1, 1, 1);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        asicInst.setMatrixAt(i, tmpMat);
      }
      asicInst.instanceMatrix.needsUpdate = true;
      scene.add(asicInst);

      const sectionCutawayMat = createSectionCutawayMaterial();
      const cavityShroudGeo = createCurvedWarTableGeometry(24, 60, -0.09, 0.12);
      const cavityShroud = new THREE.Mesh(cavityShroudGeo, sectionCutawayMat);
      cavityShroud.userData.tvtHero = true;
      scene.add(cavityShroud);

      // 6 Telescoping Gold Hydraulic Lift Pistons revealed during AS Cutaway
      const pistonGeo = new THREE.CylinderGeometry(0.065, 0.075, 1.25, 12);
      const pistonInst = new THREE.InstancedMesh(pistonGeo, goldMat, 6);
      const pistonUvs: readonly (readonly [number, number])[] = [
        [0.14, 0.28],
        [0.14, 0.76],
        [0.5, 0.24],
        [0.5, 0.8],
        [0.86, 0.28],
        [0.86, 0.76],
      ];
      for (let i = 0; i < pistonUvs.length; i++) {
        const pt = uvToCurvedWarTable(pistonUvs[i][0], pistonUvs[i][1], -0.22);
        tmpQuat.identity();
        tmpPos.set(pt.x, pt.y + 0.52, pt.z);
        tmpScale.set(1, 1, 1);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        pistonInst.setMatrixAt(i, tmpMat);
      }
      pistonInst.instanceMatrix.needsUpdate = true;
      pistonInst.visible = false;
      scene.add(pistonInst);

      // -----------------------------------------------------------------------
      // 4. Elevating Curved 110-deg Holographic Basalt-Glass Relief War-Table Group
      // -----------------------------------------------------------------------
      const deckGroup = new THREE.Group();
      scene.add(deckGroup);

      const reliefTexture = bakeWarTableReliefDataTexture(512, 512);
      registry.track(reliefTexture);
      const warTableReliefMat = createWarTableReliefMaterial(reliefTexture);
      const reliefDeckGeo = createCurvedWarTableGeometry(44, 96, 0.0, 0.0);
      const reliefDeck = new THREE.Mesh(reliefDeckGeo, warTableReliefMat);
      reliefDeck.receiveShadow = true;
      reliefDeck.userData.tvtHero = true;
      deckGroup.add(reliefDeck);

      const upperBezelGeo = createCurvedWarTableChassisGeometry(84, 0.16, 0.24);
      const upperBezel = new THREE.Mesh(upperBezelGeo, obsidianMat);
      upperBezel.castShadow = true;
      upperBezel.userData.tvtHero = true;
      deckGroup.add(upperBezel);

      const makeDeckArcTrim = (radius: number, yVal: number): THREE.Mesh => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 48; i++) {
          const u = i / 48;
          const theta = (u - 0.5) * WAR_TABLE_CONFIG.arcSpanRad;
          pts.push(
            new THREE.Vector3(
              radius * Math.sin(theta),
              yVal,
              WAR_TABLE_CONFIG.centerZ - radius * Math.cos(theta)
            )
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 56, 0.036, 8, false), goldMat);
        mesh.userData.tvtHero = true;
        return mesh;
      };
      deckGroup.add(
        makeDeckArcTrim(WAR_TABLE_CONFIG.innerRadius - 0.22, WAR_TABLE_CONFIG.deckBaseY + 0.025),
        makeDeckArcTrim(
          WAR_TABLE_CONFIG.outerRadius + 0.22,
          WAR_TABLE_CONFIG.deckBaseY + WAR_TABLE_CONFIG.northTiltLift + 0.025
        )
      );

      // -----------------------------------------------------------------------
      // 5. 8 Sculpted Tier-1 IXP Monolith Towers (Open Titanium Cage + Glowing Core!)
      // -----------------------------------------------------------------------
      const rpkiShieldMat = createVolumetricFieldMaterial({
        mode: "fresnel-barrier",
        primaryColorHex: "#10b981",
        accentColorHex: "#6ee7b7",
        opacity: 0.44,
      });

      const baseCollarGeo = new THREE.CylinderGeometry(0.36, 0.44, 0.12, 8);
      const ribGeo = new THREE.BoxGeometry(0.052, 1.0, 0.052);
      const capPlateGeo = new THREE.CylinderGeometry(0.25, 0.28, 0.07, 8);
      const coreColumnGeo = new THREE.CylinderGeometry(0.165, 0.185, 0.94, 8);
      const crownRingGeo = new THREE.TorusGeometry(0.27, 0.032, 8, 24);
      crownRingGeo.rotateX(Math.PI / 2);
      const shieldDomeGeo = new THREE.IcosahedronGeometry(0.66, 2);
      const hitCylinderGeo = new THREE.CylinderGeometry(0.58, 0.58, 1.8, 10);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });

      const towerRigs = new Map<string, TowerRig>();
      const interactiveMeshes: THREE.Object3D[] = [];
      const popWorldPositions = new Map<string, THREE.Vector3>();

      // Batch all 32 structural corner ribs (4 per tower x 8 towers) into 1 InstancedMesh!
      const ribInst = new THREE.InstancedMesh(ribGeo, carbonMat, GLOBAL_POPS.length * 4);
      ribInst.castShadow = true;
      ribInst.userData.tvtHero = true;
      let ribCursor = 0;

      for (const pop of GLOBAL_POPS) {
        const surf = latLonToWarTable(pop.latitude, pop.longitude, 0.03);
        const basePos = new THREE.Vector3(surf.x, surf.y, surf.z);
        popWorldPositions.set(pop.code, basePos);

        const root = new THREE.Group();
        root.position.copy(basePos);
        const theta = (surf.u - 0.5) * WAR_TABLE_CONFIG.arcSpanRad;
        root.rotation.y = -theta;

        const collar = new THREE.Mesh(baseCollarGeo, titaniumMat);
        collar.position.y = 0.06;
        collar.castShadow = true;
        collar.receiveShadow = true;
        collar.userData.tvtHero = true;
        root.add(collar);

        // 4 sleek structural corner fins framing the glowing translucent utilization core
        const ribAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
        for (const a of ribAngles) {
          const rx = Math.cos(a) * 0.22;
          const rz = Math.sin(a) * 0.22;
          const cosT = Math.cos(-theta);
          const sinT = Math.sin(-theta);
          const wx = basePos.x + rx * cosT + rz * sinT;
          const wz = basePos.z - rx * sinT + rz * cosT;
          tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -theta + a);
          tmpPos.set(wx, basePos.y + 0.58, wz);
          tmpScale.set(1, 1, 1);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          ribInst.setMatrixAt(ribCursor++, tmpMat);
        }

        const capPlate = new THREE.Mesh(capPlateGeo, titaniumMat);
        capPlate.position.y = 1.09;
        capPlate.userData.tvtHero = true;
        root.add(capPlate);

        const coreMat = new THREE.MeshStandardMaterial({
          color: "#10b981",
          emissive: "#10b981",
          emissiveIntensity: 1.45,
          metalness: 0.2,
          roughness: 0.16,
        });
        const coreMesh = new THREE.Mesh(coreColumnGeo, coreMat);
        coreMesh.position.y = 0.6;
        coreMesh.userData.tvtHero = true;
        root.add(coreMesh);

        const crownMat = new THREE.MeshStandardMaterial({
          color: "#f59e0b",
          emissive: "#f59e0b",
          emissiveIntensity: 1.1,
          metalness: 0.85,
          roughness: 0.2,
        });
        const crown = new THREE.Mesh(crownRingGeo, crownMat);
        crown.position.y = 1.18;
        crown.userData.tvtHero = true;
        root.add(crown);

        const shieldMesh = new THREE.Mesh(shieldDomeGeo, rpkiShieldMat);
        shieldMesh.position.y = 0.68;
        shieldMesh.userData.tvtIgnoreLos = true;
        root.add(shieldMesh);

        const hitMesh = new THREE.Mesh(hitCylinderGeo, hitMat);
        hitMesh.position.y = 0.84;
        hitMesh.userData = { kind: "pop", popCode: pop.code, tvtIgnoreLos: true };
        root.add(hitMesh);
        interactiveMeshes.push(hitMesh);

        deckGroup.add(root);
        towerRigs.set(pop.code, {
          code: pop.code,
          root,
          basePos,
          coreMesh,
          coreMat,
          crownMat,
          shieldMesh,
        });
      }
      ribInst.instanceMatrix.needsUpdate = true;
      deckGroup.add(ribInst);

      // -----------------------------------------------------------------------
      // 6. Rogue AS64512 Prefix-Hijack Vortex Spire & Helical Plasma Funnel
      // -----------------------------------------------------------------------
      const rogueSurf = latLonToWarTable(DEFAULT_ROGUE_AS.latitude, DEFAULT_ROGUE_AS.longitude, 0.04);
      const rogueBasePos = new THREE.Vector3(rogueSurf.x, rogueSurf.y, rogueSurf.z);
      warTableReliefMat.uniforms.uHijackCenter.value.set(
        lonToTableU(DEFAULT_ROGUE_AS.longitude),
        latToTableV(DEFAULT_ROGUE_AS.latitude)
      );

      const rogueGroup = new THREE.Group();
      rogueGroup.position.copy(rogueBasePos);
      deckGroup.add(rogueGroup);

      const roguePedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.56, 0.16, 6),
        obsidianMat
      );
      roguePedestal.position.y = 0.08;
      roguePedestal.userData.tvtHero = true;
      rogueGroup.add(roguePedestal);

      const rogueSpireMat = new THREE.MeshStandardMaterial({
        color: "#991b1b",
        emissive: "#ef4444",
        emissiveIntensity: 0.72,
        metalness: 0.72,
        roughness: 0.24,
      });
      const rogueSpire = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), rogueSpireMat);
      rogueSpire.position.y = 0.66;
      rogueSpire.scale.set(0.85, 2.25, 0.85);
      rogueSpire.userData.tvtHero = true;
      rogueGroup.add(rogueSpire);

      const hijackVortexMat = createVolumetricFieldMaterial({
        mode: "hijack-vortex",
        primaryColorHex: "#dc2626",
        accentColorHex: "#f97316",
        opacity: 0.9,
      });
      const vortexFunnel = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 0.18, 2.45, 32, 12, true),
        hijackVortexMat
      );
      vortexFunnel.position.y = 1.3;
      vortexFunnel.userData.tvtIgnoreLos = true;
      rogueGroup.add(vortexFunnel);

      const vortexRingA = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.036, 8, 32),
        rogueSpireMat
      );
      vortexRingA.position.y = 1.02;
      vortexRingA.rotation.x = Math.PI * 0.42;
      rogueGroup.add(vortexRingA);

      const vortexRingB = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.028, 8, 28),
        goldMat
      );
      vortexRingB.position.y = 0.48;
      vortexRingB.rotation.x = Math.PI / 2;
      rogueGroup.add(vortexRingB);

      const rogueHitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 2.2, 10), hitMat);
      rogueHitMesh.position.y = 1.1;
      rogueHitMesh.userData = { kind: "rogue", popCode: "AS64512", tvtIgnoreLos: true };
      rogueGroup.add(rogueHitMesh);
      interactiveMeshes.push(rogueHitMesh);

      // -----------------------------------------------------------------------
      // 7. Batched BGP Anycast Fiber Arcs (1 LineSegments + PacketStreamBusGLSL Tubes)
      // -----------------------------------------------------------------------
      const nominalTubeGeos: THREE.BufferGeometry[] = [];
      const failoverTubeGeos: THREE.BufferGeometry[] = [];
      const linePositions: number[] = [];

      for (const link of BACKBONE_LINKS) {
        const a = popWorldPositions.get(link.sourcePop);
        const b = popWorldPositions.get(link.targetPop);
        if (!a || !b) continue;
        const start = a.clone().add(new THREE.Vector3(0, 1.02, 0));
        const end = b.clone().add(new THREE.Vector3(0, 1.02, 0));
        const curve = buildCurvedOpticalArc(start, end, 0.16);

        nominalTubeGeos.push(new THREE.TubeGeometry(curve, 36, 0.03, 8, false));

        const failCurve = buildCurvedOpticalArc(start, end, 0.44);
        failoverTubeGeos.push(new THREE.TubeGeometry(failCurve, 28, 0.026, 6, false));

        const pts = curve.getPoints(28);
        for (let i = 0; i < pts.length - 1; i++) {
          linePositions.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
        }
      }

      const nominalPacketMat = createPacketStreamBusMaterial(0, 1.35);
      const nominalArcsMesh = new THREE.Mesh(mergeGeometriesSimple(nominalTubeGeos), nominalPacketMat);
      nominalArcsMesh.userData.tvtIgnoreLos = true;
      deckGroup.add(nominalArcsMesh);

      const failoverPacketMat = createPacketStreamBusMaterial(1, 1.85);
      const failoverArcsMesh = new THREE.Mesh(
        mergeGeometriesSimple(failoverTubeGeos),
        failoverPacketMat
      );
      failoverArcsMesh.visible = false;
      failoverArcsMesh.userData.tvtIgnoreLos = true;
      deckGroup.add(failoverArcsMesh);

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
      const backboneLinesMat = new THREE.LineBasicMaterial({
        color: "#f59e0b",
        transparent: true,
        opacity: 0.45,
      });
      const backboneLines = new THREE.LineSegments(lineGeo, backboneLinesMat);
      deckGroup.add(backboneLines);

      const hijackTubeGeos: THREE.BufferGeometry[] = [];
      const rogueApex = rogueBasePos.clone().add(new THREE.Vector3(0, 1.58, 0));
      for (const pop of GLOBAL_POPS) {
        const a = popWorldPositions.get(pop.code);
        if (!a) continue;
        const start = a.clone().add(new THREE.Vector3(0, 1.06, 0));
        const hijackCurve = buildCurvedOpticalArc(start, rogueApex, 0.56);
        hijackTubeGeos.push(new THREE.TubeGeometry(hijackCurve, 32, 0.04, 8, false));
      }
      const hijackPacketMat = createPacketStreamBusMaterial(2, 2.35);
      const hijackArcsMesh = new THREE.Mesh(mergeGeometriesSimple(hijackTubeGeos), hijackPacketMat);
      hijackArcsMesh.visible = false;
      hijackArcsMesh.userData.tvtIgnoreLos = true;
      deckGroup.add(hijackArcsMesh);

      // -----------------------------------------------------------------------
      // 8. Autonomous Non-Human Backbone Actors (Twin RPKI Laser-Fence Turrets,
      //    Cryptographic Route Console, 3 LEO Relay Satellites, 3 Interceptor Drones,
      //    Fiber Jets, Hijack/Cut Beacon, Golden <80ms Reroute Arcs & RPKI Crown)
      // -----------------------------------------------------------------------
      const livingActors = createLivingNocActors({
        registry,
        popWorldPositions,
      });
      scene.add(livingActors.floorGroup);
      deckGroup.add(livingActors.deckOverlayGroup);

      // -----------------------------------------------------------------------
      // Dynamic State-to-Scene Sync (ZERO rAF setState)
      // -----------------------------------------------------------------------
      let lastLightingApplied: StageLightingMode | null = null;
      let targetDaylightMix = 0.0;
      let currentDaylightMix = 0.0;
      let targetDeckLift = 0.0;
      let currentDeckLift = 0.0;

      const rebuildCalloutAnchors = () => {
        const s = stateRef.current;
        const isBlackhole = s.hijackActive && s.hijackResult.hijackedPercent > 0;
        const impactMap = new Map(s.hijackResult.popImpacts.map((p) => [p.popCode, p]));
        const popStateMap = new Map(s.popStates.map((p) => [p.popCode, p]));
        const map = new Map<string, CalloutAnchor>();

        for (const pop of GLOBAL_POPS) {
          const rig = towerRigs.get(pop.code);
          if (!rig) continue;
          const st = popStateMap.get(pop.code);
          const imp = impactMap.get(pop.code);
          const drained = st?.isDrained ?? false;
          const prepends = st?.prependCount ?? 0;
          const hijackedPct = isBlackhole ? (imp?.hijackedPercent ?? 0) : 0;
          const utilPct = st?.utilizationPercent ?? 0;

          let badge = "AS65001 · HEALTHY";
          let tone: CalloutAnchor["tone"] = "emerald";
          if (drained) {
            badge = "DRAINED (RFC 8326)";
            tone = "amber";
          } else if (hijackedPct > 0) {
            badge = `HIJACKED ${hijackedPct.toFixed(0)}%`;
            tone = "crimson";
          } else if (utilPct > 100) {
            badge = `OVERLOAD ${utilPct.toFixed(0)}%`;
            tone = "crimson";
          } else if (prepends > 0) {
            badge = `PREPEND x${prepends}`;
            tone = "amber";
          } else if (s.enforceRpkiRov) {
            badge = "RPKI ROV SHIELDED";
            tone = "emerald";
          }

          map.set(pop.code, {
            id: pop.code,
            worldPos: [rig.basePos.x, rig.basePos.y + 1.42, rig.basePos.z],
            title: `${pop.code} · ${pop.city}`,
            subtitle: `${pop.primaryIxp} | ${Math.round(st?.finalTrafficGbps ?? pop.baselineTrafficGbps)}/${pop.capacityGbps}G · ${(st?.effectiveRttMs ?? pop.baselineRttMs).toFixed(1)}ms`,
            badge,
            tone,
          });
        }

        map.set("AS64512", {
          id: "AS64512",
          worldPos: [rogueBasePos.x, rogueBasePos.y + 2.05, rogueBasePos.z],
          title: "ROGUE AS64512 VORTEX",
          subtitle: isBlackhole
            ? `Siphoning ${s.hijackResult.hijackedPercent.toFixed(1)}% (${s.hijackResult.hijackedTrafficGbps.toFixed(0)} Gbps) of 203.0.113.0/24`
            : s.hijackActive
            ? `100% Dropped by ${s.enforceRpkiRov ? "RPKI ROV + ASPA" : "ASPA"} in 14.2ms`
            : "Standby Threat Origin · Click to Simulate /24 Hijack",
          badge: isBlackhole ? "ACTIVE HIJACK" : s.hijackActive ? "QUARANTINED" : "THREAT MONITOR",
          tone: isBlackhole ? "crimson" : s.hijackActive ? "emerald" : "amber",
        });

        anchorsRef.current = map;
      };

      const scratchCalloutWorld: [number, number, number] = [0, 0, 0];
      const scratchCalloutAnchor: {
        id: string;
        worldPos: [number, number, number];
        title: string;
        subtitle: string;
        badge: string;
        tone: CalloutAnchor["tone"];
      } = {
        id: "",
        worldPos: scratchCalloutWorld,
        title: "",
        subtitle: "",
        badge: "",
        tone: "emerald",
      };

      const updateCalloutDomPosition = (scratchVec: THREE.Vector3) => {
        const layerEl = calloutLayerRef.current;
        const lineEl = calloutLineRef.current;
        const dotEl = calloutDotRef.current;
        const cardEl = calloutCardRef.current;
        if (!layerEl || !lineEl || !dotEl || !cardEl) return;

        const activeId = hoveredIdRef.current ?? stateRef.current.selectedPopCode;
        const anchor = activeId ? anchorsRef.current.get(activeId) ?? null : null;
        if (!anchor) {
          layerEl.style.opacity = "0";
          return;
        }
        const w = container.clientWidth || 960;
        const h = container.clientHeight || 640;
        scratchCalloutWorld[0] = anchor.worldPos[0];
        scratchCalloutWorld[1] = anchor.worldPos[1] + currentDeckLift;
        scratchCalloutWorld[2] = anchor.worldPos[2];
        scratchCalloutAnchor.id = anchor.id;
        scratchCalloutAnchor.title = anchor.title;
        scratchCalloutAnchor.subtitle = anchor.subtitle;
        scratchCalloutAnchor.badge = anchor.badge;
        scratchCalloutAnchor.tone = anchor.tone;
        const projected = projectSingleCalloutPin(
          scratchCalloutAnchor,
          camera,
          w,
          h,
          scratchVec
        );
        if (!projected) {
          layerEl.style.opacity = "0";
          return;
        }
        layerEl.style.opacity = "1";
        const ax = projected.anchorX.toFixed(1);
        const ay = projected.anchorY.toFixed(1);
        const attachX =
          projected.cardX < projected.anchorX ? projected.cardX + 224 : projected.cardX;
        lineEl.setAttribute("x1", ax);
        lineEl.setAttribute("y1", ay);
        lineEl.setAttribute("x2", attachX.toFixed(1));
        lineEl.setAttribute("y2", (projected.cardY + 26).toFixed(1));
        dotEl.setAttribute("cx", ax);
        dotEl.setAttribute("cy", ay);
        cardEl.style.left = `${projected.cardX.toFixed(1)}px`;
        cardEl.style.top = `${projected.cardY.toFixed(1)}px`;
      };

      const projectActiveCallout = () => {
        const activeId = hoveredIdRef.current ?? stateRef.current.selectedPopCode;
        const anchor = activeId ? anchorsRef.current.get(activeId) ?? null : null;
        if (!anchor) {
          setCalloutPin(null);
          return;
        }
        const w = container.clientWidth || 960;
        const h = container.clientHeight || 640;
        scratchCalloutWorld[0] = anchor.worldPos[0];
        scratchCalloutWorld[1] = anchor.worldPos[1] + currentDeckLift;
        scratchCalloutWorld[2] = anchor.worldPos[2];
        const projected = projectSingleCalloutPin(
          { ...anchor, worldPos: scratchCalloutWorld },
          camera,
          w,
          h,
          runtime.scratch.vec3D
        );
        if (projected) {
          setCalloutPin(projected);
        } else {
          // Keep callout mounted during transient camera lerp; onFrame positions & shows it via DOM refs
          setCalloutPin({
            id: anchor.id,
            anchorX: w * 0.5,
            anchorY: h * 0.5,
            cardX: w * 0.5 + 16,
            cardY: Math.max(56, h * 0.5 - 76),
            title: anchor.title,
            subtitle: anchor.subtitle,
            badge: anchor.badge,
            tone: anchor.tone,
          });
        }
      };
      updateCalloutDomRef.current = projectActiveCallout;

      const syncStateToScene = () => {
        const s = stateRef.current;
        const isBlackhole = s.hijackActive && s.hijackResult.hijackedPercent > 0;
        const hasFailoverShift =
          s.drainedPops.length > 0 || Object.values(s.prepends).some((v) => v > 0);
        const popStateMap = new Map(s.popStates.map((p) => [p.popCode, p]));
        const impactMap = new Map(s.hijackResult.popImpacts.map((p) => [p.popCode, p]));

        if (lastLightingApplied !== s.lightingMode) {
          lastLightingApplied = s.lightingMode;
          if (s.lightingMode === "daylight") {
            daylightPmrem.applyToScene(scene, 0.94);
            keyLight.color.set("#ffffff");
            keyLight.intensity = 3.05;
            rimLight.color.set("#0ea5e9");
            rimLight.intensity = 1.2;
            hemiLight.color.set("#dbeafe");
            hemiLight.groundColor.set("#64748b");
            hemiLight.intensity = 1.3;
            runtime.renderer.toneMappingExposure = 1.04;
            targetDaylightMix = 1.0;
          } else {
            nocturnePmrem.applyToScene(scene, 1.0);
            keyLight.color.set("#dbeafe");
            keyLight.intensity = 2.35;
            rimLight.color.set("#f59e0b");
            rimLight.intensity = 1.2;
            hemiLight.color.set("#4b77a8");
            hemiLight.groundColor.set("#0b1220");
            hemiLight.intensity = 0.85;
            runtime.renderer.toneMappingExposure = 1.08;
            targetDaylightMix = 0.0;
          }
          runtime.invalidateShadows();
        }

        targetDeckLift = s.cutawayActive ? 1.15 : 0.0;
        pistonInst.visible = s.cutawayActive;
        sectionCutawayMat.uniforms.uCutEnabled.value = s.cutawayActive ? 1.0 : 0.0;
        sectionCutawayMat.uniforms.uClipPlane.value.set(0, 0, -1, s.cutawayActive ? 0.6 : 40.0);
        warTableReliefMat.uniforms.uCutawayOpacity.value = s.cutawayActive ? 0.74 : 0.97;

        for (const pop of GLOBAL_POPS) {
          const rig = towerRigs.get(pop.code);
          if (!rig) continue;
          const st = popStateMap.get(pop.code);
          const imp = impactMap.get(pop.code);
          const drained = st?.isDrained ?? false;
          const util = st?.utilizationPercent ?? 45;
          const popHijacked = isBlackhole && (imp?.hijackedPercent ?? 0) > 0;
          const isSelected = s.selectedPopCode === pop.code;

          const heightScale = drained
            ? 0.28
            : Math.min(1.06, Math.max(0.55, 0.56 + (util / 100) * 0.48));
          rig.coreMesh.scale.y = heightScale;
          rig.coreMesh.position.y = 0.14 + heightScale * 0.46;

          if (drained) {
            rig.coreMat.color.set("#64748b");
            rig.coreMat.emissive.set("#f59e0b");
            rig.coreMat.emissiveIntensity = 0.35;
            rig.crownMat.emissive.set("#f59e0b");
            rig.crownMat.emissiveIntensity = 0.5;
          } else if (popHijacked || util > 100) {
            rig.coreMat.color.set("#ef4444");
            rig.coreMat.emissive.set("#dc2626");
            rig.coreMat.emissiveIntensity = 1.85;
            rig.crownMat.emissive.set("#ef4444");
            rig.crownMat.emissiveIntensity = 1.9;
          } else if (util >= 85 || (st?.prependCount ?? 0) > 0) {
            rig.coreMat.color.set("#f59e0b");
            rig.coreMat.emissive.set("#d97706");
            rig.coreMat.emissiveIntensity = 1.5;
            rig.crownMat.emissive.set("#fbbf24");
            rig.crownMat.emissiveIntensity = 1.5;
          } else {
            rig.coreMat.color.set("#10b981");
            rig.coreMat.emissive.set("#10b981");
            rig.coreMat.emissiveIntensity = isSelected ? 2.1 : 1.45;
            rig.crownMat.emissive.set("#fbbf24");
            rig.crownMat.emissiveIntensity = isSelected ? 2.1 : 1.2;
          }

          rig.shieldMesh.visible = !drained && (s.enforceRpkiRov || !s.hijackActive);
        }

        rpkiShieldMat.uniforms.uOpacity.value = isBlackhole
          ? 0.12
          : s.enforceRpkiRov
          ? 0.52
          : 0.28;

        vortexFunnel.visible = isBlackhole;
        vortexRingA.visible = s.hijackActive;
        rogueSpireMat.emissiveIntensity = isBlackhole ? 2.1 : s.hijackActive ? 0.5 : 0.72;
        hijackVortexMat.uniforms.uOpacity.value = isBlackhole ? 0.92 : 0.0;

        hijackArcsMesh.visible = isBlackhole;
        failoverArcsMesh.visible = !isBlackhole && hasFailoverShift;
        nominalPacketMat.uniforms.uIntensity.value = isBlackhole ? 0.32 : 1.0;
        backboneLinesMat.color.set(
          isBlackhole ? "#dc2626" : s.lightingMode === "daylight" ? "#b45309" : "#f59e0b"
        );

        warTableReliefMat.uniforms.uHijackIntensity.value = isBlackhole ? 1.0 : 0.0;
        ambientDomeMat.uniforms.uHijackGlow.value = isBlackhole ? 1.0 : 0.0;

        if (props.convergencePillRef?.current) {
          const convText = isBlackhole
            ? "CONV: BLACKHOLE (82.0% LEAK)"
            : s.activityPhase === "bgp_reroute"
            ? "CONV: 78.4ms · BGP REROUTE (0% DROP)"
            : s.hijackActive
            ? `CONV: ${s.hijackResult.healingTimeMs.toFixed(1)}ms (ROV DROP)`
            : s.drainedPops.length > 0
            ? "CONV: 349.0ms (RFC 8326)"
            : "CONV: 14.2ms · NOMINAL";
          props.convergencePillRef.current.textContent = convText;
        }

        rebuildCalloutAnchors();
        projectActiveCallout();
        runtime.invalidateShadows();
      };
      syncSceneFnRef.current = syncStateToScene;
      syncStateToScene();

      // Pointer Orbit, Raycast Click-to-Mutate & Rule 12 Modifier-Gated Wheel
      const domEl = runtime.renderer.domElement;
      let isDragging = false;
      let dragMoved = false;
      let downX = 0;
      let downY = 0;
      let lastX = 0;
      let lastY = 0;

      const pickInteractive = (clientX: number, clientY: number): string | null => {
        const rect = domEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        runtime.scratch.vec2A.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        runtime.scratch.raycaster.setFromCamera(runtime.scratch.vec2A, camera);
        const hits = runtime.scratch.raycaster.intersectObjects(interactiveMeshes, false);
        if (hits.length === 0) return null;
        const code = hits[0].object.userData?.popCode;
        return typeof code === "string" ? code : null;
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        isDragging = true;
        dragMoved = false;
        downX = e.clientX;
        downY = e.clientY;
        lastX = e.clientX;
        lastY = e.clientY;
        domEl.setPointerCapture(e.pointerId);
      };

      const onPointerMove = (e: PointerEvent) => {
        if (isDragging) {
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) {
            dragMoved = true;
            if (tourStateRef.current.active) {
              tourStateRef.current = cancelGuidedTour(tourStateRef.current);
              callbacksRef.current.onCancelTour?.();
            }
          }
          orbitYawRef.current = Math.max(-1.05, Math.min(1.05, orbitYawRef.current - dx * 0.0055));
          orbitPitchRef.current = Math.max(
            -0.42,
            Math.min(0.48, orbitPitchRef.current + dy * 0.0045)
          );
          projectActiveCallout();
          return;
        }

        const picked = pickInteractive(e.clientX, e.clientY);
        if (picked !== hoveredIdRef.current) {
          hoveredIdRef.current = picked;
          domEl.style.cursor = picked ? "pointer" : "grab";
          projectActiveCallout();
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (!isDragging) return;
        isDragging = false;
        if (domEl.hasPointerCapture(e.pointerId)) {
          domEl.releasePointerCapture(e.pointerId);
        }
        if (!dragMoved) {
          const picked = pickInteractive(e.clientX, e.clientY);
          if (picked === "AS64512") {
            callbacksRef.current.onClickRogueVortex();
          } else if (picked) {
            callbacksRef.current.onClickPopTower(picked);
          }
        }
      };

      const onPointerLeave = () => {
        if (hoveredIdRef.current !== null) {
          hoveredIdRef.current = null;
          domEl.style.cursor = "grab";
          projectActiveCallout();
        }
      };

      // RULE 12 ANTI-SCROLL-TRAP: Bare wheel scrolls page natively; Ctrl/Meta/Alt+Wheel zooms 3D.
      const onWheel = (e: WheelEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) {
          e.preventDefault();
          if (tourStateRef.current.active) {
            tourStateRef.current = cancelGuidedTour(tourStateRef.current);
            callbacksRef.current.onCancelTour?.();
          }
          const delta = e.deltaY > 0 ? 0.09 : -0.09;
          zoomScaleRef.current = Math.min(1.55, Math.max(0.58, zoomScaleRef.current + delta));
          projectActiveCallout();
        }
      };

      domEl.addEventListener("pointerdown", onPointerDown);
      domEl.addEventListener("pointermove", onPointerMove);
      domEl.addEventListener("pointerup", onPointerUp);
      domEl.addEventListener("pointerleave", onPointerLeave);
      domEl.addEventListener("wheel", onWheel, { passive: false });

      const camPosCur = camPosCurRef.current;
      const camLookCur = camLookCurRef.current;
      camPosCur.copy(camera.position);
      camLookCur.set(...initialPreset.look);

      const tourPoseScratch: GuidedTourPoseOut = {
        posX: initialPreset.pos[0],
        posY: initialPreset.pos[1],
        posZ: initialPreset.pos[2],
        lookX: initialPreset.look[0],
        lookY: initialPreset.look[1],
        lookZ: initialPreset.look[2],
        glideProgress: 0,
      };
      let lastObservedPhase: NocActivityPhaseId = stateRef.current.activityPhase;
      let phaseElapsedSec = 0;

      runtime.start((dt, elapsedSec, scratch) => {
        const s = stateRef.current;
        const visualDt =
          runtime.renderTier === "balanced-swiftshader" ? 0.14 : dt > 0 ? dt : 0.04;

        if (s.activityPhase !== lastObservedPhase) {
          lastObservedPhase = s.activityPhase;
          phaseElapsedSec = 0;
        }
        const nowMs = performance.now();
        const actorStepTotal = s.motionPaused
          ? 0
          : runtime.renderTier === "balanced-swiftshader"
          ? 0.25
          : Math.min(0.05, dt > 0 ? dt : 0.05);
        if (actorStepTotal <= 0) {
          livingActors.update(
            0,
            elapsedSec,
            s.activityPhase,
            phaseElapsedSec,
            s.lightingMode,
            s.drainedPops,
            currentDeckLift
          );
        } else {
          let actorRem = actorStepTotal;
          while (actorRem > 1e-5) {
            const sub = actorRem > 0.05 ? 0.05 : actorRem;
            actorRem -= sub;
            phaseElapsedSec += sub;
            livingActors.update(
              sub,
              elapsedSec,
              s.activityPhase,
              phaseElapsedSec,
              s.lightingMode,
              s.drainedPops,
              currentDeckLift
            );
          }
        }

        currentDaylightMix = dampValue(currentDaylightMix, targetDaylightMix, 9.5, visualDt);
        warTableReliefMat.uniforms.uDaylightMix.value = currentDaylightMix;
        ambientDomeMat.uniforms.uDaylightMix.value = currentDaylightMix;

        currentDeckLift = dampValue(currentDeckLift, targetDeckLift, 9.0, visualDt);
        deckGroup.position.y = currentDeckLift;

        warTableReliefMat.uniforms.uTime.value = elapsedSec;
        nominalPacketMat.uniforms.uTime.value = elapsedSec;
        failoverPacketMat.uniforms.uTime.value = elapsedSec;
        hijackPacketMat.uniforms.uTime.value = elapsedSec;
        rpkiShieldMat.uniforms.uTime.value = elapsedSec;
        hijackVortexMat.uniforms.uTime.value = elapsedSec;

        if (sweepClockRef.current.active) {
          sweepClockRef.current.elapsed += dt || 0.032;
          const prog = sweepClockRef.current.elapsed / 2.2;
          if (prog >= 1.0) {
            sweepClockRef.current.active = false;
            warTableReliefMat.uniforms.uRpkiSweepActive.value = 0.0;
          } else {
            warTableReliefMat.uniforms.uRpkiSweepActive.value = 1.0 - prog * 0.65;
            warTableReliefMat.uniforms.uRpkiSweepRadius.value = prog * 1.45;
          }
        }

        rogueSpire.rotation.y = elapsedSec * 1.65;
        vortexRingA.rotation.z = elapsedSec * 2.1;
        vortexRingB.rotation.z = -elapsedSec * 1.3;
        vortexFunnel.rotation.y = -elapsedSec * 1.9;

        if (tourStateRef.current.active) {
          if (s.motionPaused) {
            tourLastNowMsRef.current = nowMs;
          } else {
            const wallDtSec =
              runtime.renderTier === "balanced-swiftshader"
                ? Math.min(1.5, Math.max(visualDt, (nowMs - tourLastNowMsRef.current) * 0.001))
                : Math.min(0.05, dt > 0 ? dt : 0.016);
            tourLastNowMsRef.current = nowMs;
            let rem = wallDtSec;
            while (rem > 1e-5) {
              const step = rem > 0.05 ? 0.05 : rem;
              rem -= step;
              const stepped = advanceGuidedTour(tourStateRef.current, step);
              tourStateRef.current = stepped.state;
              if (stepped.stopChanged) {
                callbacksRef.current.onTourStopChange?.(stepped.activeStop.index);
              }
            }
          }
          evaluateGuidedTourPose(tourStateRef.current, tourPoseScratch);
          camPosCur.set(tourPoseScratch.posX, tourPoseScratch.posY, tourPoseScratch.posZ);
          camLookCur.set(
            tourPoseScratch.lookX,
            tourPoseScratch.lookY + currentDeckLift * 0.4,
            tourPoseScratch.lookZ
          );
        } else {
          const spec = CAMERA_PRESETS[s.cameraPreset];
          scratch.vec3A.set(spec.look[0], spec.look[1] + currentDeckLift * 0.4, spec.look[2]);
          scratch.vec3B.set(
            spec.pos[0] - spec.look[0],
            spec.pos[1] - spec.look[1],
            spec.pos[2] - spec.look[2]
          );
          scratch.vec3B.multiplyScalar(zoomScaleRef.current);

          const yaw = orbitYawRef.current;
          const cosY = Math.cos(yaw);
          const sinY = Math.sin(yaw);
          const rx = scratch.vec3B.x * cosY + scratch.vec3B.z * sinY;
          const rz = -scratch.vec3B.x * sinY + scratch.vec3B.z * cosY;
          scratch.vec3B.set(rx, Math.max(2.1, scratch.vec3B.y + orbitPitchRef.current * 8.5), rz);
          scratch.vec3C.copy(scratch.vec3A).add(scratch.vec3B);

          dampVector3(camPosCur, scratch.vec3C, 9.0, visualDt);
          dampVector3(camLookCur, scratch.vec3A, 9.0, visualDt);
        }
        camera.position.copy(camPosCur);
        camera.lookAt(camLookCur);
        camera.updateMatrixWorld();
        updateCalloutDomPosition(scratch.vec3D);
      });

      return () => {
        domEl.removeEventListener("pointerdown", onPointerDown);
        domEl.removeEventListener("pointermove", onPointerMove);
        domEl.removeEventListener("pointerup", onPointerUp);
        domEl.removeEventListener("pointerleave", onPointerLeave);
        domEl.removeEventListener("wheel", onWheel);
        livingActors.dispose();
        runtime.dispose();
        runtimeRef.current = null;
        syncSceneFnRef.current = null;
        updateCalloutDomRef.current = null;
      };
    }, []);

    return (
      <div className="wartable-canvas-wrap">
        <div
          ref={mountRef}
          className="wartable-canvas-mount"
          role="img"
          aria-label="Interactive 3D Curved 110-deg NORAD BGP Anycast & RPKI War-Table"
        />

        {calloutPin && (
          <div ref={calloutLayerRef} className="stage-callout-layer" aria-live="polite">
            <svg className="stage-callout-leader" aria-hidden="true">
              <line
                ref={calloutLineRef}
                x1={calloutPin.anchorX}
                y1={calloutPin.anchorY}
                x2={calloutPin.cardX < calloutPin.anchorX ? calloutPin.cardX + 224 : calloutPin.cardX}
                y2={calloutPin.cardY + 26}
                stroke={
                  calloutPin.tone === "crimson"
                    ? "#ef4444"
                    : calloutPin.tone === "amber"
                    ? "#f59e0b"
                    : "#10b981"
                }
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <circle
                ref={calloutDotRef}
                cx={calloutPin.anchorX}
                cy={calloutPin.anchorY}
                r="4"
                fill={
                  calloutPin.tone === "crimson"
                    ? "#ef4444"
                    : calloutPin.tone === "amber"
                    ? "#f59e0b"
                    : "#10b981"
                }
              />
            </svg>
            <div
              ref={calloutCardRef}
              className={`stage-callout-card tone-${calloutPin.tone}`}
              style={{ left: `${calloutPin.cardX}px`, top: `${calloutPin.cardY}px` }}
            >
              <div className="callout-head">
                <span className="callout-title">{calloutPin.title}</span>
                <span className={`callout-badge badge-${calloutPin.tone}`}>{calloutPin.badge}</span>
              </div>
              <div className="callout-sub">{calloutPin.subtitle}</div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
