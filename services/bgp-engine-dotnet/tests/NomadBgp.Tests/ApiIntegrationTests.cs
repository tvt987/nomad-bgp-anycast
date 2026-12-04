using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using NomadBgp.Core.Data;
using NomadBgp.Core.Models;
using Xunit;

namespace NomadBgp.Tests;

public sealed class ApiIntegrationTests : IClassFixture<WebApplicationFactory<Program>>
{
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly HttpClient _client;

    public ApiIntegrationTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task HealthEndpoint_ReturnsHealthyAnd8Pops()
    {
        HttpResponseMessage resp = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        string body = await resp.Content.ReadAsStringAsync();
        using JsonDocument doc = JsonDocument.Parse(body);
        Assert.Equal("healthy", doc.RootElement.GetProperty("status").GetString());
        Assert.Equal(8, doc.RootElement.GetProperty("pops").GetInt32());
    }

    [Fact]
    public async Task TopologyEndpoint_Returns8PopsAndBackboneLinks()
    {
        HttpResponseMessage resp = await _client.GetAsync("/api/v1/topology");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        using JsonDocument doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal(8, doc.RootElement.GetProperty("pops").GetArrayLength());
        Assert.True(doc.RootElement.GetProperty("links").GetArrayLength() >= 10);
    }

    [Fact]
    public async Task BestPathEndpoint_EvaluatesDefault8Pops_ReturnsAmsWinner()
    {
        var req = new BestPathRequest("203.0.113.0/24", GlobalTier1Graph.BuildDefaultBestPathCandidates());
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/best-path", req, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        BestPathResult? result = await resp.Content.ReadFromJsonAsync<BestPathResult>(JsonOpts);
        Assert.NotNull(result);
        Assert.Equal("RT-AMS-AMSIX", result.SelectedRoute?.RouteId);
    }

    [Fact]
    public async Task BestPathEndpoint_EmptyPrefix_Returns400()
    {
        var req = new BestPathRequest("", []);
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/best-path", req, JsonOpts);
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task BestPathEndpoint_InvalidRouterId_Returns400()
    {
        var bad = new BgpRouteCandidate("BAD", "SGN", "203.0.113.0/24", "198.19.1.1", 0, 200, [2914, 65001], BgpOriginType.Igp, 10, BgpPeerType.Ebgp, 10, "invalid-ip");
        var req = new BestPathRequest("203.0.113.0/24", [bad]);
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/best-path", req, JsonOpts);
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task SimulateHijackEndpoint_NoRov_Returns82PercentHijacked()
    {
        var req = new HijackSimulationRequest(EnforceRpkiRov: false, EnforceAspa: false);
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/simulate-hijack", req, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        HijackSimulationResult? result = await resp.Content.ReadFromJsonAsync<HijackSimulationResult>(JsonOpts);
        Assert.NotNull(result);
        Assert.Equal(82.0, result.HijackedPercent);
        Assert.Equal("CRITICAL_BLACKHOLE", result.GlobalPosture);
    }

    [Fact]
    public async Task SimulateHijackEndpoint_WithRovAndAspa_ReturnsZeroHijack()
    {
        var req = new HijackSimulationRequest(EnforceRpkiRov: true, EnforceAspa: true);
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/simulate-hijack", req, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        HijackSimulationResult? result = await resp.Content.ReadFromJsonAsync<HijackSimulationResult>(JsonOpts);
        Assert.NotNull(result);
        Assert.Equal(0.0, result.HijackedPercent);
        Assert.Equal(100.0, result.RogueDropRatePercent);
    }

    [Fact]
    public async Task SimulateHijackEndpoint_InvalidPrefix_Returns400()
    {
        var req = new HijackSimulationRequest(TargetPrefix: "bad-cidr");
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/simulate-hijack", req, JsonOpts);
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task AnycastFailoverEndpoint_DrainFraAndPrependSgn_Returns200()
    {
        var req = new AnycastFailoverRequest(["FRA"], new Dictionary<string, int> { ["SGN"] = 2 });
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/anycast/failover", req, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        AnycastFailoverResult? result = await resp.Content.ReadFromJsonAsync<AnycastFailoverResult>(JsonOpts);
        Assert.NotNull(result);
        Assert.True(result.TotalShiftedTrafficGbps > 260.0);
        Assert.True(result.AllPopsWithinCapacity);
    }

    [Fact]
    public async Task AnycastFailoverEndpoint_DrainAll8Pops_Returns400()
    {
        var req = new AnycastFailoverRequest(["SGN", "SIN", "TYO", "FRA", "AMS", "LON", "IAD", "SJC"]);
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/anycast/failover", req, JsonOpts);
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task ExportFrrEndpoint_ReturnsFrrBird2AndRoaJson()
    {
        var req = new RouterConfigExportRequest(["FRA"], new Dictionary<string, int> { ["TYO"] = 3 }, true, true);
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/export-frr", req, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        RouterConfigExportResult? result = await resp.Content.ReadFromJsonAsync<RouterConfigExportResult>(JsonOpts);
        Assert.NotNull(result);
        Assert.Contains("router bgp 65001", result.FrrBgpdConf, StringComparison.Ordinal);
        Assert.Contains("protocol bgp ixp_fra", result.Bird2Conf, StringComparison.Ordinal);
        Assert.Contains("203.0.113.0/24", result.RoaJson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task ExportFrrEndpoint_CustomAsn_ReflectsInBothConfigs()
    {
        var req = new RouterConfigExportRequest(LocalAsn: 65100, Prefix: "198.51.100.0/24");
        HttpResponseMessage resp = await _client.PostAsJsonAsync("/api/v1/bgp/export-frr", req, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        RouterConfigExportResult? result = await resp.Content.ReadFromJsonAsync<RouterConfigExportResult>(JsonOpts);
        Assert.NotNull(result);
        Assert.Contains("router bgp 65100", result.FrrBgpdConf, StringComparison.Ordinal);
        Assert.Contains("local as 65100;", result.Bird2Conf, StringComparison.Ordinal);
    }
}
