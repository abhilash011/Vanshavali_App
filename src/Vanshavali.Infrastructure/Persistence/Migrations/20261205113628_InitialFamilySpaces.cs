using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vanshavali.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InitialFamilySpaces : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FamilySpaces",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    CreatedByUserId = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FamilySpaces", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FamilySpaces_CreatedByUserId_Name",
                table: "FamilySpaces",
                columns: new[] { "CreatedByUserId", "Name" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FamilySpaces");
        }
    }
}
