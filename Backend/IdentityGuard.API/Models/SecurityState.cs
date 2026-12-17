namespace IdentityGuard.API.Models;

// Definerer sessionens mulige sikkerhedstilstande
public enum SecurityState
{
    Trusted,
    Suspicious,
    Restricted
}