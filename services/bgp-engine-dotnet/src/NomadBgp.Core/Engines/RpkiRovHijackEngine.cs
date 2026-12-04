using System.Globalization;
using System.Net;
using NomadBgp.Core.Data;
using NomadBgp.Core.Models;

namespace NomadBgp.Core.Engines;

public sealed class RpkiRovHijackEngine
{
    private readonly IReadOnlyList<RoaRecord> _roas;
    private readonly IReadOnlyList<AspaRecord> _aspas;

    public RpkiRovHijackEngine(
        IReadOnlyList<RoaRecord>? roas = null,
        IReadOnlyList<AspaRecord>? aspas = null)
    {
        _roas = roas ?? GlobalTier1Graph.DefaultRoas;
        _aspas = aspas ?? GlobalTier1Graph.DefaultAspas;
    }

    public IReadOnlyList<RoaRecord> Roas => _roas;
    public IReadOnlyList<AspaRecord> Aspas => _aspas;

    public RovValidationResult ValidateRouteOrigin(string prefix, int originAsn)
    {
        (uint netAddr, int prefixLen) = ParseIpv4Cidr(prefix);

        bool foundCoveringRoa = false;
        RoaRecord? firstCovering = null;

        foreach (RoaRecord roa in _roas)
        {
            (uint roaAddr, int roaLen) = ParseIpv4Cidr(roa.Prefix);
            if (!IsSubnetOf(netAddr, prefixLen, roaAddr, roaLen))
            {
                continue;
            }

            foundCoveringRoa = true;
            firstCovering ??= roa;

            if (roa.OriginAsn == originAsn && prefixLen <= roa.MaxLength)
            {
                return new RovValidationResult(
                    Prefix: prefix,
                    OriginAsn: originAsn,
                    Status: RovStatus.Valid,
                    Reason: string.Create(
                        CultureInfo.InvariantCulture,
                        $"Matched ROA {roa.Prefix} (maxLength /{roa.MaxLength}) authorizing AS{roa.OriginAsn} via {roa.TrustAnchor}."),
                    MatchedRoa: roa);
            }
        }

        if (foundCoveringRoa && firstCovering is not null)
        {
            string mismatchDetail = firstCovering.OriginAsn != originAsn
                ? string.Create(CultureInfo.InvariantCulture, $"Origin ASN mismatch: observed AS{originAsn}, authorized AS{firstCovering.OriginAsn}.")
                : string.Create(CultureInfo.InvariantCulture, $"Prefix length /{prefixLen} exceeds ROA maxLength /{firstCovering.MaxLength}.");

            return new RovValidationResult(
                Prefix: prefix,
                OriginAsn: originAsn,
                Status: RovStatus.Invalid,
                Reason: string.Create(CultureInfo.InvariantCulture, $"RPKI ROV INVALID against {firstCovering.Prefix}: {mismatchDetail}"),
                MatchedRoa: firstCovering);
        }

        return new RovValidationResult(
            Prefix: prefix,
            OriginAsn: originAsn,
            Status: RovStatus.NotFound,
            Reason: string.Create(CultureInfo.InvariantCulture, $"No covering ROA exists in VRP table for {prefix}."),
            MatchedRoa: null);
    }

    public AspaVerificationResult VerifyAsPath(IReadOnlyList<int> asPath)
    {
        if (asPath.Count == 0)
        {
            return new AspaVerificationResult(asPath, false, "Empty AS_PATH cannot be verified.", null);
        }

        // Collapse consecutive AS-path prepends before verifying customer -> provider transitions.
        var collapsed = new List<int>(asPath.Count);
        foreach (int asn in asPath)
        {
            if (collapsed.Count == 0 || collapsed[^1] != asn)
            {
                collapsed.Add(asn);
            }
        }

        // Walk right-to-left (from origin AS toward receiving edge).
        for (int i = collapsed.Count - 1; i > 0; i--)
        {
            int customerAsn = collapsed[i];
            int upstreamAsn = collapsed[i - 1];

            AspaRecord? aspa = _aspas.FirstOrDefault(a => a.CustomerAsn == customerAsn);
            if (aspa is null)
            {
                continue;
            }

            if (!aspa.AuthorizedProviderAsns.Contains(upstreamAsn))
            {
                string hop = string.Create(CultureInfo.InvariantCulture, $"AS{upstreamAsn} <- AS{customerAsn}");
                return new AspaVerificationResult(
                    AsPath: asPath,
                    IsValid: false,
                    Reason: string.Create(
                        CultureInfo.InvariantCulture,
                        $"ASPA INVALID: AS{upstreamAsn} is not an authorized transit provider of customer AS{customerAsn}."),
                    ViolatingHop: hop);
            }
        }

        return new AspaVerificationResult(
            AsPath: asPath,
            IsValid: true,
            Reason: "All customer-to-provider AS_PATH hops satisfy registered ASPA objects.",
            ViolatingHop: null);
    }

