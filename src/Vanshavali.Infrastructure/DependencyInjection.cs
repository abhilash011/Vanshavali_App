using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Vanshavali.Infrastructure.Email;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("VanshavaliDatabase");
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException("Connection string 'VanshavaliDatabase' is missing.");

        services.AddSingleton(new StoredProcedureDatabase(connectionString));
        services.AddSingleton(new DatabaseBootstrapper(connectionString));
        services.AddScoped<FamilyProcedureStore>();
        services.AddScoped<MemberProfileExtrasStore>();
        services.AddScoped<MemberAttachmentsStore>();
        services.AddScoped<MatchMakerStore>();
        services.AddScoped<NotificationsStore>();
        services.AddScoped<UserProfileStore>();
        services.AddScoped<GmailSettingsStore>();
        services.AddScoped<GmailEmailSender>();

        // Kept for the existing FamilySpaces endpoint. No migrations run at startup.
        services.AddDbContext<VanshavaliDbContext>(options =>
            options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure()));

        return services;
    }
}
