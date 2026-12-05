import { describe, expect, it } from "vitest";
import goldenRaw from "../../../../../tests/golden_vectors.json";
import { simulateAnycastFailover } from "../anycastFailover";
import {
  computeBgpConvergence,
  computeHaversineKm,
  selectNearestAnycastPop,
  type ConvergenceScenarioMode,
} from "../bgpConvergence";
import { selectRfc4271BestPath } from "../rfc4271";
import {
  simulateBgpHijack,
  validateRouteOrigin,
  verifyAsPathAspa,
} from "../rpkiHijack";
import type { BgpRouteCandidate, HijackAttackMode } from "../types";

interface GoldenVectorsDoc {
  schemaVersion: string;
  project: string;
  rpkiRovVectors: Array<{
    id: string;
    prefix: string;
    originAsn: number;
    expectedStatus: string;
  }>;
  aspaVectors: Array<{
    id: string;
    asPath: number[];
    expectedValid: boolean;
    expectedViolatingHop: string | null;
  }>;
  hijackBlastRadiusVectors: Array<{
    id: string;
    attackMode: HijackAttackMode;
    enforceRpkiRov: boolean;
    enforceAspa: boolean;
    expectedHijackedPercent: number;
    expectedHijackedTrafficGbps: number;
    expectedRogueDropRatePercent: number;
    expectedGlobalPosture: string;
    expectedRogueRovStatus: string;
    expectedHealingTimeMs: number;
  }>;
  rfc4271BestPathVectors: Array<{
    id: string;
    prefix: string;
    enforceRpkiRov: boolean;
    enforceAspa: boolean;
    alwaysCompareMed: boolean;
    candidates: BgpRouteCandidate[];
    expectedWinnerId: string;
    expectedDecidingCriterion: string;
    expectedRejectedByRpki: number;
  }>;
  anycastFailoverVectors: Array<{
    id: string;
    drainedPops: string[];
    asPathPrepends: Record<string, number>;
    globalTrafficMultiplier: number;
    expectedTotalTrafficGbps: number;
    expectedTotalShiftedGbps: number;
    expectedBaselineGlobalRttMs: number;
    expectedPostGlobalRttMs: number;
    expectedAllWithinCapacity: boolean;
  }>;
  anycastAttractionVectors: Array<{
    id: string;
    clientLabel: string;
    clientLatitude: number;
    clientLongitude: number;
    drainedPops: string[];
    asPathPrepends: Record<string, number>;
    expectedSelectedPop: string;
    expectedBackupPop: string;
  }>;
  bgpConvergenceVectors: Array<{
    id: string;
    mode: ConvergenceScenarioMode;
    asDiameter: number;
    avgPeerRttMs: number;
    routeCount: number;
    bfdEnabled: boolean;
    mraiMs: number;
    holdTimerMs: number;
    expectedConvergenceMs: number;
    expectedPacketLossWindowMs: number;
    expectedWithdrawBurstCount: number;
    expectedSlaCompliant: boolean;
  }>;
}

const golden = goldenRaw as unknown as GoldenVectorsDoc;

