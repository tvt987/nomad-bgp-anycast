import { GLOBAL_POPS, getInterPopRtt } from "./topology";
import type {
  AnycastFailoverRequest,
  AnycastFailoverResult,
  PopFailoverState,
  PopNode,
  PopOperationalStatus,
  TrafficShiftFlow,
} from "./types";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function simulateAnycastFailover(request: AnycastFailoverRequest): AnycastFailoverResult {
  const multiplier = Math.min(2.5, Math.max(0.25, request.globalTrafficMultiplier ?? 1.0));
  const drainedSet = new Set(request.drainedPops.map((p) => p.toUpperCase()));

  const prependMap = new Map<string, number>();
  if (request.asPathPrepends) {
    for (const [key, val] of Object.entries(request.asPathPrepends)) {
      prependMap.set(key.toUpperCase(), Math.min(5, Math.max(0, Math.round(val))));
    }
  }

  const healthyPops = GLOBAL_POPS.filter((p) => !drainedSet.has(p.code));
  if (healthyPops.length === 0) {
    throw new Error(
      "Cannot drain all 8 global Anycast PoPs simultaneously; at least 1 healthy PoP is required."
    );
  }

  const baseTraffic = new Map<string, number>();
  const finalTraffic = new Map<string, number>();
  const weightedRttNum = new Map<string, number>();
  const flows: TrafficShiftFlow[] = [];
  const pendingOutbound: Array<{ source: PopNode; outboundGbps: number; reason: string }> = [];

  for (const pop of GLOBAL_POPS) {
    const load = round1(pop.baselineTrafficGbps * multiplier);
    baseTraffic.set(pop.code, load);

    if (drainedSet.has(pop.code)) {
      finalTraffic.set(pop.code, 0.0);
      weightedRttNum.set(pop.code, 0.0);
      pendingOutbound.push({ source: pop, outboundGbps: load, reason: "POP_DRAIN_FAILOVER" });
    } else {
      const prepends = prependMap.get(pop.code) ?? 0;
      const shedFraction = Math.min(0.72, prepends * 0.16);
      const outbound = round1(load * shedFraction);
      const retained = round1(load - outbound);

      finalTraffic.set(pop.code, retained);
      weightedRttNum.set(pop.code, retained * pop.baselineRttMs);

      if (outbound > 0 && healthyPops.length > 1) {
        pendingOutbound.push({
          source: pop,
          outboundGbps: outbound,
          reason: `AS_PATH_PREPEND_x${prepends}`,
        });
      } else if (outbound > 0) {
        finalTraffic.set(pop.code, load);
        weightedRttNum.set(pop.code, load * pop.baselineRttMs);
      }
    }
  }

  let totalShifted = 0.0;

  for (const { source, outboundGbps, reason } of pendingOutbound) {
    let remaining = outboundGbps;

    const candidates = healthyPops
      .filter((h) => h.code !== source.code)
      .sort((a, b) => {
        const rttDiff = getInterPopRtt(source.code, a.code) - getInterPopRtt(source.code, b.code);
        if (rttDiff !== 0) return rttDiff;
        return (
          (finalTraffic.get(a.code) ?? 0) / a.capacityGbps -
          (finalTraffic.get(b.code) ?? 0) / b.capacityGbps
        );
      });

    for (const target of candidates) {
      if (remaining <= 0.05) break;
      const softCap = target.capacityGbps * 0.92;
      const cur = finalTraffic.get(target.code) ?? 0;
      const headroom = Math.max(0.0, round1(softCap - cur));
      if (headroom <= 0) continue;

      const shifted = round1(Math.min(remaining, headroom));
      const addedRtt = getInterPopRtt(source.code, target.code);

      finalTraffic.set(target.code, round1(cur + shifted));
      weightedRttNum.set(
        target.code,
        (weightedRttNum.get(target.code) ?? 0) + shifted * (source.baselineRttMs + addedRtt)
      );
      remaining = round1(remaining - shifted);
      totalShifted = round1(totalShifted + shifted);

      flows.push({
        fromPop: source.code,
        toPop: target.code,
        shiftedGbps: shifted,
        interPopAddedRttMs: addedRtt,
        reason,
      });
    }

    if (remaining > 0.05 && candidates.length > 0) {
      for (const target of candidates) {
        if (remaining <= 0.05) break;
        const cur = finalTraffic.get(target.code) ?? 0;
        const hardHeadroom = Math.max(0.0, round1(target.capacityGbps - cur));
        if (hardHeadroom <= 0) continue;

        const shifted = round1(Math.min(remaining, hardHeadroom));
        const addedRtt = getInterPopRtt(source.code, target.code);

        finalTraffic.set(target.code, round1(cur + shifted));
        weightedRttNum.set(
          target.code,
          (weightedRttNum.get(target.code) ?? 0) + shifted * (source.baselineRttMs + addedRtt)
        );
        remaining = round1(remaining - shifted);
        totalShifted = round1(totalShifted + shifted);

        flows.push({
          fromPop: source.code,
          toPop: target.code,
          shiftedGbps: shifted,
          interPopAddedRttMs: addedRtt,
          reason: `${reason}_HARD_CAP`,
        });
      }

      if (remaining > 0.05) {
        const nearest = candidates[0];
        const addedRtt = getInterPopRtt(source.code, nearest.code);
        finalTraffic.set(nearest.code, round1((finalTraffic.get(nearest.code) ?? 0) + remaining));
        weightedRttNum.set(
          nearest.code,
          (weightedRttNum.get(nearest.code) ?? 0) + remaining * (source.baselineRttMs + addedRtt)
        );
        totalShifted = round1(totalShifted + remaining);

        flows.push({
          fromPop: source.code,
          toPop: nearest.code,
          shiftedGbps: remaining,
          interPopAddedRttMs: addedRtt,
          reason: `${reason}_OVERFLOW`,
        });
      }
    }
  }

  const totalTraffic = round1(
    Array.from(baseTraffic.values()).reduce((sum, v) => sum + v, 0)
  );
  const totalHealthyCapacity = round1(healthyPops.reduce((sum, p) => sum + p.capacityGbps, 0));
  const baselineGlobalRttMs = round2(
    GLOBAL_POPS.reduce((sum, p) => sum + (baseTraffic.get(p.code) ?? 0) * p.baselineRttMs, 0) /
      totalTraffic
  );
  const postFailoverGlobalRttMs = round2(
    Array.from(weightedRttNum.values()).reduce((sum, v) => sum + v, 0) / totalTraffic
  );

  let allPopsWithinCapacity = true;
  const popStates: PopFailoverState[] = GLOBAL_POPS.map((pop) => {
    const isDrained = drainedSet.has(pop.code);
    const prependCount = prependMap.get(pop.code) ?? 0;
    const load = finalTraffic.get(pop.code) ?? 0;
    const util = round1((load / pop.capacityGbps) * 100.0);
    const effectiveRtt = load > 0 ? round1((weightedRttNum.get(pop.code) ?? 0) / load) : 0.0;
    const rttDelta = isDrained ? 0.0 : round1(effectiveRtt - pop.baselineRttMs);

    let status: PopOperationalStatus;
    if (isDrained) {
      status = "DRAINED";
    } else if (util > 100.0) {
      status = "OVERLOADED";
      allPopsWithinCapacity = false;
    } else if (util >= 85.0) {
      status = "DEGRADED_HIGH_LOAD";
    } else if (prependCount > 0) {
      status = "PREPENDING";
    } else {
      status = "HEALTHY";
    }

    return {
      popCode: pop.code,
      city: pop.city,
      primaryIxp: pop.primaryIxp,
      isDrained,
      prependCount,
      baselineTrafficGbps: baseTraffic.get(pop.code) ?? 0,
      finalTrafficGbps: load,
      capacityGbps: pop.capacityGbps,
      utilizationPercent: util,
      baselineRttMs: pop.baselineRttMs,
      effectiveRttMs: effectiveRtt,
      rttDeltaMs: rttDelta,
      status,
    };
  });

  return {
    totalTrafficGbps: totalTraffic,
    totalHealthyCapacityGbps: totalHealthyCapacity,
    totalShiftedTrafficGbps: round1(totalShifted),
    baselineGlobalRttMs,
    postFailoverGlobalRttMs,
    globalRttDeltaMs: round2(postFailoverGlobalRttMs - baselineGlobalRttMs),
    allPopsWithinCapacity,
    popStates,
    shiftFlows: flows,
  };
}
