namespace IdentityGuard.API.Models;

public class VerificationResult // Indeholder resultatet af en biometrisk verificering
{
    public int UserId { get; set; }     // ID på brugeren, som verificeres
    public double AverageDwellTime { get; set; }      // Gennemsnitlig Dwell Time for det nye skriveforsøg
    public double AverageFlightTime { get; set; }     // Gennemsnitlig Flight Time for det nye skriveforsøg
    public double DwellTimeDistance { get; set; }    // Normaliseret afvigelse for Dwell Time
    public double FlightTimeDistance { get; set; }       // Normaliseret afvigelse for Flight Time
    public double DistanceScore { get; set; }        // Den samlede afstand fra referenceprofilen
    public double Threshold { get; set; }        // Tærskelværdien, som anvendes ved verificering
    public bool IsAccepted { get; set; }    // Angiver, om skrivemønsteret accepteres
    public string Message { get; set; } = string.Empty; // Besked med resultatet af verificeringen
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;      // Tidspunktet for verificeringen
}