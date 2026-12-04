using NomadBgp.Core.Models;

namespace NomadBgp.Core.Data;

public static class GlobalTier1Graph
{
    public const int PrimaryVictimAsn = 65001;
    public const int DefaultRogueAsn = 64512;
    public const string PrimarySupernetPrefix = "203.0.112.0/23";
    public const string PrimaryAnycastPrefix = "203.0.113.0/24";

    public static readonly RogueAsProfile DefaultRogueAs = new(
        Asn: DefaultRogueAsn,
        Label: "ROGUE-TRANSIT-AS64512",
        Latitude: 47.0105,
        Longitude: 28.8638,
        AnnouncedPrefix: PrimaryAnycastPrefix,
        RouterId: "198.51.100.254");

    public static readonly IReadOnlyList<PopNode> Pops =
    [
        new PopNode(
            Code: "SGN",
            City: "Ho Chi Minh City",
            Region: "APAC-SEA",
            PrimaryIxp: "VNIX / Viettel-IX",
            Latitude: 10.8231,
            Longitude: 106.6297,
            RouterId: "10.65.1.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 140.0,
            CapacityGbps: 320.0,
            BaselineRttMs: 12.0,
            UnprotectedHijackShare: 0.65,
            UpstreamTier1Asns: [2914, 174, 3356]),
        new PopNode(
            Code: "SIN",
            City: "Singapore",
            Region: "APAC-SEA",
            PrimaryIxp: "Equinix SG3 / SGIX",
            Latitude: 1.3521,
            Longitude: 103.8198,
            RouterId: "10.65.2.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 220.0,
            CapacityGbps: 480.0,
            BaselineRttMs: 14.0,
            UnprotectedHijackShare: 0.75,
            UpstreamTier1Asns: [2914, 3356, 1299]),
        new PopNode(
            Code: "TYO",
            City: "Tokyo",
            Region: "APAC-NE",
            PrimaryIxp: "JPIX / BBIX",
            Latitude: 35.6762,
            Longitude: 139.6503,
            RouterId: "10.65.3.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 210.0,
            CapacityGbps: 450.0,
            BaselineRttMs: 16.0,
            UnprotectedHijackShare: 0.80,
            UpstreamTier1Asns: [2914, 174, 1299]),
        new PopNode(
            Code: "FRA",
            City: "Frankfurt",
            Region: "EMEA-CENTRAL",
            PrimaryIxp: "DE-CIX Frankfurt",
            Latitude: 50.1109,
            Longitude: 8.6821,
            RouterId: "10.65.4.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 260.0,
            CapacityGbps: 550.0,
            BaselineRttMs: 15.0,
            UnprotectedHijackShare: 0.90,
            UpstreamTier1Asns: [1299, 3356, 174]),
        new PopNode(
            Code: "AMS",
            City: "Amsterdam",
            Region: "EMEA-WEST",
            PrimaryIxp: "AMS-IX",
            Latitude: 52.3676,
            Longitude: 4.9041,
            RouterId: "10.65.5.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 190.0,
            CapacityGbps: 420.0,
            BaselineRttMs: 13.0,
            UnprotectedHijackShare: 0.90,
            UpstreamTier1Asns: [1299, 2914, 3356]),
        new PopNode(
            Code: "LON",
            City: "London",
            Region: "EMEA-UK",
            PrimaryIxp: "LINX LON1",
            Latitude: 51.5074,
            Longitude: -0.1278,
            RouterId: "10.65.6.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 200.0,
            CapacityGbps: 440.0,
            BaselineRttMs: 14.0,
            UnprotectedHijackShare: 0.85,
            UpstreamTier1Asns: [3356, 1299, 174]),
        new PopNode(
            Code: "IAD",
            City: "Ashburn",
            Region: "NAM-EAST",
            PrimaryIxp: "Equinix DC2 / NYIIX-VA",
            Latitude: 39.0438,
            Longitude: -77.4874,
            RouterId: "10.65.7.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 250.0,
            CapacityGbps: 540.0,
            BaselineRttMs: 16.0,
            UnprotectedHijackShare: 0.84,
            UpstreamTier1Asns: [3356, 174, 2914]),
        new PopNode(
            Code: "SJC",
            City: "San Jose",
            Region: "NAM-WEST",
            PrimaryIxp: "CoreSite SV1 / Any2West",
            Latitude: 37.3382,
            Longitude: -121.8863,
            RouterId: "10.65.8.1",
            LocalAsn: PrimaryVictimAsn,
            BaselineTrafficGbps: 180.0,
            CapacityGbps: 400.0,
            BaselineRttMs: 15.0,
            UnprotectedHijackShare: 0.80,
            UpstreamTier1Asns: [174, 2914, 3356])
    ];

    public static readonly IReadOnlyList<BackboneLink> BackboneLinks =
    [
        new("SGN", "SIN", 24.0, 400.0),
        new("SGN", "TYO", 68.0, 300.0),
        new("SIN", "TYO", 66.0, 400.0),
        new("SIN", "FRA", 158.0, 400.0),
        new("TYO", "SJC", 104.0, 500.0),
        new("FRA", "AMS", 9.0, 600.0),
        new("FRA", "LON", 15.0, 600.0),
        new("AMS", "LON", 8.0, 600.0),
        new("LON", "IAD", 74.0, 600.0),
        new("FRA", "IAD", 86.0, 500.0),
        new("IAD", "SJC", 64.0, 600.0),
        new("AMS", "IAD", 80.0, 500.0)
    ];

