namespace IdentityGuard.API.Models;

// Modtager adgangskoden ved genautentifikation
public class ReauthenticationRequest
{
    public string Password { get; set; } = string.Empty;
}