import type { NocActivityPhaseId } from "./nocActivityDirector";

export type GuidedTourStopId =
  | "rpki_turret_console"
  | "leo_anycast_mesh"
  | "rpki_laser_seal"
  | "war_table_overview";

export type Vec3Tuple = readonly [number, number, number];

export interface GuidedTourStop {
  readonly id: GuidedTourStopId;
  readonly index: number;
  readonly code: string;
  readonly labelKey:
    | "tourStop0Title"
    | "tourStop1Title"
    | "tourStop2Title"
    | "tourStop3Title";
  readonly phase: NocActivityPhaseId;
  readonly pos: Vec3Tuple;
  readonly look: Vec3Tuple;
  readonly glideDurationSec: number;
  readonly dwellDurationSec: number;
  readonly dwellOrbitAmpRad: number;
}

export interface SphericalOffset {
  readonly radius: number;
  readonly azimuth: number;
  readonly elevation: number;
}

export interface GuidedTourState {
  readonly active: boolean;
  readonly stopIndex: number;
  readonly fromPos: Vec3Tuple;
  readonly fromLook: Vec3Tuple;
  readonly segmentElapsedSec: number;
  readonly inGlide: boolean;
  readonly transitionCount: number;
}

export interface GuidedTourPoseOut {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  glideProgress: number;
}

export const GUIDED_TOUR_MAX_DT_SEC = 0.05;

/**
 * 4 bespoke cinematic viewpoints covering every signature non-human hardware actor of the
 * Nomad BGP Anycast Living World stage with 100% clear sightlines and zero deck/turret clipping.
 */
export const GUIDED_TOUR_STOPS: readonly GuidedTourStop[] = [
  {
    id: "rpki_turret_console",
    index: 0,
    code: "01",
    labelKey: "tourStop0Title",
    phase: "bgp_reroute",
    pos: [-2.1, 6.2, 6.45],
    look: [-1.4, 3.35, -2.25],
    glideDurationSec: 1.15,
    dwellDurationSec: 4.8,
    dwellOrbitAmpRad: 0.045,
  },
  {
    id: "leo_anycast_mesh",
    index: 1,
    code: "02",
    labelKey: "tourStop1Title",
    phase: "anycast_flow",
    pos: [9.2, 6.35, 10.6],
    look: [0.2, 2.75, 0.7],
    glideDurationSec: 1.65,
    dwellDurationSec: 5.0,
    dwellOrbitAmpRad: 0.05,
  },
  {
    id: "rpki_laser_seal",
    index: 2,
    code: "03",
    labelKey: "tourStop2Title",
    phase: "rpki_valid",
    pos: [1.85, 5.55, 8.15],
    look: [0.35, 2.85, -1.05],
    glideDurationSec: 1.6,
    dwellDurationSec: 5.0,
    dwellOrbitAmpRad: 0.055,
  },
  {
    id: "war_table_overview",
    index: 3,
    code: "04",
    labelKey: "tourStop3Title",
    phase: "anycast_flow",
    pos: [0.0, 9.5, 17.6],
    look: [0.0, 2.15, 1.3],
    glideDurationSec: 1.75,
    dwellDurationSec: 5.2,
    dwellOrbitAmpRad: 0.04,
  },
];

/**
 * C2-continuous quintic smootherstep (6t^5 - 15t^4 + 10t^3):
 * guarantees zero velocity AND zero acceleration at t=0 and t=1 for silk-smooth camera glides.
 */
