using Microsoft.EntityFrameworkCore;
using Vanshavali.Domain.FamilySpaces;

namespace Vanshavali.Infrastructure.Persistence;

public sealed class VanshavaliDbContext(DbContextOptions<VanshavaliDbContext> options) : DbContext(options)
{
    public DbSet<FamilySpace> FamilySpaces => Set<FamilySpace>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(VanshavaliDbContext).Assembly);
        base.OnModelCreating(modelBuilder);
    }
}
