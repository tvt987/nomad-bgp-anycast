import { describe, expect, it } from "vitest";
import { parseRouterIdToUint32, selectRfc4271BestPath } from "../rfc4271";
import { buildDefaultBestPathCandidates } from "../topology";
import type { BgpRouteCandidate } from "../types";

function makeRoute(overrides: Partial<BgpRouteCandidate> & { routeId: string }): BgpRouteCandidate {
  return {
    popCode: "FRA",
    prefix: "203.0.113.0/24",
    nextHop: "198.19.0.1",
    weight: 0,
    localPref: 200,
    asPath: [1299, 65001],
    origin: "IGP",
    med: 10,
    peerType: "EBGP",
    igpMetric: 15,
    routerId: "10.65.4.1",
    ...overrides,
  };
}

describe("RFC 4271 Best-Path Selection Engine", () => {
  it("returns NO_CANDIDATES when candidate list is empty", () => {
    const res = selectRfc4271BestPath({ prefix: "203.0.113.0/24", candidates: [] });
    expect(res.selectedRoute).toBeNull();
    expect(res.decidingCriterion).toBe("NO_CANDIDATES");
    expect(res.steps).toHaveLength(0);
  });

  it("selects single valid candidate immediately", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [makeRoute({ routeId: "R1" })],
    });
    expect(res.selectedRoute?.routeId).toBe("R1");
    expect(res.decidingCriterion).toBe("SINGLE_CANDIDATE");
  });

  it("Step 1: highest Weight wins regardless of LocalPref", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", weight: 50, localPref: 300 }),
        makeRoute({ routeId: "R2", weight: 200, localPref: 100 }),
      ],
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("WEIGHT");
  });

  it("Step 2: highest LocalPref wins when Weight ties", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", localPref: 150, asPath: [65001] }),
        makeRoute({ routeId: "R2", localPref: 250, asPath: [1299, 65001] }),
      ],
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("LOCAL_PREF");
  });

  it("Step 3: shortest AS_PATH length wins", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", asPath: [1299, 3356, 65001] }),
        makeRoute({ routeId: "R2", asPath: [1299, 65001] }),
      ],
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("AS_PATH_LENGTH");
  });

  it("Step 4: Origin IGP beats EGP and INCOMPLETE", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", origin: "INCOMPLETE" }),
        makeRoute({ routeId: "R2", origin: "EGP" }),
        makeRoute({ routeId: "R3", origin: "IGP" }),
      ],
    });
    expect(res.selectedRoute?.routeId).toBe("R3");
    expect(res.decidingCriterion).toBe("ORIGIN");
  });

  it("Step 5: lowest MED wins across different neighbor ASNs when alwaysCompareMed is true", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", asPath: [1299, 65001], med: 30 }),
        makeRoute({ routeId: "R2", asPath: [2914, 65001], med: 7 }),
      ],
      alwaysCompareMed: true,
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("MED");
  });

  it("Step 5: skips MED across different neighbor ASNs when alwaysCompareMed is false", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", asPath: [1299, 65001], med: 60, igpMetric: 4 }),
        makeRoute({ routeId: "R2", asPath: [2914, 65001], med: 5, igpMetric: 18 }),
      ],
      alwaysCompareMed: false,
    });
    expect(res.selectedRoute?.routeId).toBe("R1");
    expect(res.decidingCriterion).toBe("IGP_METRIC");
  });

  it("Step 5: compares MED for same neighbor ASN even when alwaysCompareMed is false", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", asPath: [1299, 65001], med: 45, igpMetric: 2 }),
        makeRoute({ routeId: "R2", asPath: [1299, 65001], med: 9, igpMetric: 20 }),
      ],
      alwaysCompareMed: false,
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("MED");
  });

  it("Step 6: eBGP beats iBGP", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", peerType: "IBGP", igpMetric: 1 }),
        makeRoute({ routeId: "R2", peerType: "EBGP", igpMetric: 25 }),
      ],
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("PEER_TYPE");
  });

  it("Step 7: lowest IGP metric wins", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", igpMetric: 25, routerId: "10.65.1.1" }),
        makeRoute({ routeId: "R2", igpMetric: 6, routerId: "10.65.8.1" }),
      ],
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("IGP_METRIC");
  });

  it("Step 8: lowest Router ID breaks final tie numerically", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "R1", routerId: "10.65.10.1" }),
        makeRoute({ routeId: "R2", routerId: "10.65.2.1" }),
        makeRoute({ routeId: "R3", routerId: "10.65.5.1" }),
      ],
    });
    expect(res.selectedRoute?.routeId).toBe("R2");
    expect(res.decidingCriterion).toBe("ROUTER_ID");
  });

  it("drops rogue RPKI INVALID candidate before Weight when ROV is enforced", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "LEGIT", weight: 0, asPath: [1299, 65001] }),
        makeRoute({ routeId: "ROGUE", weight: 999, asPath: [64512] }),
      ],
      enforceRpkiRov: true,
    });
    expect(res.selectedRoute?.routeId).toBe("LEGIT");
    expect(res.rejectedByRpkiCount).toBe(1);
    expect(res.decidingCriterion).toBe("RPKI_ROV_FILTER");
  });

  it("allows shorter rogue path to win when ROV and ASPA are disabled", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: [
        makeRoute({ routeId: "LEGIT", asPath: [1299, 65001] }),
        makeRoute({ routeId: "ROGUE", asPath: [64512] }),
      ],
      enforceRpkiRov: false,
      enforceAspa: false,
    });
    expect(res.selectedRoute?.routeId).toBe("ROGUE");
    expect(res.decidingCriterion).toBe("AS_PATH_LENGTH");
  });

  it("matches .NET backend deterministic winner RT-AMS-AMSIX across 8 default PoP candidates", () => {
    const res = selectRfc4271BestPath({
      prefix: "203.0.113.0/24",
      candidates: buildDefaultBestPathCandidates(),
    });
    expect(res.evaluatedCandidates).toHaveLength(8);
    expect(res.selectedRoute?.routeId).toBe("RT-AMS-AMSIX");
    expect(res.decidingCriterion).toBe("IGP_METRIC");
  });

  it("throws on malformed IPv4 Router ID", () => {
    expect(() => parseRouterIdToUint32("300.1.1.1")).toThrow();
    expect(() => parseRouterIdToUint32("invalid")).toThrow();
  });
});
