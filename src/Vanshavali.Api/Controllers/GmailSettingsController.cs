using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin")]
[Route("api/v1/admin/email-settings/gmail")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class GmailSettingsController(GmailSettingsStore store) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<GmailSettingsStatus>> Read(CancellationToken cancellationToken)
    {
        try
        {
            return Ok(await store.ReadAsync(cancellationToken));
        }
        catch (GmailSettingsUnavailableException)
        {
            return EncryptionUnavailable();
        }
    }

    [HttpPut]
    [RequestSizeLimit(4096)]
    public async Task<ActionResult<GmailSettingsStatus>> Save(
        SaveGmailSettingsRequest request, CancellationToken cancellationToken)
    {
        var appPassword = request.AppPassword.Replace(" ", string.Empty, StringComparison.Ordinal);
        if (appPassword.Length != 16 || !appPassword.All(char.IsAsciiLetterOrDigit))
        {
            ModelState.AddModelError(nameof(request.AppPassword), "Enter the 16-character Google App Password.");
            return ValidationProblem(ModelState);
        }

        try
        {
            return Ok(await store.SaveAsync(request.SenderEmail.Trim(), request.SenderName.Trim(),
                appPassword, cancellationToken));
        }
        catch (GmailSettingsUnavailableException)
        {
            return EncryptionUnavailable();
        }
    }

    [HttpDelete]
    public async Task<IActionResult> Delete(CancellationToken cancellationToken)
    {
        await store.DeleteAsync(cancellationToken);
        return NoContent();
    }

    private ObjectResult EncryptionUnavailable() =>
        Problem(statusCode: StatusCodes.Status503ServiceUnavailable,
            title: "Encrypted Gmail settings are unavailable.",
            detail: "Check the API's encryption key and stored settings.");

    public sealed class SaveGmailSettingsRequest
    {
        [Required, EmailAddress, StringLength(254)]
        public required string SenderEmail { get; init; }

        [Required, StringLength(100)]
        public required string SenderName { get; init; }

        [Required, StringLength(32), DataType(DataType.Password)]
        public required string AppPassword { get; init; }
    }
}
