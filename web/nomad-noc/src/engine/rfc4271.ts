import { validateRouteOrigin, verifyAsPathAspa } from "./rpkiHijack";
import type {
  BestPathRequest,
  BestPathResult,
  BestPathStep,
  BgpOriginType,
  BgpPeerType,
  BgpRouteCandidate,
  EvaluatedRouteCandidate,
  RovStatus,
} from "./types";

const ORIGIN_RANK: Record<BgpOriginType, number> = {
  IGP: 0,
  EGP: 1,
  INCOMPLETE: 2,
};

const ORIGIN_LABEL: Record<number, BgpOriginType> = {
  0: "IGP",
  1: "EGP",
  2: "INCOMPLETE",
};

const PEER_RANK: Record<BgpPeerType, number> = {
  EBGP: 0,
  IBGP: 1,
};

const PEER_LABEL: Record<number, BgpPeerType> = {
  0: "EBGP",
  1: "IBGP",
};

export function parseRouterIdToUint32(routerId: string): number {
  const parts = routerId.trim().split(".");
  if (parts.length !== 4) {
    throw new Error(`Invalid BGP Router ID IPv4 address: '${routerId}'.`);
  }
  let raw = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      throw new Error(`Invalid BGP Router ID IPv4 address: '${routerId}'.`);
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      throw new Error(`Invalid BGP Router ID IPv4 address: '${routerId}'.`);
    }
    raw = ((raw << 8) | octet) >>> 0;
  }
  return raw;
}

function formatUint32RouterId(val: number): string {
  return `${(val >>> 24) & 0xff}.${(val >>> 16) & 0xff}.${(val >>> 8) & 0xff}.${val & 0xff}`;
}

function allShareFirstNeighborAsn(routes: readonly BgpRouteCandidate[]): boolean {
  if (routes.length <= 1) return true;
  const first = routes[0].asPath[0] ?? -1;
  return routes.every((r) => (r.asPath[0] ?? -1) === first);
}

