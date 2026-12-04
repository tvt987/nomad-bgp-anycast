using System.Text.Json;
using NomadBgp.Core.Engines;
using NomadBgp.Core.Models;
using Xunit;

namespace NomadBgp.Tests;

public sealed class AnycastFailoverTests
{
    private readonly AnycastFailoverEngine _failover = new();
    private readonly RouterConfigExporter _exporter = new();

    [Fact]
    public void SimulateFailover_NoDrainsNoPrepends_PreservesBaseline()
    {
        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest([]));
        Assert.Equal(1650.0, res.TotalTrafficGbps);
        Assert.Equal(0.0, res.TotalShiftedTrafficGbps);
        Assert.Equal(0.0, res.GlobalRttDeltaMs);
        Assert.True(res.AllPopsWithinCapacity);
        Assert.Empty(res.ShiftFlows);
        Assert.All(res.PopStates, s => Assert.Equal(PopOperationalStatus.Healthy, s.Status));
    }

    [Fact]
    public void SimulateFailover_DrainFra_ShiftsTrafficToNearestEuropeanPopsAmsAndLon()
    {
        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest(["FRA"]));
        PopFailoverState fra = res.PopStates.Single(p => p.PopCode == "FRA");
        Assert.True(fra.IsDrained);
        Assert.Equal(0.0, fra.FinalTrafficGbps);
        Assert.Equal(PopOperationalStatus.Drained, fra.Status);
        Assert.Equal(260.0, res.TotalShiftedTrafficGbps);
        Assert.True(res.GlobalRttDeltaMs > 0.0);
        Assert.Contains(res.ShiftFlows, f => f.FromPop == "FRA" && f.ToPop == "AMS");
        Assert.True(res.AllPopsWithinCapacity);
    }

    [Fact]
    public void SimulateFailover_DrainSgn_ShiftsTrafficFirstToSin()
    {
        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest(["SGN"]));
        PopFailoverState sgn = res.PopStates.Single(p => p.PopCode == "SGN");
        Assert.Equal(0.0, sgn.FinalTrafficGbps);
        Assert.Contains(res.ShiftFlows, f => f.FromPop == "SGN" && f.ToPop == "SIN" && f.ShiftedGbps == 140.0);
    }

    [Fact]
    public void SimulateFailover_MultiPopDrain_ConservesExactTotalTraffic()
    {
        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest(["FRA", "AMS", "SGN"]));
        double sumFinal = Math.Round(res.PopStates.Sum(p => p.FinalTrafficGbps), 1);
        Assert.Equal(res.TotalTrafficGbps, sumFinal);
        Assert.Equal(590.0, res.TotalShiftedTrafficGbps);
    }

    [Fact]
    public void SimulateFailover_AsPathPrepending_ShedsPartialTrafficWithoutFullDrain()
    {
        var prepends = new Dictionary<string, int> { ["IAD"] = 3 };
        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest([], prepends));
        PopFailoverState iad = res.PopStates.Single(p => p.PopCode == "IAD");
        Assert.Equal(PopOperationalStatus.Prepending, iad.Status);
        Assert.Equal(3, iad.PrependCount);
        Assert.True(iad.FinalTrafficGbps < iad.BaselineTrafficGbps);
        Assert.True(iad.FinalTrafficGbps > 0.0);
        Assert.Contains(res.ShiftFlows, f => f.FromPop == "IAD" && f.Reason == "AS_PATH_PREPEND_x3");
    }

    [Fact]
    public void SimulateFailover_PrependClampedToMax5()
    {
        var prepends = new Dictionary<string, int> { ["TYO"] = 99 };
        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest([], prepends));
        PopFailoverState tyo = res.PopStates.Single(p => p.PopCode == "TYO");
        Assert.Equal(5, tyo.PrependCount);
    }

    [Fact]
    public void SimulateFailover_ExtremeSurgeAndMultiDrain_FlagsOverloadedPop()
    {
        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest(
            ["SGN", "SIN", "TYO", "FRA", "AMS", "LON"],
            GlobalTrafficMultiplier: 2.0));
        Assert.False(res.AllPopsWithinCapacity);
        Assert.Contains(res.PopStates, p => p.Status == PopOperationalStatus.Overloaded);
    }

    [Fact]
    public void SimulateFailover_DrainAll8Pops_ThrowsInvalidOperationException()
    {
        Assert.Throws<InvalidOperationException>(() =>
            _failover.SimulateFailover(new AnycastFailoverRequest(["SGN", "SIN", "TYO", "FRA", "AMS", "LON", "IAD", "SJC"])));
    }

    [Fact]
    public void RouterConfigExporter_FrrContainsRpkiAndGracefulShutdownForDrainedPop()
    {
        RouterConfigExportResult res = _exporter.Export(new RouterConfigExportRequest(
            DrainedPops: ["FRA"],
            AsPathPrepends: new Dictionary<string, int> { ["SGN"] = 2 },
            EnforceRpkiRov: true,
            EnforceAspa: true));

        Assert.Contains("rpki cache routinator.nomad.internal 3323", res.FrrBgpdConf, StringComparison.Ordinal);
        Assert.Contains("match rpki invalid", res.FrrBgpdConf, StringComparison.Ordinal);
        Assert.Contains("set community 65535:0 additive", res.FrrBgpdConf, StringComparison.Ordinal);
        Assert.Contains("set as-path prepend 65001 65001", res.FrrBgpdConf, StringComparison.Ordinal);
    }

    [Fact]
    public void RouterConfigExporter_Bird2ContainsRoaCheckAndPrepend()
    {
        RouterConfigExportResult res = _exporter.Export(new RouterConfigExportRequest(
            DrainedPops: ["LON"],
            AsPathPrepends: new Dictionary<string, int> { ["IAD"] = 2 },
            EnforceRpkiRov: true,
            EnforceAspa: true));

        Assert.Contains("roa_check(r4, net, bgp_path.last) = ROA_INVALID", res.Bird2Conf, StringComparison.Ordinal);
        Assert.Contains("bgp_community.add((65535, 0))", res.Bird2Conf, StringComparison.Ordinal);
        Assert.Contains("bgp_path.prepend(65001);", res.Bird2Conf, StringComparison.Ordinal);
    }

    [Fact]
    public void RouterConfigExporter_RoaJsonIsValidJsonContainingAs65001AndAspas()
    {
        RouterConfigExportResult res = _exporter.Export(new RouterConfigExportRequest());
        using JsonDocument doc = JsonDocument.Parse(res.RoaJson);
        Assert.True(doc.RootElement.TryGetProperty("roas", out JsonElement roas));
        Assert.True(roas.GetArrayLength() >= 4);
        Assert.True(doc.RootElement.TryGetProperty("aspas", out JsonElement aspas));
        Assert.True(aspas.GetArrayLength() >= 3);
    }

    [Fact]
    public void RouterConfigExporter_WhenRpkiDisabled_OmitsRpkiCacheBlock()
    {
        RouterConfigExportResult res = _exporter.Export(new RouterConfigExportRequest(EnforceRpkiRov: false, EnforceAspa: false));
        Assert.DoesNotContain("rpki cache routinator", res.FrrBgpdConf, StringComparison.Ordinal);
        Assert.Contains("RPKI_ROV_DISABLED_AUDIT_ONLY", res.FrrBgpdConf, StringComparison.Ordinal);
    }
}
