export type NocActivityPhaseId =
  | "anycast_flow"
  | "hijack_cut"
  | "bgp_reroute"
  | "rpki_valid";

export type NocPhaseTone = "cyan" | "crimson" | "amber" | "emerald";

export type CommanderGestureMode =
  | "inspect"
  | "alert_raise"
  | "reroute_sweep"
  | "rpki_confirm";

export interface NocPhaseSimulationPreset {
  readonly hijackActive: boolean;
  readonly enforceRpkiRov: boolean;
  readonly enforceAspa: boolean;
  readonly drainedPops: readonly string[];
  readonly triggerRpkiSweep: boolean;
}

export interface NocActivityPhaseSpec {
  readonly id: NocActivityPhaseId;
  readonly index: number;
  readonly code: string;
  readonly tone: NocPhaseTone;
  readonly durationSec: number;
  readonly convergenceMs: number;
  readonly packetDropPct: number;
  readonly accentHex: string;
  readonly gestureMode: CommanderGestureMode;
  readonly simulation: NocPhaseSimulationPreset;
}

export interface NocDirectorState {
  readonly activePhase: NocActivityPhaseId;
  readonly phaseElapsedSec: number;
  readonly autoCycle: boolean;
  readonly transitionCount: number;
}

export interface NocChoreographyFrame {
  readonly phase: NocActivityPhaseId;
  readonly phaseProgress: number;
  readonly packetSpeedScale: number;
  readonly cyanJetIntensity: number;
  readonly withdrawalPacketIntensity: number;
  readonly hijackBeaconIntensity: number;
  readonly goldenRerouteIntensity: number;
  readonly rpkiCrownIntensity: number;
  readonly commanderGestureMode: CommanderGestureMode;
  readonly tabletAccentHex: string;
  readonly convergenceMs: number;
  readonly packetDropPct: number;
}

export const NOC_MAX_DT_SEC = 0.05;

export const NOC_ACTIVITY_PHASES: readonly NocActivityPhaseSpec[] = [
  {
    id: "anycast_flow",
    index: 0,
    code: "01",
    tone: "cyan",
    durationSec: 7.5,
    convergenceMs: 14.2,
    packetDropPct: 0.0,
    accentHex: "#38bdf8",
    gestureMode: "inspect",
    simulation: {
      hijackActive: false,
      enforceRpkiRov: true,
      enforceAspa: true,
      drainedPops: [],
      triggerRpkiSweep: false,
    },
  },
  {
    id: "hijack_cut",
    index: 1,
    code: "02",
    tone: "crimson",
    durationSec: 6.5,
    convergenceMs: 820.0,
    packetDropPct: 82.0,
    accentHex: "#ef4444",
    gestureMode: "alert_raise",
    simulation: {
      hijackActive: true,
      enforceRpkiRov: false,
      enforceAspa: false,
      drainedPops: [],
      triggerRpkiSweep: false,
    },
  },
  {
    id: "bgp_reroute",
    index: 2,
    code: "03",
    tone: "amber",
    durationSec: 7.5,
    convergenceMs: 78.4,
    packetDropPct: 0.0,
    accentHex: "#f59e0b",
    gestureMode: "reroute_sweep",
    simulation: {
      hijackActive: false,
      enforceRpkiRov: true,
      enforceAspa: true,
      drainedPops: ["FRA"],
      triggerRpkiSweep: false,
    },
  },
  {
    id: "rpki_valid",
    index: 3,
    code: "04",
    tone: "emerald",
    durationSec: 7.5,
    convergenceMs: 14.2,
    packetDropPct: 0.0,
    accentHex: "#10b981",
    gestureMode: "rpki_confirm",
    simulation: {
      hijackActive: true,
      enforceRpkiRov: true,
      enforceAspa: true,
      drainedPops: [],
      triggerRpkiSweep: true,
    },
  },
];

const PHASE_SPEC_MAP: Readonly<Record<NocActivityPhaseId, NocActivityPhaseSpec>> = {
  anycast_flow: NOC_ACTIVITY_PHASES[0],
  hijack_cut: NOC_ACTIVITY_PHASES[1],
  bgp_reroute: NOC_ACTIVITY_PHASES[2],
  rpki_valid: NOC_ACTIVITY_PHASES[3],
};

export function clampNocDt(rawDtSec: number, maxDt = NOC_MAX_DT_SEC): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) {
    return 0;
  }
  return rawDtSec > maxDt ? maxDt : rawDtSec;
}

export function getNocPhaseSpec(phase: NocActivityPhaseId): NocActivityPhaseSpec {
  return PHASE_SPEC_MAP[phase];
}

