using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Vanshavali.Domain.FamilySpaces;

namespace Vanshavali.Infrastructure.Persistence.Configurations;

internal sealed class FamilySpaceConfiguration : IEntityTypeConfiguration<FamilySpace>
{
    public void Configure(EntityTypeBuilder<FamilySpace> builder)
    {
        builder.ToTable("FamilySpaces");
        builder.HasKey(familySpace => familySpace.Id);
        builder.Property(familySpace => familySpace.Name).HasMaxLength(160).IsRequired();
        builder.Property(familySpace => familySpace.CreatedByUserId).HasMaxLength(128).IsRequired();
        builder.HasIndex(familySpace => new { familySpace.CreatedByUserId, familySpace.Name });
    }
}