export function c2Smoothstep(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function shortestAngleDelta(fromRad: number, toRad: number): number {
  return Math.atan2(Math.sin(toRad - fromRad), Math.cos(toRad - fromRad));
}

export function cartesianToSphericalOffset(
  pos: Vec3Tuple,
  look: Vec3Tuple
): SphericalOffset {
  const dx = pos[0] - look[0];
  const dy = pos[1] - look[1];
  const dz = pos[2] - look[2];
  const radius = Math.max(0.001, Math.hypot(dx, dy, dz));
  const azimuth = Math.atan2(dx, dz);
  const sinElev = Math.max(-0.995, Math.min(0.995, dy / radius));
  const elevation = Math.asin(sinElev);
  return { radius, azimuth, elevation };
}

export function sphericalOffsetToCartesian(
  look: Vec3Tuple,
  sph: SphericalOffset
): [number, number, number] {
  const cosE = Math.cos(sph.elevation);
  const x = look[0] + sph.radius * cosE * Math.sin(sph.azimuth);
  const y = look[1] + sph.radius * Math.sin(sph.elevation);
  const z = look[2] + sph.radius * cosE * Math.cos(sph.azimuth);
  return [x, y, z];
}

export function getGuidedTourStop(index: number): GuidedTourStop {
  const safe =
    ((Math.floor(index) % GUIDED_TOUR_STOPS.length) + GUIDED_TOUR_STOPS.length) %
    GUIDED_TOUR_STOPS.length;
  return GUIDED_TOUR_STOPS[safe];
}

export function createInitialGuidedTourState(): GuidedTourState {
  const overview = GUIDED_TOUR_STOPS[3];
  return {
    active: false,
    stopIndex: 0,
    fromPos: overview.pos,
    fromLook: overview.look,
    segmentElapsedSec: 0,
    inGlide: true,
    transitionCount: 0,
  };
}

export function startGuidedTour(
  currentPos: Vec3Tuple,
  currentLook: Vec3Tuple,
  startIndex = 0
): GuidedTourState {
  const stop = getGuidedTourStop(startIndex);
  return {
    active: true,
    stopIndex: stop.index,
    fromPos: [currentPos[0], currentPos[1], currentPos[2]],
    fromLook: [currentLook[0], currentLook[1], currentLook[2]],
    segmentElapsedSec: 0,
    inGlide: true,
    transitionCount: 1,
  };
}

export function jumpToGuidedTourStop(
  state: GuidedTourState,
  currentPos: Vec3Tuple,
  currentLook: Vec3Tuple,
  targetStopIndex: number
): GuidedTourState {
  const stop = getGuidedTourStop(targetStopIndex);
  return {
    active: true,
    stopIndex: stop.index,
    fromPos: [currentPos[0], currentPos[1], currentPos[2]],
    fromLook: [currentLook[0], currentLook[1], currentLook[2]],
    segmentElapsedSec: 0,
    inGlide: true,
    transitionCount: state.transitionCount + 1,
  };
}

export function cancelGuidedTour(state: GuidedTourState): GuidedTourState {
  if (!state.active) return state;
  return {
    ...state,
    active: false,
  };
}

export function advanceGuidedTour(
  state: GuidedTourState,
  rawDtSec: number
): {
  readonly state: GuidedTourState;
  readonly stopChanged: boolean;
  readonly activeStop: GuidedTourStop;
} {
  const activeStop = getGuidedTourStop(state.stopIndex);
  if (!state.active || !Number.isFinite(rawDtSec) || rawDtSec <= 0) {
    return { state, stopChanged: false, activeStop };
  }

  const dt = rawDtSec > GUIDED_TOUR_MAX_DT_SEC ? GUIDED_TOUR_MAX_DT_SEC : rawDtSec;
  const nextElapsed = state.segmentElapsedSec + dt;
  const totalStopDuration = activeStop.glideDurationSec + activeStop.dwellDurationSec;

  if (nextElapsed >= totalStopDuration) {
    const nextStop = getGuidedTourStop(state.stopIndex + 1);
    const nextState: GuidedTourState = {
      active: true,
      stopIndex: nextStop.index,
      fromPos: activeStop.pos,
      fromLook: activeStop.look,
      segmentElapsedSec: 0,
      inGlide: true,
      transitionCount: state.transitionCount + 1,
    };
    return { state: nextState, stopChanged: true, activeStop: nextStop };
  }

  const inGlide = nextElapsed < activeStop.glideDurationSec;
  return {
    state: {
      ...state,
      segmentElapsedSec: nextElapsed,
      inGlide,
    },
    stopChanged: false,
    activeStop,
  };
}

/**
 * Evaluates current C2-smoothstep spherical camera pose into a pre-allocated output struct
 * (ZERO heap allocations per frame!).
 */
export function evaluateGuidedTourPose(
  state: GuidedTourState,
  out: GuidedTourPoseOut
): GuidedTourPoseOut {
  const target = getGuidedTourStop(state.stopIndex);

  const rawT =
    target.glideDurationSec > 0
      ? Math.min(1, Math.max(0, state.segmentElapsedSec / target.glideDurationSec))
      : 1;
  const ease = c2Smoothstep(rawT);

  const lx = state.fromLook[0] + (target.look[0] - state.fromLook[0]) * ease;
  const ly = state.fromLook[1] + (target.look[1] - state.fromLook[1]) * ease;
  const lz = state.fromLook[2] + (target.look[2] - state.fromLook[2]) * ease;

  // Spherical offset interpolation around lookAt target avoids clipping straight through deck/towers
  const fromDx = state.fromPos[0] - state.fromLook[0];
  const fromDy = state.fromPos[1] - state.fromLook[1];
  const fromDz = state.fromPos[2] - state.fromLook[2];
  const fromR = Math.max(0.001, Math.hypot(fromDx, fromDy, fromDz));
  const fromAz = Math.atan2(fromDx, fromDz);
  const fromEl = Math.asin(Math.max(-0.995, Math.min(0.995, fromDy / fromR)));

  const toDx = target.pos[0] - target.look[0];
  const toDy = target.pos[1] - target.look[1];
  const toDz = target.pos[2] - target.look[2];
  const toR = Math.max(0.001, Math.hypot(toDx, toDy, toDz));
  const toAz = Math.atan2(toDx, toDz);
  const toEl = Math.asin(Math.max(-0.995, Math.min(0.995, toDy / toR)));

  const radius = fromR + (toR - fromR) * ease;
  const deltaAz = shortestAngleDelta(fromAz, toAz);
  let azimuth = fromAz + deltaAz * ease;
  const elevation = fromEl + (toEl - fromEl) * ease;

  // Gentle cinematic breathing drift strictly during dwell after glide completes
  if (state.segmentElapsedSec > target.glideDurationSec) {
    const dwellSec = state.segmentElapsedSec - target.glideDurationSec;
    const dwellRamp = c2Smoothstep(Math.min(1, dwellSec / 0.8));
    azimuth += Math.sin(dwellSec * 0.55) * target.dwellOrbitAmpRad * dwellRamp;
  }

  const cosE = Math.cos(elevation);
  out.posX = lx + radius * cosE * Math.sin(azimuth);
  out.posY = Math.max(1.85, ly + radius * Math.sin(elevation));
  out.posZ = lz + radius * cosE * Math.cos(azimuth);
  out.lookX = lx;
  out.lookY = ly;
  out.lookZ = lz;
  out.glideProgress = ease;
  return out;
}
