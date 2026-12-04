import { describe, expect, it } from "vitest";
import { simulateAnycastFailover } from "../anycastFailover";
import { getInterPopRtt } from "../topology";

describe("Anycast PoP Failover & AS-Path Prepending Engine", () => {
  it("preserves baseline traffic and zero RTT delta when all PoPs are healthy", () => {
    const res = simulateAnycastFailover({ drainedPops: [] });
    expect(res.totalTrafficGbps).toBe(1650.0);
    expect(res.totalShiftedTrafficGbps).toBe(0.0);
    expect(res.globalRttDeltaMs).toBe(0.0);
    expect(res.allPopsWithinCapacity).toBe(true);
    expect(res.shiftFlows).toHaveLength(0);
  });

  it("drains FRA into AMS and LON as nearest European neighbors", () => {
    const res = simulateAnycastFailover({ drainedPops: ["FRA"] });
    const fra = res.popStates.find((p) => p.popCode === "FRA")!;
    expect(fra.isDrained).toBe(true);
    expect(fra.finalTrafficGbps).toBe(0.0);
    expect(fra.status).toBe("DRAINED");
    expect(res.totalShiftedTrafficGbps).toBe(260.0);
    expect(res.globalRttDeltaMs).toBeGreaterThan(0);
    expect(res.shiftFlows.some((f) => f.fromPop === "FRA" && f.toPop === "AMS")).toBe(true);
    expect(res.allPopsWithinCapacity).toBe(true);
  });

  it("drains SGN into SIN with 24ms added backbone RTT", () => {
    const res = simulateAnycastFailover({ drainedPops: ["SGN"] });
    const flow = res.shiftFlows.find((f) => f.fromPop === "SGN" && f.toPop === "SIN");
    expect(flow).toBeDefined();
    expect(flow?.shiftedGbps).toBe(140.0);
    expect(flow?.interPopAddedRttMs).toBe(24.0);
  });

  it("conserves exact global traffic across multi-PoP drain", () => {
    const res = simulateAnycastFailover({ drainedPops: ["FRA", "AMS", "SGN"] });
    const sum = Math.round(res.popStates.reduce((acc, p) => acc + p.finalTrafficGbps, 0) * 10) / 10;
    expect(sum).toBe(res.totalTrafficGbps);
    expect(res.totalShiftedTrafficGbps).toBe(590.0);
  });

  it("sheds partial catchment load via AS-path prepending without full drain", () => {
    const res = simulateAnycastFailover({ drainedPops: [], asPathPrepends: { IAD: 3 } });
    const iad = res.popStates.find((p) => p.popCode === "IAD")!;
    expect(iad.status).toBe("PREPENDING");
    expect(iad.prependCount).toBe(3);
    expect(iad.finalTrafficGbps).toBeLessThan(iad.baselineTrafficGbps);
    expect(iad.finalTrafficGbps).toBeGreaterThan(0);
    expect(res.shiftFlows.some((f) => f.reason === "AS_PATH_PREPEND_x3")).toBe(true);
  });

  it("clamps AS-path prepend count between 0 and 5", () => {
    const res = simulateAnycastFailover({ drainedPops: [], asPathPrepends: { TYO: 12, LON: -4 } });
    expect(res.popStates.find((p) => p.popCode === "TYO")?.prependCount).toBe(5);
    expect(res.popStates.find((p) => p.popCode === "LON")?.prependCount).toBe(0);
  });

  it("detects capacity overload under surge traffic and massive PoP outage", () => {
    const res = simulateAnycastFailover({
      drainedPops: ["SGN", "SIN", "TYO", "FRA", "AMS", "LON"],
      globalTrafficMultiplier: 2.0,
    });
    expect(res.allPopsWithinCapacity).toBe(false);
    expect(res.popStates.some((p) => p.status === "OVERLOADED")).toBe(true);
  });

  it("throws when attempting to drain all 8 PoPs", () => {
    expect(() =>
      simulateAnycastFailover({
        drainedPops: ["SGN", "SIN", "TYO", "FRA", "AMS", "LON", "IAD", "SJC"],
      })
    ).toThrow();
  });

  it("computes symmetric shortest-path inter-PoP backbone RTTs", () => {
    expect(getInterPopRtt("SGN", "SGN")).toBe(0);
    expect(getInterPopRtt("FRA", "AMS")).toBe(9);
    expect(getInterPopRtt("AMS", "FRA")).toBe(9);
    expect(getInterPopRtt("SGN", "FRA")).toBe(182);
  });

  it("marks heavily loaded PoPs above 85% utilization as DEGRADED_HIGH_LOAD", () => {
    const res = simulateAnycastFailover({
      drainedPops: ["FRA", "AMS"],
      globalTrafficMultiplier: 1.0,
    });
    const lon = res.popStates.find((p) => p.popCode === "LON")!;
    expect(lon.utilizationPercent).toBeGreaterThanOrEqual(85);
    expect(lon.status).toBe("DEGRADED_HIGH_LOAD");
  });
});
