namespace IdentityGuard.API.Models;

// Indeholder oplysninger fra loginformularen
public class LoginRequest
{
    public string Username { get; set; } = string.Empty;

    public string Password { get; set; } = string.Empty;
}