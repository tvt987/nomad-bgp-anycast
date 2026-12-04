import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { BACKBONE_LINKS, DEFAULT_ROGUE_AS, GLOBAL_POPS } from "../engine/topology";
import type { HijackSimulationResult } from "../engine/types";

export type CameraPreset = "GLOBAL" | "HIJACK_AS" | "POLAR";

interface BgpGlobe3DProps {
  hijackActive: boolean;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
  drainedPops: string[];
  cameraPreset: CameraPreset;
  hijackResult: HijackSimulationResult;
  svgFallbackNotice: string;
}

const EARTH_RADIUS = 2.0;

function latLonToVec3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function createLabelSprite(text: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "rgba(7, 11, 18, 0.86)";
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(8, 10, 240, 52, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = colorHex;
    ctx.font = "700 26px JetBrains Mono, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 37);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.62, 0.18, 1);
  return sprite;
}

function isApproximateLand(lat: number, lon: number): boolean {
  // Coarse deterministic continent bounding envelopes for procedural NOC globe point cloud
  const boxes: Array<[number, number, number, number]> = [
    [15, 70, -135, -55], // North America
    [-52, 12, -80, -35], // South America
    [36, 70, -10, 42], // Europe
    [-34, 35, -17, 50], // Africa
    [8, 68, 42, 145], // Asia
    [-10, 22, 95, 140], // SE Asia / Maritime
    [-40, -12, 113, 154], // Australia
  ];
  return boxes.some(
    ([minLat, maxLat, minLon, maxLon]) =>
      lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon
  );
}

function GlobeSvgFallback({
  hijackActive,
  hijackedRatio,
  drainedPops,
  notice,
}: {
  hijackActive: boolean;
  hijackedRatio: number;
  drainedPops: string[];
  notice: string;
}) {
  const drainedSet = new Set(drainedPops);
  const project = (lat: number, lon: number) => ({
    x: ((lon + 180) / 360) * 800,
    y: ((90 - lat) / 180) * 380,
  });

  const roguePt = project(DEFAULT_ROGUE_AS.latitude, DEFAULT_ROGUE_AS.longitude);
  const isBlackhole = hijackActive && hijackedRatio > 0;

  return (
    <div className="globe-fallback-box">
      <div className="fallback-banner">{notice}</div>
      <svg viewBox="0 0 800 380" className="fallback-svg" role="img" aria-label="Global BGP AS Topology Map">
        <rect width="800" height="380" fill="#070B12" />
        {[60, 120, 190, 260, 320].map((y) => (
          <line key={y} x1="0" y1={y} x2="800" y2={y} stroke="rgba(56,189,248,0.12)" />
        ))}
        {[100, 200, 300, 400, 500, 600, 700].map((x) => (
          <line key={x} x1={x} y1="0" x2={x} y2="380" stroke="rgba(56,189,248,0.12)" />
        ))}

        {BACKBONE_LINKS.map((link) => {
          const src = GLOBAL_POPS.find((p) => p.code === link.sourcePop)!;
          const dst = GLOBAL_POPS.find((p) => p.code === link.targetPop)!;
          const p1 = project(src.latitude, src.longitude);
          const p2 = project(dst.latitude, dst.longitude);
          return (
            <line
              key={`${link.sourcePop}-${link.targetPop}`}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={isBlackhole ? "rgba(239,68,68,0.35)" : "rgba(16,185,129,0.75)"}
              strokeWidth="2"
            />
          );
        })}

        {isBlackhole &&
          GLOBAL_POPS.map((pop) => {
            const p = project(pop.latitude, pop.longitude);
            return (
              <line
                key={`hijack-${pop.code}`}
                x1={p.x}
                y1={p.y}
                x2={roguePt.x}
                y2={roguePt.y}
                stroke="#EF4444"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            );
          })}

        {GLOBAL_POPS.map((pop) => {
          const pt = project(pop.latitude, pop.longitude);
          const isDrained = drainedSet.has(pop.code);
          const fill = isDrained ? "#F59E0B" : isBlackhole ? "#EF4444" : "#10B981";
          return (
            <g key={pop.code}>
              <circle cx={pt.x} cy={pt.y} r="7" fill={fill} stroke="#070B12" strokeWidth="2" />
              <text
                x={pt.x}
                y={pt.y - 12}
                textAnchor="middle"
                fill="#E2E8F0"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {pop.code}
              </text>
            </g>
          );
        })}

        <g>
          <polygon
            points={`${roguePt.x},${roguePt.y - 10} ${roguePt.x + 9},${roguePt.y + 7} ${roguePt.x - 9},${roguePt.y + 7}`}
            fill={isBlackhole ? "#EF4444" : "#64748B"}
          />
          <text
            x={roguePt.x}
            y={roguePt.y + 22}
            textAnchor="middle"
            fill={isBlackhole ? "#FCA5A5" : "#94A3B8"}
            fontSize="11"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            AS64512
          </text>
        </g>
      </svg>
    </div>
  );
}

export function BgpGlobe3D({
  hijackActive,
  enforceRpkiRov,
  enforceAspa,
  drainedPops,
  cameraPreset,
  hijackResult,
  svgFallbackNotice,
}: BgpGlobe3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const stateRef = useRef({
    hijackActive,
    enforceRpkiRov,
    enforceAspa,
    hijackedPercent: hijackResult.hijackedPercent,
    drainedSet: new Set(drainedPops),
    cameraPreset,
  });

  stateRef.current = {
    hijackActive,
    enforceRpkiRov,
    enforceAspa,
    hijackedPercent: hijackResult.hijackedPercent,
    drainedSet: new Set(drainedPops),
    cameraPreset,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }

    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      setWebglFailed(true);
      return;
    }

    setWebglFailed(false);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0.6, 1.8, 5.4);

    // Ambient and directional NOC studio lighting
    scene.add(new THREE.AmbientLight(0x88bbee, 0.9));
    const keyLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    keyLight.position.set(6, 5, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x10b981, 0.8);
    rimLight.position.set(-6, -3, -5);
    scene.add(rimLight);

    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const disposables: Array<{ dispose: () => void }> = [];

    // Core dark midnight sphere
    const coreGeo = new THREE.SphereGeometry(EARTH_RADIUS * 0.985, 48, 36);
    const coreMat = new THREE.MeshPhongMaterial({
      color: 0x091322,
      emissive: 0x040914,
      shininess: 22,
      transparent: true,
      opacity: 0.96,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    globeGroup.add(coreMesh);
    disposables.push(coreGeo, coreMat);

    // Wireframe lat/lon graticule sphere
    const wireGeo = new THREE.SphereGeometry(EARTH_RADIUS, 28, 18);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.16,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    globeGroup.add(wireMesh);
    disposables.push(wireGeo, wireMat);

    // Procedural continent land-dot matrix
    const landCoords: number[] = [];
    for (let lat = -60; lat <= 72; lat += 4) {
      for (let lon = -180; lon < 180; lon += 4) {
        if (isApproximateLand(lat, lon)) {
          const p = latLonToVec3(lat, lon, EARTH_RADIUS * 1.008);
          landCoords.push(p.x, p.y, p.z);
        }
      }
    }
    const landGeo = new THREE.BufferGeometry();
    landGeo.setAttribute("position", new THREE.Float32BufferAttribute(landCoords, 3));
    const landMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.032,
      transparent: true,
      opacity: 0.45,
    });
    globeGroup.add(new THREE.Points(landGeo, landMat));
    disposables.push(landGeo, landMat);

    // Outer orbital telemetry ring
    const ringGeo = new THREE.RingGeometry(EARTH_RADIUS * 1.18, EARTH_RADIUS * 1.195, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
    });
    const orbitRing = new THREE.Mesh(ringGeo, ringMat);
    orbitRing.rotation.x = Math.PI / 2.25;
    globeGroup.add(orbitRing);
    disposables.push(ringGeo, ringMat);

    // 8 Tier-1 IXP PoP Monoliths
    const popMaterials = new Map<string, THREE.MeshStandardMaterial>();
    const popVecMap = new Map<string, THREE.Vector3>();

    for (const pop of GLOBAL_POPS) {
      const surfacePos = latLonToVec3(pop.latitude, pop.longitude, EARTH_RADIUS);
      popVecMap.set(pop.code, surfacePos);

      const heightScale = 0.24 + (pop.baselineTrafficGbps / 320) * 0.26;
      const monoGeo = new THREE.CylinderGeometry(0.032, 0.052, heightScale, 6);
      const monoMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x059669,
        emissiveIntensity: 0.85,
        metalness: 0.3,
        roughness: 0.25,
      });
      const monolith = new THREE.Mesh(monoGeo, monoMat);
      const normal = surfacePos.clone().normalize();
      monolith.position.copy(normal.clone().multiplyScalar(EARTH_RADIUS + heightScale / 2));
      monolith.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      globeGroup.add(monolith);
      popMaterials.set(pop.code, monoMat);
      disposables.push(monoGeo, monoMat);

      // Base halo ring
      const baseGeo = new THREE.RingGeometry(0.055, 0.088, 24);
      const baseMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      });
      const baseRing = new THREE.Mesh(baseGeo, baseMat);
      baseRing.position.copy(normal.clone().multiplyScalar(EARTH_RADIUS + 0.015));
      baseRing.lookAt(normal.clone().multiplyScalar(EARTH_RADIUS + 1.0));
      globeGroup.add(baseRing);
      disposables.push(baseGeo, baseMat);

      // Monospace sprite label
      const label = createLabelSprite(pop.code, "#38BDF8");
      label.position.copy(normal.clone().multiplyScalar(EARTH_RADIUS + heightScale + 0.16));
      globeGroup.add(label);
      disposables.push(label.material, label.material.map!);
    }

    // Rogue AS64512 Pyramid Beacon
    const rogueSurface = latLonToVec3(DEFAULT_ROGUE_AS.latitude, DEFAULT_ROGUE_AS.longitude, EARTH_RADIUS);
    const rogueNormal = rogueSurface.clone().normalize();
    const rogueGeo = new THREE.ConeGeometry(0.085, 0.34, 4);
    const rogueMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 1.0,
    });
    const rogueBeacon = new THREE.Mesh(rogueGeo, rogueMat);
    rogueBeacon.position.copy(rogueNormal.clone().multiplyScalar(EARTH_RADIUS + 0.17));
    rogueBeacon.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rogueNormal);
    globeGroup.add(rogueBeacon);
    disposables.push(rogueGeo, rogueMat);

    const rogueRingGeo = new THREE.RingGeometry(0.11, 0.16, 32);
    const rogueRingMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const rogueShockRing = new THREE.Mesh(rogueRingGeo, rogueRingMat);
    rogueShockRing.position.copy(rogueNormal.clone().multiplyScalar(EARTH_RADIUS + 0.02));
    rogueShockRing.lookAt(rogueNormal.clone().multiplyScalar(EARTH_RADIUS + 1.5));
    globeGroup.add(rogueShockRing);
    disposables.push(rogueRingGeo, rogueRingMat);

    const rogueLabel = createLabelSprite("AS64512", "#EF4444");
    rogueLabel.position.copy(rogueNormal.clone().multiplyScalar(EARTH_RADIUS + 0.50));
    globeGroup.add(rogueLabel);
    disposables.push(rogueLabel.material, rogueLabel.material.map!);

    // Legitimate Backbone Arcs + Animated Packet Pulses
    interface AnimatedArc {
      curve: THREE.QuadraticBezierCurve3;
      lineMat: THREE.LineBasicMaterial;
      pulse: THREE.Mesh;
      pulseMat: THREE.MeshBasicMaterial;
      speed: number;
      phase: number;
    }

    const backboneArcs: AnimatedArc[] = [];
    const pulseGeo = new THREE.SphereGeometry(0.036, 10, 10);
    disposables.push(pulseGeo);

    BACKBONE_LINKS.forEach((link, idx) => {
      const start = popVecMap.get(link.sourcePop)!;
      const end = popVecMap.get(link.targetPop)!;
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const dist = start.distanceTo(end);
      mid.normalize().multiplyScalar(EARTH_RADIUS + 0.25 + dist * 0.22);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const pts = curve.getPoints(36);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.78,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      globeGroup.add(line);
      disposables.push(lineGeo, lineMat);

      const pulseMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const pulse = new THREE.Mesh(pulseGeo, pulseMat);
      globeGroup.add(pulse);
      disposables.push(pulseMat);

      backboneArcs.push({
        curve,
        lineMat,
        pulse,
        pulseMat,
        speed: 0.22 + (idx % 4) * 0.05,
        phase: idx * 0.17,
      });
    });

    // Rogue Hijack Siphon Arcs (PoPs -> Rogue AS64512)
    const hijackArcs: AnimatedArc[] = [];
    GLOBAL_POPS.forEach((pop, idx) => {
      const start = popVecMap.get(pop.code)!;
      const end = rogueSurface.clone();
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const dist = start.distanceTo(end);
      mid.normalize().multiplyScalar(EARTH_RADIUS + 0.35 + dist * 0.26);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const pts = curve.getPoints(36);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.0,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      globeGroup.add(line);
      disposables.push(lineGeo, lineMat);

      const pulseMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.0 });
      const pulse = new THREE.Mesh(pulseGeo, pulseMat);
      globeGroup.add(pulse);
      disposables.push(pulseMat);

      hijackArcs.push({
        curve,
        lineMat,
        pulse,
        pulseMat,
        speed: 0.42 + (idx % 3) * 0.07,
        phase: idx * 0.13,
      });
    });

    // Interactive pointer drag rotation
    let dragging = false;
    let prevX = 0;
    let userYawOffset = -0.35;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      userYawOffset += (e.clientX - prevX) * 0.008;
      prevX = e.clientX;
    };
    const onPointerUp = () => {
      dragging = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!renderer || !container) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 340);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const targetCamPos = new THREE.Vector3(0.6, 1.8, 5.4);
    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const s = stateRef.current;

      const isActiveBlackhole = s.hijackActive && s.hijackedPercent > 0;
      const isShielded = s.hijackActive && s.hijackedPercent === 0;

      // Camera presets interpolation
      if (s.cameraPreset === "POLAR") {
        targetCamPos.set(0.05, 5.35, 1.15);
      } else if (s.cameraPreset === "HIJACK_AS") {
        targetCamPos.set(-1.35, 2.35, 3.65);
      } else {
        targetCamPos.set(0.4, 1.65, 5.35);
      }
      camera.position.lerp(targetCamPos, 0.06);
      camera.lookAt(0, 0, 0);

      // Slow Earth rotation when in GLOBAL or POLAR; focus EMEA when HIJACK_AS
      if (!dragging) {
        if (s.cameraPreset === "HIJACK_AS") {
          globeGroup.rotation.y += (-1.25 - globeGroup.rotation.y) * 0.05;
        } else {
          globeGroup.rotation.y = userYawOffset + t * 0.11;
        }
      } else {
        globeGroup.rotation.y = userYawOffset;
      }

      // Update PoP monolith colors
      for (const pop of GLOBAL_POPS) {
        const mat = popMaterials.get(pop.code);
        if (!mat) continue;
        if (s.drainedSet.has(pop.code)) {
          mat.color.setHex(0xf59e0b);
          mat.emissive.setHex(0xb45309);
        } else if (isActiveBlackhole) {
          mat.color.setHex(0xef4444);
          mat.emissive.setHex(0x991b1b);
        } else {
          mat.color.setHex(0x10b981);
          mat.emissive.setHex(0x059669);
        }
      }

      // Rogue beacon pulse
      if (isActiveBlackhole) {
        rogueMat.color.setHex(0xef4444);
        rogueMat.emissive.setHex(0xdc2626);
        const pulseScale = 1.0 + Math.sin(t * 7.0) * 0.45;
        rogueShockRing.scale.set(pulseScale, pulseScale, 1);
        rogueRingMat.color.setHex(0xef4444);
        rogueRingMat.opacity = 0.85;
      } else if (isShielded) {
        rogueMat.color.setHex(0x64748b);
        rogueMat.emissive.setHex(0x1e293b);
        rogueShockRing.scale.set(1.15, 1.15, 1);
        rogueRingMat.color.setHex(0x10b981);
        rogueRingMat.opacity = 0.55;
      } else {
        rogueMat.color.setHex(0xf59e0b);
        rogueMat.emissive.setHex(0x78350f);
        rogueShockRing.scale.set(0.95, 0.95, 1);
        rogueRingMat.color.setHex(0xf59e0b);
        rogueRingMat.opacity = 0.35;
      }

      // Backbone arc visuals
      for (const arc of backboneArcs) {
        arc.lineMat.color.setHex(isActiveBlackhole ? 0x64748b : 0x10b981);
        arc.lineMat.opacity = isActiveBlackhole ? 0.25 : 0.85;
        arc.pulseMat.color.setHex(isActiveBlackhole ? 0xf59e0b : 0x38bdf8);
        const u = (t * arc.speed + arc.phase) % 1;
        arc.pulse.position.copy(arc.curve.getPoint(u));
      }

      // Hijack crimson arcs
      for (const arc of hijackArcs) {
        arc.lineMat.opacity = isActiveBlackhole ? 0.9 : 0.0;
        arc.pulseMat.opacity = isActiveBlackhole ? 1.0 : 0.0;
        arc.pulse.visible = isActiveBlackhole;
        if (isActiveBlackhole) {
          const u = (t * arc.speed + arc.phase) % 1;
          arc.pulse.position.copy(arc.curve.getPoint(u));
        }
      }

      renderer?.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      domEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      for (const item of disposables) {
        item.dispose();
      }
      renderer?.dispose();
      container.replaceChildren();
    };
  }, []);

  if (webglFailed) {
    return (
      <GlobeSvgFallback
        hijackActive={hijackActive}
        hijackedRatio={hijackResult.hijackedPercent}
        drainedPops={drainedPops}
        notice={svgFallbackNotice}
      />
    );
  }

  return <div ref={mountRef} className="globe-canvas-mount" aria-label="3D Autonomous-System Globe" />;
}
