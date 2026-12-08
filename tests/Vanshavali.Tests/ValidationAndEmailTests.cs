using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Vanshavali.Api.Auth;
using Vanshavali.Api.Controllers;
using Vanshavali.Infrastructure.Email;
using Xunit;

namespace Vanshavali.Tests;

public sealed class ValidationAndEmailTests
{
    private static IList<ValidationResult> ValidateModel(object instance)
    {
        var results = new List<ValidationResult>();
        var context = new ValidationContext(instance);
        Validator.TryValidateObject(instance, context, results, validateAllProperties: true);
        return results;
    }

    [Fact]
    public void MemberInput_RejectsInvalidDatesAndPartnershipTypes()
    {
        var invalid = new FamilyTreesController.MemberInput
        {
            Name = "Asha Rao",
            Gender = "female",
            Status = "Living",
            Dob = "12-05-1990",
            Dod = "not-a-date",
            Partnerships =
            [
                new FamilyTreesController.PartnerDetailsInput
                {
                    PartnerId = JsonSerializer.SerializeToElement("2"),
                    RelationshipType = "Divorced",
                    StartDate = "1995-99-99",
                    EndDate = "bad-date",
                    IsCurrent = false
                }
            ]
        };

        var results = ValidateModel(invalid);
        Assert.Contains(results, r => r.MemberNames.Contains(nameof(FamilyTreesController.MemberInput.Dob)));
        Assert.Contains(results, r => r.MemberNames.Contains(nameof(FamilyTreesController.MemberInput.Dod)));
        Assert.Contains(results, r => r.MemberNames.Contains(nameof(FamilyTreesController.MemberInput.Partnerships)));
    }

    [Fact]
    public void PartnerDetailsInput_RejectsUnsupportedRelationshipType()
    {
        var invalid = new FamilyTreesController.PartnerDetailsInput
        {
            RelationshipType = "Complicated"
        };

        var results = ValidateModel(invalid);
        Assert.NotEmpty(results);
    }

    [Fact]
    public void MemberLocationAndPlaceInputs_EnforceLatitudeAndLongitudeBounds()
    {
        var badLoc = new FamilyTreesController.MemberLocationInput
        {
            CurrentLat = 95.5m,
            CurrentLng = -181.2m
        };
        var locErrors = ValidateModel(badLoc);
        Assert.Equal(2, locErrors.Count);

        var goodPlace = new FamilyTreesController.MemberPlaceItemInput
        {
            PlaceLabel = "Home Town",
            Latitude = 18.520430m,
            Longitude = 73.856744m,
            Notes = "Pune"
        };
        Assert.Empty(ValidateModel(goodPlace));
    }

    [Fact]
    public void AuthAndProfileRequestModels_DeclareExpectedValidationAttributes()
    {
        var regParams = typeof(AuthController.RegisterRequest)
            .GetConstructors()[0]
            .GetParameters()
            .ToDictionary(p => p.Name!, StringComparer.OrdinalIgnoreCase);

        Assert.Contains(regParams["Username"].GetCustomAttributes(true), a => a is StringLengthAttribute);
        Assert.Contains(regParams["Username"].GetCustomAttributes(true), a => a is RegularExpressionAttribute);
        Assert.Contains(regParams["Email"].GetCustomAttributes(true), a => a is EmailAddressAttribute);
        Assert.Contains(regParams["Password"].GetCustomAttributes(true), a => a is StringLengthAttribute s && s.MinimumLength == 12);

        var roleParams = typeof(AuthController.UpdateRoleRequest)
            .GetConstructors()[0]
            .GetParameters()
            .ToDictionary(p => p.Name!, StringComparer.OrdinalIgnoreCase);
        Assert.Contains(roleParams["Role"].GetCustomAttributes(true), a => a is RegularExpressionAttribute re && re.Pattern == "Admin|Editor|Viewer");
        Assert.Contains(roleParams["LinkedMemberId"].GetCustomAttributes(true), a => a is RangeAttribute);

        var adminParams = typeof(AdminMembersController.CreateMemberRequest)
            .GetConstructors()[0]
            .GetParameters()
            .ToDictionary(p => p.Name!, StringComparer.OrdinalIgnoreCase);
        Assert.Contains(adminParams["Role"].GetCustomAttributes(true), a => a is RegularExpressionAttribute re && re.Pattern == "Viewer|Admin");

        var claimParams = typeof(ProfileController.ClaimInviteRequest)
            .GetConstructors()[0]
            .GetParameters()
            .ToDictionary(p => p.Name!, StringComparer.OrdinalIgnoreCase);
        Assert.Contains(claimParams["ReferNo"].GetCustomAttributes(true), a => a is StringLengthAttribute s && s.MinimumLength == 4);

        var pwdParams = typeof(ProfileController.ChangePasswordRequest)
            .GetConstructors()[0]
            .GetParameters()
            .ToDictionary(p => p.Name!, StringComparer.OrdinalIgnoreCase);
        Assert.Contains(pwdParams["NewPassword"].GetCustomAttributes(true), a => a is StringLengthAttribute s && s.MinimumLength == 12);
    }

    [Theory]
    [InlineData("https://vanshavali.runasp.net", "https://vanshavali.runasp.net/landing-art/logo-still.png")]
    [InlineData("http://vanshavali.runasp.net", "https://vanshavali.runasp.net/landing-art/logo-still.png")]
    [InlineData("https://vanshavali-web-three.vercel.app", "https://vanshavali.runasp.net/landing-art/logo-still.png")]
    [InlineData("http://localhost:5173", "https://vanshavali.runasp.net/landing-art/logo-still.png")]
    [InlineData(null, "https://vanshavali.runasp.net/landing-art/logo-still.png")]
    public void EmailTemplates_ResolveLogoSrcAlwaysUsesPublicHttpsPng(string? origin, string expected)
    {
        var actual = VanshavaliEmailTemplates.ResolveLogoSrc(origin);
        Assert.Equal(expected, actual);
    }

    [Fact]
    public void EmailTemplates_ComposeReferralInvite_EncodesInputsAndIncludesLogoAndReferNo()
    {
        var composed = VanshavaliEmailTemplates.ComposeReferralInvite(
            "Rohan <Admin>",
            "Mahamuni & Sons",
            "vsh-4035-yb6a",
            "https://vanshavali.runasp.net/register?referno=VSH-4035-YB6A");

        Assert.Contains("VSH-4035-YB6A", composed.Subject);
        Assert.Contains("https://vanshavali.runasp.net/landing-art/logo-still.png", composed.HtmlBody);
        Assert.Contains("Rohan &lt;Admin&gt;", composed.HtmlBody);
        Assert.Contains("Mahamuni &amp; Sons", composed.HtmlBody);
        Assert.Contains("VSH-4035-YB6A", composed.PlainTextBody);
    }

    [Fact]
    public void SessionAuthentication_TokenAndHashHaveExpectedLengthAndHexFormat()
    {
        var token = SessionAuthentication.CreateToken();
        var hash1 = SessionAuthentication.HashToken(token);
        var hash2 = SessionAuthentication.HashToken(token);

        Assert.Equal(64, token.Length);
        Assert.Equal(64, hash1.Length);
        Assert.Equal(hash1, hash2);
        Assert.True(token.All(Uri.IsHexDigit));
        Assert.True(hash1.All(Uri.IsHexDigit));
    }
}
