using System.Net;
using System.Text;

namespace Vanshavali.Infrastructure.Email;

internal static class VanshavaliEmailTemplates
{
    public const string LogoContentId = "vanshavali-logo";
    public const string DefaultPublicLogoOrigin = "https://vanshavali.runasp.net";
    public const string PublicLogoPath = "/landing-art/logo-still.png";

    public sealed record EmailBullet(string BoldLead, string Description, string LinkLabel, string LinkUrl);

    public sealed record ComposedEmail(string Subject, string PlainTextBody, string HtmlBody);

    public static Stream? OpenLogoStream()
    {
        var assembly = typeof(VanshavaliEmailTemplates).Assembly;
        const string resourceName = "Vanshavali.Infrastructure.Email.vanshavali-logo.png";
        return assembly.GetManifestResourceStream(resourceName);
    }

    public static ComposedEmail ComposeReferralInvite(
        string memberName,
        string treeName,
        string referNo,
        string registerUrl)
    {
        var baseUrl = ExtractOrigin(registerUrl);
        var loginUrl = $"{baseUrl}/login";
        var logoSrc = ResolveLogoSrc(baseUrl);
        var safeName = string.IsNullOrWhiteSpace(memberName) ? "there" : memberName.Trim();
        var safeTree = string.IsNullOrWhiteSpace(treeName) ? "your family tree" : treeName.Trim();
        var cleanRefer = referNo.Trim().ToUpperInvariant();

        var subject = $"You're invited to join {safeTree} on Vanshavali (ReferNo: {cleanRefer})";
        var intro =
            $"A family member has added your profile to {safeTree} on Vanshavali. We're building a space where families can see how they're connected, remember loved ones, and share the stories they want future generations to know.";
        var leadIn = "Here are two places to get started:";

        var bullets = new[]
        {
            new EmailBullet(
                $"Load your profile with Reference No {cleanRefer}.",
                "Review or update your family details and choose your own username and password so your account is validated right away.",
                "Create Your Account",
                registerUrl),
            new EmailBullet(
                "See how your family fits together.",
                "Sign in anytime after activating your account to explore grandparents, cousins, family stories, and golden memorial cards.",
                "Go to Sign In",
                loginUrl),
        };

        var closingParagraph =
            "Please keep your login details private — your invitation validates automatically as soon as you save your profile and password.";

        return Compose(
            subject,
            $"Hi {safeName},",
            intro,
            leadIn,
            bullets,
            closingParagraph,
            "Accept Invite & Set Password",
            registerUrl,
            logoSrc);
    }

    public static ComposedEmail ComposeAccountValidated(
        string fullName,
        string username,
        string? referNo,
        string loginUrl)
    {
        var baseUrl = ExtractOrigin(loginUrl);
        var familyTreeUrl = $"{baseUrl}/family-tree";
        var dashboardUrl = $"{baseUrl}/dashboard";
        var logoSrc = ResolveLogoSrc(baseUrl);
        var safeName = string.IsNullOrWhiteSpace(fullName) ? "there" : fullName.Trim();
        var cleanRefer = string.IsNullOrWhiteSpace(referNo) ? null : referNo.Trim().ToUpperInvariant();

        var subject = cleanRefer is null
            ? "Welcome to Vanshavali — your account is ready"
            : $"Your Vanshavali account is validated (ReferNo: {cleanRefer})";

        var intro =
            "Thanks for joining Vanshavali. We're building a space where families can see how they're connected, remember loved ones, and share the stories they want future generations to know.";
        var leadIn = cleanRefer is null
            ? "Here are two places to start:"
            : $"Your referral ({cleanRefer}) is now validated. Here are two places to start:";

        var signInHint = cleanRefer is null
            ? $"Sign in anytime with username \"{username}\" or your email address. For your security, your password is never sent by email."
            : $"Sign in anytime with username \"{username}\", your email, or Reference No {cleanRefer}. For your security, your password is never sent by email.";

        var bullets = new[]
        {
            new EmailBullet(
                "See how your family fits together.",
                $"{signInHint}",
                "Open the Family Tree",
                familyTreeUrl),
            new EmailBullet(
                "Picture what you'd share with family.",
                "Visit your dashboard to view visible trees, review family profiles, and share memories across generations.",
                "Visit Your Dashboard",
                dashboardUrl),
        };

        var closingParagraph =
            "Think of one story you'd like to save. It could be the story behind an old wedding photo or a recipe your grandmother never wrote down. That's a good place to begin.";

        return Compose(
            subject,
            $"Hi {safeName},",
            intro,
            leadIn,
            bullets,
            closingParagraph,
            "Explore Vanshavali",
            loginUrl,
            logoSrc);
    }

