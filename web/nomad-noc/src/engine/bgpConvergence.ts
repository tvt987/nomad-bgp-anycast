import { GLOBAL_POPS } from "./topology";

export type ConvergenceScenarioMode =
  | "RPKI_ROV_LOCAL_DROP"
  | "GRACEFUL_SHUTDOWN_DRAIN"
  | "HARD_LINK_FAILURE";

export interface AnycastAttractionRequest {
  clientLabel: string;
  clientLatitude: number;
  clientLongitude: number;
  drainedPops?: readonly string[];
  asPathPrepends?: Readonly<Record<string, number>>;
}

export interface AnycastAttractionResult {
  clientLabel: string;
  selectedPopCode: string;
  selectedCity: string;
  greatCircleKm: number;
  estimatedRttMs: number;
  backupPopCode: string;
  backupEstimatedRttMs: number;
  failoverRttDeltaMs: number;
}

export interface BgpConvergenceRequest {
  mode: ConvergenceScenarioMode;
  asDiameter: number;
  avgPeerRttMs: number;
  routeCount: number;
  bfdEnabled?: boolean;
  mraiMs?: number;
  holdTimerMs?: number;
}

export interface BgpConvergenceResult {
  mode: ConvergenceScenarioMode;
  convergenceTimeMs: number;
  packetLossWindowMs: number;
  withdrawBurstCount: number;
  slaCompliant: boolean;
}

const EARTH_RADIUS_KM = 6371.0;
const SILICA_FIBER_KM_PER_MS = 200.0;
const PREPEND_RTT_PENALTY_MS = 18.0;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function computeHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = ((lat2 - lat1) * Math.PI) / 180.0;
  const dLon = ((lon2 - lon1) * Math.PI) / 180.0;
  const rLat1 = (lat1 * Math.PI) / 180.0;
  const rLat2 = (lat2 * Math.PI) / 180.0;

  const sinLat = Math.sin(dLat * 0.5);
  const sinLon = Math.sin(dLon * 0.5);
  const a = sinLat * sinLat + Math.cos(rLat1) * Math.cos(rLat2) * sinLon * sinLon;
  const c = 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0.0, 1.0 - a)));
  return round1(EARTH_RADIUS_KM * c);
}

export function selectNearestAnycastPop(
  request: AnycastAttractionRequest
): AnycastAttractionResult {
  const drained = new Set((request.drainedPops ?? []).map((p) => p.toUpperCase()));
  const prepends = new Map<string, number>();
  if (request.asPathPrepends) {
    for (const [k, v] of Object.entries(request.asPathPrepends)) {
      prepends.set(k.toUpperCase(), Math.min(5, Math.max(0, Math.round(v))));
    }
  }

  const scored = GLOBAL_POPS.filter((p) => !drained.has(p.code))
    .map((p) => {
      const km = computeHaversineKm(
        request.clientLatitude,
        request.clientLongitude,
        p.latitude,
        p.longitude
      );
      const prependCount = prepends.get(p.code) ?? 0;
      const fiberRttMs = (2.0 * km) / SILICA_FIBER_KM_PER_MS;
      const accessMs = p.baselineRttMs * 0.5;
      const effectiveRttMs = round2(
        fiberRttMs + accessMs + prependCount * PREPEND_RTT_PENALTY_MS
      );
      return { pop: p, km, effectiveRttMs };
    })
    .sort((a, b) => {
      if (a.effectiveRttMs !== b.effectiveRttMs) {
        return a.effectiveRttMs - b.effectiveRttMs;
      }
      return a.pop.code.localeCompare(b.pop.code);
    });

  if (scored.length === 0) {
    throw new Error("No healthy Anycast PoP available to attract client traffic.");
  }

  const primary = scored[0];
  const backup = scored.length > 1 ? scored[1] : scored[0];
  const delta = round2(backup.effectiveRttMs - primary.effectiveRttMs);

  return {
    clientLabel: request.clientLabel,
    selectedPopCode: primary.pop.code,
    selectedCity: primary.pop.city,
    greatCircleKm: primary.km,
    estimatedRttMs: primary.effectiveRttMs,
    backupPopCode: backup.pop.code,
    backupEstimatedRttMs: backup.effectiveRttMs,
    failoverRttDeltaMs: delta,
  };
}

export function computeBgpConvergence(
  request: BgpConvergenceRequest
): BgpConvergenceResult {
  const diameter = Math.min(10, Math.max(1, Math.round(request.asDiameter)));
  const peerRtt = Math.min(400.0, Math.max(1.0, request.avgPeerRttMs));
  const routes = Math.min(50000, Math.max(1, Math.round(request.routeCount)));
  const bfdEnabled = request.bfdEnabled ?? true;
  const mrai = Math.min(30000.0, Math.max(50.0, request.mraiMs ?? 3000.0));
  const holdTimer = Math.min(180000.0, Math.max(300.0, request.holdTimerMs ?? 9000.0));

  let convergenceMs: number;
  let lossWindowMs: number;
  let withdrawBurst: number;

  if (request.mode === "RPKI_ROV_LOCAL_DROP") {
    convergenceMs = round1(12.0 + routes * 0.002);
    lossWindowMs = 0.0;
    withdrawBurst = 0;
  } else if (request.mode === "GRACEFUL_SHUTDOWN_DRAIN") {
    const detectBase = bfdEnabled ? 150.0 : 450.0;
    convergenceMs = round1(detectBase + diameter * (peerRtt * 0.5 + 45.0) + routes * 0.04);
    lossWindowMs = round1(convergenceMs * 0.05);
    withdrawBurst = routes * diameter;
  } else {
    const failDetect = bfdEnabled ? 150.0 : holdTimer;
    const effectiveMrai = bfdEnabled ? Math.min(mrai, 150.0) : mrai;
    convergenceMs = round1(
      failDetect + diameter * (effectiveMrai * 0.35 + peerRtt * 0.5) + routes * 0.08
    );
    lossWindowMs = round1(convergenceMs * 0.65);
    withdrawBurst = routes * diameter * 2;
  }

  return {
    mode: request.mode,
    convergenceTimeMs: convergenceMs,
    packetLossWindowMs: lossWindowMs,
    withdrawBurstCount: withdrawBurst,
    slaCompliant: convergenceMs <= 1000.0,
  };
}
