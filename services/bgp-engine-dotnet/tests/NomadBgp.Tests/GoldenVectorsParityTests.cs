using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using NomadBgp.Core.Engines;
using NomadBgp.Core.Models;
using Xunit;

namespace NomadBgp.Tests;

public sealed class GoldenVectorsParityTests : IClassFixture<WebApplicationFactory<Program>>
{
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static readonly JsonDocument GoldenDoc = LoadGoldenDocument();

    private readonly RpkiRovHijackEngine _rpki = new();
    private readonly Rfc4271BestPathEngine _bestPath = new();
    private readonly AnycastFailoverEngine _failover = new();
    private readonly BgpConvergenceEngine _convergence = new();
    private readonly HttpClient _client;

    public GoldenVectorsParityTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    private static JsonDocument LoadGoldenDocument()
    {
        DirectoryInfo? dir = new(AppContext.BaseDirectory);
        while (dir is not null)
        {
            string candidate = Path.Combine(dir.FullName, "tests", "golden_vectors.json");
            if (File.Exists(candidate))
            {
                return JsonDocument.Parse(File.ReadAllText(candidate));
            }
            dir = dir.Parent;
        }
        throw new FileNotFoundException("Could not locate shared tests/golden_vectors.json from test output directory.");
    }

    private static RovStatus ParseRovStatus(string s) => s switch
    {
        "VALID" => RovStatus.Valid,
        "INVALID" => RovStatus.Invalid,
        "NOT_FOUND" => RovStatus.NotFound,
        _ => throw new ArgumentOutOfRangeException(nameof(s), s, "Unknown ROV status")
    };

    private static HijackAttackMode ParseAttackMode(string s) => s switch
    {
        "MORE_SPECIFIC_ORIGIN_HIJACK" => HijackAttackMode.MoreSpecificOriginHijack,
        "FORGED_ORIGIN_PATH_LEAK" => HijackAttackMode.ForgedOriginPathLeak,
        _ => throw new ArgumentOutOfRangeException(nameof(s), s, "Unknown attack mode")
    };

    private static BgpOriginType ParseOrigin(string s) => s switch
    {
        "IGP" => BgpOriginType.Igp,
        "EGP" => BgpOriginType.Egp,
        "INCOMPLETE" => BgpOriginType.Incomplete,
        _ => throw new ArgumentOutOfRangeException(nameof(s), s, "Unknown BGP origin")
    };

    private static BgpPeerType ParsePeerType(string s) => s switch
    {
        "EBGP" => BgpPeerType.Ebgp,
        "IBGP" => BgpPeerType.Ibgp,
        _ => throw new ArgumentOutOfRangeException(nameof(s), s, "Unknown peer type")
    };

    private static ConvergenceScenarioMode ParseConvergenceMode(string s) => s switch
    {
        "RPKI_ROV_LOCAL_DROP" => ConvergenceScenarioMode.RpkiRovLocalDrop,
        "GRACEFUL_SHUTDOWN_DRAIN" => ConvergenceScenarioMode.GracefulShutdownDrain,
        "HARD_LINK_FAILURE" => ConvergenceScenarioMode.HardLinkFailure,
        _ => throw new ArgumentOutOfRangeException(nameof(s), s, "Unknown convergence mode")
    };

    public static IEnumerable<object[]> GetRpkiRovVectorIndices() =>
        Enumerable.Range(0, GoldenDoc.RootElement.GetProperty("rpkiRovVectors").GetArrayLength())
            .Select(i => new object[] { i });

    public static IEnumerable<object[]> GetAspaVectorIndices() =>
        Enumerable.Range(0, GoldenDoc.RootElement.GetProperty("aspaVectors").GetArrayLength())
            .Select(i => new object[] { i });

    public static IEnumerable<object[]> GetHijackVectorIndices() =>
        Enumerable.Range(0, GoldenDoc.RootElement.GetProperty("hijackBlastRadiusVectors").GetArrayLength())
            .Select(i => new object[] { i });

