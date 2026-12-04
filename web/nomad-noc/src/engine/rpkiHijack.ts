import {
  DEFAULT_ASPAS,
  DEFAULT_ROAS,
  DEFAULT_ROGUE_ASN,
  GLOBAL_POPS,
  PRIMARY_ANYCAST_PREFIX,
  PRIMARY_VICTIM_ASN,
} from "./topology";
import type {
  AspaRecord,
  AspaVerificationResult,
  HijackSimulationRequest,
  HijackSimulationResult,
  PopHijackImpact,
  RoaRecord,
  RovValidationResult,
} from "./types";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function parseIpv4Cidr(cidr: string): { networkAddress: number; prefixLength: number } {
  if (!cidr || !cidr.trim()) {
    throw new Error("CIDR prefix cannot be empty.");
  }

  const parts = cidr.trim().split("/");
  if (parts.length !== 2) {
    throw new Error(`Invalid IPv4 CIDR prefix: '${cidr}'.`);
  }

  const octets = parts[0].split(".");
  const prefixLength = Number(parts[1]);
  if (
    octets.length !== 4 ||
    !Number.isInteger(prefixLength) ||
    prefixLength < 0 ||
    prefixLength > 32
  ) {
    throw new Error(`Invalid IPv4 CIDR prefix: '${cidr}'.`);
  }

  let raw = 0;
  for (const octetStr of octets) {
    if (!/^\d+$/.test(octetStr)) {
      throw new Error(`Invalid IPv4 CIDR prefix: '${cidr}'.`);
    }
    const val = Number(octetStr);
    if (val < 0 || val > 255) {
      throw new Error(`Invalid IPv4 CIDR prefix: '${cidr}'.`);
    }
    raw = ((raw << 8) | val) >>> 0;
  }

  const mask = prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0;
  return { networkAddress: (raw & mask) >>> 0, prefixLength };
}

export function isSubnetOf(
  candidateNet: number,
  candidateLen: number,
  superNet: number,
  superLen: number
): boolean {
  if (candidateLen < superLen) return false;
  const superMask = superLen === 0 ? 0 : (0xffffffff << (32 - superLen)) >>> 0;
  return ((candidateNet & superMask) >>> 0) === ((superNet & superMask) >>> 0);
}

export function validateRouteOrigin(
  prefix: string,
  originAsn: number,
  roas: readonly RoaRecord[] = DEFAULT_ROAS
): RovValidationResult {
  const { networkAddress, prefixLength } = parseIpv4Cidr(prefix);

  let firstCovering: RoaRecord | null = null;
  for (const roa of roas) {
    const parsed = parseIpv4Cidr(roa.prefix);
    if (!isSubnetOf(networkAddress, prefixLength, parsed.networkAddress, parsed.prefixLength)) {
      continue;
    }
    if (!firstCovering) {
      firstCovering = roa;
    }
    if (roa.originAsn === originAsn && prefixLength <= roa.maxLength) {
      return {
        prefix,
        originAsn,
        status: "VALID",
        reason: `Matched ROA ${roa.prefix} (maxLength /${roa.maxLength}) authorizing AS${roa.originAsn} via ${roa.trustAnchor}.`,
        matchedRoa: roa,
      };
    }
  }

  if (firstCovering) {
    const mismatchDetail =
      firstCovering.originAsn !== originAsn
        ? `Origin ASN mismatch: observed AS${originAsn}, authorized AS${firstCovering.originAsn}.`
        : `Prefix length /${prefixLength} exceeds ROA maxLength /${firstCovering.maxLength}.`;
    return {
      prefix,
      originAsn,
      status: "INVALID",
      reason: `RPKI ROV INVALID against ${firstCovering.prefix}: ${mismatchDetail}`,
      matchedRoa: firstCovering,
    };
  }

  return {
    prefix,
    originAsn,
    status: "NOT_FOUND",
    reason: `No covering ROA exists in VRP table for ${prefix}.`,
    matchedRoa: null,
  };
}

export function verifyAsPathAspa(
  asPath: readonly number[],
  aspas: readonly AspaRecord[] = DEFAULT_ASPAS
): AspaVerificationResult {
  if (asPath.length === 0) {
    return {
      asPath: [],
      isValid: false,
      reason: "Empty AS_PATH cannot be verified.",
      violatingHop: null,
    };
  }

  const collapsed: number[] = [];
  for (const asn of asPath) {
    if (collapsed.length === 0 || collapsed[collapsed.length - 1] !== asn) {
      collapsed.push(asn);
    }
  }

  for (let i = collapsed.length - 1; i > 0; i--) {
    const customerAsn = collapsed[i];
    const upstreamAsn = collapsed[i - 1];
    const aspa = aspas.find((a) => a.customerAsn === customerAsn);
    if (!aspa) continue;

    if (!aspa.authorizedProviderAsns.includes(upstreamAsn)) {
      return {
        asPath: [...asPath],
        isValid: false,
        reason: `ASPA INVALID: AS${upstreamAsn} is not an authorized transit provider of customer AS${customerAsn}.`,
        violatingHop: `AS${upstreamAsn} <- AS${customerAsn}`,
      };
    }
  }

  return {
    asPath: [...asPath],
    isValid: true,
    reason: "All customer-to-provider AS_PATH hops satisfy registered ASPA objects.",
    violatingHop: null,
  };
}

