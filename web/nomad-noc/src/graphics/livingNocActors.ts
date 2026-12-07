import * as THREE from "three";
import { BACKBONE_LINKS, DEFAULT_ROGUE_AS, GLOBAL_POPS } from "../engine/topology";
import {
  evaluateNocChoreography,
  type NocActivityPhaseId,
} from "../engines/nocActivityDirector";
import type { DisposableRegistry } from "./proceduralPbrFoundry";
import { dampValue } from "./studioStageRuntime";
import { latLonToWarTable } from "./warTableReliefTexture";

export interface LivingNocActorsOptions {
  readonly registry: DisposableRegistry;
  readonly popWorldPositions: ReadonlyMap<string, THREE.Vector3>;
}

export interface LivingNocActorsRig {
  readonly floorGroup: THREE.Group;
  readonly deckOverlayGroup: THREE.Group;
  update(
    dt: number,
    elapsedSec: number,
    phase: NocActivityPhaseId,
    phaseElapsedSec: number,
    lightingMode: "nocturne" | "daylight",
    drainedPops?: readonly string[],
    deckLift?: number
  ): void;
  dispose(): void;
}

interface PacketTrack {
  readonly curve: THREE.QuadraticBezierCurve3;
  readonly phaseOffset: number;
  readonly speed: number;
  readonly reverse: boolean;
}

interface RpkiOpticalTurretRig {
  readonly root: THREE.Group;
  readonly yawGroup: THREE.Group;
  readonly pitchGroup: THREE.Group;
  readonly outerGimbalRing: THREE.Mesh;
  readonly innerCalibrationArc: THREE.Mesh;
  readonly muzzleGlowCore: THREE.Mesh;
  readonly basePos: THREE.Vector3;
  readonly pivotHeight: number;
  readonly barrelLength: number;
  yaw: number;
  pitch: number;
}

interface RouteConsoleRig {
  readonly root: THREE.Group;
  readonly sealPrism: THREE.Mesh;
  readonly gyroOuter: THREE.Mesh;
  readonly gyroInner: THREE.Mesh;
  readonly screenMat: THREE.MeshStandardMaterial;
  readonly prismMat: THREE.MeshStandardMaterial;
  readonly trimAccentMat: THREE.MeshStandardMaterial;
}

interface LeoSatelliteRig {
  readonly root: THREE.Group;
  readonly bodyGroup: THREE.Group;
  readonly center: THREE.Vector3;
  readonly ampX: number;
  readonly ampY: number;
  readonly ampZ: number;
  readonly speed: number;
  readonly phaseOffset: number;
  readonly nominalPop: string;
  readonly failoverPop: string;
  readonly downlinkCore: THREE.Mesh;
  readonly downlinkSheath: THREE.Mesh;
  readonly currentTargetPos: THREE.Vector3;
  readonly worldPos: THREE.Vector3;
}

