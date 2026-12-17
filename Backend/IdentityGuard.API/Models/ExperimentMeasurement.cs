namespace IdentityGuard.API.Models;

public class ExperimentMeasurement
{
    // Målingens unikke ID
    public int Id { get; set; }

    // Tidspunkt for analysen
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // Angiver hvem der faktisk skrev under målingen
    public bool IsLegitimateUser { get; set; }

    // Individuelle biometriske tidsmålinger
    public List<double> DwellTimes { get; set; } = new();

    public List<double> FlightTimes { get; set; } = new();

    // Gennemsnitlige biometriske målinger
    public double AverageDwellTime { get; set; }

    public double AverageFlightTime { get; set; }

    // Afvigelse fra referenceprofilen
    public double DistanceScore { get; set; }

    // Anvendt tærskelværdi
    public double Threshold { get; set; }

    // Resultat af den biometriske verificering
    public bool IsAccepted { get; set; }

    // Sessionens tilstand før og efter analysen
    public SecurityState PreviousState { get; set; }

    public SecurityState CurrentState { get; set; }

    // Antal afvigelser i træk
    public int ConsecutiveDeviations { get; set; }
}