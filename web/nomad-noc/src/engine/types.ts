export type BgpOriginType = "IGP" | "EGP" | "INCOMPLETE";
export type BgpPeerType = "EBGP" | "IBGP";
export type RovStatus = "VALID" | "INVALID" | "NOT_FOUND";
export type HijackAttackMode = "MORE_SPECIFIC_ORIGIN_HIJACK" | "FORGED_ORIGIN_PATH_LEAK";
export type PopOperationalStatus =
  | "HEALTHY"
  | "PREPENDING"
  | "DEGRADED_HIGH_LOAD"
  | "DRAINED"
  | "OVERLOADED";

export interface PopNode {
  code: string;
  city: string;
  region: string;
  primaryIxp: string;
  latitude: number;
  longitude: number;
  routerId: string;
  localAsn: number;
  baselineTrafficGbps: number;
  capacityGbps: number;
  baselineRttMs: number;
  unprotectedHijackShare: number;
  upstreamTier1Asns: number[];
}

export interface BackboneLink {
  sourcePop: string;
  targetPop: string;
  rttMs: number;
  capacityGbps: number;
}

export interface RogueAsProfile {
  asn: number;
  label: string;
  latitude: number;
  longitude: number;
  announcedPrefix: string;
  routerId: string;
}

export interface RoaRecord {
  prefix: string;
  maxLength: number;
  originAsn: number;
  trustAnchor: string;
  expiresUtc: string;
}

export interface AspaRecord {
  customerAsn: number;
  authorizedProviderAsns: number[];
}

export interface RovValidationResult {
  prefix: string;
  originAsn: number;
  status: RovStatus;
  reason: string;
  matchedRoa: RoaRecord | null;
}

export interface AspaVerificationResult {
  asPath: number[];
  isValid: boolean;
  reason: string;
  violatingHop: string | null;
}

export interface PopHijackImpact {
  popCode: string;
  city: string;
  primaryIxp: string;
  totalTrafficGbps: number;
  hijackedTrafficGbps: number;
  legitimateTrafficGbps: number;
  hijackedPercent: number;
  activeRouteState: string;
  observedPath: string;
}

export interface HijackSimulationRequest {
  targetPrefix?: string;
  victimAsn?: number;
  rogueAsn?: number;
  enforceRpkiRov?: boolean;
  enforceAspa?: boolean;
  attackMode?: HijackAttackMode;
}

export interface HijackSimulationResult {
  targetPrefix: string;
  victimAsn: number;
  rogueAsn: number;
  attackMode: HijackAttackMode;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
  rogueRovValidation: RovValidationResult;
  rogueAspaVerification: AspaVerificationResult;
  totalGlobalTrafficGbps: number;
  hijackedTrafficGbps: number;
  legitimateTrafficGbps: number;
  hijackedPercent: number;
  rogueDropRatePercent: number;
  globalPosture: string;
  healingTimeMs: number;
  popImpacts: PopHijackImpact[];
}

export interface BgpRouteCandidate {
  routeId: string;
  popCode: string;
  prefix: string;
  nextHop: string;
  weight: number;
  localPref: number;
  asPath: number[];
  origin: BgpOriginType;
  med: number;
  peerType: BgpPeerType;
  igpMetric: number;
  routerId: string;
}

export interface BestPathStep {
  stepOrder: number;
  criterion: string;
  ruleSummary: string;
  winningValue: string;
  survivingRouteIds: string[];
  eliminatedRouteIds: string[];
  decidedHere: boolean;
}

export interface EvaluatedRouteCandidate {
  route: BgpRouteCandidate;
  rovStatus: RovStatus;
  aspaValid: boolean;
  isWinner: boolean;
  eliminatedAtCriterion: string | null;
}

export interface BestPathRequest {
  prefix: string;
  candidates: BgpRouteCandidate[];
  enforceRpkiRov?: boolean;
  enforceAspa?: boolean;
  alwaysCompareMed?: boolean;
}

export interface BestPathResult {
  prefix: string;
  selectedRoute: BgpRouteCandidate | null;
  decidingCriterion: string;
  steps: BestPathStep[];
  evaluatedCandidates: EvaluatedRouteCandidate[];
  validCandidateCount: number;
  rejectedByRpkiCount: number;
}

export interface TrafficShiftFlow {
  fromPop: string;
  toPop: string;
  shiftedGbps: number;
  interPopAddedRttMs: number;
  reason: string;
}

export interface PopFailoverState {
  popCode: string;
  city: string;
  primaryIxp: string;
  isDrained: boolean;
  prependCount: number;
  baselineTrafficGbps: number;
  finalTrafficGbps: number;
  capacityGbps: number;
  utilizationPercent: number;
  baselineRttMs: number;
  effectiveRttMs: number;
  rttDeltaMs: number;
  status: PopOperationalStatus;
}

export interface AnycastFailoverRequest {
  drainedPops: string[];
  asPathPrepends?: Record<string, number>;
  globalTrafficMultiplier?: number;
}

export interface AnycastFailoverResult {
  totalTrafficGbps: number;
  totalHealthyCapacityGbps: number;
  totalShiftedTrafficGbps: number;
  baselineGlobalRttMs: number;
  postFailoverGlobalRttMs: number;
  globalRttDeltaMs: number;
  allPopsWithinCapacity: boolean;
  popStates: PopFailoverState[];
  shiftFlows: TrafficShiftFlow[];
}

export interface RouterConfigExportRequest {
  drainedPops?: string[];
  asPathPrepends?: Record<string, number>;
  enforceRpkiRov?: boolean;
  enforceAspa?: boolean;
  localAsn?: number;
  prefix?: string;
}

export interface RouterConfigExportResult {
  prefix: string;
  localAsn: number;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
  frrBgpdConf: string;
  bird2Conf: string;
  roaJson: string;
}