export function selectRfc4271BestPath(request: BestPathRequest): BestPathResult {
  const enforceRpkiRov = request.enforceRpkiRov ?? true;
  const enforceAspa = request.enforceAspa ?? true;
  const alwaysCompareMed = request.alwaysCompareMed ?? true;

  if (request.candidates.length === 0) {
    return {
      prefix: request.prefix,
      selectedRoute: null,
      decidingCriterion: "NO_CANDIDATES",
      steps: [],
      evaluatedCandidates: [],
      validCandidateCount: 0,
      rejectedByRpkiCount: 0,
    };
  }

  const rovMap = new Map<string, RovStatus>();
  const aspaMap = new Map<string, boolean>();
  const eliminatedAt = new Map<string, string>();

  for (const c of request.candidates) {
    const originAsn = c.asPath.length > 0 ? c.asPath[c.asPath.length - 1] : 0;
    const prefix = c.prefix?.trim() ? c.prefix : request.prefix;
    rovMap.set(c.routeId, validateRouteOrigin(prefix, originAsn).status);
    aspaMap.set(c.routeId, verifyAsPathAspa(c.asPath).isValid);
  }

  const steps: BestPathStep[] = [];
  let active = [...request.candidates];
  let rejectedByRpki = 0;

  if (enforceRpkiRov || enforceAspa) {
    const surviving: BgpRouteCandidate[] = [];
    const dropped: string[] = [];

    for (const c of active) {
      const rovInvalid = enforceRpkiRov && rovMap.get(c.routeId) === "INVALID";
      const aspaInvalid = enforceAspa && !aspaMap.get(c.routeId);
      if (rovInvalid || aspaInvalid) {
        dropped.push(c.routeId);
        eliminatedAt.set(c.routeId, rovInvalid ? "RPKI_ROV_FILTER" : "ASPA_PATH_FILTER");
        rejectedByRpki++;
      } else {
        surviving.push(c);
      }
    }

    steps.push({
      stepOrder: 0,
      criterion: "RPKI_ROV_FILTER",
      ruleSummary: "Drop RPKI ROV INVALID and unauthorized ASPA paths prior to RFC 4271 tie-breaking",
      winningValue: `${surviving.length} valid / ${dropped.length} dropped`,
      survivingRouteIds: surviving.map((x) => x.routeId),
      eliminatedRouteIds: dropped,
      decidedHere: surviving.length === 1 && dropped.length > 0,
    });

    active = surviving;
  }

  const buildEvaluated = (winnerId: string | null): EvaluatedRouteCandidate[] =>
    request.candidates.map((c) => ({
      route: c,
      rovStatus: rovMap.get(c.routeId)!,
      aspaValid: aspaMap.get(c.routeId)!,
      isWinner: winnerId !== null && c.routeId === winnerId,
      eliminatedAtCriterion: eliminatedAt.get(c.routeId) ?? null,
    }));

  if (active.length === 0) {
    return {
      prefix: request.prefix,
      selectedRoute: null,
      decidingCriterion: "ALL_REJECTED_BY_RPKI",
      steps,
      evaluatedCandidates: buildEvaluated(null),
      validCandidateCount: 0,
      rejectedByRpkiCount: rejectedByRpki,
    };
  }

  let decidingCriterion =
    active.length === 1
      ? steps.length > 0 && steps[steps.length - 1].decidedHere
        ? "RPKI_ROV_FILTER"
        : "SINGLE_CANDIDATE"
      : "ROUTER_ID";

  const applyCriterion = (
    stepOrder: number,
    criterion: string,
    ruleSummary: string,
    selector: (c: BgpRouteCandidate) => number,
    preferHigher: boolean,
    formatValue: (v: number) => string
  ) => {
    if (active.length <= 1) {
      steps.push({
        stepOrder,
        criterion,
        ruleSummary,
        winningValue: formatValue(selector(active[0])),
        survivingRouteIds: active.map((x) => x.routeId),
        eliminatedRouteIds: [],
        decidedHere: false,
      });
      return;
    }

    let best = selector(active[0]);
    for (let i = 1; i < active.length; i++) {
      const val = selector(active[i]);
      if ((preferHigher && val > best) || (!preferHigher && val < best)) {
        best = val;
      }
    }

    const surviving: BgpRouteCandidate[] = [];
    const eliminated: string[] = [];
    for (const c of active) {
      if (selector(c) === best) {
        surviving.push(c);
      } else {
        eliminated.push(c.routeId);
        eliminatedAt.set(c.routeId, criterion);
      }
    }

    const decidedHere = surviving.length === 1 && eliminated.length > 0;
    if (decidedHere) {
      decidingCriterion = criterion;
    }

    steps.push({
      stepOrder,
      criterion,
      ruleSummary,
      winningValue: formatValue(best),
      survivingRouteIds: surviving.map((x) => x.routeId),
      eliminatedRouteIds: eliminated,
      decidedHere,
    });

    active = surviving;
  };

  applyCriterion(
    1,
    "WEIGHT",
    "Prefer highest local administrative Weight (Cisco/FRR)",
    (c) => c.weight,
    true,
    (v) => String(v)
  );
  applyCriterion(
    2,
    "LOCAL_PREF",
    "Prefer highest LOCAL_PREF across the Autonomous System (RFC 4271 9.1.2.2)",
    (c) => c.localPref,
    true,
    (v) => String(v)
  );
  applyCriterion(
    3,
    "AS_PATH_LENGTH",
    "Prefer shortest AS_PATH hop count (RFC 4271 9.1.2.2a)",
    (c) => c.asPath.length,
    false,
    (v) => `${v} hops`
  );
  applyCriterion(
    4,
    "ORIGIN",
    "Prefer lowest origin type: IGP (0) < EGP (1) < INCOMPLETE (2) (RFC 4271 9.1.2.2b)",
    (c) => ORIGIN_RANK[c.origin],
    false,
    (v) => ORIGIN_LABEL[v]
  );

  if (active.length > 1 && (alwaysCompareMed || allShareFirstNeighborAsn(active))) {
    applyCriterion(
      5,
      "MED",
      "Prefer lowest Multi-Exit Discriminator (MED) (RFC 4271 9.1.2.2c)",
      (c) => c.med,
      false,
      (v) => String(v)
    );
  } else {
    steps.push({
      stepOrder: 5,
      criterion: "MED",
      ruleSummary: "Prefer lowest Multi-Exit Discriminator (MED) (RFC 4271 9.1.2.2c)",
      winningValue:
        active.length === 1 ? String(active[0].med) : "SKIPPED (different neighbor ASNs)",
      survivingRouteIds: active.map((x) => x.routeId),
      eliminatedRouteIds: [],
      decidedHere: false,
    });
  }

  applyCriterion(
    6,
    "PEER_TYPE",
    "Prefer eBGP-learned paths over iBGP-learned paths (RFC 4271 9.1.2.2d)",
    (c) => PEER_RANK[c.peerType],
    false,
    (v) => PEER_LABEL[v]
  );
  applyCriterion(
    7,
    "IGP_METRIC",
    "Prefer lowest interior IGP cost to BGP NEXT_HOP (RFC 4271 9.1.2.2e)",
    (c) => c.igpMetric,
    false,
    (v) => String(v)
  );
  applyCriterion(
    8,
    "ROUTER_ID",
    "Prefer lowest BGP Speaker Router ID (RFC 4271 9.1.2.2f)",
    (c) => parseRouterIdToUint32(c.routerId),
    false,
    formatUint32RouterId
  );

  const winner = active[0];
  return {
    prefix: request.prefix,
    selectedRoute: winner,
    decidingCriterion,
    steps,
    evaluatedCandidates: buildEvaluated(winner.routeId),
    validCandidateCount: request.candidates.length - rejectedByRpki,
    rejectedByRpkiCount: rejectedByRpki,
  };
}
