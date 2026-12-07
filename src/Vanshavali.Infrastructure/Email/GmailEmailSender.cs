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

    public async Task<EmailDispatchResult> SendTestEmailAsync(
        string toEmail,
        string appUrl,
        CancellationToken cancellationToken)
    {
        var composed = VanshavaliEmailTemplates.Compose(
            "Vanshavali Gmail SMTP test message",
            "Hi there,",
            "This is a test email from your Vanshavali server confirming that Gmail SMTP delivery is active.",
            "Verified settings:",
            [
                new VanshavaliEmailTemplates.EmailBullet(
                    "Live email delivery works.",
                    "Referral invites and account confirmation emails will now be delivered automatically.",
                    "Open Vanshavali",
                    appUrl)
            ],
            "If you received this email, your Gmail sender configuration is ready.",
            "Go to Dashboard",
            $"{appUrl.TrimEnd('/')}/dashboard#dashboard-email",
            VanshavaliEmailTemplates.ResolveLogoSrc(appUrl));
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
                Subject = composed.Subject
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
                if (composed.HtmlBody.Contains($"cid:{VanshavaliEmailTemplates.LogoContentId}", StringComparison.Ordinal))
                {
                    logoStream = VanshavaliEmailTemplates.OpenLogoStream();
                    if (logoStream is not null)
                    {
                        logoResource = new LinkedResource(logoStream, new ContentType(MediaTypeNames.Image.Png)
                        {
                            Name = "vanshavali-logo.png"
                        })
                        {
                            ContentId = VanshavaliEmailTemplates.LogoContentId,
                            TransferEncoding = TransferEncoding.Base64
                        };
                        htmlView.LinkedResources.Add(logoResource);
                    }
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

                using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                timeoutCts.CancelAfter(TimeSpan.FromSeconds(15));
                await client.SendMailAsync(message, timeoutCts.Token);
                return new(true, $"Email sent to {toEmail}.");
            }
            finally
            {
                logoResource?.Dispose();
                logoStream?.Dispose();
            }
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return new(false, "Timed out connecting to smtp.gmail.com:587 (outbound SMTP may be blocked by the hosting provider).");
        }
        catch (Exception ex) when (ex is SmtpException or InvalidOperationException or FormatException or System.Net.Sockets.SocketException)
        {
            var detail = ex.InnerException is { } inner && !string.Equals(inner.Message, ex.Message, StringComparison.Ordinal)
                ? $"{ex.Message} — {inner.Message}"
                : ex.Message;
            return new(false, $"Could not send email via Gmail SMTP ({detail}).");
        }
    }
}
