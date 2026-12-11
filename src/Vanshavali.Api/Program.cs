using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;
using Vanshavali.Api.Auth;
using Vanshavali.Api.SiteStats;
using Vanshavali.Infrastructure;
using Vanshavali.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddProblemDetails();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddAuthentication(SessionAuthentication.SchemeName)
    .AddScheme<AuthenticationSchemeOptions, SessionAuthentication>(SessionAuthentication.SchemeName, _ => { });
builder.Services.AddAuthorization();
builder.Services.AddScoped<IPasswordHasher<string>, PasswordHasher<string>>();
builder.Services.AddScoped<AccountRegistration>();
builder.Services.AddSingleton<SiteStatsStore>();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddFixedWindowLimiter("site-visits", limiter =>
    {
        limiter.PermitLimit = 120;
        limiter.Window = TimeSpan.FromSeconds(10);
    });
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 20,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new()
    {
        Title = "Vanshavali API",
        Version = "v1",
        Description = "Private family heritage and community platform API."
    });
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        Description = "Enter the accessToken returned by POST /api/v1/auth/login."
    });
    options.OperationFilter<SessionSecurityOperationFilter>();
});

var app = builder.Build();
app.UseExceptionHandler();

var seedFilePath = Path.Combine(AppContext.BaseDirectory, "local-seed.sql");
var autoInitializeSchema = builder.Configuration.GetValue("Database:AutoInitializeSchema", false);
if (autoInitializeSchema)
{
    try
    {
        var bootstrapper = app.Services.GetRequiredService<DatabaseBootstrapper>();
        await bootstrapper.EnsureSchemaAsync();
        await bootstrapper.TryApplyOneTimeSeedFileAsync(seedFilePath);
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Deferred database schema bootstrap failed on startup; will retry via /api/v1/health.");
    }
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/swagger/v1/swagger.json", "Vanshavali API v1");
        options.RoutePrefix = "swagger";
        options.DocumentTitle = "Vanshavali API Docs";
    });
}

if (!builder.Configuration.GetValue("Hosting:DisableHttpsRedirection", false))
{
    app.UseHttpsRedirection();
}

static void SetHtmlNoCacheHeaders(HttpContext context)
{
    context.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
    context.Response.Headers.Pragma = "no-cache";
    context.Response.Headers.Expires = "0";
}

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        var path = ctx.Context.Request.Path.Value ?? string.Empty;
        if (ctx.File.Name.Equals("index.html", StringComparison.OrdinalIgnoreCase) ||
            path.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
        {
            SetHtmlNoCacheHeaders(ctx.Context);
        }
        else if (path.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        }
    }
});

var mobileUpdatesRoot = Path.Combine(app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot"), "mobile-updates");
Directory.CreateDirectory(mobileUpdatesRoot);
var mobileContentTypes = new FileExtensionContentTypeProvider();
mobileContentTypes.Mappings[".hbc"] = "application/octet-stream";
mobileContentTypes.Mappings[".bundle"] = "application/javascript";
mobileContentTypes.Mappings[".apk"] = "application/vnd.android.package-archive";
mobileContentTypes.Mappings[".ipa"] = "application/octet-stream";
mobileContentTypes.Mappings[".plist"] = "application/xml";
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(mobileUpdatesRoot),
    RequestPath = "/mobile-updates",
    ContentTypeProvider = mobileContentTypes,
    ServeUnknownFileTypes = true,
    DefaultContentType = "application/octet-stream"
});

app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/v1/health", async (DatabaseBootstrapper bootstrapper, IConfiguration config, CancellationToken ct) =>
{
    var shouldInit = config.GetValue("Database:AutoInitializeSchema", false);
    var seedPath = Path.Combine(AppContext.BaseDirectory, "local-seed.sql");
    var (connected, tables, procedures, users, gmailConfigured, error) = await bootstrapper.CheckHealthAsync(shouldInit, seedPath, ct);
    return connected
        ? Results.Ok(new { status = "ok", connected = true, tables, procedures, users, gmailConfigured })
        : Results.Problem(statusCode: 503, title: "Database check failed.", detail: error);
}).AllowAnonymous();

app.MapControllers();

if (File.Exists(Path.Combine(app.Environment.WebRootPath ?? string.Empty, "index.html")))
{
    app.MapFallbackToFile("index.html", new StaticFileOptions
    {
        OnPrepareResponse = ctx => SetHtmlNoCacheHeaders(ctx.Context)
    });
}

app.Run();

internal sealed class SessionSecurityOperationFilter : IOperationFilter
{
    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        var endpointMetadata = context.ApiDescription.ActionDescriptor.EndpointMetadata;
        if (endpointMetadata.OfType<IAllowAnonymous>().Any() || !endpointMetadata.OfType<IAuthorizeData>().Any())
            return;

        operation.Security.Add(new OpenApiSecurityRequirement
        {
            [new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            }] = Array.Empty<string>()
        });
    }
}

public partial class Program;
