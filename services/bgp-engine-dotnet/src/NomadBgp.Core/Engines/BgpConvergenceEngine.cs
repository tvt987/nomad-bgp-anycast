using NomadBgp.Core.Data;
using NomadBgp.Core.Models;

namespace NomadBgp.Core.Engines;

public sealed class BgpConvergenceEngine
{
    private const double EarthRadiusKm = 6371.0;
    private const double SilicaFiberKmPerMs = 200.0;
    private const double PrependRttPenaltyMs = 18.0;

    public static double ComputeHaversineKm(double lat1, double lon1, double lat2, double lon2)
    {
        double dLat = (lat2 - lat1) * Math.PI / 180.0;
        double dLon = (lon2 - lon1) * Math.PI / 180.0;
        double rLat1 = lat1 * Math.PI / 180.0;
        double rLat2 = lat2 * Math.PI / 180.0;

        double sinLat = Math.Sin(dLat * 0.5);
        double sinLon = Math.Sin(dLon * 0.5);
        double a = sinLat * sinLat + Math.Cos(rLat1) * Math.Cos(rLat2) * sinLon * sinLon;
        double c = 2.0 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(Math.Max(0.0, 1.0 - a)));
        return Math.Round(EarthRadiusKm * c, 1, MidpointRounding.AwayFromZero);
    }

    public AnycastAttractionResult SelectNearestAnycastPop(AnycastAttractionRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        var drained = new HashSet<string>(
            (request.DrainedPops ?? []).Select(p => p.ToUpperInvariant()),
            StringComparer.OrdinalIgnoreCase);

        var prepends = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        if (request.AsPathPrepends is not null)
        {
            foreach ((string k, int v) in request.AsPathPrepends)
            {
                prepends[k.ToUpperInvariant()] = Math.Clamp(v, 0, 5);
            }
        }

        var scored = GlobalTier1Graph.Pops
            .Where(p => !drained.Contains(p.Code))
            .Select(p =>
            {
                double km = ComputeHaversineKm(request.ClientLatitude, request.ClientLongitude, p.Latitude, p.Longitude);
                int prependCount = prepends.GetValueOrDefault(p.Code, 0);
                double fiberRttMs = (2.0 * km) / SilicaFiberKmPerMs;
                double accessMs = p.BaselineRttMs * 0.5;
                double effectiveRttMs = Math.Round(
                    fiberRttMs + accessMs + prependCount * PrependRttPenaltyMs,
                    2,
                    MidpointRounding.AwayFromZero);
                return (Pop: p, Km: km, EffectiveRttMs: effectiveRttMs);
            })
            .OrderBy(x => x.EffectiveRttMs)
            .ThenBy(x => x.Pop.Code, StringComparer.Ordinal)
            .ToList();

        if (scored.Count == 0)
        {
            throw new InvalidOperationException("No healthy Anycast PoP available to attract client traffic.");
        }

        var primary = scored[0];
        var backup = scored.Count > 1 ? scored[1] : scored[0];
        double delta = Math.Round(backup.EffectiveRttMs - primary.EffectiveRttMs, 2, MidpointRounding.AwayFromZero);

        return new AnycastAttractionResult(
            ClientLabel: request.ClientLabel,
            SelectedPopCode: primary.Pop.Code,
            SelectedCity: primary.Pop.City,
            GreatCircleKm: primary.Km,
            EstimatedRttMs: primary.EffectiveRttMs,
            BackupPopCode: backup.Pop.Code,
            BackupEstimatedRttMs: backup.EffectiveRttMs,
            FailoverRttDeltaMs: delta);
    }

    public BgpConvergenceResult ComputeConvergence(BgpConvergenceRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        int diameter = Math.Clamp(request.AsDiameter, 1, 10);
        double peerRtt = Math.Clamp(request.AvgPeerRttMs, 1.0, 400.0);
        int routes = Math.Clamp(request.RouteCount, 1, 50000);
        double mrai = Math.Clamp(request.MraiMs, 50.0, 30000.0);
        double holdTimer = Math.Clamp(request.HoldTimerMs, 300.0, 180000.0);

        double convergenceMs;
        double lossWindowMs;
        int withdrawBurst;

        switch (request.Mode)
        {
            case ConvergenceScenarioMode.RpkiRovLocalDrop:
                convergenceMs = Math.Round(12.0 + routes * 0.002, 1, MidpointRounding.AwayFromZero);
                lossWindowMs = 0.0;
                withdrawBurst = 0;
                break;

            case ConvergenceScenarioMode.GracefulShutdownDrain:
                double detectBase = request.BfdEnabled ? 150.0 : 450.0;
                convergenceMs = Math.Round(
                    detectBase + diameter * (peerRtt * 0.5 + 45.0) + routes * 0.04,
                    1,
                    MidpointRounding.AwayFromZero);
                lossWindowMs = Math.Round(convergenceMs * 0.05, 1, MidpointRounding.AwayFromZero);
                withdrawBurst = routes * diameter;
                break;

            case ConvergenceScenarioMode.HardLinkFailure:
            default:
                double failDetect = request.BfdEnabled ? 150.0 : holdTimer;
                double effectiveMrai = request.BfdEnabled ? Math.Min(mrai, 150.0) : mrai;
                convergenceMs = Math.Round(
                    failDetect + diameter * (effectiveMrai * 0.35 + peerRtt * 0.5) + routes * 0.08,
                    1,
                    MidpointRounding.AwayFromZero);
                lossWindowMs = Math.Round(convergenceMs * 0.65, 1, MidpointRounding.AwayFromZero);
                withdrawBurst = routes * diameter * 2;
                break;
        }

        bool slaCompliant = convergenceMs <= 1000.0;
        return new BgpConvergenceResult(
            Mode: request.Mode,
            ConvergenceTimeMs: convergenceMs,
            PacketLossWindowMs: lossWindowMs,
            WithdrawBurstCount: withdrawBurst,
            SlaCompliant: slaCompliant);
    }
}
