namespace IdentityGuard.API.Models;

public class BiometricProfile
{
    // Unikt ID for referenceprofilen
    public int Id { get; set; }

    // Brugeren, som profilen tilhører
    public int UserId { get; set; }

    // Angiver om profilen er Fixed Text eller Free Text
    public string ProfileType { get; set; } = "FixedText";

    // Gennemsnitlige tidsmålinger
    public double AverageDwellTime { get; set; }

    public double AverageFlightTime { get; set; }

    // Variation mellem skriveforsøgene
    public double DwellTimeStandardDeviation { get; set; }

    public double FlightTimeStandardDeviation { get; set; }

    // Antal skriveforsøg
    public int SampleCount { get; set; }

    // Tidspunkt for oprettelsen
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}