    public static IEnumerable<object[]> GetBestPathVectorIndices() =>
        Enumerable.Range(0, GoldenDoc.RootElement.GetProperty("rfc4271BestPathVectors").GetArrayLength())
            .Select(i => new object[] { i });

    public static IEnumerable<object[]> GetFailoverVectorIndices() =>
        Enumerable.Range(0, GoldenDoc.RootElement.GetProperty("anycastFailoverVectors").GetArrayLength())
            .Select(i => new object[] { i });

    public static IEnumerable<object[]> GetAttractionVectorIndices() =>
        Enumerable.Range(0, GoldenDoc.RootElement.GetProperty("anycastAttractionVectors").GetArrayLength())
            .Select(i => new object[] { i });

    public static IEnumerable<object[]> GetConvergenceVectorIndices() =>
        Enumerable.Range(0, GoldenDoc.RootElement.GetProperty("bgpConvergenceVectors").GetArrayLength())
            .Select(i => new object[] { i });

    [Fact]
    public void GoldenVectors_SchemaMatchesNomadBgpAnycast()
    {
        Assert.Equal("nomad-bgp-anycast", GoldenDoc.RootElement.GetProperty("project").GetString());
    }

    [Theory]
    [MemberData(nameof(GetRpkiRovVectorIndices))]
    public void GoldenVectors_RpkiRovParity(int index)
    {
        JsonElement vec = GoldenDoc.RootElement.GetProperty("rpkiRovVectors")[index];
        string prefix = vec.GetProperty("prefix").GetString()!;
        int originAsn = vec.GetProperty("originAsn").GetInt32();
        RovStatus expected = ParseRovStatus(vec.GetProperty("expectedStatus").GetString()!);

        RovValidationResult res = _rpki.ValidateRouteOrigin(prefix, originAsn);
        Assert.Equal(expected, res.Status);
    }

    [Theory]
    [MemberData(nameof(GetAspaVectorIndices))]
    public void GoldenVectors_AspaParity(int index)
    {
        JsonElement vec = GoldenDoc.RootElement.GetProperty("aspaVectors")[index];
        int[] asPath = vec.GetProperty("asPath").EnumerateArray().Select(x => x.GetInt32()).ToArray();
        bool expectedValid = vec.GetProperty("expectedValid").GetBoolean();
        string? expectedHop = vec.GetProperty("expectedViolatingHop").ValueKind == JsonValueKind.Null
            ? null
            : vec.GetProperty("expectedViolatingHop").GetString();

        AspaVerificationResult res = _rpki.VerifyAsPath(asPath);
        Assert.Equal(expectedValid, res.IsValid);
        Assert.Equal(expectedHop, res.ViolatingHop);
    }

    [Theory]
    [MemberData(nameof(GetHijackVectorIndices))]
    public void GoldenVectors_HijackBlastRadiusParity(int index)
    {
        JsonElement vec = GoldenDoc.RootElement.GetProperty("hijackBlastRadiusVectors")[index];
        var req = new HijackSimulationRequest(
            AttackMode: ParseAttackMode(vec.GetProperty("attackMode").GetString()!),
            EnforceRpkiRov: vec.GetProperty("enforceRpkiRov").GetBoolean(),
            EnforceAspa: vec.GetProperty("enforceAspa").GetBoolean());

        HijackSimulationResult res = _rpki.SimulateHijack(req);
        Assert.Equal(vec.GetProperty("expectedHijackedPercent").GetDouble(), res.HijackedPercent);
        Assert.Equal(vec.GetProperty("expectedHijackedTrafficGbps").GetDouble(), res.HijackedTrafficGbps);
        Assert.Equal(vec.GetProperty("expectedRogueDropRatePercent").GetDouble(), res.RogueDropRatePercent);
        Assert.Equal(vec.GetProperty("expectedGlobalPosture").GetString(), res.GlobalPosture);
        Assert.Equal(ParseRovStatus(vec.GetProperty("expectedRogueRovStatus").GetString()!), res.RogueRovValidation.Status);
        Assert.Equal(vec.GetProperty("expectedHealingTimeMs").GetDouble(), res.HealingTimeMs);
    }