    /// <summary>
    /// Renders every Vanshavali transactional email using a unified visual template:
    /// soft blue-gray backdrop, centered cream logo card + serif "Vanshavali" wordmark,
    /// crisp white body card, bold-lead bullet items, and underlined teal links.
    /// </summary>
    public static ComposedEmail Compose(
        string subject,
        string greeting,
        string introParagraph,
        string? bulletLeadIn,
        IReadOnlyList<EmailBullet> bullets,
        string closingParagraph,
        string closingLinkLabel,
        string closingLinkUrl,
        string? logoSrc = null)
    {
        var resolvedLogoSrc = string.IsNullOrWhiteSpace(logoSrc) ? $"cid:{LogoContentId}" : logoSrc;
        var plain = new StringBuilder();
        plain.AppendLine(greeting);
        plain.AppendLine();
        plain.AppendLine(introParagraph);
        if (!string.IsNullOrWhiteSpace(bulletLeadIn))
        {
            plain.AppendLine(bulletLeadIn);
        }
        plain.AppendLine();
        foreach (var bullet in bullets)
        {
            plain.AppendLine($"* {bullet.BoldLead} {bullet.Description}");
            plain.AppendLine($"  {bullet.LinkLabel}: {bullet.LinkUrl}");
        }
        plain.AppendLine();
        plain.AppendLine(closingParagraph);
        plain.AppendLine($"{closingLinkLabel}: {closingLinkUrl}");
        plain.AppendLine();
        plain.AppendLine("Thanks,");
        plain.AppendLine("The Vanshavali Team");

        var bulletsHtml = new StringBuilder();
        foreach (var bullet in bullets)
        {
            bulletsHtml.Append($"""
                <li style="margin:0 0 12px 0;padding:0;color:#1e3346;font-size:15.5px;line-height:1.62;">
                  <strong style="color:#102537;font-weight:700;">{Encode(bullet.BoldLead)}</strong>
                  {Encode(bullet.Description)}
                  <br />
                  <a href="{Encode(bullet.LinkUrl)}" style="color:#007d99;text-decoration:underline;font-weight:500;">{Encode(bullet.LinkLabel)}</a>
                </li>
                """);
        }

        var leadInHtml = string.IsNullOrWhiteSpace(bulletLeadIn)
            ? string.Empty
            : $"""<p style="margin:0 0 14px 0;color:#1e3346;font-size:15.5px;line-height:1.65;">{Encode(bulletLeadIn)}</p>""";

        var html = $"""
            <!DOCTYPE html>
            <html lang="en">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <title>{Encode(subject)}</title>
            </head>
            <body style="margin:0;padding:0;background-color:#eef3f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#eef3f8;width:100%;">
                <tr>
                  <td align="center" style="padding:26px 14px 38px 14px;">
                    <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;">
                      <!-- Centered Vanshavali Logo Header Card -->
                      <tr>
                        <td align="center" style="padding:0 0 18px 0;">
                          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="background-color:#fdfbf7;border:1px solid #ece5d5;border-radius:4px;">
                            <tr>
                              <td valign="middle" style="padding:10px 18px 10px 20px;">
                                <img src="{Encode(resolvedLogoSrc)}" width="72" height="72" alt="Vanshavali" style="display:block;width:72px;height:72px;border:0;outline:none;" />
                              </td>
                              <td valign="middle" style="padding:14px 0;">
                                <div style="width:1px;height:44px;background-color:#d4c8ae;font-size:0;line-height:0;">&nbsp;</div>
                              </td>
                              <td valign="middle" style="padding:10px 26px 10px 20px;">
                                <span style="font-family:Georgia,'Times New Roman',Times,serif;font-size:32px;font-weight:700;color:#0f1f30;letter-spacing:-0.3px;line-height:1;">Vanshavali</span>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>

                      <!-- Main White Email Card -->
                      <tr>
                        <td style="background-color:#ffffff;border:1px solid #dde6f0;border-radius:3px;padding:30px 32px 28px 32px;color:#1e3346;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                          <p style="margin:0 0 14px 0;color:#1e3346;font-size:15.5px;line-height:1.65;">{Encode(greeting)}</p>
                          <p style="margin:0 0 12px 0;color:#1e3346;font-size:15.5px;line-height:1.65;">{Encode(introParagraph)}</p>
                          {leadInHtml}
                          <ul style="margin:0 0 18px 0;padding:0 0 0 22px;color:#1e3346;">
                            {bulletsHtml}
                          </ul>
                          <p style="margin:0 0 10px 0;color:#1e3346;font-size:15.5px;line-height:1.65;">{Encode(closingParagraph)}</p>
                          <p style="margin:0 0 16px 0;font-size:15.5px;line-height:1.65;">
                            <a href="{Encode(closingLinkUrl)}" style="color:#007d99;text-decoration:underline;font-weight:500;">{Encode(closingLinkLabel)}</a>
                          </p>
                          <p style="margin:0;color:#1e3346;font-size:15.5px;line-height:1.65;">
                            Thanks,<br />
                            The Vanshavali Team
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """;

        return new ComposedEmail(subject, plain.ToString(), html);
    }

    public static string ResolveLogoSrc(string? baseUrl)
    {
        if (Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp) &&
            !uri.IsLoopback &&
            string.Equals(uri.Host, "vanshavali.runasp.net", StringComparison.OrdinalIgnoreCase))
        {
            return $"https://{uri.Authority}{PublicLogoPath}";
        }
        return $"{DefaultPublicLogoOrigin}{PublicLogoPath}";
    }

    private static string Encode(string value) => WebUtility.HtmlEncode(value);

    private static string ExtractOrigin(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri))
            return $"{uri.Scheme}://{uri.Authority}";
        return "http://localhost:5173";
    }
}
