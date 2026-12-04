using System.Globalization;
using System.Net;
using NomadBgp.Core.Models;

namespace NomadBgp.Core.Engines;

public sealed class Rfc4271BestPathEngine
{
    private readonly RpkiRovHijackEngine _rpkiEngine;

    public Rfc4271BestPathEngine(RpkiRovHijackEngine? rpkiEngine = null)
    {
        _rpkiEngine = rpkiEngine ?? new RpkiRovHijackEngine();
    }

    public BestPathResult SelectBestPath(BestPathRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        if (request.Candidates.Count == 0)
        {
            return new BestPathResult(
                Prefix: request.Prefix,
                SelectedRoute: null,
                DecidingCriterion: "NO_CANDIDATES",
                Steps: [],
                EvaluatedCandidates: [],
                ValidCandidateCount: 0,
                RejectedByRpkiCount: 0);
        }

        var rovMap = new Dictionary<string, RovStatus>(StringComparer.Ordinal);
        var aspaMap = new Dictionary<string, bool>(StringComparer.Ordinal);
        var eliminatedAt = new Dictionary<string, string>(StringComparer.Ordinal);

        foreach (BgpRouteCandidate candidate in request.Candidates)
        {
            int originAsn = candidate.AsPath.Count > 0 ? candidate.AsPath[^1] : 0;
            string routePrefix = string.IsNullOrWhiteSpace(candidate.Prefix) ? request.Prefix : candidate.Prefix;
            RovValidationResult rov = _rpkiEngine.ValidateRouteOrigin(routePrefix, originAsn);
            AspaVerificationResult aspa = _rpkiEngine.VerifyAsPath(candidate.AsPath);
            rovMap[candidate.RouteId] = rov.Status;
            aspaMap[candidate.RouteId] = aspa.IsValid;
        }

        var steps = new List<BestPathStep>();
        var active = new List<BgpRouteCandidate>(request.Candidates);
        int rejectedByRpki = 0;

        if (request.EnforceRpkiRov || request.EnforceAspa)
        {
            var surviving = new List<BgpRouteCandidate>();
            var dropped = new List<string>();

            foreach (BgpRouteCandidate c in active)
            {
                bool rovInvalid = request.EnforceRpkiRov && rovMap[c.RouteId] == RovStatus.Invalid;
                bool aspaInvalid = request.EnforceAspa && !aspaMap[c.RouteId];
                if (rovInvalid || aspaInvalid)
                {
                    dropped.Add(c.RouteId);
                    eliminatedAt[c.RouteId] = rovInvalid ? "RPKI_ROV_FILTER" : "ASPA_PATH_FILTER";
                    rejectedByRpki++;
                }
                else
                {
                    surviving.Add(c);
                }
            }

            bool decidedHere = surviving.Count == 1 && dropped.Count > 0;
            steps.Add(new BestPathStep(
                StepOrder: 0,
                Criterion: "RPKI_ROV_FILTER",
                RuleSummary: "Drop RPKI ROV INVALID and unauthorized ASPA paths prior to RFC 4271 tie-breaking",
                WinningValue: string.Create(CultureInfo.InvariantCulture, $"{surviving.Count} valid / {dropped.Count} dropped"),
                SurvivingRouteIds: surviving.Select(x => x.RouteId).ToArray(),
                EliminatedRouteIds: dropped,
                DecidedHere: decidedHere));

            active = surviving;
        }

        if (active.Count == 0)
        {
            return new BestPathResult(
                Prefix: request.Prefix,
                SelectedRoute: null,
                DecidingCriterion: "ALL_REJECTED_BY_RPKI",
                Steps: steps,
                EvaluatedCandidates: BuildEvaluatedList(request.Candidates, rovMap, aspaMap, eliminatedAt, null),
                ValidCandidateCount: 0,
                RejectedByRpkiCount: rejectedByRpki);
        }

        string decidingCriterion = active.Count == 1 ? (steps.Count > 0 && steps[^1].DecidedHere ? "RPKI_ROV_FILTER" : "SINGLE_CANDIDATE") : "ROUTER_ID";

        // Step 1: Highest Weight
        active = ApplyCriterion(
            active, steps, eliminatedAt, ref decidingCriterion,
            stepOrder: 1,
            criterion: "WEIGHT",
            ruleSummary: "Prefer highest local administrative Weight (Cisco/FRR)",
            selector: c => c.Weight,
            preferHigher: true,
            formatValue: v => v.ToString(CultureInfo.InvariantCulture));

        // Step 2: Highest LocalPref
        active = ApplyCriterion(
            active, steps, eliminatedAt, ref decidingCriterion,
            stepOrder: 2,
            criterion: "LOCAL_PREF",
            ruleSummary: "Prefer highest LOCAL_PREF across the Autonomous System (RFC 4271 9.1.2.2)",
            selector: c => c.LocalPref,
            preferHigher: true,
            formatValue: v => v.ToString(CultureInfo.InvariantCulture));

        // Step 3: Shortest AS_PATH length
        active = ApplyCriterion(
            active, steps, eliminatedAt, ref decidingCriterion,
            stepOrder: 3,
            criterion: "AS_PATH_LENGTH",
            ruleSummary: "Prefer shortest AS_PATH hop count (RFC 4271 9.1.2.2a)",
            selector: c => c.AsPath.Count,
            preferHigher: false,
            formatValue: v => string.Create(CultureInfo.InvariantCulture, $"{v} hops"));

        // Step 4: Lowest Origin (IGP < EGP < Incomplete)
        active = ApplyCriterion(
            active, steps, eliminatedAt, ref decidingCriterion,
            stepOrder: 4,
            criterion: "ORIGIN",
            ruleSummary: "Prefer lowest origin type: IGP (0) < EGP (1) < INCOMPLETE (2) (RFC 4271 9.1.2.2b)",
            selector: c => (int)c.Origin,
            preferHigher: false,
            formatValue: v => ((BgpOriginType)v).ToString().ToUpperInvariant());

        // Step 5: Lowest MED
        bool canCompareMed = request.AlwaysCompareMed || AllShareFirstNeighborAsn(active);
        if (active.Count > 1 && canCompareMed)
        {
            active = ApplyCriterion(
                active, steps, eliminatedAt, ref decidingCriterion,
                stepOrder: 5,
                criterion: "MED",
                ruleSummary: "Prefer lowest Multi-Exit Discriminator (MED) (RFC 4271 9.1.2.2c)",
                selector: c => c.Med,
                preferHigher: false,
                formatValue: v => v.ToString(CultureInfo.InvariantCulture));
        }
        else
        {
            steps.Add(new BestPathStep(
                StepOrder: 5,
                Criterion: "MED",
                RuleSummary: "Prefer lowest Multi-Exit Discriminator (MED) (RFC 4271 9.1.2.2c)",
                WinningValue: active.Count == 1 ? active[0].Med.ToString(CultureInfo.InvariantCulture) : "SKIPPED (different neighbor ASNs)",
                SurvivingRouteIds: active.Select(x => x.RouteId).ToArray(),
                EliminatedRouteIds: [],
                DecidedHere: false));
        }

        // Step 6: eBGP over iBGP
        active = ApplyCriterion(
            active, steps, eliminatedAt, ref decidingCriterion,
            stepOrder: 6,
            criterion: "PEER_TYPE",
            ruleSummary: "Prefer eBGP-learned paths over iBGP-learned paths (RFC 4271 9.1.2.2d)",
            selector: c => (int)c.PeerType,
            preferHigher: false,
            formatValue: v => ((BgpPeerType)v).ToString().ToUpperInvariant());

        // Step 7: Lowest IGP metric to Next-Hop
        active = ApplyCriterion(
            active, steps, eliminatedAt, ref decidingCriterion,
            stepOrder: 7,
            criterion: "IGP_METRIC",
            ruleSummary: "Prefer lowest interior IGP cost to BGP NEXT_HOP (RFC 4271 9.1.2.2e)",
            selector: c => c.IgpMetric,
            preferHigher: false,
            formatValue: v => v.ToString(CultureInfo.InvariantCulture));

        // Step 8: Lowest BGP Router ID
        active = ApplyCriterion(
            active, steps, eliminatedAt, ref decidingCriterion,
            stepOrder: 8,
            criterion: "ROUTER_ID",
            ruleSummary: "Prefer lowest BGP Speaker Router ID (RFC 4271 9.1.2.2f)",
            selector: c => ParseRouterIdToUInt32(c.RouterId),
            preferHigher: false,
            formatValue: FormatUInt32ToRouterId);

        BgpRouteCandidate winner = active[0];

        return new BestPathResult(
            Prefix: request.Prefix,
            SelectedRoute: winner,
            DecidingCriterion: decidingCriterion,
            Steps: steps,
            EvaluatedCandidates: BuildEvaluatedList(request.Candidates, rovMap, aspaMap, eliminatedAt, winner.RouteId),
            ValidCandidateCount: request.Candidates.Count - rejectedByRpki,
            RejectedByRpkiCount: rejectedByRpki);
    }