    public HijackSimulationResult SimulateHijack(HijackSimulationRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        IReadOnlyList<int> rogueAsPath = request.AttackMode == HijackAttackMode.MoreSpecificOriginHijack
            ? [request.RogueAsn]
            : [request.RogueAsn, request.VictimAsn];

        int announcedOrigin = rogueAsPath[^1];
        RovValidationResult rov = ValidateRouteOrigin(request.TargetPrefix, announcedOrigin);
        AspaVerificationResult aspa = VerifyAsPath(rogueAsPath);

        bool blockedByRov = request.EnforceRpkiRov && rov.Status == RovStatus.Invalid;
        bool blockedByAspa = request.EnforceAspa && !aspa.IsValid;
        bool completelyMitigated = blockedByRov || blockedByAspa;

        // If a forged-origin attack bypasses ROA alone (because origin is spoofed as victim),
        // ROV alone cannot drop it, though partial Tier-1 prefix filters reduce blast radius to ~46%.
        double modeMultiplier = request.AttackMode == HijackAttackMode.ForgedOriginPathLeak && request.EnforceRpkiRov && !request.EnforceAspa
            ? 0.56
            : 1.0;

        var impacts = new List<PopHijackImpact>(GlobalTier1Graph.Pops.Count);
        double totalTraffic = 0.0;
        double totalHijacked = 0.0;

        foreach (PopNode pop in GlobalTier1Graph.Pops)
        {
            totalTraffic += pop.BaselineTrafficGbps;
            double hijackedGbps = completelyMitigated
                ? 0.0
                : Math.Round(pop.BaselineTrafficGbps * pop.UnprotectedHijackShare * modeMultiplier, 1);

            double legitGbps = Math.Round(pop.BaselineTrafficGbps - hijackedGbps, 1);
            double pct = Math.Round((hijackedGbps / pop.BaselineTrafficGbps) * 100.0, 1);
            totalHijacked += hijackedGbps;

            string routeState;
            string observedPath;
            if (completelyMitigated)
            {
                routeState = blockedByRov ? "RPKI_ROV_DROPPED" : "ASPA_PATH_DROPPED";
                observedPath = string.Create(CultureInfo.InvariantCulture, $"{pop.UpstreamTier1Asns[0]} {request.VictimAsn}");
            }
            else
            {
                routeState = "HIJACKED_BLACKHOLE";
                observedPath = string.Join(' ', rogueAsPath);
            }

            impacts.Add(new PopHijackImpact(
                PopCode: pop.Code,
                City: pop.City,
                PrimaryIxp: pop.PrimaryIxp,
                TotalTrafficGbps: pop.BaselineTrafficGbps,
                HijackedTrafficGbps: hijackedGbps,
                LegitimateTrafficGbps: legitGbps,
                HijackedPercent: pct,
                ActiveRouteState: routeState,
                ObservedPath: observedPath));
        }

        double globalHijackedPercent = totalTraffic > 0.0
            ? Math.Round((totalHijacked / totalTraffic) * 100.0, 1)
            : 0.0;

        double dropRate = completelyMitigated ? 100.0 : 0.0;
        string posture = completelyMitigated
            ? (blockedByRov && blockedByAspa ? "SHIELDED_ROV_ASPA" : blockedByRov ? "SHIELDED_RPKI_ROV" : "SHIELDED_ASPA")
            : (request.AttackMode == HijackAttackMode.ForgedOriginPathLeak && request.EnforceRpkiRov
                ? "PARTIAL_LEAK_ASPA_REQUIRED"
                : "CRITICAL_BLACKHOLE");

        double healingMs = completelyMitigated ? 14.2 : 0.0;

        return new HijackSimulationResult(
            TargetPrefix: request.TargetPrefix,
            VictimAsn: request.VictimAsn,
            RogueAsn: request.RogueAsn,
            AttackMode: request.AttackMode,
            EnforceRpkiRov: request.EnforceRpkiRov,
            EnforceAspa: request.EnforceAspa,
            RogueRovValidation: rov,
            RogueAspaVerification: aspa,
            TotalGlobalTrafficGbps: Math.Round(totalTraffic, 1),
            HijackedTrafficGbps: Math.Round(totalHijacked, 1),
            LegitimateTrafficGbps: Math.Round(totalTraffic - totalHijacked, 1),
            HijackedPercent: globalHijackedPercent,
            RogueDropRatePercent: dropRate,
            GlobalPosture: posture,
            HealingTimeMs: healingMs,
            PopImpacts: impacts);
    }

    public static (uint NetworkAddress, int PrefixLength) ParseIpv4Cidr(string cidr)
    {
        if (string.IsNullOrWhiteSpace(cidr))
        {
            throw new ArgumentException("CIDR prefix cannot be empty.", nameof(cidr));
        }

        string[] parts = cidr.Split('/');
        if (parts.Length != 2
            || !IPAddress.TryParse(parts[0], out IPAddress? ip)
            || ip.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork
            || !int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out int prefixLen)
            || prefixLen < 0
            || prefixLen > 32)
        {
            throw new ArgumentException(string.Create(CultureInfo.InvariantCulture, $"Invalid IPv4 CIDR prefix: '{cidr}'."), nameof(cidr));
        }

        byte[] bytes = ip.GetAddressBytes();
        uint raw = ((uint)bytes[0] << 24) | ((uint)bytes[1] << 16) | ((uint)bytes[2] << 8) | bytes[3];
        uint mask = prefixLen == 0 ? 0u : 0xFFFF_FFFFu << (32 - prefixLen);
        return (raw & mask, prefixLen);
    }

    public static bool IsSubnetOf(uint candidateNet, int candidateLen, uint superNet, int superLen)
    {
        if (candidateLen < superLen)
        {
            return false;
        }

        uint superMask = superLen == 0 ? 0u : 0xFFFF_FFFFu << (32 - superLen);
        return (candidateNet & superMask) == (superNet & superMask);
    }
}
