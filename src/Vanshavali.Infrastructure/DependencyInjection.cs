using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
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
        services.AddScoped<FamilyProcedureStore>();

        // Kept for the existing FamilySpaces endpoint. No migrations run at startup.
        services.AddDbContext<VanshavaliDbContext>(options =>
            options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure()));

        return services;
    }
}