describe("Shared tests/golden_vectors.json Cross-Language Parity (FE TypeScript)", () => {
  it("loads golden_vectors.json schema cleanly", () => {
    expect(golden.project).toBe("nomad-bgp-anycast");
    expect(golden.rpkiRovVectors.length).toBeGreaterThanOrEqual(8);
    expect(golden.aspaVectors.length).toBeGreaterThanOrEqual(6);
    expect(golden.rfc4271BestPathVectors.length).toBeGreaterThanOrEqual(9);
  });

  describe("RPKI ROV Bitwise IPv4 CIDR & maxLength Vectors", () => {
    for (const vec of golden.rpkiRovVectors) {
      it(`matches golden vector ${vec.id}`, () => {
        const res = validateRouteOrigin(vec.prefix, vec.originAsn);
        expect(res.status).toBe(vec.expectedStatus);
      });
    }
  });

  describe("ASPA Customer-to-Provider Path Verification Vectors", () => {
    for (const vec of golden.aspaVectors) {
      it(`matches golden vector ${vec.id}`, () => {
        const res = verifyAsPathAspa(vec.asPath);
        expect(res.isValid).toBe(vec.expectedValid);
        expect(res.violatingHop).toBe(vec.expectedViolatingHop);
      });
    }
  });

  describe("BGP Prefix Hijack & Forged-Origin Blast Radius Vectors", () => {
    for (const vec of golden.hijackBlastRadiusVectors) {
      it(`matches golden vector ${vec.id}`, () => {
        const res = simulateBgpHijack({
          attackMode: vec.attackMode,
          enforceRpkiRov: vec.enforceRpkiRov,
          enforceAspa: vec.enforceAspa,
        });
        expect(res.hijackedPercent).toBe(vec.expectedHijackedPercent);
        expect(res.hijackedTrafficGbps).toBe(vec.expectedHijackedTrafficGbps);
        expect(res.rogueDropRatePercent).toBe(vec.expectedRogueDropRatePercent);
        expect(res.globalPosture).toBe(vec.expectedGlobalPosture);
        expect(res.rogueRovValidation.status).toBe(vec.expectedRogueRovStatus);
        expect(res.healingTimeMs).toBe(vec.expectedHealingTimeMs);
      });
    }
  });

  describe("RFC 4271 8-Stage Best-Path Tie-Breaker Vectors", () => {
    for (const vec of golden.rfc4271BestPathVectors) {
      it(`matches golden vector ${vec.id}`, () => {
        const res = selectRfc4271BestPath({
          prefix: vec.prefix,
          candidates: vec.candidates,
          enforceRpkiRov: vec.enforceRpkiRov,
          enforceAspa: vec.enforceAspa,
          alwaysCompareMed: vec.alwaysCompareMed,
        });
        expect(res.selectedRoute?.routeId).toBe(vec.expectedWinnerId);
        expect(res.decidingCriterion).toBe(vec.expectedDecidingCriterion);
        expect(res.rejectedByRpkiCount).toBe(vec.expectedRejectedByRpki);
      });
    }
  });

  describe("Anycast PoP Failover & Prepending Vectors", () => {
    for (const vec of golden.anycastFailoverVectors) {
      it(`matches golden vector ${vec.id}`, () => {
        const res = simulateAnycastFailover({
          drainedPops: vec.drainedPops,
          asPathPrepends: vec.asPathPrepends,
          globalTrafficMultiplier: vec.globalTrafficMultiplier,
        });
        expect(res.totalTrafficGbps).toBe(vec.expectedTotalTrafficGbps);
        expect(res.totalShiftedTrafficGbps).toBe(vec.expectedTotalShiftedGbps);
        expect(res.baselineGlobalRttMs).toBe(vec.expectedBaselineGlobalRttMs);
        expect(res.postFailoverGlobalRttMs).toBe(vec.expectedPostGlobalRttMs);
        expect(res.allPopsWithinCapacity).toBe(vec.expectedAllWithinCapacity);
      });
    }
  });

  describe("Anycast Shortest-RTT Client Attraction Vectors", () => {
    for (const vec of golden.anycastAttractionVectors) {
      it(`matches golden vector ${vec.id}`, () => {
        const res = selectNearestAnycastPop({
          clientLabel: vec.clientLabel,
          clientLatitude: vec.clientLatitude,
          clientLongitude: vec.clientLongitude,
          drainedPops: vec.drainedPops,
          asPathPrepends: vec.asPathPrepends,
        });
        expect(res.selectedPopCode).toBe(vec.expectedSelectedPop);
        expect(res.backupPopCode).toBe(vec.expectedBackupPop);
        expect(res.estimatedRttMs).toBeGreaterThan(0);
        expect(res.failoverRttDeltaMs).toBeGreaterThanOrEqual(0);
      });
    }

    it("computes symmetric Haversine great-circle distance and penalizes AS-path prepending", () => {
      const d1 = computeHaversineKm(10.8231, 106.6297, 1.3521, 103.8198);
      const d2 = computeHaversineKm(1.3521, 103.8198, 10.8231, 106.6297);
      expect(d1).toBe(d2);
      expect(d1).toBeGreaterThan(1000);
      expect(d1).toBeLessThan(1200);

      const base = selectNearestAnycastPop({
        clientLabel: "Munich",
        clientLatitude: 48.1351,
        clientLongitude: 11.582,
      });
      const prepended = selectNearestAnycastPop({
        clientLabel: "Munich",
        clientLatitude: 48.1351,
        clientLongitude: 11.582,
        asPathPrepends: { FRA: 4 },
      });
      expect(base.selectedPopCode).toBe("FRA");
      expect(prepended.selectedPopCode).toBe("AMS");
    });

    it("throws when all 8 PoPs are drained for client attraction", () => {
      expect(() =>
        selectNearestAnycastPop({
          clientLabel: "Orphan",
          clientLatitude: 0,
          clientLongitude: 0,
          drainedPops: ["SGN", "SIN", "TYO", "FRA", "AMS", "LON", "IAD", "SJC"],
        })
      ).toThrow(/No healthy Anycast PoP/i);
    });
  });

  describe("BGP Convergence Time & SLA Vectors", () => {
    for (const vec of golden.bgpConvergenceVectors) {
      it(`matches golden vector ${vec.id}`, () => {
        const res = computeBgpConvergence({
          mode: vec.mode,
          asDiameter: vec.asDiameter,
          avgPeerRttMs: vec.avgPeerRttMs,
          routeCount: vec.routeCount,
          bfdEnabled: vec.bfdEnabled,
          mraiMs: vec.mraiMs,
          holdTimerMs: vec.holdTimerMs,
        });
        expect(res.convergenceTimeMs).toBe(vec.expectedConvergenceMs);
        expect(res.packetLossWindowMs).toBe(vec.expectedPacketLossWindowMs);
        expect(res.withdrawBurstCount).toBe(vec.expectedWithdrawBurstCount);
        expect(res.slaCompliant).toBe(vec.expectedSlaCompliant);
      });
    }
  });
});
