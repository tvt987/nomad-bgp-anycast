using System.Text.Json.Serialization;

namespace NomadBgp.Core.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ConvergenceScenarioMode
{
    RpkiRovLocalDrop,
    GracefulShutdownDrain,
    HardLinkFailure
}

public sealed record AnycastAttractionRequest(
    string ClientLabel,
    double ClientLatitude,
    double ClientLongitude,
    IReadOnlyList<string>? DrainedPops = null,
    IReadOnlyDictionary<string, int>? AsPathPrepends = null);

public sealed record AnycastAttractionResult(
    string ClientLabel,
    string SelectedPopCode,
    string SelectedCity,
    double GreatCircleKm,
    double EstimatedRttMs,
    string BackupPopCode,
    double BackupEstimatedRttMs,
    double FailoverRttDeltaMs);

public sealed record BgpConvergenceRequest(
    ConvergenceScenarioMode Mode,
    int AsDiameter,
    double AvgPeerRttMs,
    int RouteCount,
    bool BfdEnabled = true,
    double MraiMs = 3000.0,
    double HoldTimerMs = 9000.0);

public sealed record BgpConvergenceResult(
    ConvergenceScenarioMode Mode,
    double ConvergenceTimeMs,
    double PacketLossWindowMs,
    int WithdrawBurstCount,
    bool SlaCompliant);
