using System.Text.Json.Serialization;

namespace NomadBgp.Core.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum PopOperationalStatus
{
    Healthy,
    Prepending,
    DegradedHighLoad,
    Drained,
    Overloaded
}

public sealed record AnycastFailoverRequest(
    IReadOnlyList<string> DrainedPops,
    IReadOnlyDictionary<string, int>? AsPathPrepends = null,
    double GlobalTrafficMultiplier = 1.0);

public sealed record TrafficShiftFlow(
    string FromPop,
    string ToPop,
    double ShiftedGbps,
    double InterPopAddedRttMs,
    string Reason);

public sealed record PopFailoverState(
    string PopCode,
    string City,
    string PrimaryIxp,
    bool IsDrained,
    int PrependCount,
    double BaselineTrafficGbps,
    double FinalTrafficGbps,
    double CapacityGbps,
    double UtilizationPercent,
    double BaselineRttMs,
    double EffectiveRttMs,
    double RttDeltaMs,
    PopOperationalStatus Status);

public sealed record AnycastFailoverResult(
    double TotalTrafficGbps,
    double TotalHealthyCapacityGbps,
    double TotalShiftedTrafficGbps,
    double BaselineGlobalRttMs,
    double PostFailoverGlobalRttMs,
    double GlobalRttDeltaMs,
    bool AllPopsWithinCapacity,
    IReadOnlyList<PopFailoverState> PopStates,
    IReadOnlyList<TrafficShiftFlow> ShiftFlows);

public sealed record RouterConfigExportRequest(
    IReadOnlyList<string>? DrainedPops = null,
    IReadOnlyDictionary<string, int>? AsPathPrepends = null,
    bool EnforceRpkiRov = true,
    bool EnforceAspa = true,
    int LocalAsn = 65001,
    string Prefix = "203.0.113.0/24");

public sealed record RouterConfigExportResult(
    string Prefix,
    int LocalAsn,
    bool EnforceRpkiRov,
    bool EnforceAspa,
    string FrrBgpdConf,
    string Bird2Conf,
    string RoaJson);
