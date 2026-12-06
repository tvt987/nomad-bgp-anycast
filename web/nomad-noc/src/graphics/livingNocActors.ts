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
    lightingMode: "nocturne" | "daylight"
  ): void;
  dispose(): void;
}

interface PacketTrack {
  readonly curve: THREE.QuadraticBezierCurve3;
  readonly phaseOffset: number;
  readonly speed: number;
  readonly reverse: boolean;
}

interface HumanActorRig {
  readonly root: THREE.Group;
  readonly torsoPivot: THREE.Group;
  readonly headGroup: THREE.Group;
  readonly leftEyeGroup: THREE.Group;
  readonly rightEyeGroup: THREE.Group;
  readonly leftBrow: THREE.Mesh;
  readonly rightBrow: THREE.Mesh;
  readonly leftShoulder: THREE.Group;
  readonly leftElbow: THREE.Group;
  readonly rightShoulder: THREE.Group;
  readonly rightElbow: THREE.Group;
  readonly crestMat: THREE.MeshStandardMaterial;
  readonly headsetLedMat: THREE.MeshStandardMaterial;
  readonly baseY: number;
  readonly baseYaw: number;
}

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
 * Pure DataTexture (Node + WebGL2 safe) depicting a crisp illuminated RPKI ROA / BGP
 * tactical routing display with header band, cryptographic bars, and waveform trace.
 */