interface InterceptorDroneRig {
  readonly root: THREE.Group;
  readonly hexChassis: THREE.Group;
  readonly innerGyroRing: THREE.Mesh;
  readonly emitterCore: THREE.Mesh;
  readonly withdrawPulseRing: THREE.Mesh;
  readonly withdrawPulseMat: THREE.MeshBasicMaterial;
  readonly scanBeam: THREE.Mesh;
  readonly position: THREE.Vector3;
  readonly targetPos: THREE.Vector3;
  readonly phaseOffset: number;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

function buildHighArc(
  start: THREE.Vector3,
  end: THREE.Vector3,
  apexLift: number
): THREE.QuadraticBezierCurve3 {
  const mid = start.clone().lerp(end, 0.5);
  const span = start.distanceTo(end);
  mid.y += Math.min(2.65, 0.58 + span * 0.145) + apexLift;
  return new THREE.QuadraticBezierCurve3(start, mid, end);
}

function shortestAngleDiff(current: number, target: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

function mergeSimpleBufferGeometries(geos: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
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

/**
 * Pure DataTexture (Node + WebGL2 safe) depicting a crisp illuminated RPKI ROA / ASPA
 * cryptographic route-reflector display with matrix cells, ROA seal ring, and waveform.
 */
function bakeTelemetryScreenTexture(width = 128, height = 88): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const o = (y * width + x) * 4;

      let r = 14;
      let g = 28;
      let b = 46;

      const border = x < 3 || x >= width - 3 || y < 3 || y >= height - 3;
      if (border) {
        r = 175;
        g = 228;
        b = 255;
      } else {
        if (x % 16 === 0 || y % 14 === 0) {
          r += 16;
          g += 30;
          b += 44;
        }

        // Top header band (RPKI VRP / ASPA Validation)
        if (v > 0.8 && v < 0.92 && u > 0.08 && u < 0.92) {
          r = 155;
          g = 232;
          b = 255;
        }

        // Left cryptographic ROA rosette badge
        const dx = (u - 0.24) * 1.35;
        const dy = v - 0.48;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.13 && dist < 0.185) {
          r = 228;
          g = 255;
          b = 255;
        } else if (dist < 0.075) {
          r = 188;
          g = 248;
          b = 255;
        }

        // Right cryptographic prefix table bars
        if (u > 0.46 && u < 0.9) {
          const barRow = Math.floor(((v - 0.18) / 0.56) * 5);
          const barFrac = (((v - 0.18) / 0.56) * 5) % 1;
          if (barRow >= 0 && barRow < 5 && barFrac > 0.22 && barFrac < 0.74) {
            const fillLimit = [0.82, 0.9, 0.7, 0.85, 0.77][barRow];
            if (u < fillLimit) {
              r = 200;
              g = 246;
              b = 255;
            }
          }
        }

        // Bottom live optical telemetry waveform
        const waveY = 0.13 + 0.042 * Math.sin(u * Math.PI * 8);
        if (Math.abs(v - waveY) < 0.022 && u > 0.08 && u < 0.92) {
          r = 244;
          g = 255;
          b = 255;
        }
      }

      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pure DataTexture (Node + WebGL2 safe) depicting high-contrast dark sapphire photovoltaic
 * solar wing wafers with precision silver busbars and champagne-gold edge interconnects.
 */
function bakeSolarArrayTexture(width = 128, height = 64): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const border = x < 2 || x >= width - 2 || y < 2 || y >= height - 2;
      const cellGrid = x % 16 === 0 || y % 16 === 0;
      const microBus = y % 8 === 4;

      if (border) {
        data[o] = 216;
        data[o + 1] = 172;
        data[o + 2] = 86;
      } else if (cellGrid) {
        data[o] = 165;
        data[o + 1] = 205;
        data[o + 2] = 238;
      } else if (microBus) {
        data[o] = 36;
        data[o + 1] = 84;
        data[o + 2] = 152;
      } else {
        data[o] = 15;
        data[o + 1] = 44;
        data[o + 2] = 98;
      }
      data[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function orientBeamMesh(
  mesh: THREE.Mesh,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radiusScale: number,
  tmpDir: THREE.Vector3,
  tmpMid: THREE.Vector3,
  tmpQuat: THREE.Quaternion
): void {
  tmpDir.subVectors(end, start);
  const len = tmpDir.length();
  if (len < 0.01) {
    mesh.visible = false;
    return;
  }
  tmpMid.addVectors(start, end).multiplyScalar(0.5);
  tmpDir.multiplyScalar(1 / len);
  tmpQuat.setFromUnitVectors(UP_AXIS, tmpDir);
  mesh.position.copy(tmpMid);
  mesh.quaternion.copy(tmpQuat);
  mesh.scale.set(radiusScale, len, radiusScale);
}

export function createLivingNocActors(options: LivingNocActorsOptions): LivingNocActorsRig {
  const { registry, popWorldPositions } = options;

  const floorGroup = new THREE.Group();
  floorGroup.name = "autonomous-noc-floor-actors";
  const deckOverlayGroup = new THREE.Group();
  deckOverlayGroup.name = "autonomous-noc-deck-actors";

  // ---------------------------------------------------------------------------
  // Shared Museum-Grade Hardware Materials (ZERO PointLights!)
  // Brushed obsidian titanium, champagne brass, frosted sapphire glass & optical cores
  // ---------------------------------------------------------------------------
  const obsidianTitaniumMat = new THREE.MeshStandardMaterial({
    color: "#152035",
    emissive: "#0b1526",
    emissiveIntensity: 0.24,
    roughness: 0.3,
    metalness: 0.84,
  });
  const brushedTitaniumMat = new THREE.MeshStandardMaterial({
    color: "#8fa5bd",
    emissive: "#1e324a",
    emissiveIntensity: 0.18,
    roughness: 0.24,
    metalness: 0.88,
  });
  const champagneBrassMat = new THREE.MeshStandardMaterial({
    color: "#dfb058",
    emissive: "#694612",
    emissiveIntensity: 0.24,
    roughness: 0.2,
    metalness: 0.92,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: "#f2c14e",
    emissive: "#7c530e",
    emissiveIntensity: 0.32,
    roughness: 0.26,
    metalness: 0.94,
  });
  const sapphireLensMat = new THREE.MeshStandardMaterial({
    color: "#7dd3fc",
    emissive: "#0ea5e9",
    emissiveIntensity: 1.75,
    roughness: 0.1,
    metalness: 0.28,
    transparent: true,
    opacity: 0.9,
  });
  const shadowDiscMat = new THREE.MeshBasicMaterial({
    color: "#020612",
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  // Dynamic optical accent materials driven smoothly by the 4 choreography phases
  const turretAccentMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#38bdf8",
    emissiveIntensity: 2.3,
    roughness: 0.16,
    metalness: 0.3,
  });
  const laserCoreMat = new THREE.MeshBasicMaterial({
    color: "#e0f2fe",
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserSheathMat = new THREE.MeshBasicMaterial({
    color: "#38bdf8",
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fenceBeamMat = new THREE.MeshStandardMaterial({
    color: "#fca5a5",
    emissive: "#ef4444",
    emissiveIntensity: 2.8,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0.94,
  });
  const fenceVeilMat = new THREE.MeshBasicMaterial({
    color: "#ef4444",
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const solarTex = bakeSolarArrayTexture(128, 64);
  registry.track(solarTex);
  const solarWingMat = new THREE.MeshStandardMaterial({
    map: solarTex,
    color: "#93c5fd",
    emissive: "#1d4ed8",
    emissiveMap: solarTex,
    emissiveIntensity: 0.72,
    roughness: 0.2,
    metalness: 0.68,
  });
  const leoDownlinkCoreMat = new THREE.MeshBasicMaterial({
    color: "#fef08a",
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const leoDownlinkSheathMat = new THREE.MeshBasicMaterial({
    color: "#f59e0b",
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const leoIslMat = new THREE.MeshBasicMaterial({
    color: "#fcd34d",
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const droneCoreMat = new THREE.MeshStandardMaterial({
    color: "#7dd3fc",
    emissive: "#38bdf8",
    emissiveIntensity: 2.6,
    roughness: 0.14,
    metalness: 0.24,
  });
  const droneScanBeamMat = new THREE.MeshBasicMaterial({
    color: "#38bdf8",
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Shared Unit Cylinder Geometry for all optical laser beams, satellite downlinks & ISLs
  const unitBeamGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 8, 1, true);

  // ---------------------------------------------------------------------------
  // 1A. Primary Foreground Hero Actor — Twin RPKI ROA Laser-Fence Optical Turrets
  //     Mounted on perimeter plinths at NW (-3.85, 0.10, -3.05) & NE (+4.45, 0.10, -2.90)
  //     r = 14.18 / 14.21 > 13.24 -> ZERO War-Table deck clipping!
  // ---------------------------------------------------------------------------
  const turretShadowGeo = new THREE.CircleGeometry(1.28, 24);
  turretShadowGeo.rotateX(-Math.PI / 2);
  const plinthBaseGeo = new THREE.CylinderGeometry(1.04, 1.22, 0.36, 8);
  const plinthCollarGeo = new THREE.CylinderGeometry(0.88, 0.98, 0.14, 8);
  const plinthStatusRingGeo = new THREE.TorusGeometry(0.95, 0.036, 8, 32);
  plinthStatusRingGeo.rotateX(Math.PI / 2);
  const pedestalColGeo = new THREE.CylinderGeometry(0.46, 0.64, 1.97, 12);
  const buttressFinGeo = new THREE.BoxGeometry(0.14, 1.84, 0.34);
  const buttressBrassEdgeGeo = new THREE.BoxGeometry(0.055, 1.78, 0.07);
  const bearingCollarGeo = new THREE.CylinderGeometry(0.68, 0.72, 0.22, 24);
  const bearingGearRingGeo = new THREE.TorusGeometry(0.71, 0.044, 8, 32);
  bearingGearRingGeo.rotateX(Math.PI / 2);

  const yawDeckGeo = new THREE.CylinderGeometry(0.6, 0.66, 0.22, 16);
  const yokeArmGeo = new THREE.BoxGeometry(0.2, 1.08, 0.44);
  const yokeBrassRailGeo = new THREE.BoxGeometry(0.05, 1.0, 0.48);
  const trunnionCapGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 16);
  trunnionCapGeo.rotateZ(Math.PI / 2);
  const radiatorPackGeo = new THREE.BoxGeometry(0.68, 0.46, 0.24);

  const barrelBodyGeo = new THREE.CylinderGeometry(0.38, 0.44, 1.22, 8);
  barrelBodyGeo.rotateX(Math.PI / 2);
  const barrelShroudGeo = new THREE.CylinderGeometry(0.31, 0.39, 0.46, 8);
  barrelShroudGeo.rotateX(Math.PI / 2);
  const barrelCoolRingGeo = new THREE.TorusGeometry(0.42, 0.03, 8, 24);
  const collimatorProngGeo = new THREE.BoxGeometry(0.055, 0.055, 0.34);
  const sapphireDomeGeo = new THREE.IcosahedronGeometry(0.25, 1);
  const muzzleCoreGeo = new THREE.OctahedronGeometry(0.125, 0);
  const outerGimbalGeo = new THREE.TorusGeometry(0.57, 0.024, 8, 32);
  const innerCalibArcGeo = new THREE.TorusGeometry(0.46, 0.022, 8, 28, Math.PI * 1.42);
  const vernierPipGeo = new THREE.BoxGeometry(0.065, 0.065, 0.065);

  const buildRpkiOpticalTurret = (
    name: string,
    x: number,
    y: number,
    z: number,
    initialYaw: number
  ): RpkiOpticalTurretRig => {
    const root = new THREE.Group();
    root.name = name;
    root.position.set(x, y, z);
    floorGroup.add(root);

    const shadow = new THREE.Mesh(turretShadowGeo, shadowDiscMat);
    shadow.position.y = 0.015;
    shadow.userData.tvtIgnoreLos = true;
    root.add(shadow);

    const plinthBase = new THREE.Mesh(plinthBaseGeo, obsidianTitaniumMat);
    plinthBase.position.y = 0.18;
    plinthBase.castShadow = true;
    plinthBase.receiveShadow = true;
    root.add(plinthBase);

    const plinthCollar = new THREE.Mesh(plinthCollarGeo, champagneBrassMat);
    plinthCollar.position.y = 0.43;
    root.add(plinthCollar);

    const plinthRing = new THREE.Mesh(plinthStatusRingGeo, turretAccentMat);
    plinthRing.position.y = 0.5;
    root.add(plinthRing);

    const pedestal = new THREE.Mesh(pedestalColGeo, brushedTitaniumMat);
    pedestal.position.y = 1.48;
    pedestal.castShadow = true;
    root.add(pedestal);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const fin = new THREE.Mesh(buttressFinGeo, obsidianTitaniumMat);
      fin.position.set(Math.sin(a) * 0.52, 1.44, Math.cos(a) * 0.52);
      fin.rotation.y = a;
      root.add(fin);

      const brassTrim = new THREE.Mesh(buttressBrassEdgeGeo, champagneBrassMat);
      brassTrim.position.set(Math.sin(a) * 0.69, 1.44, Math.cos(a) * 0.69);
      brassTrim.rotation.y = a;
      root.add(brassTrim);
    }

    const bearingCollar = new THREE.Mesh(bearingCollarGeo, obsidianTitaniumMat);
    bearingCollar.position.y = 2.53;
    root.add(bearingCollar);

    const bearingGear = new THREE.Mesh(bearingGearRingGeo, champagneBrassMat);
    bearingGear.position.y = 2.57;
    root.add(bearingGear);

    // Azimuth Yaw Turret
    const yawGroup = new THREE.Group();
    yawGroup.position.y = 2.67;
    yawGroup.rotation.y = initialYaw;
    root.add(yawGroup);

    const yawDeck = new THREE.Mesh(yawDeckGeo, brushedTitaniumMat);
    yawDeck.position.y = 0.11;
    yawGroup.add(yawDeck);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(yokeArmGeo, obsidianTitaniumMat);
      arm.position.set(side * 0.56, 0.66, 0);
      arm.castShadow = true;
      yawGroup.add(arm);

      const rail = new THREE.Mesh(yokeBrassRailGeo, champagneBrassMat);
      rail.position.set(side * 0.67, 0.66, 0);
      yawGroup.add(rail);

      const trunnion = new THREE.Mesh(trunnionCapGeo, champagneBrassMat);
      trunnion.position.set(side * 0.68, 1.05, 0);
      yawGroup.add(trunnion);
    }

    const radiator = new THREE.Mesh(radiatorPackGeo, champagneBrassMat);
    radiator.position.set(0, 0.44, -0.45);
    yawGroup.add(radiator);

    // Elevation Optical Barrel Cradle (local +Z aims directly at target)
    const pitchGroup = new THREE.Group();
    pitchGroup.position.set(0, 1.05, 0);
    yawGroup.add(pitchGroup);

    const barrelBody = new THREE.Mesh(barrelBodyGeo, obsidianTitaniumMat);
    barrelBody.position.z = 0.04;
    barrelBody.castShadow = true;
    pitchGroup.add(barrelBody);

    for (const zRing of [-0.32, 0.02, 0.36]) {
      const ring = new THREE.Mesh(barrelCoolRingGeo, champagneBrassMat);
      ring.position.z = zRing;
      pitchGroup.add(ring);
    }

    const shroud = new THREE.Mesh(barrelShroudGeo, brushedTitaniumMat);
    shroud.position.z = 0.72;
    pitchGroup.add(shroud);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const prong = new THREE.Mesh(collimatorProngGeo, champagneBrassMat);
      prong.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.92);
      pitchGroup.add(prong);
    }

    const sapphireDome = new THREE.Mesh(sapphireDomeGeo, sapphireLensMat);
    sapphireDome.scale.set(1.0, 1.0, 0.56);
    sapphireDome.position.z = 0.92;
    pitchGroup.add(sapphireDome);

    const muzzleGlowCore = new THREE.Mesh(muzzleCoreGeo, turretAccentMat);
    muzzleGlowCore.position.z = 0.96;
    pitchGroup.add(muzzleGlowCore);

    const outerGimbalRing = new THREE.Mesh(outerGimbalGeo, champagneBrassMat);
    outerGimbalRing.position.z = 0.86;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const pip = new THREE.Mesh(vernierPipGeo, turretAccentMat);
      pip.position.set(Math.cos(a) * 0.57, Math.sin(a) * 0.57, 0);
      outerGimbalRing.add(pip);
    }
    pitchGroup.add(outerGimbalRing);

    const innerCalibrationArc = new THREE.Mesh(innerCalibArcGeo, turretAccentMat);
    innerCalibrationArc.position.z = 0.91;
    pitchGroup.add(innerCalibrationArc);

    return {
      root,
      yawGroup,
      pitchGroup,
      outerGimbalRing,
      innerCalibrationArc,
      muzzleGlowCore,
      basePos: new THREE.Vector3(x, y, z),
      pivotHeight: 3.72,
      barrelLength: 1.04,
      yaw: initialYaw,
      pitch: 0.18,
    };
  };

  const turretNW = buildRpkiOpticalTurret("rpki-turret-nw", -3.85, 0.1, -3.05, 0.52);
  const turretNE = buildRpkiOpticalTurret("rpki-turret-ne", 4.45, 0.1, -2.9, -0.58);

  // Twin Primary RPKI Optical Verification / Quarantine Laser Beams (core + additive sheath)
  const makeLaserPair = (name: string) => {
    const core = new THREE.Mesh(unitBeamGeo, laserCoreMat);
    core.name = `${name}-core`;
    core.userData.tvtIgnoreLos = true;
    floorGroup.add(core);

    const sheath = new THREE.Mesh(unitBeamGeo, laserSheathMat);
    sheath.name = `${name}-sheath`;
    sheath.userData.tvtIgnoreLos = true;
    floorGroup.add(sheath);
    return { core, sheath };
  };
  const laserNW = makeLaserPair("rpki-laser-nw");
  const laserNE = makeLaserPair("rpki-laser-ne");

  // ---------------------------------------------------------------------------
  // 1B. Cryptographic Route-Reflector Validation Console beside NW Hero Turret
  //     Positioned at (-1.80, 0.10, -3.55) -> r = 14.26 > 13.24 (ZERO deck clip!)
  // ---------------------------------------------------------------------------
  const consoleTex = bakeTelemetryScreenTexture(128, 88);
  registry.track(consoleTex);

  const buildRouteReflectorConsole = (): RouteConsoleRig => {
    const root = new THREE.Group();
    root.name = "rpki-route-console";
    root.position.set(-1.8, 0.1, -3.55);
    root.rotation.y = 0.18;
    floorGroup.add(root);

    const screenMat = new THREE.MeshStandardMaterial({
      map: consoleTex,
      color: "#38bdf8",
      emissive: "#38bdf8",
      emissiveMap: consoleTex,
      emissiveIntensity: 2.1,
      roughness: 0.14,
      metalness: 0.1,
    });
    const prismMat = new THREE.MeshStandardMaterial({
      color: "#6ee7b7",
      emissive: "#10b981",
      emissiveIntensity: 2.5,
      roughness: 0.12,
      metalness: 0.25,
    });
    const trimAccentMat = new THREE.MeshStandardMaterial({
      color: "#38bdf8",
      emissive: "#38bdf8",
      emissiveIntensity: 2.0,
      roughness: 0.2,
      metalness: 0.3,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.28, 0.92), obsidianTitaniumMat);
    base.position.y = 0.14;
    base.receiveShadow = true;
    root.add(base);

    const baseRim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.06, 0.98), champagneBrassMat);
    baseRim.position.y = 0.3;
    root.add(baseRim);

    const stanchionGeo = new THREE.BoxGeometry(0.24, 2.3, 0.42);
    for (const sx of [-0.52, 0.52]) {
      const col = new THREE.Mesh(stanchionGeo, brushedTitaniumMat);
      col.position.set(sx, 1.45, -0.06);
      col.castShadow = true;
      root.add(col);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.05, 0.46), trimAccentMat);
      stripe.position.set(sx, 1.45, -0.06);
      root.add(stripe);
    }

    // Sloped obsidian-and-brass cryptographic deck
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.14, 0.84), obsidianTitaniumMat);
    desk.position.set(0, 2.66, 0.06);
    desk.rotation.x = 0.16;
    desk.castShadow = true;
    root.add(desk);

    const deskTrim = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.05, 0.07), champagneBrassMat);
    deskTrim.position.set(0, 2.62, 0.47);
    root.add(deskTrim);

    // Tri-panel RPKI ROA / ASPA Display Array
    const centerFrame = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.64, 0.06), obsidianTitaniumMat);
    centerFrame.position.set(0, 3.24, -0.16);
    centerFrame.rotation.x = -0.14;
    root.add(centerFrame);

    const centerScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.54), screenMat);
    centerScreen.position.z = 0.036;
    centerFrame.add(centerScreen);

    const wingFrameGeo = new THREE.BoxGeometry(0.68, 0.52, 0.055);
    const wingScreenGeo = new THREE.PlaneGeometry(0.6, 0.44);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(wingFrameGeo, obsidianTitaniumMat);
      wing.position.set(side * 0.84, 3.18, -0.04);
      wing.rotation.set(-0.14, side * -0.34, 0);
      root.add(wing);

      const wingScreen = new THREE.Mesh(wingScreenGeo, screenMat);
      wingScreen.position.z = 0.033;
      wing.add(wingScreen);

      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.07), champagneBrassMat);
      bracket.position.y = 0.27;
      wing.add(bracket);
    }

    // Floating Cryptographic ROA Seal Prism & Gyroscopic Brass Rings above Console
    const sealPrism = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), prismMat);
    sealPrism.position.set(0, 4.14, -0.12);
    sealPrism.scale.set(0.88, 1.32, 0.88);
    root.add(sealPrism);

    const gyroOuter = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.024, 8, 32), champagneBrassMat);
    gyroOuter.position.set(0, 4.14, -0.12);
    gyroOuter.rotation.x = Math.PI * 0.35;
    root.add(gyroOuter);

    const gyroInner = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 8, 28), trimAccentMat);
    gyroInner.position.set(0, 4.14, -0.12);
    gyroInner.rotation.y = Math.PI * 0.25;
    root.add(gyroInner);

    return {
      root,
      sealPrism,
      gyroOuter,
      gyroInner,
      screenMat,
      prismMat,
      trimAccentMat,
    };
  };

  const routeConsole = buildRouteReflectorConsole();

  // ---------------------------------------------------------------------------
  // 1C. Hexagonal RPKI ROA Laser-Fence Containment Perimeter around AS64512
  // ---------------------------------------------------------------------------
  const rogueSurfInit = latLonToWarTable(DEFAULT_ROGUE_AS.latitude, DEFAULT_ROGUE_AS.longitude, 0.04);
  const roguePos = new THREE.Vector3(rogueSurfInit.x, rogueSurfInit.y, rogueSurfInit.z);

  const laserFenceGroup = new THREE.Group();
  laserFenceGroup.name = "rpki-laser-fence";
  laserFenceGroup.position.copy(roguePos);
  deckOverlayGroup.add(laserFenceGroup);

  const fenceRadius = 1.18;
  const fencePostGeo = new THREE.CylinderGeometry(0.032, 0.044, 1.48, 6);
  const fenceCapGeo = new THREE.OctahedronGeometry(0.068, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const px = Math.cos(a) * fenceRadius;
    const pz = Math.sin(a) * fenceRadius;
    const post = new THREE.Mesh(fencePostGeo, brushedTitaniumMat);
    post.position.set(px, 0.74, pz);
    post.userData.tvtIgnoreLos = true;
    laserFenceGroup.add(post);

    const emitterCap = new THREE.Mesh(fenceCapGeo, fenceBeamMat);
    emitterCap.position.set(px, 1.5, pz);
    emitterCap.userData.tvtIgnoreLos = true;
    laserFenceGroup.add(emitterCap);
  }

  const fenceRingLow = new THREE.Mesh(
    new THREE.TorusGeometry(fenceRadius, 0.028, 6, 6),
    fenceBeamMat
  );
  fenceRingLow.rotation.x = Math.PI / 2;
  fenceRingLow.position.y = 0.56;
  fenceRingLow.userData.tvtIgnoreLos = true;
  laserFenceGroup.add(fenceRingLow);

  const fenceRingMid = new THREE.Mesh(
    new THREE.TorusGeometry(fenceRadius, 0.024, 6, 6),
    fenceBeamMat
  );
  fenceRingMid.rotation.x = Math.PI / 2;
  fenceRingMid.position.y = 1.02;
  fenceRingMid.userData.tvtIgnoreLos = true;
  laserFenceGroup.add(fenceRingMid);

  const fenceRingHigh = new THREE.Mesh(
    new THREE.TorusGeometry(fenceRadius, 0.032, 6, 6),
    fenceBeamMat
  );
  fenceRingHigh.rotation.x = Math.PI / 2;
  fenceRingHigh.position.y = 1.46;
  fenceRingHigh.userData.tvtIgnoreLos = true;
  laserFenceGroup.add(fenceRingHigh);

  const fenceVeil = new THREE.Mesh(
    new THREE.CylinderGeometry(fenceRadius, fenceRadius, 1.38, 6, 1, true),
    fenceVeilMat
  );
  fenceVeil.position.y = 0.76;
  fenceVeil.userData.tvtIgnoreLos = true;
  laserFenceGroup.add(fenceVeil);

  // ---------------------------------------------------------------------------
  // 2. Dynamic Orbital Actors — 3 Orbiting LEO Backbone Relay Satellites
  //    Gold-foil MLI bus + dark-sapphire solar wings + hairline golden downlinks
  //    + Inter-Satellite Optical Laser Links (ISL)
  // ---------------------------------------------------------------------------
  const satBusGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.62, 6);
  satBusGeo.rotateZ(Math.PI / 2);
  const satCapGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.08, 6);
  satCapGeo.rotateZ(Math.PI / 2);
  const satWingGeo = new THREE.BoxGeometry(1.36, 0.026, 0.4);
  const satSparGeo = new THREE.BoxGeometry(1.42, 0.038, 0.048);
  const satDishGeo = new THREE.CylinderGeometry(0.085, 0.165, 0.22, 12);
  const satEmitterGeo = new THREE.SphereGeometry(0.07, 10, 8);
  const satFinGeo = new THREE.BoxGeometry(0.18, 0.2, 0.035);

  const leoSpecs: readonly {
    readonly name: string;
    readonly center: readonly [number, number, number];
    readonly ampX: number;
    readonly ampY: number;
    readonly ampZ: number;
    readonly speed: number;
    readonly phaseOffset: number;
    readonly nominalPop: string;
    readonly failoverPop: string;
  }[] = [
    {
      name: "leo-satellite-0",
      center: [-5.65, 5.75, -0.45],
      ampX: 1.15,
      ampY: 0.24,
      ampZ: 0.65,
      speed: 0.24,
      phaseOffset: 0.2,
      nominalPop: "IAD",
      failoverPop: "SJC",
    },
    {
      name: "leo-satellite-1",
      center: [0.15, 6.2, -1.65],
      ampX: 1.35,
      ampY: 0.22,
      ampZ: 0.6,
      speed: 0.21,
      phaseOffset: 0.0,
      nominalPop: "FRA",
      failoverPop: "LON",
    },
    {
      name: "leo-satellite-2",
      center: [5.85, 5.75, -0.35],
      ampX: 1.15,
      ampY: 0.24,
      ampZ: 0.65,
      speed: 0.23,
      phaseOffset: -0.25,
      nominalPop: "TYO",
      failoverPop: "SIN",
    },
  ];

  const leoSatellites: LeoSatelliteRig[] = leoSpecs.map((spec) => {
    const root = new THREE.Group();
    root.name = spec.name;
    floorGroup.add(root);

    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const bus = new THREE.Mesh(satBusGeo, goldFoilMat);
    bodyGroup.add(bus);

    for (const sx of [-0.34, 0.34]) {
      const cap = new THREE.Mesh(satCapGeo, obsidianTitaniumMat);
      cap.position.x = sx;
      bodyGroup.add(cap);
    }

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(satWingGeo, solarWingMat);
      wing.position.set(side * 1.06, 0.02, 0);
      wing.rotation.x = 0.28;
      bodyGroup.add(wing);

      const spar = new THREE.Mesh(satSparGeo, champagneBrassMat);
      spar.position.set(side * 1.06, 0.02, 0);
      spar.rotation.x = 0.28;
      bodyGroup.add(spar);
    }

    const dorsalFin = new THREE.Mesh(satFinGeo, brushedTitaniumMat);
    dorsalFin.position.set(0, 0.3, 0);
    bodyGroup.add(dorsalFin);

    const ventralDish = new THREE.Mesh(satDishGeo, brushedTitaniumMat);
    ventralDish.position.set(0, -0.26, 0);
    bodyGroup.add(ventralDish);

    const emitter = new THREE.Mesh(satEmitterGeo, sapphireLensMat);
    emitter.position.set(0, -0.37, 0);
    bodyGroup.add(emitter);

    const downlinkCore = new THREE.Mesh(unitBeamGeo, leoDownlinkCoreMat);
    downlinkCore.userData.tvtIgnoreLos = true;
    floorGroup.add(downlinkCore);

    const downlinkSheath = new THREE.Mesh(unitBeamGeo, leoDownlinkSheathMat);
    downlinkSheath.userData.tvtIgnoreLos = true;
    floorGroup.add(downlinkSheath);

    const initPop = popWorldPositions.get(spec.nominalPop) ?? new THREE.Vector3(0, 2.2, 0);

    return {
      root,
      bodyGroup,
      center: new THREE.Vector3(...spec.center),
      ampX: spec.ampX,
      ampY: spec.ampY,
      ampZ: spec.ampZ,
      speed: spec.speed,
      phaseOffset: spec.phaseOffset,
      nominalPop: spec.nominalPop,
      failoverPop: spec.failoverPop,
      downlinkCore,
      downlinkSheath,
      currentTargetPos: initPop.clone().add(new THREE.Vector3(0, 1.18, 0)),
      worldPos: new THREE.Vector3(...spec.center),
    };
  });

  // Two Inter-Satellite Optical Laser Links (LEO-0 <-> LEO-1 and LEO-1 <-> LEO-2)
  const leoIslMeshA = new THREE.Mesh(unitBeamGeo, leoIslMat);
  leoIslMeshA.name = "leo-isl-west";
  leoIslMeshA.userData.tvtIgnoreLos = true;
  floorGroup.add(leoIslMeshA);

  const leoIslMeshB = new THREE.Mesh(unitBeamGeo, leoIslMat);
  leoIslMeshB.name = "leo-isl-east";
  leoIslMeshB.userData.tvtIgnoreLos = true;
  floorGroup.add(leoIslMeshB);

  // ---------------------------------------------------------------------------
  // 3A. Interactive Mitigation Hero Actors — 3 Autonomous Routing Interceptor Drones
  //     Faceted obsidian-and-brass hex-ring probes emitting cyan/gold BGP WITHDRAW rings
  // ---------------------------------------------------------------------------
  const droneHexOuterGeo = new THREE.TorusGeometry(0.42, 0.068, 6, 6);
  droneHexOuterGeo.rotateX(Math.PI / 2);
  const droneHexBrassGeo = new THREE.TorusGeometry(0.42, 0.025, 6, 6);
  droneHexBrassGeo.rotateX(Math.PI / 2);
  const droneWingletGeo = new THREE.BoxGeometry(0.28, 0.04, 0.11);
  const droneInnerGyroGeo = new THREE.TorusGeometry(0.25, 0.022, 8, 24);
  const droneCoreGeo = new THREE.OctahedronGeometry(0.145, 0);
  const dronePulseRingGeo = new THREE.RingGeometry(0.28, 0.39, 24);
  dronePulseRingGeo.rotateX(-Math.PI / 2);

  const interceptorDrones: InterceptorDroneRig[] = [0, 1, 2].map((idx) => {
    const root = new THREE.Group();
    root.name = `interceptor-drone-${idx}`;
    root.scale.setScalar(1.16);
    deckOverlayGroup.add(root);

    const hexChassis = new THREE.Group();
    root.add(hexChassis);

    const outerRing = new THREE.Mesh(droneHexOuterGeo, obsidianTitaniumMat);
    outerRing.castShadow = true;
    hexChassis.add(outerRing);

    const brassUpper = new THREE.Mesh(droneHexBrassGeo, champagneBrassMat);
    brassUpper.position.y = 0.052;
    hexChassis.add(brassUpper);

    const brassLower = new THREE.Mesh(droneHexBrassGeo, champagneBrassMat);
    brassLower.position.y = -0.052;
    hexChassis.add(brassLower);

    for (let w = 0; w < 3; w++) {
      const a = (w / 3) * Math.PI * 2;
      const fin = new THREE.Mesh(droneWingletGeo, brushedTitaniumMat);
      fin.position.set(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5);
      fin.rotation.y = -a;
      hexChassis.add(fin);
    }

    const innerGyroRing = new THREE.Mesh(droneInnerGyroGeo, droneCoreMat);
    innerGyroRing.rotation.x = Math.PI * 0.36;
    hexChassis.add(innerGyroRing);

    const emitterCore = new THREE.Mesh(droneCoreGeo, droneCoreMat);
    hexChassis.add(emitterCore);

    const withdrawPulseMat = new THREE.MeshBasicMaterial({
      color: "#38bdf8",
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const withdrawPulseRing = new THREE.Mesh(dronePulseRingGeo, withdrawPulseMat);
    withdrawPulseRing.position.y = -0.22;
    withdrawPulseRing.userData.tvtIgnoreLos = true;
    root.add(withdrawPulseRing);

    const scanBeam = new THREE.Mesh(unitBeamGeo, droneScanBeamMat);
    scanBeam.userData.tvtIgnoreLos = true;
    deckOverlayGroup.add(scanBeam);

    const startX = idx === 0 ? -3.4 : idx === 1 ? -0.3 : 3.6;
    const startZ = idx === 0 ? 1.0 : idx === 1 ? -1.4 : 1.1;
    const startPos = new THREE.Vector3(startX, 3.85, startZ);
    root.position.copy(startPos);

    return {
      root,
      hexChassis,
      innerGyroRing,
      emitterCore,
      withdrawPulseRing,
      withdrawPulseMat,
      scanBeam,
      position: startPos.clone(),
      targetPos: startPos.clone(),
      phaseOffset: idx * 2.094,
    };
  });


  // ---------------------------------------------------------------------------
  // 3. Animated Global Anycast Cyan Fiber Jets (InstancedMesh, 32 jets)
  // ---------------------------------------------------------------------------
  const jetGeo = new THREE.ConeGeometry(0.145, 0.58, 6);
  jetGeo.rotateX(Math.PI / 2); // Orient cone tip cleanly along +Z for lookAt tangent alignment

  const cyanJetMat = new THREE.MeshStandardMaterial({
    color: "#e0f2fe",
    emissive: "#0ea5e9",
    emissiveIntensity: 2.85,
    roughness: 0.14,
    metalness: 0.15,
    transparent: true,
    opacity: 0.98,
  });

  const cyanTracks: PacketTrack[] = [];
  for (let i = 0; i < BACKBONE_LINKS.length; i++) {
    const link = BACKBONE_LINKS[i];
    const a = popWorldPositions.get(link.sourcePop);
    const b = popWorldPositions.get(link.targetPop);
    if (!a || !b) continue;
    const start = a.clone().add(new THREE.Vector3(0, 1.05, 0));
    const end = b.clone().add(new THREE.Vector3(0, 1.05, 0));
    const curve = buildHighArc(start, end, 0.16);
    // 2 to 3 sleek jets per transoceanic backbone link (capped cleanly at 32)
    cyanTracks.push({ curve, phaseOffset: (i * 0.19) % 1, speed: 0.24 + (i % 3) * 0.04, reverse: false });
    cyanTracks.push({
      curve,
      phaseOffset: (i * 0.19 + 0.5) % 1,
      speed: 0.22 + ((i + 1) % 3) * 0.04,
      reverse: true,
    });
    if (cyanTracks.length < 32 && i < 8) {
      cyanTracks.push({
        curve,
        phaseOffset: (i * 0.31 + 0.25) % 1,
        speed: 0.28,
        reverse: i % 2 === 0,
      });
    }
  }

  const cyanJetsMesh = new THREE.InstancedMesh(jetGeo, cyanJetMat, cyanTracks.length);
  cyanJetsMesh.userData.tvtIgnoreLos = true;
  deckOverlayGroup.add(cyanJetsMesh);

  // ---------------------------------------------------------------------------
  // 4. Crimson Route-Hijack / Subsea-Cut Alert Beacon + Autonomous BGP Withdrawals
  // ---------------------------------------------------------------------------
  const fraPos = popWorldPositions.get("FRA") ?? new THREE.Vector3(0.07, 2.13, -1.12);
  const sinPos = popWorldPositions.get("SIN") ?? new THREE.Vector3(4.31, 1.72, 3.94);
  const lonPos = popWorldPositions.get("LON") ?? new THREE.Vector3(-1.35, 2.18, -1.25);
  const amsPos = popWorldPositions.get("AMS") ?? new THREE.Vector3(-0.62, 2.16, -1.18);
  const iadPos = popWorldPositions.get("IAD") ?? new THREE.Vector3(-6.2, 1.98, 0.85);
  const sgnPos = popWorldPositions.get("SGN") ?? new THREE.Vector3(4.95, 1.78, 3.05);
  const tyoPos = popWorldPositions.get("TYO") ?? new THREE.Vector3(7.15, 2.02, 0.95);

  const euroBypassCurve = buildHighArc(
    lonPos.clone().add(new THREE.Vector3(0, 1.15, 0)),
    sinPos.clone().add(new THREE.Vector3(0, 1.15, 0)),
    1.18
  );

  const severedStart = fraPos.clone().add(new THREE.Vector3(0, 1.06, 0));
  const severedEnd = sinPos.clone().add(new THREE.Vector3(0, 1.06, 0));
  const severedCurve = buildHighArc(severedStart, severedEnd, 0.22);
  const beaconApex = severedCurve.getPoint(0.64);

  const alertBeaconGroup = new THREE.Group();
  alertBeaconGroup.position.copy(beaconApex);
  deckOverlayGroup.add(alertBeaconGroup);

  const beaconCoreMat = new THREE.MeshStandardMaterial({
    color: "#ff5a5f",
    emissive: "#ef4444",
    emissiveIntensity: 3.0,
    roughness: 0.16,
    metalness: 0.3,
    transparent: true,
    opacity: 0.98,
  });
  const beaconCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), beaconCoreMat);
  beaconCore.scale.set(0.95, 1.45, 0.95);
  beaconCore.userData.tvtIgnoreLos = true;
  alertBeaconGroup.add(beaconCore);

  const beaconRingMat = new THREE.MeshBasicMaterial({
    color: "#f87171",
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beaconRingA = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.042, 8, 28), beaconRingMat);
  beaconRingA.rotation.x = Math.PI * 0.42;
  beaconRingA.userData.tvtIgnoreLos = true;
  alertBeaconGroup.add(beaconRingA);

  const beaconRingB = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.032, 8, 32), beaconRingMat);
  beaconRingB.rotation.x = Math.PI * 0.5;
  beaconRingB.userData.tvtIgnoreLos = true;
  alertBeaconGroup.add(beaconRingB);

  const shockPulseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.72, 32),
    new THREE.MeshBasicMaterial({
      color: "#ef4444",
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  shockPulseRing.rotation.x = -Math.PI / 2;
  shockPulseRing.position.y = -0.35;
  shockPulseRing.userData.tvtIgnoreLos = true;
  alertBeaconGroup.add(shockPulseRing);

  // Crimson compromised subsea-cut fiber beam along FRA <-> SIN
  const severedBeamMat = new THREE.MeshStandardMaterial({
    color: "#f87171",
    emissive: "#dc2626",
    emissiveIntensity: 2.55,
    roughness: 0.2,
    metalness: 0.15,
    transparent: true,
    opacity: 0.92,
  });
  const severedBeamMesh = new THREE.Mesh(
    new THREE.TubeGeometry(severedCurve, 34, 0.068, 8, false),
    severedBeamMat
  );
  severedBeamMesh.userData.tvtIgnoreLos = true;
  deckOverlayGroup.add(severedBeamMesh);

  // 16 Autonomous Crimson BGP Withdrawal Packets firing outward from FRA & AS64512
  const withdrawMat = new THREE.MeshStandardMaterial({
    color: "#fda4af",
    emissive: "#ef4444",
    emissiveIntensity: 2.5,
    roughness: 0.18,
    metalness: 0.2,
    transparent: true,
    opacity: 0.95,
  });
  const withdrawGeo = new THREE.OctahedronGeometry(0.11, 0);
  const withdrawTracks: PacketTrack[] = [];
  const withdrawTargets = ["LON", "AMS", "IAD", "SIN", "SGN", "TYO", "SJC", "FRA"];
  for (let i = 0; i < withdrawTargets.length; i++) {
    const tgt = popWorldPositions.get(withdrawTargets[i]);
    if (!tgt) continue;
    const src = i % 2 === 0 ? roguePos : fraPos;
    const curve = buildHighArc(
      src.clone().add(new THREE.Vector3(0, 1.15, 0)),
      tgt.clone().add(new THREE.Vector3(0, 1.12, 0)),
      0.42
    );
    withdrawTracks.push({ curve, phaseOffset: (i * 0.17) % 1, speed: 0.44, reverse: false });
    withdrawTracks.push({ curve, phaseOffset: (i * 0.17 + 0.5) % 1, speed: 0.44, reverse: false });
  }
  const withdrawPacketsMesh = new THREE.InstancedMesh(
    withdrawGeo,
    withdrawMat,
    withdrawTracks.length
  );
  withdrawPacketsMesh.userData.tvtIgnoreLos = true;
  deckOverlayGroup.add(withdrawPacketsMesh);

  // ---------------------------------------------------------------------------
  // 5. Instantaneous Golden BGP Anycast Reroute Arcs & High-Speed Golden Jets
  // ---------------------------------------------------------------------------
  const reroutePairs: readonly (readonly [string, string, number])[] = [
    ["IAD", "LON", 0.56],
    ["LON", "AMS", 0.42],
    ["LON", "SIN", 1.18], // Vaults clearly over the severed FRA-SIN beacon!
    ["AMS", "SGN", 1.06], // Secondary Euro-SEA golden bypass arc!
    ["SJC", "TYO", 0.62],
    ["TYO", "SIN", 0.54],
    ["SJC", "IAD", 0.48],
    ["SIN", "SGN", 0.4],
  ];

  const goldenTubeGeos: THREE.BufferGeometry[] = [];
  const goldenTracks: PacketTrack[] = [];
  for (let i = 0; i < reroutePairs.length; i++) {
    const [srcCode, dstCode, lift] = reroutePairs[i];
    const a = popWorldPositions.get(srcCode);
    const b = popWorldPositions.get(dstCode);
    if (!a || !b) continue;
    const curve = buildHighArc(
      a.clone().add(new THREE.Vector3(0, 1.1, 0)),
      b.clone().add(new THREE.Vector3(0, 1.1, 0)),
      lift
    );
    goldenTubeGeos.push(new THREE.TubeGeometry(curve, 38, 0.044, 8, false));
    goldenTracks.push({ curve, phaseOffset: (i * 0.21) % 1, speed: 0.52, reverse: false });
    goldenTracks.push({ curve, phaseOffset: (i * 0.21 + 0.33) % 1, speed: 0.56, reverse: false });
    if (i < 4) {
      goldenTracks.push({ curve, phaseOffset: (i * 0.21 + 0.66) % 1, speed: 0.48, reverse: true });
    }
  }

  const goldenArcMat = new THREE.MeshStandardMaterial({
    color: "#fef08a",
    emissive: "#f59e0b",
    emissiveIntensity: 2.7,
    roughness: 0.14,
    metalness: 0.38,
    transparent: true,
    opacity: 0.96,
  });
  const goldenArcsMesh = new THREE.Mesh(mergeSimpleBufferGeometries(goldenTubeGeos), goldenArcMat);
  goldenArcsMesh.userData.tvtIgnoreLos = true;
  deckOverlayGroup.add(goldenArcsMesh);

  const goldenJetMat = new THREE.MeshStandardMaterial({
    color: "#fffbeb",
    emissive: "#fbbf24",
    emissiveIntensity: 3.1,
    roughness: 0.12,
    metalness: 0.2,
    transparent: true,
    opacity: 0.98,
  });
  const goldenJetsMesh = new THREE.InstancedMesh(jetGeo, goldenJetMat, goldenTracks.length);
  goldenJetsMesh.userData.tvtIgnoreLos = true;
  deckOverlayGroup.add(goldenJetsMesh);

  // ---------------------------------------------------------------------------
  // 6. Luminous Emerald RPKI Cryptographic Validation Shield Rings & Halo Crown
  // ---------------------------------------------------------------------------
  const rpkiHaloMat = new THREE.MeshStandardMaterial({
    color: "#6ee7b7",
    emissive: "#10b981",
    emissiveIntensity: 2.35,
    roughness: 0.16,
    metalness: 0.3,
    transparent: true,
    opacity: 0.92,
  });
  const rpkiSheathMat = new THREE.MeshBasicMaterial({
    color: "#34d399",
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const popHaloRings: THREE.Mesh[] = [];
  const popHaloGeo = new THREE.TorusGeometry(0.46, 0.028, 8, 24);
  popHaloGeo.rotateX(Math.PI / 2);

  for (const pop of GLOBAL_POPS) {
    const pos = popWorldPositions.get(pop.code);
    if (!pos) continue;
    const halo = new THREE.Mesh(popHaloGeo, rpkiHaloMat);
    halo.position.set(pos.x, pos.y + 1.38, pos.z);
    halo.userData.tvtIgnoreLos = true;
    deckOverlayGroup.add(halo);
    popHaloRings.push(halo);
  }

  // Grand Global Emerald RPKI Cryptographic Validation Crown above Euro-Core
  const rpkiCrownGroup = new THREE.Group();
  rpkiCrownGroup.position.set(-0.55, 3.85, -1.05);
  deckOverlayGroup.add(rpkiCrownGroup);

  const crownOuterRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.04, 8, 48), rpkiHaloMat);
  crownOuterRing.rotation.x = Math.PI / 2;
  crownOuterRing.userData.tvtIgnoreLos = true;
  rpkiCrownGroup.add(crownOuterRing);

  const crownInnerRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.028, 8, 40), rpkiHaloMat);
  crownInnerRing.rotation.x = Math.PI / 2;
  crownInnerRing.position.y = 0.16;
  crownInnerRing.userData.tvtIgnoreLos = true;
  rpkiCrownGroup.add(crownInnerRing);

  const crownVeil = new THREE.Mesh(
    new THREE.CylinderGeometry(2.15, 1.85, 0.42, 36, 1, true),
    rpkiSheathMat
  );
  crownVeil.userData.tvtIgnoreLos = true;
  rpkiCrownGroup.add(crownVeil);

  const keyNodeGeo = new THREE.OctahedronGeometry(0.11, 0);
  const crownKeyNodes: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const node = new THREE.Mesh(keyNodeGeo, rpkiHaloMat);
    node.position.set(Math.cos(a) * 2.15, 0.08, Math.sin(a) * 2.15);
    node.userData.tvtIgnoreLos = true;
    rpkiCrownGroup.add(node);
    crownKeyNodes.push(node);
  }

  // ---------------------------------------------------------------------------
  // Pre-Allocated Scratch Math & Damped Animation Channels (ZERO rAF allocs!)
  // ---------------------------------------------------------------------------
  const tmpPos = new THREE.Vector3();
  const tmpTangent = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpMuzzle = new THREE.Vector3();
  const tmpTargetA = new THREE.Vector3();
  const tmpTargetB = new THREE.Vector3();
  const tmpSatDownTarget = new THREE.Vector3();
  const tmpDroneScanEnd = new THREE.Vector3();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const tmpQuat = new THREE.Quaternion();
  const tmpMat = new THREE.Matrix4();
  const tmpForward = new THREE.Vector3(0, 0, 1);
  const tmpColor = new THREE.Color();
  const tmpLaserColor = new THREE.Color();
  const tmpFenceColor = new THREE.Color();
  const tmpDroneColor = new THREE.Color();

  // Turret scan waypoint cycle for steady LEO mesh calibration
  const nwScanWaypoints: readonly THREE.Vector3[] = [lonPos, amsPos, iadPos, fraPos];
  const neScanWaypoints: readonly THREE.Vector3[] = [fraPos, sinPos, sgnPos, tyoPos];

  let smoothCyan = 1.0;
  let smoothWithdraw = 0.0;
  let smoothBeacon = 0.0;
  let smoothGolden = 0.0;
  let smoothRpki = 0.28;
  let smoothTurretLock = 0.35;
  let smoothFence = 0.0;
  let smoothLeoFailover = 0.0;
  let smoothInterceptor = 0.2;
  let packetClock = 0.0;

  const updatePacketSwarm = (
    mesh: THREE.InstancedMesh,
    tracks: readonly PacketTrack[],
    intensity: number,
    speedMultiplier: number,
    baseScale: number
  ) => {
    const active = intensity > 0.025;
    mesh.visible = active;
    if (!active) return;

    const s = baseScale * (0.55 + 0.45 * intensity);
    tmpScale.set(s, s, s * 1.15);
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      let u = (packetClock * tr.speed * speedMultiplier + tr.phaseOffset) % 1.0;
      if (u < 0) u += 1.0;
      if (tr.reverse) u = 1.0 - u;

      tr.curve.getPoint(u, tmpPos);
      tr.curve.getTangent(u, tmpTangent);
      if (tr.reverse) tmpTangent.negate();
      tmpTangent.normalize();

      tmpQuat.setFromUnitVectors(tmpForward, tmpTangent);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      mesh.setMatrixAt(i, tmpMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  const aimTurretAt = (
    turret: RpkiOpticalTurretRig,
    targetWorld: THREE.Vector3,
    safeDt: number,
    slewRate: number,
    muzzleOut: THREE.Vector3
  ) => {
    const dx = targetWorld.x - turret.basePos.x;
    const dy = targetWorld.y - (turret.basePos.y + turret.pivotHeight);
    const dz = targetWorld.z - turret.basePos.z;
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    const desiredYaw = Math.atan2(dx, dz);
    const desiredPitch = -Math.atan2(dy, horiz);

    const yawDiff = shortestAngleDiff(turret.yaw, desiredYaw);
    turret.yaw = dampValue(turret.yaw, turret.yaw + yawDiff, slewRate, safeDt);
    turret.pitch = dampValue(turret.pitch, desiredPitch, slewRate, safeDt);

    turret.yawGroup.rotation.y = turret.yaw;
    turret.pitchGroup.rotation.x = turret.pitch;

    // Analytical muzzle world coordinates (ZERO matrixWorld stall!)
    const cosP = Math.cos(turret.pitch);
    const sinP = Math.sin(turret.pitch);
    const horizReach = turret.barrelLength * cosP;
    muzzleOut.set(
      turret.basePos.x + horizReach * Math.sin(turret.yaw),
      turret.basePos.y + turret.pivotHeight - turret.barrelLength * sinP,
      turret.basePos.z + horizReach * Math.cos(turret.yaw)
    );
  };

  const update = (
    dt: number,
    elapsedSec: number,
    phase: NocActivityPhaseId,
    phaseElapsedSec: number,
    lightingMode: "nocturne" | "daylight",
    drainedPops: readonly string[] = [],
    deckLift = 0
  ) => {
    const safeDt = dt > 0 ? Math.min(0.05, dt) : 0.016;
    const frame = evaluateNocChoreography(phase, phaseElapsedSec);

    smoothCyan = dampValue(smoothCyan, frame.cyanJetIntensity, 7.5, safeDt);
    smoothWithdraw = dampValue(smoothWithdraw, frame.withdrawalPacketIntensity, 8.0, safeDt);
    smoothBeacon = dampValue(smoothBeacon, frame.hijackBeaconIntensity, 8.0, safeDt);
    smoothGolden = dampValue(smoothGolden, frame.goldenRerouteIntensity, 7.5, safeDt);
    smoothRpki = dampValue(smoothRpki, frame.rpkiCrownIntensity, 7.5, safeDt);
    smoothTurretLock = dampValue(smoothTurretLock, frame.turretLockIntensity, 8.0, safeDt);
    smoothFence = dampValue(smoothFence, frame.laserFenceIntensity, 8.5, safeDt);
    smoothLeoFailover = dampValue(smoothLeoFailover, frame.leoFailoverMix, 6.5, safeDt);
    smoothInterceptor = dampValue(smoothInterceptor, frame.interceptorEngageIntensity, 7.5, safeDt);

    packetClock += (dt > 0 ? Math.min(0.05, dt) : 0) * frame.packetSpeedScale;

    // -------------------------------------------------------------------------
    // 1. Dynamic Optical Accents & Route-Reflector Cryptographic Console
    // -------------------------------------------------------------------------
    tmpColor.set(frame.opticalAccentHex);
    const colorLerp = Math.min(1, safeDt * 10.0);
    const emissiveGain = lightingMode === "daylight" ? 1.5 : 2.3;

    turretAccentMat.color.lerp(tmpColor, colorLerp);
    turretAccentMat.emissive.lerp(tmpColor, colorLerp);
    turretAccentMat.emissiveIntensity = emissiveGain + 0.45 * Math.sin(elapsedSec * 4.2);

    routeConsole.screenMat.color.lerp(tmpColor, colorLerp);
    routeConsole.screenMat.emissive.lerp(tmpColor, colorLerp);
    routeConsole.screenMat.emissiveIntensity =
      (lightingMode === "daylight" ? 1.35 : 2.05) + 0.25 * Math.sin(elapsedSec * 3.8);
    routeConsole.trimAccentMat.color.copy(routeConsole.screenMat.emissive);
    routeConsole.trimAccentMat.emissive.copy(routeConsole.screenMat.emissive);

    // Floating Cryptographic ROA Seal Prism spins smoothly above Route Console
    routeConsole.prismMat.color.lerp(tmpColor, colorLerp);
    routeConsole.prismMat.emissive.lerp(tmpColor, colorLerp);
    routeConsole.prismMat.emissiveIntensity = 2.1 + 0.55 * Math.sin(elapsedSec * 4.5);
    routeConsole.sealPrism.position.y = 4.14 + Math.sin(elapsedSec * 2.4) * 0.08;
    routeConsole.sealPrism.rotation.y = elapsedSec * (phase === "hijack_cut" ? 3.8 : 1.5);
    routeConsole.gyroOuter.rotation.z = elapsedSec * 1.35;
    routeConsole.gyroOuter.rotation.y = elapsedSec * 0.65;
    routeConsole.gyroInner.rotation.x = -elapsedSec * 1.9;
    routeConsole.gyroInner.rotation.z = elapsedSec * 0.85;

    // -------------------------------------------------------------------------
    // 2. Twin RPKI ROA Laser-Fence Optical Turrets & Active Verification Beams
    // -------------------------------------------------------------------------
    const ringSpin = phase === "hijack_cut" ? 3.4 : phase === "bgp_reroute" ? 2.4 : 1.1;
    turretNW.outerGimbalRing.rotation.z = elapsedSec * ringSpin;
    turretNW.innerCalibrationArc.rotation.z = -elapsedSec * (ringSpin * 1.45);
    turretNW.muzzleGlowCore.rotation.y = elapsedSec * 3.0;
    turretNE.outerGimbalRing.rotation.z = -elapsedSec * ringSpin;
    turretNE.innerCalibrationArc.rotation.z = elapsedSec * (ringSpin * 1.45);
    turretNE.muzzleGlowCore.rotation.y = -elapsedSec * 3.0;

    if (frame.defenseMode === "laser_fence_lockdown") {
      // Snap BOTH turrets aggressively onto hijacked AS64512 crystal in crimson INVALID lockdown!
      tmpTargetA.set(roguePos.x, roguePos.y + 0.95 + deckLift, roguePos.z);
      tmpTargetB.set(roguePos.x, roguePos.y + 1.25 + deckLift, roguePos.z);
      tmpLaserColor.set("#ef4444");
      tmpFenceColor.set("#ef4444");
    } else if (frame.defenseMode === "interceptor_reroute") {
      // NW turret pins AS64512 inside quarantine fence; NE turret sweeps golden bypass corridor!
      tmpTargetA.set(roguePos.x, roguePos.y + 0.92 + deckLift, roguePos.z);
      const bypassT = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(elapsedSec * 1.4));
      euroBypassCurve.getPoint(bypassT, tmpTargetB);
      tmpTargetB.y += deckLift;
      tmpLaserColor.set("#f59e0b");
      tmpFenceColor.set("#f97316");
    } else if (frame.defenseMode === "rpki_cryptographic_seal") {
      // Converged emerald RPKI seal beams lock directly onto the Global RPKI Validation Crown!
      const crownY = 3.85 + deckLift;
      tmpTargetA.set(-0.55 - 1.65, crownY, -1.05);
      tmpTargetB.set(-0.55 + 1.65, crownY, -1.05);
      tmpLaserColor.set("#10b981");
      tmpFenceColor.set("#10b981");
    } else {
      // Calm calibrated emerald/cyan optical verification scan across live Tier-1 PoP crowns
      const idxA = Math.floor(elapsedSec * 0.35) % nwScanWaypoints.length;
      const nextA = (idxA + 1) % nwScanWaypoints.length;
      const fracA = (elapsedSec * 0.35) % 1;
      tmpTargetA.lerpVectors(nwScanWaypoints[idxA], nwScanWaypoints[nextA], fracA);
      tmpTargetA.y += 1.15 + deckLift;

      const idxB = Math.floor(elapsedSec * 0.32 + 1.2) % neScanWaypoints.length;
      const nextB = (idxB + 1) % neScanWaypoints.length;
      const fracB = (elapsedSec * 0.32 + 1.2) % 1;
      tmpTargetB.lerpVectors(neScanWaypoints[idxB], neScanWaypoints[nextB], fracB);
      tmpTargetB.y += 1.15 + deckLift;
      tmpLaserColor.set("#34d399");
      tmpFenceColor.set("#10b981");
    }

    const slewSpeed = phase === "hijack_cut" ? 13.0 : 7.0;
    laserSheathMat.color.lerp(tmpLaserColor, colorLerp);
    const laserPulse = 0.84 + 0.16 * Math.sin(elapsedSec * (phase === "hijack_cut" ? 10.5 : 4.2));
    const coreRadius = (phase === "hijack_cut" ? 0.034 : 0.025) * (0.82 + 0.32 * smoothTurretLock);
    const sheathRadius = coreRadius * 3.1;

    aimTurretAt(turretNW, tmpTargetA, safeDt, slewSpeed, tmpMuzzle);
    laserNW.core.visible = true;
    laserNW.sheath.visible = true;
    orientBeamMesh(laserNW.core, tmpMuzzle, tmpTargetA, coreRadius, tmpDir, tmpMid, tmpQuat);
    orientBeamMesh(laserNW.sheath, tmpMuzzle, tmpTargetA, sheathRadius, tmpDir, tmpMid, tmpQuat);

    aimTurretAt(turretNE, tmpTargetB, safeDt, slewSpeed, tmpMuzzle);
    laserNE.core.visible = true;
    laserNE.sheath.visible = true;
    orientBeamMesh(laserNE.core, tmpMuzzle, tmpTargetB, coreRadius, tmpDir, tmpMid, tmpQuat);
    orientBeamMesh(laserNE.sheath, tmpMuzzle, tmpTargetB, sheathRadius, tmpDir, tmpMid, tmpQuat);

    laserCoreMat.opacity = Math.min(0.98, (0.68 + 0.3 * smoothTurretLock) * laserPulse);
    laserSheathMat.opacity = Math.min(0.6, (0.3 + 0.28 * smoothTurretLock) * laserPulse);

    // Hexagonal RPKI ROA Laser-Fence Containment Cage around AS64512
    const fenceVisible = smoothFence > 0.03;
    laserFenceGroup.visible = fenceVisible;
    if (fenceVisible) {
      const fPulse = 0.5 + 0.5 * Math.sin(elapsedSec * 7.2);
      laserFenceGroup.scale.set(1.0, Math.max(0.08, smoothFence), 1.0);
      laserFenceGroup.rotation.y = elapsedSec * (phase === "hijack_cut" ? 0.85 : 0.32);
      fenceBeamMat.color.lerp(tmpFenceColor, colorLerp);
      fenceBeamMat.emissive.lerp(tmpFenceColor, colorLerp);
      fenceBeamMat.emissiveIntensity = (1.6 + 1.5 * fPulse) * smoothFence;
      fenceBeamMat.opacity = Math.min(0.96, 0.4 + 0.55 * smoothFence);
      fenceVeilMat.color.copy(fenceBeamMat.emissive);
      fenceVeilMat.opacity = (0.08 + 0.16 * fPulse) * smoothFence;
    }

    // -------------------------------------------------------------------------
    // 3. Orbiting LEO Backbone Relay Satellites + Dynamic Failover Downlinks + ISL
    // -------------------------------------------------------------------------
    const isFailoverActive = smoothLeoFailover > 0.45 || drainedPops.length > 0;
    const satTint = phase === "rpki_valid" ? "#34d399" : "#fbbf24";
    tmpColor.set(satTint);
    leoDownlinkSheathMat.color.lerp(tmpColor, colorLerp);
    leoIslMat.opacity = 0.36 + 0.22 * Math.sin(elapsedSec * 2.8);

    for (let i = 0; i < leoSatellites.length; i++) {
      const sat = leoSatellites[i];
      const angle = elapsedSec * sat.speed + sat.phaseOffset;
      const sx = sat.center.x + Math.sin(angle) * sat.ampX;
      const sy = sat.center.y + Math.sin(angle * 1.7 + i) * sat.ampY;
      const sz = sat.center.z + Math.cos(angle) * sat.ampZ;

      sat.worldPos.set(sx, sy, sz);
      sat.root.position.copy(sat.worldPos);
      // Graceful orbital attitude yaw & solar-panel tracking roll
      sat.bodyGroup.rotation.y = Math.cos(angle) * 0.24;
      sat.bodyGroup.rotation.z = -Math.sin(angle) * 0.12;

      const nominalDrained = drainedPops.includes(sat.nominalPop);
      const useFailoverPop =
        nominalDrained || (isFailoverActive && (sat.nominalPop === "FRA" || sat.nominalPop === "TYO"));
      const targetPopCode = useFailoverPop ? sat.failoverPop : sat.nominalPop;
      const popAnchor = popWorldPositions.get(targetPopCode) ?? fraPos;

      tmpSatDownTarget.set(popAnchor.x, popAnchor.y + 1.18 + deckLift, popAnchor.z);
      sat.currentTargetPos.x = dampValue(sat.currentTargetPos.x, tmpSatDownTarget.x, 7.0, safeDt);
      sat.currentTargetPos.y = dampValue(sat.currentTargetPos.y, tmpSatDownTarget.y, 7.0, safeDt);
      sat.currentTargetPos.z = dampValue(sat.currentTargetPos.z, tmpSatDownTarget.z, 7.0, safeDt);

      // Ventral gimbal origin slightly beneath satellite bus
      tmpMuzzle.set(sx, sy - 0.36, sz);
      sat.downlinkCore.visible = true;
      sat.downlinkSheath.visible = true;
      const dlRad = useFailoverPop ? 0.022 : 0.015;
      orientBeamMesh(
        sat.downlinkCore,
        tmpMuzzle,
        sat.currentTargetPos,
        dlRad,
        tmpDir,
        tmpMid,
        tmpQuat
      );
      orientBeamMesh(
        sat.downlinkSheath,
        tmpMuzzle,
        sat.currentTargetPos,
        dlRad * 2.7,
        tmpDir,
        tmpMid,
        tmpQuat
      );
    }

    // Inter-Satellite Laser Links (LEO-0 <-> LEO-1 <-> LEO-2)
    leoIslMeshA.visible = true;
    orientBeamMesh(
      leoIslMeshA,
      leoSatellites[0].worldPos,
      leoSatellites[1].worldPos,
      0.013,
      tmpDir,
      tmpMid,
      tmpQuat
    );
    leoIslMeshB.visible = true;
    orientBeamMesh(
      leoIslMeshB,
      leoSatellites[1].worldPos,
      leoSatellites[2].worldPos,
      0.013,
      tmpDir,
      tmpMid,
      tmpQuat
    );

    // -------------------------------------------------------------------------
    // 4. Autonomous Optical-Routing Interceptor Drones & BGP WITHDRAW Pulse Rings
    // -------------------------------------------------------------------------
    if (frame.defenseMode === "laser_fence_lockdown") {
      tmpDroneColor.set("#f97316");
    } else if (frame.defenseMode === "interceptor_reroute") {
      tmpDroneColor.set("#38bdf8");
    } else if (frame.defenseMode === "rpki_cryptographic_seal") {
      tmpDroneColor.set("#10b981");
    } else {
      tmpDroneColor.set("#38bdf8");
    }
    droneCoreMat.color.lerp(tmpDroneColor, colorLerp);
    droneCoreMat.emissive.lerp(tmpDroneColor, colorLerp);
    droneCoreMat.emissiveIntensity = 2.2 + 0.65 * Math.sin(elapsedSec * 5.0);
    droneScanBeamMat.color.copy(droneCoreMat.emissive);

    for (let i = 0; i < interceptorDrones.length; i++) {
      const drone = interceptorDrones[i];

      if (frame.defenseMode === "laser_fence_lockdown") {
        // Swoop into tight 120-deg equilateral interception cordon directly around AS64512!
        const orbitA = elapsedSec * 1.85 + drone.phaseOffset;
        drone.targetPos.set(
          roguePos.x + Math.cos(orbitA) * 1.42,
          roguePos.y + 2.02 + Math.sin(elapsedSec * 3.5 + i) * 0.14,
          roguePos.z + Math.sin(orbitA) * 1.42
        );
        tmpDroneScanEnd.set(roguePos.x, roguePos.y + 0.85, roguePos.z);
      } else if (frame.defenseMode === "interceptor_reroute") {
        if (i === 0) {
          // Hero Foreground Interceptor framed right inside Tour Stop 01 between NW Turret & AS64512!
          drone.targetPos.set(
            -0.85 + Math.sin(elapsedSec * 1.25) * 0.24,
            4.25 + Math.cos(elapsedSec * 2.1) * 0.1,
            -1.35 + Math.cos(elapsedSec * 1.25) * 0.2
          );
          tmpDroneScanEnd.set(roguePos.x, roguePos.y + 0.95, roguePos.z);
        } else if (i === 1) {
          // Second Interceptor pins AS64512 pulsing BGP WITHDRAW rings overhead
          const a1 = elapsedSec * 1.55 + 1.1;
          drone.targetPos.set(
            roguePos.x + Math.cos(a1) * 1.15,
            roguePos.y + 2.32 + Math.sin(elapsedSec * 2.8) * 0.12,
            roguePos.z + Math.sin(a1) * 1.15
          );
          tmpDroneScanEnd.set(roguePos.x, roguePos.y + 0.9, roguePos.z);
        } else {
          // Third Interceptor escorts glowing golden packet arcs along LON -> SIN bypass!
          const arcU = (elapsedSec * 0.22 + 0.35) % 1.0;
          euroBypassCurve.getPoint(arcU, drone.targetPos);
          drone.targetPos.y += 0.65;
          tmpDroneScanEnd.set(drone.targetPos.x, drone.targetPos.y - 0.65, drone.targetPos.z);
        }
      } else if (frame.defenseMode === "rpki_cryptographic_seal") {
        // Serene 120-deg emerald guard halo flanking the Global RPKI Cryptographic Crown
        const guardA = elapsedSec * 0.68 + drone.phaseOffset;
        drone.targetPos.set(
          -0.55 + Math.cos(guardA) * 2.75,
          4.35 + Math.sin(elapsedSec * 2.0 + i) * 0.12,
          -1.05 + Math.sin(guardA) * 2.35
        );
        tmpDroneScanEnd.set(-0.55, 3.85, -1.05);
      } else {
        // Calm autonomous regional patrol above NAM, EMEA, and APAC peering corridors
        const patA = elapsedSec * 0.62 + drone.phaseOffset;
        const anchor = i === 0 ? iadPos : i === 1 ? amsPos : sinPos;
        drone.targetPos.set(
          anchor.x + Math.cos(patA) * 1.35,
          anchor.y + 2.18 + Math.sin(elapsedSec * 2.2 + i) * 0.14,
          anchor.z + Math.sin(patA) * 1.15
        );
        tmpDroneScanEnd.set(anchor.x, anchor.y + 1.05, anchor.z);
      }

      const prevX = drone.position.x;
      const prevZ = drone.position.z;
      const flightResp = phase === "hijack_cut" ? 6.5 : 4.8;
      drone.position.x = dampValue(drone.position.x, drone.targetPos.x, flightResp, safeDt);
      drone.position.y = dampValue(drone.position.y, drone.targetPos.y, flightResp, safeDt);
      drone.position.z = dampValue(drone.position.z, drone.targetPos.z, flightResp, safeDt);
      drone.root.position.copy(drone.position);

      // Subtle aerodynamic banking proportional to lateral travel delta
      const vx = (drone.position.x - prevX) / Math.max(0.016, safeDt);
      const vz = (drone.position.z - prevZ) / Math.max(0.016, safeDt);
      drone.hexChassis.rotation.z = Math.max(-0.34, Math.min(0.34, -vx * 0.08));
      drone.hexChassis.rotation.x = Math.max(-0.34, Math.min(0.34, vz * 0.08));
      drone.hexChassis.rotation.y = elapsedSec * (1.2 + smoothInterceptor * 1.4) + i;
      drone.innerGyroRing.rotation.z = -elapsedSec * 3.4;
      drone.innerGyroRing.rotation.y = elapsedSec * 2.1;
      drone.emitterCore.rotation.y = elapsedSec * 4.2;

      // Expanding BGP WITHDRAW / Integrity Verification pulse ring beneath each drone
      const pulseFreq =
        phase === "bgp_reroute" ? 1.35 : phase === "hijack_cut" ? 1.85 : 0.72;
      const pulseProg = (elapsedSec * pulseFreq + i * 0.33) % 1.0;
      const ringScale = 0.65 + pulseProg * (1.45 + smoothInterceptor * 1.15);
      drone.withdrawPulseRing.scale.setScalar(ringScale);
      drone.withdrawPulseRing.position.y = -0.22 - pulseProg * 0.38;
      drone.withdrawPulseMat.color.set(
        phase === "bgp_reroute"
          ? i === 0
            ? "#38bdf8"
            : "#fbbf24"
          : phase === "hijack_cut"
          ? "#ef4444"
          : phase === "rpki_valid"
          ? "#10b981"
          : "#38bdf8"
      );
      drone.withdrawPulseMat.opacity =
        (1.0 - pulseProg) * (0.35 + 0.58 * smoothInterceptor);

      // Crisp downward optical telemetry lock beam from drone core onto target node/arc
      drone.scanBeam.visible = true;
      orientBeamMesh(
        drone.scanBeam,
        drone.position,
        tmpDroneScanEnd,
        0.014 + 0.01 * smoothInterceptor,
        tmpDir,
        tmpMid,
        tmpQuat
      );
    }

    // -------------------------------------------------------------------------
    // 5. Cyan Global Anycast Fiber Jets
    // -------------------------------------------------------------------------
    cyanJetMat.opacity = 0.25 + 0.72 * smoothCyan;
    cyanJetMat.emissiveIntensity = 1.4 + 1.2 * smoothCyan;
    updatePacketSwarm(cyanJetsMesh, cyanTracks, smoothCyan, 1.0, 1.0);

    // -------------------------------------------------------------------------
    // 6. Crimson Route-Hijack / Subsea-Cut Alert Beacon & BGP Withdrawal Packets
    // -------------------------------------------------------------------------
    const beaconActive = smoothBeacon > 0.025;
    alertBeaconGroup.visible = beaconActive;
    severedBeamMesh.visible = beaconActive;
    if (beaconActive) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 7.5);
      beaconCore.rotation.y = elapsedSec * 3.1;
      beaconCore.scale.setScalar((0.88 + 0.22 * pulse) * smoothBeacon);
      beaconCoreMat.opacity = Math.min(1, smoothBeacon * 1.05);
      beaconCoreMat.emissiveIntensity = 1.6 + 1.6 * pulse * smoothBeacon;

      beaconRingA.rotation.z = elapsedSec * 2.8;
      beaconRingB.rotation.z = -elapsedSec * 2.1;
      beaconRingMat.opacity = 0.45 + 0.45 * pulse * smoothBeacon;

      const waveProg = (elapsedSec * 1.35) % 1.0;
      shockPulseRing.scale.setScalar(0.75 + waveProg * 2.35);
      (shockPulseRing.material as THREE.MeshBasicMaterial).opacity =
        (1.0 - waveProg) * 0.75 * smoothBeacon;

      severedBeamMat.opacity = (0.35 + 0.55 * pulse) * smoothBeacon;
      severedBeamMat.emissiveIntensity = 1.2 + 1.5 * pulse * smoothBeacon;
    }

    withdrawMat.opacity = Math.min(0.96, smoothWithdraw * 1.05);
    updatePacketSwarm(withdrawPacketsMesh, withdrawTracks, smoothWithdraw, 1.2, 1.08);

    // -------------------------------------------------------------------------
    // 7. Instantaneous Golden BGP Anycast Reroute Arcs & High-Speed Golden Jets
    // -------------------------------------------------------------------------
    const goldenActive = smoothGolden > 0.025;
    goldenArcsMesh.visible = goldenActive;
    if (goldenActive) {
      const shimmer = 0.5 + 0.5 * Math.sin(elapsedSec * 5.2);
      goldenArcMat.opacity = Math.min(0.95, (0.62 + 0.33 * shimmer) * smoothGolden);
      goldenArcMat.emissiveIntensity = (1.75 + 0.95 * shimmer) * smoothGolden;
    }
    goldenJetMat.opacity = Math.min(0.98, smoothGolden * 1.05);
    updatePacketSwarm(goldenJetsMesh, goldenTracks, smoothGolden, 1.35, 1.25);

    // -------------------------------------------------------------------------
    // 8. Luminous Emerald RPKI Cryptographic Validation Shield Rings & Crown
    // -------------------------------------------------------------------------
    const rpkiActive = smoothRpki > 0.03;
    rpkiCrownGroup.visible = rpkiActive;
    for (let i = 0; i < popHaloRings.length; i++) {
      const halo = popHaloRings[i];
      halo.visible = rpkiActive;
      if (rpkiActive) {
        const s = 0.82 + 0.24 * smoothRpki + 0.05 * Math.sin(elapsedSec * 3.0 + i * 0.7);
        halo.scale.set(s, s, s);
        halo.rotation.z = elapsedSec * (0.9 + (i % 2) * 0.45);
      }
    }
    if (rpkiActive) {
      rpkiHaloMat.opacity = Math.min(0.95, 0.28 + 0.67 * smoothRpki);
      rpkiHaloMat.emissiveIntensity = 1.2 + 1.65 * smoothRpki;
      rpkiSheathMat.opacity = 0.1 + 0.34 * smoothRpki;
      const crownScale = 0.78 + 0.28 * smoothRpki;
      rpkiCrownGroup.scale.setScalar(crownScale);
      crownOuterRing.rotation.z = elapsedSec * 0.65;
      crownInnerRing.rotation.z = -elapsedSec * 0.95;
      for (let i = 0; i < crownKeyNodes.length; i++) {
        const a = (i / crownKeyNodes.length) * Math.PI * 2 + elapsedSec * 0.65;
        crownKeyNodes[i].position.set(
          Math.cos(a) * 2.15,
          0.08 + Math.sin(elapsedSec * 2.4 + i) * 0.07,
          Math.sin(a) * 2.15
        );
        crownKeyNodes[i].rotation.y = elapsedSec * 2.0;
      }
    }
  };

  // Run one initial pose evaluation at t=0 so frame 1 is immediately posed cleanly!
  update(0.016, 0, "anycast_flow", 0, "nocturne", [], 0);

  const dispose = () => {
    consoleTex.dispose();
    solarTex.dispose();
  };

  return {
    floorGroup,
    deckOverlayGroup,
    update,
    dispose,
  };
}
