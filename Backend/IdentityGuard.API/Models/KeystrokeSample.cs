namespace IdentityGuard.API.Models;

public class KeystrokeSample   // Repræsenterer ét biometrisk skriveforsøg
{
    public int Id { get; set; }  // Unik identifikation af skriveforsøget
    public List<double> DwellTimes { get; set; } = new();     // Indeholder de individuelle Dwell Time-målinger
    public List<double> FlightTimes { get; set; } = new();    // Indeholder de individuelle Flight Time-målinger
    public int KeystrokeCount => DwellTimes.Count;            // Beregner antallet af registrerede tastetryk
    public double AverageDwellTime => DwellTimes.Count > 0 ? DwellTimes.Average(): 0;      // Beregner gennemsnitlig Dwell Time
    public double AverageFlightTime => FlightTimes.Count > 0 ? FlightTimes.Average() : 0;  // Beregner gennemsnitlig Flight Time
    
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;    // Registrerer tidspunktet for oprettelsen af skriveforsøget
}