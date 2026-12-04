import { describe, expect, it } from "vitest";
import {
  isSubnetOf,
  parseIpv4Cidr,
  simulateBgpHijack,
  validateRouteOrigin,
  verifyAsPathAspa,
} from "../rpkiHijack";
import { GLOBAL_POPS } from "../topology";

describe("RPKI ROA ROV & ASPA Hijack Simulator", () => {
  it("parses IPv4 CIDR and masks host bits cleanly", () => {
    const parsed = parseIpv4Cidr("203.0.113.42/24");
    const canonical = parseIpv4Cidr("203.0.113.0/24");
    expect(parsed.networkAddress).toBe(canonical.networkAddress);
    expect(parsed.prefixLength).toBe(24);
  });

  it("rejects invalid IPv4 CIDR strings", () => {
    expect(() => parseIpv4Cidr("")).toThrow();
    expect(() => parseIpv4Cidr("203.0.113.0/33")).toThrow();
    expect(() => parseIpv4Cidr("999.0.0.0/24")).toThrow();
  });

  it("checks CIDR subnet containment accurately", () => {
    const supernet = parseIpv4Cidr("203.0.112.0/23");
    const sub = parseIpv4Cidr("203.0.113.0/24");
    const outside = parseIpv4Cidr("203.0.114.0/24");
    expect(isSubnetOf(sub.networkAddress, sub.prefixLength, supernet.networkAddress, supernet.prefixLength)).toBe(true);
    expect(isSubnetOf(outside.networkAddress, outside.prefixLength, supernet.networkAddress, supernet.prefixLength)).toBe(false);
  });

  it("returns VALID for authorized exact prefix and origin ASN", () => {
    const res = validateRouteOrigin("203.0.113.0/24", 65001);
    expect(res.status).toBe("VALID");
    expect(res.matchedRoa?.originAsn).toBe(65001);
  });

  it("returns VALID for covered /24 within /23 ROA maxLength 24", () => {
    const res = validateRouteOrigin("203.0.112.0/24", 65001);
    expect(res.status).toBe("VALID");
  });

  it("returns INVALID when rogue AS64512 announces 203.0.113.0/24", () => {
    const res = validateRouteOrigin("203.0.113.0/24", 64512);
    expect(res.status).toBe("INVALID");
    expect(res.reason).toContain("AS64512");
  });

  it("returns INVALID when prefix length exceeds ROA maxLength", () => {
    const res = validateRouteOrigin("203.0.113.0/25", 65001);
    expect(res.status).toBe("INVALID");
    expect(res.reason).toContain("maxLength");
  });

  it("returns NOT_FOUND when no covering ROA exists", () => {
    const res = validateRouteOrigin("198.51.100.0/24", 65099);
    expect(res.status).toBe("NOT_FOUND");
    expect(res.matchedRoa).toBeNull();
  });

  it("validates authorized Tier-1 upstream hops under ASPA", () => {
    expect(verifyAsPathAspa([1299, 65001]).isValid).toBe(true);
    expect(verifyAsPathAspa([2914, 65001, 65001, 65001]).isValid).toBe(true);
  });

  it("rejects forged-origin unauthorized transit hop under ASPA", () => {
    const res = verifyAsPathAspa([64512, 65001]);
    expect(res.isValid).toBe(false);
    expect(res.violatingHop).toBe("AS64512 <- AS65001");
  });

  it("simulates exact 82.0% global hijacked traffic without RPKI ROV", () => {
    const res = simulateBgpHijack({
      enforceRpkiRov: false,
      enforceAspa: false,
      attackMode: "MORE_SPECIFIC_ORIGIN_HIJACK",
    });
    expect(res.hijackedPercent).toBe(82.0);
    expect(res.hijackedTrafficGbps).toBe(1353.0);
    expect(res.totalGlobalTrafficGbps).toBe(1650.0);
    expect(res.rogueDropRatePercent).toBe(0.0);
    expect(res.globalPosture).toBe("CRITICAL_BLACKHOLE");
    expect(res.popImpacts).toHaveLength(8);
  });

  it("achieves 100% drop and instant healing under RPKI ROV", () => {
    const res = simulateBgpHijack({
      enforceRpkiRov: true,
      enforceAspa: true,
      attackMode: "MORE_SPECIFIC_ORIGIN_HIJACK",
    });
    expect(res.hijackedPercent).toBe(0.0);
    expect(res.rogueDropRatePercent).toBe(100.0);
    expect(res.legitimateTrafficGbps).toBe(1650.0);
    expect(res.globalPosture).toBe("SHIELDED_RPKI_ROV");
    expect(res.healingTimeMs).toBeGreaterThan(0);
  });

  it("shows forged-origin path attack bypasses ROV alone until ASPA is enabled", () => {
    const rovOnly = simulateBgpHijack({
      enforceRpkiRov: true,
      enforceAspa: false,
      attackMode: "FORGED_ORIGIN_PATH_LEAK",
    });
    expect(rovOnly.rogueRovValidation.status).toBe("VALID");
    expect(rovOnly.rogueAspaVerification.isValid).toBe(false);
    expect(rovOnly.hijackedPercent).toBeGreaterThan(40);
    expect(rovOnly.globalPosture).toBe("PARTIAL_LEAK_ASPA_REQUIRED");

    const rovPlusAspa = simulateBgpHijack({
      enforceRpkiRov: true,
      enforceAspa: true,
      attackMode: "FORGED_ORIGIN_PATH_LEAK",
    });
    expect(rovPlusAspa.hijackedPercent).toBe(0.0);
    expect(rovPlusAspa.rogueDropRatePercent).toBe(100.0);
    expect(rovPlusAspa.globalPosture).toBe("SHIELDED_ASPA");
  });

  it("includes exact 8 Tier-1 IXP PoPs", () => {
    expect(GLOBAL_POPS.map((p) => p.code)).toEqual([
      "SGN",
      "SIN",
      "TYO",
      "FRA",
      "AMS",
      "LON",
      "IAD",
      "SJC",
    ]);
  });
});
