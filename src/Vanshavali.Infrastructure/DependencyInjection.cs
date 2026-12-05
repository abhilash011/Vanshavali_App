using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("VanshavaliDatabase")
            ?? throw new InvalidOperationException("Connection string 'VanshavaliDatabase' is missing.");

        services.AddDbContext<VanshavaliDbContext>(options =>
            options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure()));

        return services;
    }
}
