using IdentityGuard.API.Models;

namespace IdentityGuard.API.Services;

// Service til oprettelse af biometriske referenceprofiler
public class EnrollmentService
{
    // Opretter en referenceprofil ud fra brugerens skriveforsøg
    public BiometricProfile CreateProfile(int userId, List<KeystrokeSample> samples)
    {
        // Kræver mindst to skriveforsøg for at beregne standardafvigelse
        if (samples.Count < 2)
        {
            throw new ArgumentException("Der kræves mindst to skriveforsøg.");
        }

        // Kontrollerer, at alle forsøg indeholder gyldige tidsmålinger
        foreach (var sample in samples)
        {
            if (sample.DwellTimes == null ||
                sample.FlightTimes == null ||
                sample.DwellTimes.Count < 2 ||
                sample.FlightTimes.Count == 0 ||
                sample.DwellTimes.Any(value => !double.IsFinite(value) || value <= 0) ||
                sample.FlightTimes.Any(value => !double.IsFinite(value)))
            {
                throw new ArgumentException("Skriveforsøget indeholder ugyldige målinger.");
            }
        }

        // Henter gennemsnitlig Dwell Time fra hvert skriveforsøg
        List<double> dwellAverages = samples.Select(sample => sample.AverageDwellTime).ToList();

        // Henter gennemsnitlig Flight Time fra hvert skriveforsøg
        List<double> flightAverages = samples.Select(sample => sample.AverageFlightTime).ToList();

        // Opretter brugerens biometriske referenceprofil
        BiometricProfile profile = new BiometricProfile
        {
            UserId = userId,

            // Beregner brugerens samlede gennemsnit
            AverageDwellTime = dwellAverages.Average(),
            AverageFlightTime = flightAverages.Average(),

            // Beregner variationen mellem brugerens skriveforsøg
            DwellTimeStandardDeviation = CalculateStandardDeviation(dwellAverages),

            FlightTimeStandardDeviation = CalculateStandardDeviation(flightAverages),

            // Gemmer antallet af anvendte skriveforsøg
            SampleCount = samples.Count,

            // Registrerer tidspunktet for oprettelsen
            CreatedAt = DateTime.UtcNow
        };

        // Returnerer den færdige referenceprofil
        return profile;
    }


    // Beregner stikprøvens standardafvigelse
    private double CalculateStandardDeviation(List<double> values)
    {
        // Beregner gennemsnittet
        double average = values.Average();

        // Beregner summen af de kvadrerede afvigelser
        double squaredDifferences = values.Sum(value => Math.Pow(value - average, 2));

        // Beregner stikprøvens varians
        double variance = squaredDifferences / (values.Count - 1);

        // Returnerer standardafvigelsen
        return Math.Sqrt(variance);
    }
}