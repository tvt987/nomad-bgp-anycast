using System.Globalization;
using NomadBgp.Core.Data;
using NomadBgp.Core.Models;

namespace NomadBgp.Core.Engines;

public sealed class AnycastFailoverEngine
{
    public AnycastFailoverResult SimulateFailover(AnycastFailoverRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        double multiplier = Math.Clamp(request.GlobalTrafficMultiplier, 0.25, 2.5);
        var drainedSet = new HashSet<string>(
            request.DrainedPops.Select(p => p.ToUpperInvariant()),
            StringComparer.OrdinalIgnoreCase);

        var prependMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        if (request.AsPathPrepends is not null)
        {
            foreach ((string key, int val) in request.AsPathPrepends)
            {
                prependMap[key.ToUpperInvariant()] = Math.Clamp(val, 0, 5);
            }
        }

        IReadOnlyList<PopNode> pops = GlobalTier1Graph.Pops;
        var healthyPops = pops.Where(p => !drainedSet.Contains(p.Code)).ToList();
        if (healthyPops.Count == 0)
        {
            throw new InvalidOperationException("Cannot drain all 8 global Anycast PoPs simultaneously; at least 1 healthy PoP is required.");
        }

        // Baseline load per PoP
        var baseTraffic = pops.ToDictionary(
            p => p.Code,
            p => Math.Round(p.BaselineTrafficGbps * multiplier, 1),
            StringComparer.OrdinalIgnoreCase);

        // Current traffic accumulator and weighted RTT numerator per PoP (using original catchment)
        var finalTraffic = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
        var weightedRttNumerator = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
        var flows = new List<TrafficShiftFlow>();

        // First compute retained traffic for non-drained PoPs (accounting for AS-path prepends)
        var pendingOutbound = new List<(PopNode Source, double OutboundGbps, string Reason)>();

        foreach (PopNode pop in pops)
        {
            double popLoad = baseTraffic[pop.Code];
            if (drainedSet.Contains(pop.Code))
            {
                finalTraffic[pop.Code] = 0.0;
                weightedRttNumerator[pop.Code] = 0.0;
                pendingOutbound.Add((pop, popLoad, "POP_DRAIN_FAILOVER"));
            }
            else
            {
                int prepends = prependMap.GetValueOrDefault(pop.Code, 0);
                // Each AS-path prepend sheds 16% of catchment traffic up to 72% at 5 prepends
                double shedFraction = Math.Min(0.72, prepends * 0.16);
                double outbound = Math.Round(popLoad * shedFraction, 1);
                double retained = Math.Round(popLoad - outbound, 1);

                finalTraffic[pop.Code] = retained;
                weightedRttNumerator[pop.Code] = retained * pop.BaselineRttMs;

                if (outbound > 0.0 && healthyPops.Count > 1)
                {
                    pendingOutbound.Add((
                        pop,
                        outbound,
                        string.Create(CultureInfo.InvariantCulture, $"AS_PATH_PREPEND_x{prepends}")));
                }
                else if (outbound > 0.0)
                {
                    // Single remaining healthy PoP retains all traffic
                    finalTraffic[pop.Code] = popLoad;
                    weightedRttNumerator[pop.Code] = popLoad * pop.BaselineRttMs;
                }
            }
        }

        double totalShifted = 0.0;

        // Allocate each pending outbound volume to nearest healthy PoPs with available capacity headroom
        foreach ((PopNode source, double outboundGbps, string reason) in pendingOutbound)
        {
            double remaining = outboundGbps;

            var candidates = healthyPops
                .Where(h => !string.Equals(h.Code, source.Code, StringComparison.OrdinalIgnoreCase))
                .OrderBy(h => GlobalTier1Graph.GetInterPopRtt(source.Code, h.Code))
                .ThenBy(h => finalTraffic[h.Code] / h.CapacityGbps)
                .ToList();

            // First pass: fill up to 92% soft headroom on nearest healthy PoPs
            foreach (PopNode target in candidates)
            {
                if (remaining <= 0.05)
                {
                    break;
                }

                double softCap = target.CapacityGbps * 0.92;
                double headroom = Math.Max(0.0, Math.Round(softCap - finalTraffic[target.Code], 1));
                if (headroom <= 0.0)
                {
                    continue;
                }

                double shifted = Math.Round(Math.Min(remaining, headroom), 1);
                double addedRtt = GlobalTier1Graph.GetInterPopRtt(source.Code, target.Code);

                finalTraffic[target.Code] = Math.Round(finalTraffic[target.Code] + shifted, 1);
                weightedRttNumerator[target.Code] += shifted * (source.BaselineRttMs + addedRtt);
                remaining = Math.Round(remaining - shifted, 1);
                totalShifted = Math.Round(totalShifted + shifted, 1);

                flows.Add(new TrafficShiftFlow(
                    FromPop: source.Code,
                    ToPop: target.Code,
                    ShiftedGbps: shifted,
                    InterPopAddedRttMs: addedRtt,
                    Reason: reason));
            }

            // Second pass (overflow): fill up to 100% hard capacity, or spill to nearest healthy PoP if globally overloaded
            if (remaining > 0.05 && candidates.Count > 0)
            {
                foreach (PopNode target in candidates)
                {
                    if (remaining <= 0.05)
                    {
                        break;
                    }

                    double hardHeadroom = Math.Max(0.0, Math.Round(target.CapacityGbps - finalTraffic[target.Code], 1));
                    if (hardHeadroom <= 0.0)
                    {
                        continue;
                    }

                    double shifted = Math.Round(Math.Min(remaining, hardHeadroom), 1);
                    double addedRtt = GlobalTier1Graph.GetInterPopRtt(source.Code, target.Code);

                    finalTraffic[target.Code] = Math.Round(finalTraffic[target.Code] + shifted, 1);
                    weightedRttNumerator[target.Code] += shifted * (source.BaselineRttMs + addedRtt);
                    remaining = Math.Round(remaining - shifted, 1);
                    totalShifted = Math.Round(totalShifted + shifted, 1);

                    flows.Add(new TrafficShiftFlow(
                        FromPop: source.Code,
                        ToPop: target.Code,
                        ShiftedGbps: shifted,
                        InterPopAddedRttMs: addedRtt,
                        Reason: reason + "_HARD_CAP"));
                }

                if (remaining > 0.05)
                {
                    PopNode nearest = candidates[0];
                    double addedRtt = GlobalTier1Graph.GetInterPopRtt(source.Code, nearest.Code);
                    finalTraffic[nearest.Code] = Math.Round(finalTraffic[nearest.Code] + remaining, 1);
                    weightedRttNumerator[nearest.Code] += remaining * (source.BaselineRttMs + addedRtt);
                    totalShifted = Math.Round(totalShifted + remaining, 1);

                    flows.Add(new TrafficShiftFlow(
                        FromPop: source.Code,
                        ToPop: nearest.Code,
                        ShiftedGbps: remaining,
                        InterPopAddedRttMs: addedRtt,
                        Reason: reason + "_OVERFLOW"));
                }
            }
        }

        double totalTraffic = Math.Round(baseTraffic.Values.Sum(), 1);
        double totalHealthyCapacity = Math.Round(healthyPops.Sum(p => p.CapacityGbps), 1);

        double baselineWeightedRtt = Math.Round(
            pops.Sum(p => baseTraffic[p.Code] * p.BaselineRttMs) / totalTraffic,
            2);

        double postWeightedRtt = Math.Round(
            weightedRttNumerator.Values.Sum() / totalTraffic,
            2);

        var states = new List<PopFailoverState>(pops.Count);
        bool allWithinCap = true;

        foreach (PopNode pop in pops)
        {
            bool isDrained = drainedSet.Contains(pop.Code);
            int prepends = prependMap.GetValueOrDefault(pop.Code, 0);
            double load = finalTraffic[pop.Code];
            double util = Math.Round((load / pop.CapacityGbps) * 100.0, 1);

            double effectiveRtt = load > 0.0
                ? Math.Round(weightedRttNumerator[pop.Code] / load, 1)
                : 0.0;

            double rttDelta = isDrained
                ? 0.0
                : Math.Round(effectiveRtt - pop.BaselineRttMs, 1);

            PopOperationalStatus status;
            if (isDrained)
            {
                status = PopOperationalStatus.Drained;
            }
            else if (util > 100.0)
            {
                status = PopOperationalStatus.Overloaded;
                allWithinCap = false;
            }
            else if (util >= 85.0)
            {
                status = PopOperationalStatus.DegradedHighLoad;
            }
            else if (prepends > 0)
            {
                status = PopOperationalStatus.Prepending;
            }
            else
            {
                status = PopOperationalStatus.Healthy;
            }

            states.Add(new PopFailoverState(
                PopCode: pop.Code,
                City: pop.City,
                PrimaryIxp: pop.PrimaryIxp,
                IsDrained: isDrained,
                PrependCount: prepends,
                BaselineTrafficGbps: baseTraffic[pop.Code],
                FinalTrafficGbps: load,
                CapacityGbps: pop.CapacityGbps,
                UtilizationPercent: util,
                BaselineRttMs: pop.BaselineRttMs,
                EffectiveRttMs: effectiveRtt,
                RttDeltaMs: rttDelta,
                Status: status));
        }

        return new AnycastFailoverResult(
            TotalTrafficGbps: totalTraffic,
            TotalHealthyCapacityGbps: totalHealthyCapacity,
            TotalShiftedTrafficGbps: Math.Round(totalShifted, 1),
            BaselineGlobalRttMs: baselineWeightedRtt,
            PostFailoverGlobalRttMs: postWeightedRtt,
            GlobalRttDeltaMs: Math.Round(postWeightedRtt - baselineWeightedRtt, 2),
            AllPopsWithinCapacity: allWithinCap,
            PopStates: states,
            ShiftFlows: flows);
    }
}