    [Theory]
    [MemberData(nameof(GetBestPathVectorIndices))]
    public void GoldenVectors_Rfc4271BestPathParity(int index)
    {
        JsonElement vec = GoldenDoc.RootElement.GetProperty("rfc4271BestPathVectors")[index];
        var candidates = new List<BgpRouteCandidate>();
        foreach (JsonElement c in vec.GetProperty("candidates").EnumerateArray())
        {
            candidates.Add(new BgpRouteCandidate(
                RouteId: c.GetProperty("routeId").GetString()!,
                PopCode: c.GetProperty("popCode").GetString()!,
                Prefix: c.GetProperty("prefix").GetString()!,
                NextHop: c.GetProperty("nextHop").GetString()!,
                Weight: c.GetProperty("weight").GetInt32(),
                LocalPref: c.GetProperty("localPref").GetInt32(),
                AsPath: c.GetProperty("asPath").EnumerateArray().Select(x => x.GetInt32()).ToArray(),
                Origin: ParseOrigin(c.GetProperty("origin").GetString()!),
                Med: c.GetProperty("med").GetInt32(),
                PeerType: ParsePeerType(c.GetProperty("peerType").GetString()!),
                IgpMetric: c.GetProperty("igpMetric").GetInt32(),
                RouterId: c.GetProperty("routerId").GetString()!));
        }

        var req = new BestPathRequest(
            Prefix: vec.GetProperty("prefix").GetString()!,
            Candidates: candidates,
            EnforceRpkiRov: vec.GetProperty("enforceRpkiRov").GetBoolean(),
            EnforceAspa: vec.GetProperty("enforceAspa").GetBoolean(),
            AlwaysCompareMed: vec.GetProperty("alwaysCompareMed").GetBoolean());

        BestPathResult res = _bestPath.SelectBestPath(req);
        Assert.Equal(vec.GetProperty("expectedWinnerId").GetString(), res.SelectedRoute?.RouteId);
        Assert.Equal(vec.GetProperty("expectedDecidingCriterion").GetString(), res.DecidingCriterion);
        Assert.Equal(vec.GetProperty("expectedRejectedByRpki").GetInt32(), res.RejectedByRpkiCount);
    }

    [Theory]
    [MemberData(nameof(GetFailoverVectorIndices))]
    public void GoldenVectors_AnycastFailoverParity(int index)
    {
        JsonElement vec = GoldenDoc.RootElement.GetProperty("anycastFailoverVectors")[index];
        string[] drained = vec.GetProperty("drainedPops").EnumerateArray().Select(x => x.GetString()!).ToArray();
        var prepends = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (JsonProperty prop in vec.GetProperty("asPathPrepends").EnumerateObject())
        {
            prepends[prop.Name] = prop.Value.GetInt32();
        }
        double mult = vec.GetProperty("globalTrafficMultiplier").GetDouble();

        AnycastFailoverResult res = _failover.SimulateFailover(new AnycastFailoverRequest(drained, prepends, mult));
        Assert.Equal(vec.GetProperty("expectedTotalTrafficGbps").GetDouble(), res.TotalTrafficGbps);
        Assert.Equal(vec.GetProperty("expectedTotalShiftedGbps").GetDouble(), res.TotalShiftedTrafficGbps);
        Assert.Equal(vec.GetProperty("expectedBaselineGlobalRttMs").GetDouble(), res.BaselineGlobalRttMs);
        Assert.Equal(vec.GetProperty("expectedPostGlobalRttMs").GetDouble(), res.PostFailoverGlobalRttMs);
        Assert.Equal(vec.GetProperty("expectedAllWithinCapacity").GetBoolean(), res.AllPopsWithinCapacity);
    }