function bakeTelemetryScreenTexture(
  width = 128,
  height = 88,
  variant: "tablet" | "console" = "tablet"
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const o = (y * width + x) * 4;

      // Deep NOC bezel backdrop with crisp scanline grid
      let r = 18;
      let g = 34;
      let b = 54;

      const border = x < 3 || x >= width - 3 || y < 3 || y >= height - 3;
      if (border) {
        r = 160;
        g = 220;
        b = 255;
      } else {
        // Subtle coordinate grid
        if (x % 16 === 0 || y % 14 === 0) {
          r += 16;
          g += 30;
          b += 42;
        }

        // Top header bar (ROA / AS65001 banner)
        if (v > 0.8 && v < 0.92 && u > 0.08 && u < 0.92) {
          r = 140;
          g = 225;
          b = 255;
        }

        // Left cryptographic ROA badge circle
        const dx = (u - 0.24) * 1.35;
        const dy = v - 0.48;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.13 && dist < 0.18) {
          r = 220;
          g = 255;
          b = 255;
        } else if (dist < 0.075) {
          r = 180;
          g = 248;
          b = 255;
        }

        // Right telemetry bars / routing prefix blocks
        if (u > 0.46 && u < 0.9) {
          const barRow = Math.floor(((v - 0.16) / 0.56) * 5);
          const barFrac = (((v - 0.16) / 0.56) * 5) % 1;
          if (barRow >= 0 && barRow < 5 && barFrac > 0.24 && barFrac < 0.74) {
            const fillLimit =
              variant === "tablet"
                ? [0.84, 0.72, 0.88, 0.66, 0.79][barRow]
                : [0.76, 0.89, 0.68, 0.82, 0.91][barRow];
            if (u < fillLimit) {
              r = 195;
              g = 244;
              b = 255;
            }
          }
        }

        // Lower sine telemetry waveform
        const waveY = 0.14 + 0.045 * Math.sin(u * Math.PI * (variant === "tablet" ? 6 : 8));
        if (Math.abs(v - waveY) < 0.022 && u > 0.08 && u < 0.92) {
          r = 240;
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

interface HumanBuildSpec {
  readonly skinHex: string;
  readonly hairHex: string;
  readonly jacketHex: string;
  readonly trousersHex: string;
  readonly crestHex: string;
  readonly withFullHeadset: boolean;
  readonly baseY: number;
  readonly baseYaw: number;
  readonly scale: number;
}

/**
 * Builds a sculpted, expressive 3D human NOC officer with strictly back-tilted hair
 * (thetaLength <= 0.45*PI, rotation.x = -0.60, z = -0.09) so forehead, arched eyebrows,
 * 3D eyes with bright catchlights, nose, and smiling mouth remain 100% open & bright.
 */
function buildNocHumanActor(spec: HumanBuildSpec): HumanActorRig {
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);

  // Materials (ZERO PointLights; soft emissive lifts skin & eyes under Nocturne lighting)
  const skinMat = new THREE.MeshStandardMaterial({
    color: spec.skinHex,
    emissive: "#5c3422",
    emissiveIntensity: 0.16,
    roughness: 0.54,
    metalness: 0.02,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: "#e6b390",
    emissive: "#522d1e",
    emissiveIntensity: 0.14,
    roughness: 0.58,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: spec.hairHex,
    roughness: 0.46,
    metalness: 0.08,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    color: spec.jacketHex,
    emissive: "#0f172a",
    emissiveIntensity: 0.15,
    roughness: 0.44,
    metalness: 0.22,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: "#334155",
    roughness: 0.36,
    metalness: 0.42,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: "#cbd5e1",
    emissive: "#334155",
    emissiveIntensity: 0.18,
    roughness: 0.6,
    metalness: 0.04,
  });
  const trousersMat = new THREE.MeshStandardMaterial({
    color: spec.trousersHex,
    roughness: 0.55,
    metalness: 0.12,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: "#0b111e",
    roughness: 0.36,
    metalness: 0.32,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: "#94a3b8",
    roughness: 0.28,
    metalness: 0.82,
  });
  const crestMat = new THREE.MeshStandardMaterial({
    color: spec.crestHex,
    emissive: spec.crestHex,
    emissiveIntensity: 2.35,
    roughness: 0.18,
    metalness: 0.3,
  });
  const headsetBodyMat = new THREE.MeshStandardMaterial({
    color: "#111827",
    roughness: 0.34,
    metalness: 0.65,
  });
  const headsetLedMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#38bdf8",
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.2,
  });

  // Eye & Face Materials
  const scleraMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    emissive: "#e0f2fe",
    emissiveIntensity: 0.36,
    roughness: 0.14,
    metalness: 0.0,
  });
  const irisMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.12,
    metalness: 0.08,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: "#020617" });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const browMat = new THREE.MeshStandardMaterial({
    color: "#1a1f2b",
    roughness: 0.5,
    metalness: 0.05,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: "#be5650",
    emissive: "#6b2622",
    emissiveIntensity: 0.16,
    roughness: 0.45,
    metalness: 0.04,
  });
  const smileTeethMat = new THREE.MeshBasicMaterial({ color: "#fff7ed" });

  // Ground contact shadow disc under boots
  const footShadowGeo = new THREE.CircleGeometry(0.68, 22);
  footShadowGeo.rotateX(-Math.PI / 2);
  const footShadow = new THREE.Mesh(
    footShadowGeo,
    new THREE.MeshBasicMaterial({
      color: "#020612",
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  footShadow.position.y = 0.015;
  footShadow.userData.tvtIgnoreLos = true;
  root.add(footShadow);

  // Lower body: Boots, Tactical Trousers, Pelvis (Feet anchored cleanly at y = 0.0)
  const bootGeo = new THREE.BoxGeometry(0.24, 0.22, 0.42);
  const calfGeo = new THREE.CylinderGeometry(0.115, 0.095, 0.72, 12);
  const thighGeo = new THREE.CylinderGeometry(0.145, 0.12, 0.78, 12);
  for (const side of [-1, 1]) {
    const legX = side * 0.205;
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(legX, 0.11, 0.06);
    boot.castShadow = true;
    root.add(boot);

    const calf = new THREE.Mesh(calfGeo, trousersMat);
    calf.position.set(legX, 0.56, 0.0);
    calf.castShadow = true;
    root.add(calf);

    const thigh = new THREE.Mesh(thighGeo, trousersMat);
    thigh.position.set(legX, 1.28, 0.0);
    thigh.castShadow = true;
    root.add(thigh);
  }

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.34, 0.28, 16), trousersMat);
  pelvis.scale.set(1.06, 1.0, 0.68);
  pelvis.position.y = 1.72;
  root.add(pelvis);

  // Articulated Upper Torso Pivot (starts at waist y = 1.84)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 1.84;
  root.add(torsoPivot);

  // Tactical belt + titanium clasp
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 0.11, 16), bootMat);
  belt.scale.set(1.06, 1.0, 0.68);
  belt.position.y = 0.04;
  torsoPivot.add(belt);

  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.05), titaniumMat);
  beltBuckle.position.set(0, 0.04, 0.255);
  torsoPivot.add(beltBuckle);

  // Tailored Dark Tactical Slate Jacket Chest
  const jacketChest = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.355, 0.96, 18), jacketMat);
  jacketChest.scale.set(1.08, 1.0, 0.65);
  jacketChest.position.y = 0.54;
  jacketChest.castShadow = true;
  jacketChest.receiveShadow = true;
  torsoPivot.add(jacketChest);

  // Crisp inner shirt V-neck & tailored jacket collar lapels
  const innerShirt = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.28, 14), shirtMat);
  innerShirt.scale.set(1.0, 1.0, 0.72);
  innerShirt.position.set(0, 0.92, 0.14);
  torsoPivot.add(innerShirt);

  const lapelGeo = new THREE.BoxGeometry(0.13, 0.32, 0.06);
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(lapelGeo, trimMat);
    lapel.position.set(side * 0.165, 0.88, 0.255);
    lapel.rotation.z = side * -0.26;
    lapel.rotation.y = side * -0.18;
    torsoPivot.add(lapel);

    // Structured tactical shoulder pauldrons with subtle cyan trim stripe
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.34), trimMat);
    pauldron.position.set(side * 0.44, 0.98, 0.0);
    pauldron.rotation.z = side * -0.16;
    torsoPivot.add(pauldron);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.045), crestMat);
    stripe.position.set(side * 0.45, 1.03, 0.145);
    stripe.rotation.z = side * -0.16;
    torsoPivot.add(stripe);
  }

  // Luminous Cyan BGP Anycast Routing Crest on Chest
  const crestGroup = new THREE.Group();
  crestGroup.position.set(0, 0.64, 0.292);
  const crestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.024, 6), titaniumMat);
  crestPlate.rotation.x = Math.PI / 2;
  crestGroup.add(crestPlate);

  const crestRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.018, 8, 20), crestMat);
  crestRing.position.z = 0.018;
  crestGroup.add(crestRing);

  const crestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), crestMat);
  crestCore.position.z = 0.024;
  crestGroup.add(crestCore);
  torsoPivot.add(crestGroup);

  // Vertical jacket placket line
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.03), trimMat);
  placket.position.set(0, 0.3, 0.265);
  torsoPivot.add(placket);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.26, 14), skinMat);
  neck.position.set(0, 1.12, 0.01);
  torsoPivot.add(neck);

  // Expressive Sculpted Head Group (centered at y = 1.52 above waist = 3.36 world-local)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.52, 0.02);
  torsoPivot.add(headGroup);

  // Cranium + natural sculpted jawline/chin
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.35, 24, 18), skinMat);
  cranium.scale.set(0.92, 1.06, 0.94);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), skinMat);
  chin.scale.set(0.95, 0.72, 0.85);
  chin.position.set(0, -0.175, 0.068);
  headGroup.add(chin);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.068, 12, 10);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.45, 1.0, 0.72);
    ear.position.set(side * 0.315, -0.01, -0.02);
    headGroup.add(ear);
  }

  // STRICT BACK-TILTED HAIR CAP (thetaLength = 0.48*PI <= 0.5*PI, rotation.x = -0.44, z = -0.055)
  // Plus sculpted top executive sweep strictly above y >= 0.25 so forehead, arched eyebrows,
  // 3D eyes, nose & smiling mouth remain 100% open, bright, and unobstructed!
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.378, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
    hairMat
  );
  hairCap.position.set(0, 0.064, -0.055);
  hairCap.rotation.x = -0.44;
  headGroup.add(hairCap);

  // Executive side-parted top crown ridge sitting strictly high on top of cranium (y = 0.31)
  const hairCrownSweep = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), hairMat);
  hairCrownSweep.scale.set(1.22, 0.42, 0.92);
  hairCrownSweep.position.set(0.03, 0.305, 0.05);
  hairCrownSweep.rotation.set(-0.14, 0, -0.08);
  headGroup.add(hairCrownSweep);

  // Rear nape hair volume strictly behind face plane (z <= 0.02)
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 12), hairMat);
  hairBack.scale.set(1.03, 0.9, 0.65);
  hairBack.position.set(0, -0.015, -0.175);
  headGroup.add(hairBack);

  const sideHairGeo = new THREE.SphereGeometry(0.095, 10, 8);
  for (const side of [-1, 1]) {
    const temple = new THREE.Mesh(sideHairGeo, hairMat);
    temple.scale.set(0.55, 1.18, 0.85);
    temple.position.set(side * 0.29, 0.085, -0.055);
    headGroup.add(temple);
  }

  // 3D Expressive Almond Eyes (White Sclera + Rich Iris + Pupil + Bright White Catchlight + Lash)
  const buildEye = (xOffset: number): THREE.Group => {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(xOffset, 0.048, 0.295);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.054, 14, 12), scleraMat);
    sclera.scale.set(1.14, 0.78, 0.54);
    eyeGrp.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), irisMat);
    iris.scale.set(1.0, 0.92, 0.4);
    iris.position.set(0, 0, 0.024);
    eyeGrp.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), pupilMat);
    pupil.scale.set(1.0, 0.92, 0.36);
    pupil.position.set(0, 0, 0.035);
    eyeGrp.add(pupil);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), catchlightMat);
    catchlight.position.set(0.014, 0.014, 0.042);
    eyeGrp.add(catchlight);

    const lash = new THREE.Mesh(
      new THREE.TorusGeometry(0.056, 0.009, 6, 12, Math.PI * 0.74),
      browMat
    );
    lash.position.set(0, 0.008, 0.02);
    lash.rotation.z = Math.PI * 0.13;
    eyeGrp.add(lash);

    return eyeGrp;
  };

  const leftEyeGroup = buildEye(-0.112);
  const rightEyeGroup = buildEye(0.112);
  headGroup.add(leftEyeGroup, rightEyeGroup);

  // Arched Eyebrows hugging the sculpted brow ridge cleanly above each eye
  const browGeo = new THREE.TorusGeometry(0.056, 0.013, 6, 14, Math.PI * 0.62);
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-0.112, 0.092, 0.292);
  leftBrow.rotation.set(0.2, 0, Math.PI * 0.19);
  headGroup.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(0.112, 0.092, 0.292);
  rightBrow.rotation.set(0.2, 0, Math.PI * 0.19);
  headGroup.add(rightBrow);

  // Sculpted Nose Bridge & Soft Tip
  const noseBridge = new THREE.Mesh(new THREE.ConeGeometry(0.033, 0.105, 10), noseMat);
  noseBridge.position.set(0, -0.022, 0.332);
  noseBridge.rotation.x = 0.2;
  headGroup.add(noseBridge);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), noseMat);
  noseTip.position.set(0, -0.054, 0.346);
  headGroup.add(noseTip);

  // Open Warm Smiling Mouth (symmetric upward curve at both mouth corners!)
  const smileArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.082, 0.016, 8, 16, Math.PI * 0.72),
    lipMat
  );
  smileArc.position.set(0, -0.105, 0.296);
  smileArc.rotation.z = Math.PI * 1.14;
  headGroup.add(smileArc);

  const smileGlint = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.012), smileTeethMat);
  smileGlint.position.set(0, -0.165, 0.295);
  headGroup.add(smileGlint);

  // NOC Comms Headset (Over-head titanium arch + acoustic earcups + cyan LED rings + side boom mic)
  if (spec.withFullHeadset) {
    const headband = new THREE.Mesh(
      new THREE.TorusGeometry(0.368, 0.022, 8, 28, Math.PI * 1.06),
      titaniumMat
    );
    headband.position.set(0, 0.03, -0.02);
    headband.rotation.z = -0.03;
    headGroup.add(headband);
  }

  const earCupGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.052, 16);
  earCupGeo.rotateZ(Math.PI / 2);
  const ledRingGeo = new THREE.TorusGeometry(0.06, 0.01, 6, 18);
  ledRingGeo.rotateY(Math.PI / 2);

  const headsetSides = spec.withFullHeadset ? [-1, 1] : [-1];
  for (const side of headsetSides) {
    const cup = new THREE.Mesh(earCupGeo, headsetBodyMat);
    cup.position.set(side * 0.355, -0.005, -0.02);
    headGroup.add(cup);

    const led = new THREE.Mesh(ledRingGeo, headsetLedMat);
    led.position.set(side * 0.382, -0.005, -0.02);
    headGroup.add(led);
  }

  // Slender curved comms boom mic sweeping from left earcup cleanly beside cheek (NEVER crossing face!)
  const micCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.355, -0.045, 0.01),
    new THREE.Vector3(-0.34, -0.155, 0.22),
    new THREE.Vector3(-0.145, -0.155, 0.315)
  );
  const micBoom = new THREE.Mesh(new THREE.TubeGeometry(micCurve, 14, 0.011, 6, false), headsetBodyMat);
  headGroup.add(micBoom);

  const micTip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), headsetLedMat);
  micTip.position.set(-0.145, -0.155, 0.315);
  headGroup.add(micTip);

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Cuff -> Hand)
  const buildArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.54, 0.91, 0.0);
    torsoPivot.add(shoulder);

    const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), jacketMat);
    shoulder.add(shoulderJoint);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.092, 0.56, 12), jacketMat);
    upperArm.position.y = -0.28;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.56, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), jacketMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.5, 12), jacketMat);
    forearm.position.y = -0.25;
    forearm.castShadow = true;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.045, 12), crestMat);
    cuff.position.y = -0.47;
    elbow.add(cuff);

    // Sculpted palm + finger block
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.055), skinMat);
    palm.position.set(0, -0.57, 0.01);
    elbow.add(palm);

    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.085, 8), skinMat);
    thumb.position.set(-side * 0.065, -0.56, 0.03);
    thumb.rotation.z = side * 0.55;
    elbow.add(thumb);

    return { shoulder, elbow };
  };

  // NOTE: Character faces +Z, so character's LEFT arm is at +X and RIGHT arm is at -X!
  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  return {
    root,
    torsoPivot,
    headGroup,
    leftEyeGroup,
    rightEyeGroup,
    leftBrow,
    rightBrow,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    crestMat,
    headsetLedMat,
    baseY: spec.baseY,
    baseYaw: spec.baseYaw,
  };
}