export function simulateBgpHijack(request: HijackSimulationRequest = {}): HijackSimulationResult {
  const targetPrefix = request.targetPrefix ?? PRIMARY_ANYCAST_PREFIX;
  const victimAsn = request.victimAsn ?? PRIMARY_VICTIM_ASN;
  const rogueAsn = request.rogueAsn ?? DEFAULT_ROGUE_ASN;
  const enforceRpkiRov = request.enforceRpkiRov ?? false;
  const enforceAspa = request.enforceAspa ?? false;
  const attackMode = request.attackMode ?? "MORE_SPECIFIC_ORIGIN_HIJACK";

  const rogueAsPath =
    attackMode === "MORE_SPECIFIC_ORIGIN_HIJACK" ? [rogueAsn] : [rogueAsn, victimAsn];
  const announcedOrigin = rogueAsPath[rogueAsPath.length - 1];

  const rov = validateRouteOrigin(targetPrefix, announcedOrigin);
  const aspa = verifyAsPathAspa(rogueAsPath);

  const blockedByRov = enforceRpkiRov && rov.status === "INVALID";
  const blockedByAspa = enforceAspa && !aspa.isValid;
  const completelyMitigated = blockedByRov || blockedByAspa;

  const modeMultiplier =
    attackMode === "FORGED_ORIGIN_PATH_LEAK" && enforceRpkiRov && !enforceAspa ? 0.56 : 1.0;

  let totalTraffic = 0;
  let totalHijacked = 0;
  const popImpacts: PopHijackImpact[] = [];

  for (const pop of GLOBAL_POPS) {
    totalTraffic += pop.baselineTrafficGbps;
    const hijackedGbps = completelyMitigated
      ? 0.0
      : round1(pop.baselineTrafficGbps * pop.unprotectedHijackShare * modeMultiplier);
    const legitGbps = round1(pop.baselineTrafficGbps - hijackedGbps);
    const pct = round1((hijackedGbps / pop.baselineTrafficGbps) * 100.0);
    totalHijacked += hijackedGbps;

    const activeRouteState = completelyMitigated
      ? blockedByRov
        ? "RPKI_ROV_DROPPED"
        : "ASPA_PATH_DROPPED"
      : "HIJACKED_BLACKHOLE";

    const observedPath = completelyMitigated
      ? `${pop.upstreamTier1Asns[0]} ${victimAsn}`
      : rogueAsPath.join(" ");

    popImpacts.push({
      popCode: pop.code,
      city: pop.city,
      primaryIxp: pop.primaryIxp,
      totalTrafficGbps: pop.baselineTrafficGbps,
      hijackedTrafficGbps: hijackedGbps,
      legitimateTrafficGbps: legitGbps,
      hijackedPercent: pct,
      activeRouteState,
      observedPath,
    });
  }

  const hijackedPercent = totalTraffic > 0 ? round1((totalHijacked / totalTraffic) * 100.0) : 0.0;
  const rogueDropRatePercent = completelyMitigated ? 100.0 : 0.0;
  const globalPosture = completelyMitigated
    ? blockedByRov && blockedByAspa
      ? "SHIELDED_ROV_ASPA"
      : blockedByRov
      ? "SHIELDED_RPKI_ROV"
      : "SHIELDED_ASPA"
    : attackMode === "FORGED_ORIGIN_PATH_LEAK" && enforceRpkiRov
    ? "PARTIAL_LEAK_ASPA_REQUIRED"
    : "CRITICAL_BLACKHOLE";

  return {
    targetPrefix,
    victimAsn,
    rogueAsn,
    attackMode,
    enforceRpkiRov,
    enforceAspa,
    rogueRovValidation: rov,
    rogueAspaVerification: aspa,
    totalGlobalTrafficGbps: round1(totalTraffic),
    hijackedTrafficGbps: round1(totalHijacked),
    legitimateTrafficGbps: round1(totalTraffic - totalHijacked),
    hijackedPercent,
    rogueDropRatePercent,
    globalPosture,
    healingTimeMs: completelyMitigated ? 14.2 : 0.0,
    popImpacts,
  };
}
