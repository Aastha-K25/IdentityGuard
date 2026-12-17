namespace IdentityGuard.API.Models;

public class Experiment
{
    // Forsøgets unikke ID
    public int Id { get; set; }

    // Testpersonens anonyme ID
    public string ParticipantId { get; set; } = "";

    // Brugerens ID
    public int UserId { get; set; }

    // Sessionen, som forsøget tilhører
    public string SessionId { get; set; } = "";

    // Angiver om testpersonen er den legitime bruger
    public bool IsLegitimateUser { get; set; }

    // Tidspunkt for forsøgets start
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;

    // Tidspunkt for fysisk overtagelse
    public DateTime? TakeoverAt { get; set; }

    // Tidspunkt for første mistanke
    public DateTime? DetectedAt { get; set; }

    // Tidspunkt for adgangsbegrænsning
    public DateTime? RestrictedAt { get; set; }

    // Tidspunkt for forsøgets afslutning
    public DateTime? EndedAt { get; set; }

    // Angiver om forsøget stadig er aktivt
    public bool IsActive { get; set; } = true;

    // Forsøgets biometriske analyser
    public List<ExperimentMeasurement> Measurements { get; set; } = new();
}