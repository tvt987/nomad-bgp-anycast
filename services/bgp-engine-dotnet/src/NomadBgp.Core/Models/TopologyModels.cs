namespace NomadBgp.Core.Models;

public sealed record PopNode(
    string Code,
    string City,
    string Region,
    string PrimaryIxp,
    double Latitude,
    double Longitude,
    string RouterId,
    int LocalAsn,
    double BaselineTrafficGbps,
    double CapacityGbps,
    double BaselineRttMs,
    double UnprotectedHijackShare,
    IReadOnlyList<int> UpstreamTier1Asns);

public sealed record BackboneLink(
    string SourcePop,
    string TargetPop,
    double RttMs,
    double CapacityGbps);

public sealed record RogueAsProfile(
    int Asn,
    string Label,
    double Latitude,
    double Longitude,
    string AnnouncedPrefix,
    string RouterId);
