using System.Text.Json.Serialization;
using NomadBgp.Core.Data;
using NomadBgp.Core.Engines;
using NomadBgp.Core.Models;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

builder.Services.AddSingleton<RpkiRovHijackEngine>();
builder.Services.AddSingleton<Rfc4271BestPathEngine>();
builder.Services.AddSingleton<AnycastFailoverEngine>();
builder.Services.AddSingleton<RouterConfigExporter>();
builder.Services.AddSingleton<BgpConvergenceEngine>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("NomadNocPolicy", policy =>
    {
        policy.WithOrigins(
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "https://tvt987.github.io")
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

WebApplication app = builder.Build();
app.UseCors("NomadNocPolicy");

app.MapGet("/health", () => Results.Ok(new
{
    status = "healthy",
    service = "nomad-bgp-engine-dotnet",
    version = "3.0.0",
    pops = GlobalTier1Graph.Pops.Count,
    roas = GlobalTier1Graph.DefaultRoas.Count,
    aspas = GlobalTier1Graph.DefaultAspas.Count,
    rfc = "RFC4271+RFC6811+ASPA"
}));

app.MapGet("/api/v1/topology", () => Results.Ok(new
{
    pops = GlobalTier1Graph.Pops,
    links = GlobalTier1Graph.BackboneLinks,
    rogueAs = GlobalTier1Graph.DefaultRogueAs,
    roas = GlobalTier1Graph.DefaultRoas,
    aspas = GlobalTier1Graph.DefaultAspas,
    defaultCandidates = GlobalTier1Graph.BuildDefaultBestPathCandidates()
}));

app.MapPost("/api/v1/bgp/best-path", (BestPathRequest request, Rfc4271BestPathEngine engine) =>
{
    if (string.IsNullOrWhiteSpace(request.Prefix))
    {
        return Results.BadRequest(new { error = "Prefix is required." });
    }

    try
    {
        BestPathResult result = engine.SelectBestPath(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapPost("/api/v1/bgp/simulate-hijack", (HijackSimulationRequest request, RpkiRovHijackEngine engine) =>
{
    try
    {
        HijackSimulationResult result = engine.SimulateHijack(request);
        return Results.Ok(result);
    }
    catch (ArgumentException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapPost("/api/v1/anycast/failover", (AnycastFailoverRequest request, AnycastFailoverEngine engine) =>
{
    try
    {
        AnycastFailoverResult result = engine.SimulateFailover(request);
        return Results.Ok(result);
    }
    catch (InvalidOperationException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapPost("/api/v1/bgp/export-frr", (RouterConfigExportRequest request, RouterConfigExporter exporter) =>
{
    RouterConfigExportResult result = exporter.Export(request);
    return Results.Ok(result);
});

app.MapPost("/api/v1/anycast/attract", (AnycastAttractionRequest request, BgpConvergenceEngine engine) =>
{
    try
    {
        AnycastAttractionResult result = engine.SelectNearestAnycastPop(request);
        return Results.Ok(result);
    }
    catch (InvalidOperationException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapPost("/api/v1/bgp/convergence", (BgpConvergenceRequest request, BgpConvergenceEngine engine) =>
{
    BgpConvergenceResult result = engine.ComputeConvergence(request);
    return Results.Ok(result);
});

app.Run();

public partial class Program;
