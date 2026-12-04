using System.Text.Json.Serialization;

namespace NomadBgp.Core.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum RovStatus
{
    Valid,
    Invalid,
    NotFound
}

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum HijackAttackMode
{
    MoreSpecificOriginHijack,
    ForgedOriginPathLeak
}

public sealed record RoaRecord(
    string Prefix,
    int MaxLength,
    int OriginAsn,
    string TrustAnchor,
    string ExpiresUtc);

public sealed record AspaRecord(
    int CustomerAsn,
    IReadOnlyList<int> AuthorizedProviderAsns);

public sealed record RovValidationResult(
    string Prefix,
    int OriginAsn,
    RovStatus Status,
    string Reason,
    RoaRecord? MatchedRoa);

public sealed record AspaVerificationResult(
    IReadOnlyList<int> AsPath,
    bool IsValid,
    string Reason,
    string? ViolatingHop);

public sealed record PopHijackImpact(
    string PopCode,
    string City,
    string PrimaryIxp,
    double TotalTrafficGbps,
    double HijackedTrafficGbps,
    double LegitimateTrafficGbps,
    double HijackedPercent,
    string ActiveRouteState,
    string ObservedPath);

public sealed record HijackSimulationRequest(
    string TargetPrefix = "203.0.113.0/24",
    int VictimAsn = 65001,
    int RogueAsn = 64512,
    bool EnforceRpkiRov = false,
    bool EnforceAspa = false,
    HijackAttackMode AttackMode = HijackAttackMode.MoreSpecificOriginHijack);

public sealed record HijackSimulationResult(
    string TargetPrefix,
    int VictimAsn,
    int RogueAsn,
    HijackAttackMode AttackMode,
    bool EnforceRpkiRov,
    bool EnforceAspa,
    RovValidationResult RogueRovValidation,
    AspaVerificationResult RogueAspaVerification,
    double TotalGlobalTrafficGbps,
    double HijackedTrafficGbps,
    double LegitimateTrafficGbps,
    double HijackedPercent,
    double RogueDropRatePercent,
    string GlobalPosture,
    double HealingTimeMs,
    IReadOnlyList<PopHijackImpact> PopImpacts);
