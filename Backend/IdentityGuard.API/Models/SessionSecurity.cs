namespace IdentityGuard.API.Models;

// Repræsenterer sikkerhedstilstanden for en aktiv session
public class SessionSecurity
{
    // Unikt ID for sessionen
    public string SessionId { get; set; } = string.Empty;

    // Brugeren, som sessionen tilhører
    public int UserId { get; set; }

    // Sessionens aktuelle sikkerhedstilstand
    public SecurityState State { get; set; } = SecurityState.Trusted;

    // Antal afvigelser i træk
    public int ConsecutiveDeviations { get; set; }

    // Seneste biometriske Distance Score
    public double? LastDistanceScore { get; set; }

    // Tidspunkt for seneste biometriske analyse
    public DateTime? LastAnalysisAt { get; set; }

    // Tidspunkt for seneste ændring af sikkerhedstilstanden
    public DateTime LastStateChange { get; set; } = DateTime.UtcNow;
}