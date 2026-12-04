using System.Text.Json.Serialization;

namespace NomadBgp.Core.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum BgpOriginType
{
    Igp = 0,
    Egp = 1,
    Incomplete = 2
}

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum BgpPeerType
{
    Ebgp = 0,
    Ibgp = 1
}

public sealed record BgpRouteCandidate(
    string RouteId,
    string PopCode,
    string Prefix,
    string NextHop,
    int Weight,
    int LocalPref,
    IReadOnlyList<int> AsPath,
    BgpOriginType Origin,
    int Med,
    BgpPeerType PeerType,
    int IgpMetric,
    string RouterId);

public sealed record BestPathStep(
    int StepOrder,
    string Criterion,
    string RuleSummary,
    string WinningValue,
    IReadOnlyList<string> SurvivingRouteIds,
    IReadOnlyList<string> EliminatedRouteIds,
    bool DecidedHere);

public sealed record EvaluatedRouteCandidate(
    BgpRouteCandidate Route,
    RovStatus RovStatus,
    bool AspaValid,
    bool IsWinner,
    string? EliminatedAtCriterion);

public sealed record BestPathRequest(
    string Prefix,
    IReadOnlyList<BgpRouteCandidate> Candidates,
    bool EnforceRpkiRov = true,
    bool EnforceAspa = true,
    bool AlwaysCompareMed = true);

public sealed record BestPathResult(
    string Prefix,
    BgpRouteCandidate? SelectedRoute,
    string DecidingCriterion,
    IReadOnlyList<BestPathStep> Steps,
    IReadOnlyList<EvaluatedRouteCandidate> EvaluatedCandidates,
    int ValidCandidateCount,
    int RejectedByRpkiCount);