export function createLivingNocActors(options: LivingNocActorsOptions): LivingNocActorsRig {
  const { registry, popWorldPositions } = options;

  const floorGroup = new THREE.Group();
  const deckOverlayGroup = new THREE.Group();

  // Shared Architectural Materials for Command Daises & Telemetry Console
  const daisObsidianMat = new THREE.MeshStandardMaterial({
    color: "#0f172a",
    roughness: 0.36,
    metalness: 0.78,
  });
  const daisTitaniumMat = new THREE.MeshStandardMaterial({
    color: "#64748b",
    roughness: 0.28,
    metalness: 0.86,
  });
  const daisGlowRingMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#38bdf8",
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.3,
  });

  // ---------------------------------------------------------------------------
  // 1. Hero Global Network Operations Commander on NW Tactical Command Dais
  //    Positioned at (-3.65, 0.10, -2.95) -> r = 14.03 > 13.24 (ZERO table clip!)
  //    Facing +Z (+0.20 rad) directly over the illuminated War Table toward camera!
  // ---------------------------------------------------------------------------
  const commanderDais = new THREE.Group();
  commanderDais.position.set(-3.75, 0.1, -3.05);
  floorGroup.add(commanderDais);

  const daisBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.12, 1.32, 0.38, 32),
    daisObsidianMat
  );
  daisBase.position.y = 0.19;
  daisBase.receiveShadow = true;
  commanderDais.add(daisBase);

  const daisTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 1.06, 0.36, 32),
    daisTitaniumMat
  );
  daisTop.position.y = 0.56;
  daisTop.receiveShadow = true;
  commanderDais.add(daisTop);

  const daisRingGeo = new THREE.TorusGeometry(1.0, 0.032, 8, 36);
  daisRingGeo.rotateX(Math.PI / 2);
  const daisRing = new THREE.Mesh(daisRingGeo, daisGlowRingMat);
  daisRing.position.y = 0.74;
  commanderDais.add(daisRing);

  const commander = buildNocHumanActor({
    skinHex: "#f3c5a2",
    hairHex: "#1c222e",
    jacketHex: "#1e293b",
    trousersHex: "#111827",
    crestHex: "#38bdf8",
    withFullHeadset: true,
    baseY: 0.84,
    baseYaw: 0.22,
    scale: 1.15,
  });
  commander.root.position.set(-3.75, 0.84, -3.05);
  commander.root.rotation.y = 0.22;
  floorGroup.add(commander.root);

  // Illuminated RPKI ROA Routing Tablet cradled in Commander's left hand!
  const tabletTex = bakeTelemetryScreenTexture(128, 88, "tablet");
  registry.track(tabletTex);

  const tabletGroup = new THREE.Group();
  tabletGroup.position.set(0.08, -0.58, 0.22);
  tabletGroup.rotation.set(0.74, -0.14, -0.06);
  commander.leftElbow.add(tabletGroup);

  const tabletChassis = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.7, 0.055),
    daisTitaniumMat
  );
  tabletChassis.castShadow = true;
  tabletGroup.add(tabletChassis);

  const tabletScreenMat = new THREE.MeshStandardMaterial({
    map: tabletTex,
    color: "#38bdf8",
    emissive: "#38bdf8",
    emissiveMap: tabletTex,
    emissiveIntensity: 2.2,
    roughness: 0.14,
    metalness: 0.08,
  });
  const tabletScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.58), tabletScreenMat);
  tabletScreen.position.z = 0.032;
  tabletGroup.add(tabletScreen);

  const tabletFrameMat = new THREE.MeshBasicMaterial({
    color: "#38bdf8",
    transparent: true,
    opacity: 0.78,
  });
  const tabletRimTop = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.032, 0.068), tabletFrameMat);
  tabletRimTop.position.y = 0.35;
  tabletGroup.add(tabletRimTop);
  const tabletRimBot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.032, 0.068), tabletFrameMat);
  tabletRimBot.position.y = -0.35;
  tabletGroup.add(tabletRimBot);

  // Back status strip on tablet so rear side also reads high-tech
  const tabletBackGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.07), tabletScreenMat);
  tabletBackGlow.position.z = -0.03;
  tabletBackGlow.rotation.y = Math.PI;
  tabletGroup.add(tabletBackGlow);

  // Subtle holographic projection halo rising off the RPKI ROA tablet face
  const tabletHoloMat = new THREE.MeshBasicMaterial({
    color: "#38bdf8",
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tabletHolo = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.4), tabletHoloMat);
  tabletHolo.position.set(0, 0.08, 0.22);
  tabletHolo.rotation.x = -0.22;
  tabletHolo.userData.tvtIgnoreLos = true;
  tabletGroup.add(tabletHolo);

  // Luminous holographic wrist command ring on Commander's gesturing right hand
  const wristHoloMat = new THREE.MeshBasicMaterial({
    color: "#38bdf8",
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const wristHoloRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 8, 24), wristHoloMat);
  wristHoloRing.position.set(0, -0.58, 0.02);
  wristHoloRing.rotation.x = Math.PI / 2;
  wristHoloRing.userData.tvtIgnoreLos = true;
  commander.rightElbow.add(wristHoloRing);

  // ---------------------------------------------------------------------------
  // 2. Supporting NOC Routing Specialist + Dual-Screen Telemetry Console (NE)
  //    Positioned at (+4.95, 0.10, -2.55) -> r = 14.05 > 13.24 (ZERO table clip!)
  // ---------------------------------------------------------------------------
  const specialistDais = new THREE.Group();
  specialistDais.position.set(5.05, 0.1, -2.55);
  floorGroup.add(specialistDais);

  const specBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.04, 1.22, 0.36, 28),
    daisObsidianMat
  );
  specBase.position.y = 0.18;
  specBase.receiveShadow = true;
  specialistDais.add(specBase);

  const specTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.98, 0.32, 28),
    daisTitaniumMat
  );
  specTop.position.y = 0.52;
  specTop.receiveShadow = true;
  specialistDais.add(specTop);

  const specialist = buildNocHumanActor({
    skinHex: "#eab994",
    hairHex: "#2a201b",
    jacketHex: "#1c2a3a",
    trousersHex: "#0f172a",
    crestHex: "#10b981",
    withFullHeadset: false,
    baseY: 0.78,
    baseYaw: -0.26,
    scale: 1.08,
  });
  specialist.root.position.set(5.05, 0.78, -2.55);
  specialist.root.rotation.y = -0.26;
  floorGroup.add(specialist.root);

  // Illuminated Dual-Screen NOC Telemetry Console standing cleanly beside Specialist
  const consoleTex = bakeTelemetryScreenTexture(128, 88, "console");
  registry.track(consoleTex);
  const consoleScreenMat = new THREE.MeshStandardMaterial({
    map: consoleTex,
    color: "#38bdf8",
    emissive: "#38bdf8",
    emissiveMap: consoleTex,
    emissiveIntensity: 1.85,
    roughness: 0.16,
    metalness: 0.1,
  });

  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(6.08, 0.1, -1.78);
  consoleGroup.rotation.y = -0.42;
  floorGroup.add(consoleGroup);

  const consolePedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.36, 2.22, 14),
    daisObsidianMat
  );
  consolePedestal.position.y = 1.11;
  consoleGroup.add(consolePedestal);

  const consoleDeck = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 0.76), daisTitaniumMat);
  consoleDeck.position.set(0, 2.24, 0);
  consoleDeck.rotation.x = 0.16;
  consoleGroup.add(consoleDeck);

  const consoleMonitorL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.5, 0.05), daisObsidianMat);
  consoleMonitorL.position.set(-0.38, 2.68, -0.14);
  consoleMonitorL.rotation.set(-0.14, 0.16, 0);
  consoleGroup.add(consoleMonitorL);

  const consoleScreenL = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.42), consoleScreenMat);
  consoleScreenL.position.z = 0.03;
  consoleMonitorL.add(consoleScreenL);

  const consoleMonitorR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.5, 0.05), daisObsidianMat);
  consoleMonitorR.position.set(0.38, 2.68, -0.14);
  consoleMonitorR.rotation.set(-0.14, -0.16, 0);
  consoleGroup.add(consoleMonitorR);

  const consoleScreenR = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.42), consoleScreenMat);
  consoleScreenR.position.z = 0.03;
  consoleMonitorR.add(consoleScreenR);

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
  const rogueSurf = latLonToWarTable(DEFAULT_ROGUE_AS.latitude, DEFAULT_ROGUE_AS.longitude, 0.04);
  const roguePos = new THREE.Vector3(rogueSurf.x, rogueSurf.y, rogueSurf.z);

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
    goldenTubeGeos.push(new THREE.TubeGeometry(curve, 38, 0.074, 8, false));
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
  const tmpLookTarget = new THREE.Vector3();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const tmpQuat = new THREE.Quaternion();
  const tmpMat = new THREE.Matrix4();
  const tmpForward = new THREE.Vector3(0, 0, 1);
  const tmpColor = new THREE.Color();

  let smoothCyan = 1.0;
  let smoothWithdraw = 0.0;
  let smoothBeacon = 0.0;
  let smoothGolden = 0.0;
  let smoothRpki = 0.24;
  let packetClock = 0.0;

  // Commander damped pose angles
  let cmdRightShX = -0.78;
  let cmdRightShZ = -0.18;
  let cmdRightElX = -0.52;
  let cmdLeftShX = -0.72;
  let cmdLeftElX = -0.95;
  let cmdHeadYaw = 0.04;
  let cmdHeadPitch = 0.14;
  let cmdTorsoYaw = 0.0;
  let cmdBrowOffset = 0.0;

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

  const update = (
    dt: number,
    elapsedSec: number,
    phase: NocActivityPhaseId,
    phaseElapsedSec: number,
    lightingMode: "nocturne" | "daylight"
  ) => {
    const safeDt = dt > 0 ? Math.min(0.05, dt) : 0.016;
    const frame = evaluateNocChoreography(phase, phaseElapsedSec);

    smoothCyan = dampValue(smoothCyan, frame.cyanJetIntensity, 7.5, safeDt);
    smoothWithdraw = dampValue(smoothWithdraw, frame.withdrawalPacketIntensity, 8.0, safeDt);
    smoothBeacon = dampValue(smoothBeacon, frame.hijackBeaconIntensity, 8.0, safeDt);
    smoothGolden = dampValue(smoothGolden, frame.goldenRerouteIntensity, 7.5, safeDt);
    smoothRpki = dampValue(smoothRpki, frame.rpkiCrownIntensity, 7.5, safeDt);

    packetClock += (dt > 0 ? Math.min(0.05, dt) : 0) * frame.packetSpeedScale;

    // 1. Dynamic Tablet, Crest, Dais, Wrist Ring & Console Accent Color
    tmpColor.set(frame.tabletAccentHex);
    const emissiveGain = lightingMode === "daylight" ? 1.55 : 2.25;
    tabletScreenMat.color.lerp(tmpColor, Math.min(1, safeDt * 10.0));
    tabletScreenMat.emissive.lerp(tmpColor, Math.min(1, safeDt * 10.0));
    tabletScreenMat.emissiveIntensity = emissiveGain + 0.3 * Math.sin(elapsedSec * 4.0);
    tabletFrameMat.color.copy(tabletScreenMat.emissive);
    tabletHoloMat.color.copy(tabletScreenMat.emissive);
    tabletHoloMat.opacity = 0.26 + 0.12 * Math.sin(elapsedSec * 3.4);
    wristHoloMat.color.copy(tabletScreenMat.emissive);
    wristHoloRing.rotation.z = elapsedSec * 2.4;

    daisGlowRingMat.color.copy(tabletScreenMat.emissive);
    daisGlowRingMat.emissive.copy(tabletScreenMat.emissive);
    consoleScreenMat.emissive.copy(tabletScreenMat.emissive);
    commander.headsetLedMat.emissive.copy(tabletScreenMat.emissive);
    commander.crestMat.emissiveIntensity = 2.2 + 0.45 * Math.sin(elapsedSec * 3.0);

    // 2. Commander Expressive Choreography & Natural Breathing + Eye Blinking
    const breath = Math.sin(elapsedSec * 2.1);
    commander.torsoPivot.position.y = 1.84 + breath * 0.016;
    commander.torsoPivot.scale.y = 1.0 + breath * 0.008;

    let tgtRightShX = -1.32 + Math.sin(elapsedSec * 1.45) * 0.1;
    let tgtRightShZ = -0.38 + Math.cos(elapsedSec * 1.15) * 0.12;
    let tgtRightElX = -0.44 + Math.sin(elapsedSec * 1.7) * 0.1;
    let tgtLeftShX = -1.1 + Math.sin(elapsedSec * 1.1) * 0.04;
    let tgtLeftElX = -0.92;
    let tgtHeadYaw = 0.06 + Math.sin(elapsedSec * 0.75) * 0.12;
    let tgtHeadPitch = 0.1 + Math.sin(elapsedSec * 0.9) * 0.04;
    let tgtTorsoYaw = Math.sin(elapsedSec * 0.65) * 0.06;
    let tgtBrow = 0.0;

    if (frame.commanderGestureMode === "alert_raise") {
      // Raises right hand urgently to initiate RPKI filter while eyeing AS64512
      tgtRightShX = -2.35 + Math.sin(elapsedSec * 5.2) * 0.1;
      tgtRightShZ = -0.34;
      tgtRightElX = -0.35 + Math.sin(elapsedSec * 5.2) * 0.08;
      tgtLeftShX = -1.18;
      tgtLeftElX = -0.88;
      tgtHeadYaw = 0.24 + Math.sin(elapsedSec * 2.8) * 0.05;
      tgtHeadPitch = 0.06;
      tgtTorsoYaw = 0.14;
      tgtBrow = -0.14;
    } else if (frame.commanderGestureMode === "reroute_sweep") {
      // Sweeps right hand boldly high across golden <80ms failover arcs
      const sweep = Math.sin(elapsedSec * 2.4);
      tgtRightShX = -1.96 + Math.cos(elapsedSec * 2.4) * 0.14;
      tgtRightShZ = -0.42 + sweep * 0.3;
      tgtRightElX = -0.26 + Math.sin(elapsedSec * 2.4) * 0.1;
      tgtLeftShX = -1.16;
      tgtLeftElX = -0.9;
      tgtHeadYaw = 0.18 + sweep * 0.12;
      tgtHeadPitch = 0.08;
      tgtTorsoYaw = 0.12 + sweep * 0.07;
      tgtBrow = 0.04;
    } else if (frame.commanderGestureMode === "rpki_confirm") {
      // Calm authoritative open-palm lock over converged emerald RPKI network
      tgtRightShX = -1.52 + Math.sin(elapsedSec * 1.6) * 0.06;
      tgtRightShZ = -0.32;
      tgtRightElX = -0.38;
      tgtLeftShX = -1.16;
      tgtLeftElX = -0.94;
      tgtHeadYaw = 0.02 + Math.sin(elapsedSec * 0.9) * 0.1;
      tgtHeadPitch = 0.04;
      tgtTorsoYaw = 0.03;
      tgtBrow = 0.08;
    }

    cmdRightShX = dampValue(cmdRightShX, tgtRightShX, 9.0, safeDt);
    cmdRightShZ = dampValue(cmdRightShZ, tgtRightShZ, 9.0, safeDt);
    cmdRightElX = dampValue(cmdRightElX, tgtRightElX, 9.0, safeDt);
    cmdLeftShX = dampValue(cmdLeftShX, tgtLeftShX, 8.5, safeDt);
    cmdLeftElX = dampValue(cmdLeftElX, tgtLeftElX, 8.5, safeDt);
    cmdHeadYaw = dampValue(cmdHeadYaw, tgtHeadYaw, 7.5, safeDt);
    cmdHeadPitch = dampValue(cmdHeadPitch, tgtHeadPitch, 7.5, safeDt);
    cmdTorsoYaw = dampValue(cmdTorsoYaw, tgtTorsoYaw, 7.0, safeDt);
    cmdBrowOffset = dampValue(cmdBrowOffset, tgtBrow, 8.5, safeDt);

    commander.rightShoulder.rotation.set(cmdRightShX, 0, cmdRightShZ);
    commander.rightElbow.rotation.set(cmdRightElX, 0, 0);
    commander.leftShoulder.rotation.set(cmdLeftShX, 0.22, 0.28);
    commander.leftElbow.rotation.set(cmdLeftElX, -0.16, 0);
    commander.headGroup.rotation.set(cmdHeadPitch, cmdHeadYaw, 0);
    commander.torsoPivot.rotation.y = cmdTorsoYaw;
    commander.leftBrow.rotation.z = Math.PI * 0.19 - cmdBrowOffset;
    commander.rightBrow.rotation.z = Math.PI * 0.19 + cmdBrowOffset;

    // Natural smooth blink cycle (~every 4.2s)
    const blinkCycle = elapsedSec % 4.2;
    const blinkScaleY =
      blinkCycle > 4.06 ? Math.max(0.14, 1.0 - Math.sin(((blinkCycle - 4.06) / 0.14) * Math.PI) * 0.86) : 1.0;
    commander.leftEyeGroup.scale.y = blinkScaleY;
    commander.rightEyeGroup.scale.y = blinkScaleY;

    // 3. Supporting NOC Specialist Console Operations Animation
    const specBreath = Math.sin(elapsedSec * 2.25 + 1.1);
    specialist.torsoPivot.position.y = 1.84 + specBreath * 0.014;
    const typingSpeed = phase === "hijack_cut" || phase === "bgp_reroute" ? 6.8 : 3.2;
    specialist.leftShoulder.rotation.set(-0.78 + Math.sin(elapsedSec * typingSpeed) * 0.07, -0.15, 0.18);
    specialist.leftElbow.rotation.set(-0.72 + Math.cos(elapsedSec * typingSpeed) * 0.08, 0, 0);
    specialist.rightShoulder.rotation.set(-0.84 + Math.cos(elapsedSec * typingSpeed) * 0.07, 0.15, -0.16);
    specialist.rightElbow.rotation.set(-0.68 + Math.sin(elapsedSec * typingSpeed) * 0.08, 0, 0);
    specialist.headGroup.rotation.set(
      0.16 + Math.sin(elapsedSec * 1.1) * 0.05,
      -0.12 + Math.sin(elapsedSec * 0.85 + 0.8) * 0.18,
      0
    );
    const specBlinkCycle = (elapsedSec + 1.9) % 4.6;
    const specBlinkY =
      specBlinkCycle > 4.46
        ? Math.max(0.14, 1.0 - Math.sin(((specBlinkCycle - 4.46) / 0.14) * Math.PI) * 0.86)
        : 1.0;
    specialist.leftEyeGroup.scale.y = specBlinkY;
    specialist.rightEyeGroup.scale.y = specBlinkY;

    // 4. Cyan Global Anycast Fiber Jets
    cyanJetMat.opacity = 0.25 + 0.72 * smoothCyan;
    cyanJetMat.emissiveIntensity = 1.4 + 1.2 * smoothCyan;
    updatePacketSwarm(cyanJetsMesh, cyanTracks, smoothCyan, 1.0, 1.0);

    // 5. Crimson Route-Hijack / Subsea-Cut Alert Beacon & BGP Withdrawal Packets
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

    // 6. Instantaneous Golden BGP Anycast Reroute Arcs & High-Speed Golden Jets
    const goldenActive = smoothGolden > 0.025;
    goldenArcsMesh.visible = goldenActive;
    if (goldenActive) {
      const shimmer = 0.5 + 0.5 * Math.sin(elapsedSec * 5.2);
      goldenArcMat.opacity = Math.min(0.95, (0.62 + 0.33 * shimmer) * smoothGolden);
      goldenArcMat.emissiveIntensity = (1.75 + 0.95 * shimmer) * smoothGolden;
    }
    goldenJetMat.opacity = Math.min(0.98, smoothGolden * 1.05);
    updatePacketSwarm(goldenJetsMesh, goldenTracks, smoothGolden, 1.35, 1.25);

    // 7. Luminous Emerald RPKI Cryptographic Validation Shield Rings & Crown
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

    // Keep unused scratch ref cleanly touched if needed by TS strict
    tmpLookTarget.copy(tmpPos);
  };

  // Run one initial pose evaluation at t=0 so frame 1 is immediately posed cleanly!
  update(0.016, 0, "anycast_flow", 0, "nocturne");

  const dispose = () => {
    tabletTex.dispose();
    consoleTex.dispose();
  };

  return {
    floorGroup,
    deckOverlayGroup,
    update,
    dispose,
  };
}