export function getNextNocPhase(phase: NocActivityPhaseId): NocActivityPhaseId {
  const current = PHASE_SPEC_MAP[phase];
  const nextIndex = (current.index + 1) % NOC_ACTIVITY_PHASES.length;
  return NOC_ACTIVITY_PHASES[nextIndex].id;
}

export function createInitialNocDirectorState(
  initialPhase: NocActivityPhaseId = "anycast_flow",
  autoCycle = false
): NocDirectorState {
  return {
    activePhase: initialPhase,
    phaseElapsedSec: 0,
    autoCycle,
    transitionCount: 0,
  };
}

export function selectNocPhase(
  state: NocDirectorState,
  phase: NocActivityPhaseId,
  options?: { readonly disableAutoCycle?: boolean }
): NocDirectorState {
  const nextAutoCycle = options?.disableAutoCycle ? false : state.autoCycle;
  const changed = state.activePhase !== phase;
  return {
    activePhase: phase,
    phaseElapsedSec: 0,
    autoCycle: nextAutoCycle,
    transitionCount: changed ? state.transitionCount + 1 : state.transitionCount,
  };
}

export function toggleNocAutoCycle(state: NocDirectorState): NocDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
  };
}

export function advanceNocDirector(
  state: NocDirectorState,
  rawDtSec: number
): NocDirectorState {
  const dt = clampNocDt(rawDtSec);
  if (dt <= 0) {
    return state;
  }

  const nextElapsed = state.phaseElapsedSec + dt;
  const spec = PHASE_SPEC_MAP[state.activePhase];

  if (state.autoCycle && nextElapsed >= spec.durationSec) {
    const nextPhase = getNextNocPhase(state.activePhase);
    return {
      activePhase: nextPhase,
      phaseElapsedSec: 0,
      autoCycle: true,
      transitionCount: state.transitionCount + 1,
    };
  }

  return {
    ...state,
    phaseElapsedSec: nextElapsed,
  };
}

export function evaluateNocChoreography(
  phase: NocActivityPhaseId,
  phaseElapsedSec: number
): NocChoreographyFrame {
  const spec = PHASE_SPEC_MAP[phase];
  const safeElapsed = Number.isFinite(phaseElapsedSec) && phaseElapsedSec > 0 ? phaseElapsedSec : 0;
  const phaseProgress = Math.min(1, safeElapsed / spec.durationSec);

  switch (phase) {
    case "anycast_flow":
      return {
        phase,
        phaseProgress,
        packetSpeedScale: 1.0,
        cyanJetIntensity: 1.0,
        withdrawalPacketIntensity: 0.0,
        hijackBeaconIntensity: 0.0,
        goldenRerouteIntensity: 0.0,
        rpkiCrownIntensity: 0.24,
        commanderGestureMode: spec.gestureMode,
        tabletAccentHex: spec.accentHex,
        convergenceMs: spec.convergenceMs,
        packetDropPct: spec.packetDropPct,
      };
    case "hijack_cut":
      return {
        phase,
        phaseProgress,
        packetSpeedScale: 0.55,
        cyanJetIntensity: 0.28,
        withdrawalPacketIntensity: 1.0,
        hijackBeaconIntensity: 1.0,
        goldenRerouteIntensity: 0.08,
        rpkiCrownIntensity: 0.0,
        commanderGestureMode: spec.gestureMode,
        tabletAccentHex: spec.accentHex,
        convergenceMs: spec.convergenceMs,
        packetDropPct: spec.packetDropPct,
      };
    case "bgp_reroute":
      return {
        phase,
        phaseProgress,
        packetSpeedScale: 1.85,
        cyanJetIntensity: 0.42,
        withdrawalPacketIntensity: 0.28,
        hijackBeaconIntensity: 0.85,
        goldenRerouteIntensity: 1.0,
        rpkiCrownIntensity: 0.36,
        commanderGestureMode: spec.gestureMode,
        tabletAccentHex: spec.accentHex,
        convergenceMs: spec.convergenceMs,
        packetDropPct: spec.packetDropPct,
      };
    case "rpki_valid":
      return {
        phase,
        phaseProgress,
        packetSpeedScale: 1.25,
        cyanJetIntensity: 0.92,
        withdrawalPacketIntensity: 0.0,
        hijackBeaconIntensity: 0.0,
        goldenRerouteIntensity: 0.22,
        rpkiCrownIntensity: 1.0,
        commanderGestureMode: spec.gestureMode,
        tabletAccentHex: spec.accentHex,
        convergenceMs: spec.convergenceMs,
        packetDropPct: spec.packetDropPct,
      };
  }
}
