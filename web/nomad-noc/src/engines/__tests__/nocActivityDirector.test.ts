import { describe, expect, it } from "vitest";
import {
  advanceNocDirector,
  clampNocDt,
  createInitialNocDirectorState,
  evaluateNocChoreography,
  getNextNocPhase,
  getNocPhaseSpec,
  NOC_ACTIVITY_PHASES,
  NOC_MAX_DT_SEC,
  selectNocPhase,
  toggleNocAutoCycle,
} from "../nocActivityDirector";

describe("Global NOC Living World Activity Director", () => {
  it("defines 4 ordered choreography phases with deterministic simulation presets", () => {
    expect(NOC_ACTIVITY_PHASES.map((p) => p.id)).toEqual([
      "anycast_flow",
      "hijack_cut",
      "bgp_reroute",
      "rpki_valid",
    ]);

    const reroute = getNocPhaseSpec("bgp_reroute");
    expect(reroute.convergenceMs).toBeLessThan(80);
    expect(reroute.packetDropPct).toBe(0);
    expect(reroute.simulation.drainedPops).toEqual(["FRA"]);
    expect(reroute.simulation.enforceRpkiRov).toBe(true);

    const hijack = getNocPhaseSpec("hijack_cut");
    expect(hijack.simulation.hijackActive).toBe(true);
    expect(hijack.simulation.enforceRpkiRov).toBe(false);

    const rpki = getNocPhaseSpec("rpki_valid");
    expect(rpki.simulation.enforceRpkiRov).toBe(true);
    expect(rpki.simulation.enforceAspa).toBe(true);
    expect(rpki.simulation.triggerRpkiSweep).toBe(true);
  });

  it("initializes cleanly and handles manual phase selection and auto-cycle toggling", () => {
    const initial = createInitialNocDirectorState();
    expect(initial.activePhase).toBe("anycast_flow");
    expect(initial.autoCycle).toBe(false);
    expect(initial.transitionCount).toBe(0);

    const cycling = toggleNocAutoCycle(initial);
    expect(cycling.autoCycle).toBe(true);

    const picked = selectNocPhase(cycling, "bgp_reroute", { disableAutoCycle: true });
    expect(picked.activePhase).toBe("bgp_reroute");
    expect(picked.phaseElapsedSec).toBe(0);
    expect(picked.autoCycle).toBe(false);
    expect(picked.transitionCount).toBe(1);

    // Selecting same phase again resets elapsed clock without incrementing transition count
    const repicked = selectNocPhase({ ...picked, phaseElapsedSec: 2.5 }, "bgp_reroute");
    expect(repicked.phaseElapsedSec).toBe(0);
    expect(repicked.transitionCount).toBe(1);
  });

  it("clamps runaway or invalid dt values strictly to [0, 0.05] seconds", () => {
    expect(clampNocDt(-1)).toBe(0);
    expect(clampNocDt(Number.NaN)).toBe(0);
    expect(clampNocDt(0.016)).toBeCloseTo(0.016, 6);
    expect(clampNocDt(2.4)).toBe(NOC_MAX_DT_SEC);
  });

  it("cycles deterministically across all 4 phases and wraps back to anycast_flow when autoCycle is enabled", () => {
    expect(getNextNocPhase("anycast_flow")).toBe("hijack_cut");
    expect(getNextNocPhase("hijack_cut")).toBe("bgp_reroute");
    expect(getNextNocPhase("bgp_reroute")).toBe("rpki_valid");
    expect(getNextNocPhase("rpki_valid")).toBe("anycast_flow");

    let state = createInitialNocDirectorState("anycast_flow", true);
    const visited: string[] = [state.activePhase];

    // Step in 0.05s increments across ~32 seconds (> full 4-phase loop of 29s)
    for (let i = 0; i < 640; i++) {
      const next = advanceNocDirector(state, 0.05);
      if (next.activePhase !== state.activePhase) {
        visited.push(next.activePhase);
      }
      state = next;
    }

    expect(visited.slice(0, 5)).toEqual([
      "anycast_flow",
      "hijack_cut",
      "bgp_reroute",
      "rpki_valid",
      "anycast_flow",
    ]);
    expect(state.transitionCount).toBeGreaterThanOrEqual(4);
  });

  it("does not switch phases when autoCycle is disabled even after phase duration elapses", () => {
    let state = createInitialNocDirectorState("hijack_cut", false);
    for (let i = 0; i < 300; i++) {
      state = advanceNocDirector(state, 0.05);
    }
    expect(state.activePhase).toBe("hijack_cut");
    expect(state.phaseElapsedSec).toBeCloseTo(15.0, 2);
    expect(state.transitionCount).toBe(0);
  });

  it("evaluates distinct non-human hardware choreography weights for each phase", () => {
    const flow = evaluateNocChoreography("anycast_flow", 1.2);
    expect(flow.cyanJetIntensity).toBe(1.0);
    expect(flow.hijackBeaconIntensity).toBe(0);
    expect(flow.goldenRerouteIntensity).toBe(0);
    expect(flow.laserFenceIntensity).toBe(0);
    expect(flow.leoFailoverMix).toBe(0);
    expect(flow.defenseMode).toBe("leo_mesh_scan");
    expect(flow.opticalAccentHex).toBe("#38bdf8");

    const hijack = evaluateNocChoreography("hijack_cut", 2.0);
    expect(hijack.hijackBeaconIntensity).toBe(1.0);
    expect(hijack.withdrawalPacketIntensity).toBe(1.0);
    expect(hijack.turretLockIntensity).toBe(1.0);
    expect(hijack.laserFenceIntensity).toBe(1.0);
    expect(hijack.interceptorEngageIntensity).toBe(1.0);
    expect(hijack.defenseMode).toBe("laser_fence_lockdown");
    expect(hijack.opticalAccentHex).toBe("#ef4444");

    const reroute = evaluateNocChoreography("bgp_reroute", 3.0);
    expect(reroute.goldenRerouteIntensity).toBe(1.0);
    expect(reroute.leoFailoverMix).toBe(1.0);
    expect(reroute.laserFenceIntensity).toBeGreaterThan(0.75);
    expect(reroute.interceptorEngageIntensity).toBeGreaterThan(0.85);
    expect(reroute.packetSpeedScale).toBeGreaterThan(1.5);
    expect(reroute.packetDropPct).toBe(0);
    expect(reroute.defenseMode).toBe("interceptor_reroute");
    expect(reroute.opticalAccentHex).toBe("#f59e0b");

    const rpki = evaluateNocChoreography("rpki_valid", 2.5);
    expect(rpki.rpkiCrownIntensity).toBe(1.0);
    expect(rpki.hijackBeaconIntensity).toBe(0);
    expect(rpki.turretLockIntensity).toBeGreaterThan(0.85);
    expect(rpki.defenseMode).toBe("rpki_cryptographic_seal");
    expect(rpki.opticalAccentHex).toBe("#10b981");
  });
});
