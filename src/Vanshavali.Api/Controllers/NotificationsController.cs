using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/notifications")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class NotificationsController(NotificationsStore store) : ControllerBase
{
    private int UserId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!, CultureInfo.InvariantCulture);

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken cancellationToken) =>
        Ok(await store.ListForUserAsync(UserId, cancellationToken));

    [HttpPost("{notificationId:int:min(1)}/read")]
    public async Task<IActionResult> MarkRead(int notificationId, CancellationToken cancellationToken) =>
        await store.MarkReadAsync(UserId, notificationId, cancellationToken) ? NoContent() : NotFound();

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead(CancellationToken cancellationToken)
    {
        await store.MarkAllReadAsync(UserId, cancellationToken);
        return NoContent();
    }
}
