using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Vanshavali.Api.SiteStats;

namespace Vanshavali.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/v1/site-stats")]
[ResponseCache(Location = ResponseCacheLocation.None, NoStore = true)]
public sealed class SiteStatsController(SiteStatsStore store, ILogger<SiteStatsController> logger) : ControllerBase
{
    [HttpGet]
    public Task<ActionResult<SiteStatsResponse>> Read(CancellationToken cancellationToken) =>
        ReadStatsAsync(() => store.ReadAsync(cancellationToken));

    [HttpPost]
    [EnableRateLimiting("site-visits")]
    [RequestSizeLimit(1024)]
    public async Task<ActionResult<SiteStatsResponse>> RecordVisit(VisitRequest request, CancellationToken cancellationToken)
    {
        if (request.VisitorId.Version != 4)
            return Problem(statusCode: 400, title: "A randomly generated visitor ID is required.");

        return await ReadStatsAsync(() => store.RecordVisitAsync(request.VisitorId, cancellationToken));
    }

    private async Task<ActionResult<SiteStatsResponse>> ReadStatsAsync(Func<Task<SiteStatsResponse>> operation)
    {
        try
        {
            return Ok(await operation());
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            logger.LogError(error, "Site statistics could not be read or updated.");
            return Problem(statusCode: 503, title: "Site statistics are temporarily unavailable.");
        }
    }

    public sealed record VisitRequest(Guid VisitorId);
}