    private static List<BgpRouteCandidate> ApplyCriterion<TMetric>(
        List<BgpRouteCandidate> active,
        List<BestPathStep> steps,
        Dictionary<string, string> eliminatedAt,
        ref string decidingCriterion,
        int stepOrder,
        string criterion,
        string ruleSummary,
        Func<BgpRouteCandidate, TMetric> selector,
        bool preferHigher,
        Func<TMetric, string> formatValue)
        where TMetric : IComparable<TMetric>
    {
        if (active.Count <= 1)
        {
            TMetric singleVal = selector(active[0]);
            steps.Add(new BestPathStep(
                StepOrder: stepOrder,
                Criterion: criterion,
                RuleSummary: ruleSummary,
                WinningValue: formatValue(singleVal),
                SurvivingRouteIds: active.Select(x => x.RouteId).ToArray(),
                EliminatedRouteIds: [],
                DecidedHere: false));
            return active;
        }

        TMetric bestValue = selector(active[0]);
        for (int i = 1; i < active.Count; i++)
        {
            TMetric val = selector(active[i]);
            int cmp = val.CompareTo(bestValue);
            if ((preferHigher && cmp > 0) || (!preferHigher && cmp < 0))
            {
                bestValue = val;
            }
        }

        var surviving = new List<BgpRouteCandidate>();
        var eliminated = new List<string>();
        foreach (BgpRouteCandidate c in active)
        {
            if (selector(c).CompareTo(bestValue) == 0)
            {
                surviving.Add(c);
            }
            else
            {
                eliminated.Add(c.RouteId);
                eliminatedAt[c.RouteId] = criterion;
            }
        }

        bool decidedHere = surviving.Count == 1 && eliminated.Count > 0;
        if (decidedHere)
        {
            decidingCriterion = criterion;
        }

        steps.Add(new BestPathStep(
            StepOrder: stepOrder,
            Criterion: criterion,
            RuleSummary: ruleSummary,
            WinningValue: formatValue(bestValue),
            SurvivingRouteIds: surviving.Select(x => x.RouteId).ToArray(),
            EliminatedRouteIds: eliminated,
            DecidedHere: decidedHere));

        return surviving;
    }

