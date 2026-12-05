namespace Vanshavali.Domain.FamilySpaces;

public sealed class FamilySpace
{
    private FamilySpace() { }

    public FamilySpace(string name, string createdByUserId)
    {
        Id = Guid.NewGuid();
        Rename(name);
        CreatedByUserId = createdByUserId;
        CreatedAtUtc = DateTime.UtcNow;
    }

    public Guid Id { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string CreatedByUserId { get; private set; } = string.Empty;
    public DateTime CreatedAtUtc { get; private set; }
    public DateTime? UpdatedAtUtc { get; private set; }

    public void Rename(string name)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("Family space name is required.", nameof(name));

        Name = name.Trim();
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
