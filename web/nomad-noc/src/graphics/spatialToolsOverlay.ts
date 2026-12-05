import * as THREE from "three";

export type Vec3Tuple = readonly [number, number, number];

export interface ProjectedPoint2D {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

export function projectWorldToViewport(
  worldPos: Vec3Tuple,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  scratch: THREE.Vector3,
  marginPx = 20
): ProjectedPoint2D {
  scratch.set(worldPos[0], worldPos[1], worldPos[2]);
  scratch.project(camera);

  const behindCamera = scratch.z > 1 || scratch.z < -1;
  const x = (scratch.x * 0.5 + 0.5) * viewportWidth;
  const y = (-scratch.y * 0.5 + 0.5) * viewportHeight;
  const visible =
    !behindCamera &&
    x >= -marginPx &&
    x <= viewportWidth + marginPx &&
    y >= -marginPx &&
    y <= viewportHeight + marginPx;

  return { x, y, visible };
}

export interface CalloutAnchor {
  readonly id: string;
  readonly worldPos: Vec3Tuple;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly tone: "emerald" | "amber" | "crimson" | "cyan";
}

export interface ProjectedCalloutPin {
  readonly id: string;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly cardX: number;
  readonly cardY: number;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly tone: "emerald" | "amber" | "crimson" | "cyan";
}

/**
 * Rule 7 Hover/Selection Single-Callout Pin Projector:
 * Renders at most 1 active hover or selected pin clamped strictly inside the viewport.
 */
export function projectSingleCalloutPin(
  anchor: CalloutAnchor | null,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  scratch: THREE.Vector3
): ProjectedCalloutPin | null {
  if (!anchor) return null;
  const proj = projectWorldToViewport(
    anchor.worldPos,
    camera,
    viewportWidth,
    viewportHeight,
    scratch
  );
  if (!proj.visible) return null;

  const cardW = 224;
  const cardH = 68;
  const pad = 14;
  const preferLeft = proj.x + 16 + cardW > viewportWidth - pad && proj.x - cardW - 16 >= pad;
  const rawCardX = preferLeft ? proj.x - cardW - 16 : proj.x + 16;
  const cardX = Math.min(
    Math.max(rawCardX, pad),
    Math.max(pad, viewportWidth - cardW - pad)
  );
  const cardY = Math.min(
    Math.max(proj.y - cardH - 14, pad + 42),
    Math.max(pad + 42, viewportHeight - cardH - 58)
  );

  return {
    id: anchor.id,
    anchorX: proj.x,
    anchorY: proj.y,
    cardX,
    cardY,
    title: anchor.title,
    subtitle: anchor.subtitle,
    badge: anchor.badge,
    tone: anchor.tone,
  };
}