    private static bool AllShareFirstNeighborAsn(IReadOnlyList<BgpRouteCandidate> routes)
    {
        if (routes.Count <= 1)
        {
            return true;
        }

        int firstAsn = routes[0].AsPath.Count > 0 ? routes[0].AsPath[0] : -1;
        for (int i = 1; i < routes.Count; i++)
        {
            int asn = routes[i].AsPath.Count > 0 ? routes[i].AsPath[0] : -1;
            if (asn != firstAsn)
            {
                return false;
            }
        }

        return true;
    }

    public static uint ParseRouterIdToUInt32(string routerId)
    {
        if (!IPAddress.TryParse(routerId, out IPAddress? ip)
            || ip.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork)
        {
            throw new ArgumentException(string.Create(CultureInfo.InvariantCulture, $"Invalid BGP Router ID IPv4 address: '{routerId}'."), nameof(routerId));
        }

        byte[] bytes = ip.GetAddressBytes();
        return ((uint)bytes[0] << 24) | ((uint)bytes[1] << 16) | ((uint)bytes[2] << 8) | bytes[3];
    }

    private static string FormatUInt32ToRouterId(uint value) =>
        string.Create(
            CultureInfo.InvariantCulture,
            $"{(value >> 24) & 0xFF}.{(value >> 16) & 0xFF}.{(value >> 8) & 0xFF}.{value & 0xFF}");

    private static IReadOnlyList<EvaluatedRouteCandidate> BuildEvaluatedList(
        IReadOnlyList<BgpRouteCandidate> candidates,
        Dictionary<string, RovStatus> rovMap,
        Dictionary<string, bool> aspaMap,
        Dictionary<string, string> eliminatedAt,
        string? winnerId)
    {
        return candidates.Select(c => new EvaluatedRouteCandidate(
            Route: c,
            RovStatus: rovMap[c.RouteId],
            AspaValid: aspaMap[c.RouteId],
            IsWinner: winnerId is not null && string.Equals(c.RouteId, winnerId, StringComparison.Ordinal),
            EliminatedAtCriterion: eliminatedAt.TryGetValue(c.RouteId, out string? reason) ? reason : null)).ToArray();
    }
}
