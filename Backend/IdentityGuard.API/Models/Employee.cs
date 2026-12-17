namespace IdentityGuard.API.Models;

// Repræsenterer en medarbejder i systemet
public class Employee
{
    public int Id { get; set; }

    public string Name { get; set; } = string.Empty;

    public string Username { get; set; } = string.Empty;

    // Indeholder medarbejderens hashede adgangskode
    public string PasswordHash { get; set; } = string.Empty;
}