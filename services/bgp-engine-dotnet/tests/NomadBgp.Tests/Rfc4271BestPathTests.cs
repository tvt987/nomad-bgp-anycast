using NomadBgp.Core.Data;
using NomadBgp.Core.Engines;
using NomadBgp.Core.Models;
using Xunit;

namespace NomadBgp.Tests;

public sealed class Rfc4271BestPathTests
{
    private readonly Rfc4271BestPathEngine _engine = new();

    private static BgpRouteCandidate MakeRoute(
        string id,
        string pop = "FRA",
        int weight = 0,
        int localPref = 200,
        int[]? asPath = null,
        BgpOriginType origin = BgpOriginType.Igp,
        int med = 10,
        BgpPeerType peerType = BgpPeerType.Ebgp,
        int igpMetric = 15,
        string routerId = "10.65.4.1",
        string prefix = "203.0.113.0/24") =>
        new(id, pop, prefix, "198.19.0.1", weight, localPref, asPath ?? [1299, 65001], origin, med, peerType, igpMetric, routerId);

    [Fact]
    public void SelectBestPath_EmptyCandidates_ReturnsNoCandidates()
    {
        BestPathResult result = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", []));
        Assert.Null(result.SelectedRoute);
        Assert.Equal("NO_CANDIDATES", result.DecidingCriterion);
        Assert.Empty(result.Steps);
    }

    [Fact]
    public void SelectBestPath_SingleValidCandidate_WinsImmediately()
    {
        BgpRouteCandidate route = MakeRoute("R1");
        BestPathResult result = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [route]));
        Assert.NotNull(result.SelectedRoute);
        Assert.Equal("R1", result.SelectedRoute.RouteId);
        Assert.Equal("SINGLE_CANDIDATE", result.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step1_HighestWeightWins()
    {
        var r1 = MakeRoute("R1", weight: 100, localPref: 100);
        var r2 = MakeRoute("R2", weight: 250, localPref: 50);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2]));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("WEIGHT", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step2_HighestLocalPrefWins()
    {
        var r1 = MakeRoute("R1", localPref: 150, asPath: [65001]);
        var r2 = MakeRoute("R2", localPref: 220, asPath: [1299, 65001]);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2]));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("LOCAL_PREF", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step3_ShortestAsPathWins()
    {
        var r1 = MakeRoute("R1", asPath: [1299, 3356, 65001]);
        var r2 = MakeRoute("R2", asPath: [1299, 65001]);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2]));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("AS_PATH_LENGTH", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step4_LowestOriginTypeWins_IgpBeatsEgpAndIncomplete()
    {
        var r1 = MakeRoute("R1", origin: BgpOriginType.Incomplete);
        var r2 = MakeRoute("R2", origin: BgpOriginType.Egp);
        var r3 = MakeRoute("R3", origin: BgpOriginType.Igp);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2, r3]));
        Assert.Equal("R3", res.SelectedRoute?.RouteId);
        Assert.Equal("ORIGIN", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step5_LowestMedWinsWhenAlwaysCompareMedEnabled()
    {
        var r1 = MakeRoute("R1", asPath: [1299, 65001], med: 25);
        var r2 = MakeRoute("R2", asPath: [2914, 65001], med: 8);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2], AlwaysCompareMed: true));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("MED", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step5_SkipsMedForDifferentNeighborAsnsWhenAlwaysCompareDisabled()
    {
        var r1 = MakeRoute("R1", asPath: [1299, 65001], med: 50, igpMetric: 5);
        var r2 = MakeRoute("R2", asPath: [2914, 65001], med: 5, igpMetric: 20);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2], AlwaysCompareMed: false));
        Assert.Equal("R1", res.SelectedRoute?.RouteId);
        Assert.Equal("IGP_METRIC", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step5_ComparesMedForSameNeighborAsnWhenAlwaysCompareDisabled()
    {
        var r1 = MakeRoute("R1", asPath: [1299, 65001], med: 40, igpMetric: 5);
        var r2 = MakeRoute("R2", asPath: [1299, 65001], med: 10, igpMetric: 20);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2], AlwaysCompareMed: false));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("MED", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step6_EbgpBeatsIbgp()
    {
        var r1 = MakeRoute("R1", peerType: BgpPeerType.Ibgp, igpMetric: 2);
        var r2 = MakeRoute("R2", peerType: BgpPeerType.Ebgp, igpMetric: 20);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2]));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("PEER_TYPE", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step7_LowestIgpMetricWins()
    {
        var r1 = MakeRoute("R1", igpMetric: 22, routerId: "10.65.1.1");
        var r2 = MakeRoute("R2", igpMetric: 9, routerId: "10.65.9.9");
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2]));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("IGP_METRIC", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_Step8_LowestRouterIdBreaksFinalTie()
    {
        var r1 = MakeRoute("R1", routerId: "10.65.8.1");
        var r2 = MakeRoute("R2", routerId: "10.65.1.1");
        var r3 = MakeRoute("R3", routerId: "10.65.4.1");
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [r1, r2, r3]));
        Assert.Equal("R2", res.SelectedRoute?.RouteId);
        Assert.Equal("ROUTER_ID", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_RpkiRovDropsRogueShorterPathBeforeWeight()
    {
        var legit = MakeRoute("LEGIT", weight: 0, asPath: [1299, 65001]);
        var rogue = MakeRoute("ROGUE", weight: 999, asPath: [64512]);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [legit, rogue], EnforceRpkiRov: true));
        Assert.Equal("LEGIT", res.SelectedRoute?.RouteId);
        Assert.Equal(1, res.RejectedByRpkiCount);
        Assert.Equal("RPKI_ROV_FILTER", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_WithoutRpkiRov_RogueShorterPathWins()
    {
        var legit = MakeRoute("LEGIT", asPath: [1299, 65001]);
        var rogue = MakeRoute("ROGUE", asPath: [64512]);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [legit, rogue], EnforceRpkiRov: false, EnforceAspa: false));
        Assert.Equal("ROGUE", res.SelectedRoute?.RouteId);
        Assert.Equal(0, res.RejectedByRpkiCount);
        Assert.Equal("AS_PATH_LENGTH", res.DecidingCriterion);
    }

    [Fact]
    public void SelectBestPath_AllCandidatesInvalidUnderRov_ReturnsNullSelectedRoute()
    {
        var rogue1 = MakeRoute("ROGUE1", asPath: [64512]);
        var rogue2 = MakeRoute("ROGUE2", asPath: [64513]);
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", [rogue1, rogue2], EnforceRpkiRov: true));
        Assert.Null(res.SelectedRoute);
        Assert.Equal("ALL_REJECTED_BY_RPKI", res.DecidingCriterion);
        Assert.Equal(2, res.RejectedByRpkiCount);
    }

    [Fact]
    public void SelectBestPath_Default8PopGraph_DeterministicWinnerIsAmsByIgpMetric()
    {
        IReadOnlyList<BgpRouteCandidate> defaults = GlobalTier1Graph.BuildDefaultBestPathCandidates();
        BestPathResult res = _engine.SelectBestPath(new BestPathRequest("203.0.113.0/24", defaults));
        Assert.Equal(8, res.EvaluatedCandidates.Count);
        Assert.Equal("RT-AMS-AMSIX", res.SelectedRoute?.RouteId);
        Assert.Equal("IGP_METRIC", res.DecidingCriterion);
    }

    [Fact]
    public void ParseRouterIdToUInt32_InvalidAddress_ThrowsArgumentException()
    {
        Assert.Throws<ArgumentException>(() => Rfc4271BestPathEngine.ParseRouterIdToUInt32("not-an-ip"));
    }
}