    [Theory]
    [MemberData(nameof(GetAttractionVectorIndices))]
    public void GoldenVectors_AnycastShortestRttAttractionParity(int index)
    {
        JsonElement vec = GoldenDoc.RootElement.GetProperty("anycastAttractionVectors")[index];
        string[] drained = vec.GetProperty("drainedPops").EnumerateArray().Select(x => x.GetString()!).ToArray();
        var prepends = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (JsonProperty prop in vec.GetProperty("asPathPrepends").EnumerateObject())
        {
            prepends[prop.Name] = prop.Value.GetInt32();
        }

        AnycastAttractionResult res = _convergence.SelectNearestAnycastPop(new AnycastAttractionRequest(
            ClientLabel: vec.GetProperty("clientLabel").GetString()!,
            ClientLatitude: vec.GetProperty("clientLatitude").GetDouble(),
            ClientLongitude: vec.GetProperty("clientLongitude").GetDouble(),
            DrainedPops: drained,
            AsPathPrepends: prepends));

        Assert.Equal(vec.GetProperty("expectedSelectedPop").GetString(), res.SelectedPopCode);
        Assert.Equal(vec.GetProperty("expectedBackupPop").GetString(), res.BackupPopCode);
        Assert.True(res.EstimatedRttMs > 0.0);
        Assert.True(res.FailoverRttDeltaMs >= 0.0);
    }

    [Theory]
    [MemberData(nameof(GetConvergenceVectorIndices))]
    public void GoldenVectors_BgpConvergenceParity(int index)
    {
        JsonElement vec = GoldenDoc.RootElement.GetProperty("bgpConvergenceVectors")[index];
        BgpConvergenceResult res = _convergence.ComputeConvergence(new BgpConvergenceRequest(
            Mode: ParseConvergenceMode(vec.GetProperty("mode").GetString()!),
            AsDiameter: vec.GetProperty("asDiameter").GetInt32(),
            AvgPeerRttMs: vec.GetProperty("avgPeerRttMs").GetDouble(),
            RouteCount: vec.GetProperty("routeCount").GetInt32(),
            BfdEnabled: vec.GetProperty("bfdEnabled").GetBoolean(),
            MraiMs: vec.GetProperty("mraiMs").GetDouble(),
            HoldTimerMs: vec.GetProperty("holdTimerMs").GetDouble()));

        Assert.Equal(vec.GetProperty("expectedConvergenceMs").GetDouble(), res.ConvergenceTimeMs);
        Assert.Equal(vec.GetProperty("expectedPacketLossWindowMs").GetDouble(), res.PacketLossWindowMs);
        Assert.Equal(vec.GetProperty("expectedWithdrawBurstCount").GetInt32(), res.WithdrawBurstCount);
        Assert.Equal(vec.GetProperty("expectedSlaCompliant").GetBoolean(), res.SlaCompliant);
    }

    [Fact]
    public async Task ApiEndpoints_AnycastAttractAndConvergence_Return200WithExactParity()
    {
        var attractReq = new AnycastAttractionRequest("Munich", 48.1351, 11.582, ["FRA"]);
        HttpResponseMessage r1 = await _client.PostAsJsonAsync("/api/v1/anycast/attract", attractReq, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        AnycastAttractionResult? attractRes = await r1.Content.ReadFromJsonAsync<AnycastAttractionResult>(JsonOpts);
        Assert.Equal("AMS", attractRes?.SelectedPopCode);

        var convReq = new BgpConvergenceRequest(ConvergenceScenarioMode.RpkiRovLocalDrop, 4, 45.0, 1100);
        HttpResponseMessage r2 = await _client.PostAsJsonAsync("/api/v1/bgp/convergence", convReq, JsonOpts);
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
        BgpConvergenceResult? convRes = await r2.Content.ReadFromJsonAsync<BgpConvergenceResult>(JsonOpts);
        Assert.Equal(14.2, convRes?.ConvergenceTimeMs);
        Assert.True(convRes?.SlaCompliant);
    }
}
