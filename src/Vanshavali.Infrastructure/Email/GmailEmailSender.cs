using System.Net;
using System.Net.Mail;
using System.Net.Mime;
using System.Text;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Infrastructure.Email;

public sealed class GmailEmailSender(GmailSettingsStore settingsStore)
{
    public sealed record EmailDispatchResult(bool Sent, string Message);

    public async Task<EmailDispatchResult> SendReferralInviteAsync(
        string toEmail,
        string memberName,
        string treeName,
        string referNo,
        string registerUrl,
        CancellationToken cancellationToken)
    {
        var composed = VanshavaliEmailTemplates.ComposeReferralInvite(memberName, treeName, referNo, registerUrl);
        return await SendComposedAsync(toEmail, composed, cancellationToken);
    }

    public async Task<EmailDispatchResult> SendAccountValidatedAsync(
        string toEmail,
        string fullName,
        string username,
        string? referNo,
        string loginUrl,
        CancellationToken cancellationToken)
    {
        var composed = VanshavaliEmailTemplates.ComposeAccountValidated(fullName, username, referNo, loginUrl);
        return await SendComposedAsync(toEmail, composed, cancellationToken);
    }

    private async Task<EmailDispatchResult> SendComposedAsync(
        string toEmail,
        VanshavaliEmailTemplates.ComposedEmail composed,
        CancellationToken cancellationToken)
    {
        var credentials = await settingsStore.TryReadCredentialsAsync(cancellationToken);
        if (credentials is null)
        {
            return new(false,
                "Gmail sender is not configured yet. Configure it in Dashboard → Gmail sender, or share the ReferNo/link manually.");
        }

        try
        {
            using var message = new MailMessage
            {
                From = new MailAddress(credentials.Value.SenderEmail, credentials.Value.SenderName),
                Subject = composed.Subject,
                Body = composed.PlainTextBody,
                IsBodyHtml = false
            };
            message.To.Add(toEmail);

            var plainView = AlternateView.CreateAlternateViewFromString(
                composed.PlainTextBody, Encoding.UTF8, MediaTypeNames.Text.Plain);
            var htmlView = AlternateView.CreateAlternateViewFromString(
                composed.HtmlBody, Encoding.UTF8, MediaTypeNames.Text.Html);

            Stream? logoStream = null;
            LinkedResource? logoResource = null;
            try
            {
                logoStream = VanshavaliEmailTemplates.OpenLogoStream();
                if (logoStream is not null)
                {
                    logoResource = new LinkedResource(logoStream, MediaTypeNames.Image.Png)
                    {
                        ContentId = VanshavaliEmailTemplates.LogoContentId,
                        TransferEncoding = TransferEncoding.Base64
                    };
                    htmlView.LinkedResources.Add(logoResource);
                }

                message.AlternateViews.Add(plainView);
                message.AlternateViews.Add(htmlView);

                using var client = new SmtpClient("smtp.gmail.com", 587)
                {
                    EnableSsl = true,
                    UseDefaultCredentials = false,
                    Credentials = new NetworkCredential(credentials.Value.SenderEmail, credentials.Value.AppPassword),
                    Timeout = 15000
                };

                await client.SendMailAsync(message, cancellationToken);
                return new(true, $"Email sent to {toEmail}.");
            }
            finally
            {
                logoResource?.Dispose();
                logoStream?.Dispose();
            }
        }
        catch (Exception ex) when (ex is SmtpException or InvalidOperationException or FormatException)
        {
            return new(false, $"Could not send email via Gmail SMTP ({ex.Message}).");
        }
    }
}