    public static readonly IReadOnlyDictionary<(string From, string To), double> InterPopRttMatrix = BuildFullRttMatrix();

    public static readonly IReadOnlyList<RoaRecord> DefaultRoas =
    [
        new RoaRecord("203.0.112.0/23", 24, PrimaryVictimAsn, "APNIC-RPKI-TA", "2027-12-31T23:59:59Z"),
        new RoaRecord("203.0.113.0/24", 24, PrimaryVictimAsn, "APNIC-RPKI-TA", "2027-12-31T23:59:59Z"),
        new RoaRecord("192.0.2.0/24", 24, 65002, "RIPE-NCC-TA", "2027-06-30T23:59:59Z"),
        new RoaRecord("198.18.0.0/16", 20, 65003, "ARIN-RPKI-TA", "2027-09-30T23:59:59Z")
    ];

    public static readonly IReadOnlyList<AspaRecord> DefaultAspas =
    [
        new AspaRecord(PrimaryVictimAsn, [174, 1299, 2914, 3356]),
        new AspaRecord(65002, [1299, 3356]),
        new AspaRecord(65003, [174, 2914])
    ];

    public static IReadOnlyList<BgpRouteCandidate> BuildDefaultBestPathCandidates(string prefix = PrimaryAnycastPrefix) =>
    [
        new BgpRouteCandidate("RT-SGN-VNIX", "SGN", prefix, "198.19.1.1", 0, 200, [2914, 65001], BgpOriginType.Igp, 12, BgpPeerType.Ebgp, 10, "10.65.1.1"),
        new BgpRouteCandidate("RT-SIN-SGIX", "SIN", prefix, "198.19.2.1", 0, 200, [2914, 65001], BgpOriginType.Igp, 14, BgpPeerType.Ebgp, 14, "10.65.2.1"),
        new BgpRouteCandidate("RT-TYO-JPIX", "TYO", prefix, "198.19.3.1", 0, 200, [2914, 174, 65001], BgpOriginType.Igp, 18, BgpPeerType.Ebgp, 16, "10.65.3.1"),
        new BgpRouteCandidate("RT-FRA-DECIX", "FRA", prefix, "198.19.4.1", 0, 200, [1299, 65001], BgpOriginType.Igp, 10, BgpPeerType.Ebgp, 15, "10.65.4.1"),
        new BgpRouteCandidate("RT-AMS-AMSIX", "AMS", prefix, "198.19.5.1", 0, 200, [1299, 65001], BgpOriginType.Igp, 10, BgpPeerType.Ebgp, 13, "10.65.5.1"),
        new BgpRouteCandidate("RT-LON-LINX", "LON", prefix, "198.19.6.1", 0, 200, [3356, 65001], BgpOriginType.Igp, 15, BgpPeerType.Ebgp, 14, "10.65.6.1"),
        new BgpRouteCandidate("RT-IAD-EQX", "IAD", prefix, "198.19.7.1", 0, 180, [3356, 65001], BgpOriginType.Igp, 16, BgpPeerType.Ebgp, 16, "10.65.7.1"),
        new BgpRouteCandidate("RT-SJC-SV1", "SJC", prefix, "198.19.8.1", 0, 200, [174, 65001], BgpOriginType.Egp, 11, BgpPeerType.Ebgp, 15, "10.65.8.1")
    ];

    public static double GetInterPopRtt(string fromPop, string toPop)
    {
        if (string.Equals(fromPop, toPop, StringComparison.OrdinalIgnoreCase))
        {
            return 0.0;
        }

        string a = fromPop.ToUpperInvariant();
        string b = toPop.ToUpperInvariant();
        return InterPopRttMatrix.TryGetValue((a, b), out double rtt) ? rtt : 180.0;
    }

    private static Dictionary<(string From, string To), double> BuildFullRttMatrix()
    {
        var codes = Pops.Select(p => p.Code).ToArray();
        int n = codes.Length;
        var dist = new double[n, n];
        for (int i = 0; i < n; i++)
        {
            for (int j = 0; j < n; j++)
            {
                dist[i, j] = i == j ? 0.0 : 9999.0;
            }
        }

        var idx = codes.Select((code, i) => (code, i)).ToDictionary(x => x.code, x => x.i, StringComparer.OrdinalIgnoreCase);
        foreach (BackboneLink link in BackboneLinks)
        {
            int u = idx[link.SourcePop];
            int v = idx[link.TargetPop];
            dist[u, v] = Math.Min(dist[u, v], link.RttMs);
            dist[v, u] = Math.Min(dist[v, u], link.RttMs);
        }

        for (int k = 0; k < n; k++)
        {
            for (int i = 0; i < n; i++)
            {
                for (int j = 0; j < n; j++)
                {
                    double throughK = dist[i, k] + dist[k, j];
                    if (throughK < dist[i, j])
                    {
                        dist[i, j] = throughK;
                    }
                }
            }
        }

        var matrix = new Dictionary<(string From, string To), double>();
        for (int i = 0; i < n; i++)
        {
            for (int j = 0; j < n; j++)
            {
                matrix[(codes[i], codes[j])] = Math.Round(dist[i, j], 1);
            }
        }

        return matrix;
    }
}
