using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vanshavali.Application.FamilySpaces;
using Vanshavali.Domain.FamilySpaces;
using Vanshavali.Infrastructure.Persistence;

namespace Vanshavali.Api.Controllers;

[ApiController]
[Route("api/v1/family-spaces")]
public sealed class FamilySpacesController(VanshavaliDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyCollection<FamilySpaceResponse>>> GetAll(CancellationToken cancellationToken)
    {
        var familySpaces = await dbContext.FamilySpaces.AsNoTracking()
            .OrderBy(familySpace => familySpace.Name)
            .Select(familySpace => new FamilySpaceResponse(familySpace.Id, familySpace.Name, familySpace.CreatedAtUtc))
            .ToListAsync(cancellationToken);
        return Ok(familySpaces);
    }

    [HttpPost]
    public async Task<ActionResult<FamilySpaceResponse>> Create(CreateFamilySpaceRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.CreatedByUserId))
        {
            ModelState.AddModelError(nameof(request.Name), "Name and creator are required.");
            return ValidationProblem(ModelState);
        }

        var familySpace = new FamilySpace(request.Name, request.CreatedByUserId);
        dbContext.FamilySpaces.Add(familySpace);
        await dbContext.SaveChangesAsync(cancellationToken);
        var response = new FamilySpaceResponse(familySpace.Id, familySpace.Name, familySpace.CreatedAtUtc);
        return CreatedAtAction(nameof(GetAll), new { id = familySpace.Id }, response);
    }
}
