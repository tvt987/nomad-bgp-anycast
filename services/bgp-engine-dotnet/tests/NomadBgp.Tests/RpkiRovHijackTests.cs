using NomadBgp.Core.Data;
using NomadBgp.Core.Engines;
using NomadBgp.Core.Models;
using Xunit;

namespace NomadBgp.Tests;

public sealed class RpkiRovHijackTests
{
    private readonly RpkiRovHijackEngine _engine = new();

    [Fact]
    public void ValidateRouteOrigin_ExactMatchValidRoa_ReturnsValid()
    {
        RovValidationResult res = _engine.ValidateRouteOrigin("203.0.113.0/24", 65001);
        Assert.Equal(RovStatus.Valid, res.Status);
        Assert.NotNull(res.MatchedRoa);
    }

    [Fact]
    public void ValidateRouteOrigin_SupernetCoveredWithinMaxLength_ReturnsValid()
    {
        RovValidationResult res = _engine.ValidateRouteOrigin("203.0.112.0/24", 65001);
        Assert.Equal(RovStatus.Valid, res.Status);
    }

    [Fact]
    public void ValidateRouteOrigin_RogueOriginAsn_ReturnsInvalid()
    {
        RovValidationResult res = _engine.ValidateRouteOrigin("203.0.113.0/24", 64512);
        Assert.Equal(RovStatus.Invalid, res.Status);
        Assert.Contains("AS64512", res.Reason, StringComparison.Ordinal);
    }

    [Fact]
    public void ValidateRouteOrigin_PrefixLongerThanMaxLength_ReturnsInvalid()
    {
        RovValidationResult res = _engine.ValidateRouteOrigin("203.0.113.0/25", 65001);
        Assert.Equal(RovStatus.Invalid, res.Status);
        Assert.Contains("maxLength", res.Reason, StringComparison.Ordinal);
    }

    [Fact]
    public void ValidateRouteOrigin_UncoveredPrefix_ReturnsNotFound()
    {
        RovValidationResult res = _engine.ValidateRouteOrigin("198.51.100.0/24", 65099);
        Assert.Equal(RovStatus.NotFound, res.Status);
        Assert.Null(res.MatchedRoa);
    }

    [Fact]
    public void ValidateRouteOrigin_InvalidCidrFormat_ThrowsArgumentException()
    {
        Assert.Throws<ArgumentException>(() => _engine.ValidateRouteOrigin("999.0.0.1/40", 65001));
    }

    [Fact]
    public void VerifyAsPath_AuthorizedTier1Provider_ReturnsValid()
    {
        AspaVerificationResult res = _engine.VerifyAsPath([1299, 65001]);
        Assert.True(res.IsValid);
        Assert.Null(res.ViolatingHop);
    }

    [Fact]
    public void VerifyAsPath_PrependedOriginWithAuthorizedProvider_ReturnsValid()
    {
        AspaVerificationResult res = _engine.VerifyAsPath([2914, 65001, 65001, 65001]);
        Assert.True(res.IsValid);
    }

    [Fact]
    public void VerifyAsPath_UnauthorizedRogueTransitUpstream_ReturnsInvalid()
    {
        AspaVerificationResult res = _engine.VerifyAsPath([64512, 65001]);
        Assert.False(res.IsValid);
        Assert.Equal("AS64512 <- AS65001", res.ViolatingHop);
    }

    [Fact]
    public void VerifyAsPath_EmptyPath_ReturnsInvalid()
    {
        AspaVerificationResult res = _engine.VerifyAsPath([]);
        Assert.False(res.IsValid);
    }

    [Fact]
    public void SimulateHijack_WithoutRov_BlackholesExact82PercentGlobalTraffic()
    {
        HijackSimulationResult res = _engine.SimulateHijack(new HijackSimulationRequest(
            TargetPrefix: "203.0.113.0/24",
            VictimAsn: 65001,
            RogueAsn: 64512,
            EnforceRpkiRov: false,
            EnforceAspa: false,
            AttackMode: HijackAttackMode.MoreSpecificOriginHijack));

        Assert.Equal(82.0, res.HijackedPercent);
        Assert.Equal(1353.0, res.HijackedTrafficGbps);
        Assert.Equal(1650.0, res.TotalGlobalTrafficGbps);
        Assert.Equal(0.0, res.RogueDropRatePercent);
        Assert.Equal("CRITICAL_BLACKHOLE", res.GlobalPosture);
        Assert.Equal(RovStatus.Invalid, res.RogueRovValidation.Status);
        Assert.Equal(8, res.PopImpacts.Count);
    }

    [Fact]
    public void SimulateHijack_WithRovEnforced_Drops100PercentAndHealsInstantly()
    {
        HijackSimulationResult res = _engine.SimulateHijack(new HijackSimulationRequest(
            TargetPrefix: "203.0.113.0/24",
            VictimAsn: 65001,
            RogueAsn: 64512,
            EnforceRpkiRov: true,
            EnforceAspa: true,
            AttackMode: HijackAttackMode.MoreSpecificOriginHijack));

        Assert.Equal(0.0, res.HijackedPercent);
        Assert.Equal(0.0, res.HijackedTrafficGbps);
        Assert.Equal(100.0, res.RogueDropRatePercent);
        Assert.Equal(1650.0, res.LegitimateTrafficGbps);
        Assert.Equal("SHIELDED_RPKI_ROV", res.GlobalPosture);
        Assert.True(res.HealingTimeMs > 0.0);
        Assert.All(res.PopImpacts, pop => Assert.Equal("RPKI_ROV_DROPPED", pop.ActiveRouteState));
    }

    [Fact]
    public void SimulateHijack_ForgedOriginWithRovOnly_StillPartiallyLeaksWithoutAspa()
    {
        HijackSimulationResult res = _engine.SimulateHijack(new HijackSimulationRequest(
            TargetPrefix: "203.0.113.0/24",
            VictimAsn: 65001,
            RogueAsn: 64512,
            EnforceRpkiRov: true,
            EnforceAspa: false,
            AttackMode: HijackAttackMode.ForgedOriginPathLeak));

        Assert.Equal(RovStatus.Valid, res.RogueRovValidation.Status);
        Assert.False(res.RogueAspaVerification.IsValid);
        Assert.True(res.HijackedPercent > 40.0);
        Assert.Equal("PARTIAL_LEAK_ASPA_REQUIRED", res.GlobalPosture);
    }

    [Fact]
    public void SimulateHijack_ForgedOriginWithRovAndAspa_Drops100Percent()
    {
        HijackSimulationResult res = _engine.SimulateHijack(new HijackSimulationRequest(
            TargetPrefix: "203.0.113.0/24",
            VictimAsn: 65001,
            RogueAsn: 64512,
            EnforceRpkiRov: true,
            EnforceAspa: true,
            AttackMode: HijackAttackMode.ForgedOriginPathLeak));

        Assert.Equal(0.0, res.HijackedPercent);
        Assert.Equal(100.0, res.RogueDropRatePercent);
        Assert.Equal("SHIELDED_ASPA", res.GlobalPosture);
        Assert.All(res.PopImpacts, pop => Assert.Equal("ASPA_PATH_DROPPED", pop.ActiveRouteState));
    }

    [Fact]
    public void GlobalTier1Graph_ContainsAll8RequiredPops()
    {
        string[] expected = ["SGN", "SIN", "TYO", "FRA", "AMS", "LON", "IAD", "SJC"];
        string[] actual = GlobalTier1Graph.Pops.Select(p => p.Code).ToArray();
        Assert.Equal(expected, actual);
    }
}
