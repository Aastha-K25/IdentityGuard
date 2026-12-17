using IdentityGuard.API.Models;

namespace IdentityGuard.API.Services;

// Ansvarlig for sammenligning af skrivemønstre
public class VerificationService
{
    // Foreløbig tærskelværdi til udvikling og test
    private const double DefaultThreshold = 2.5;

    // Forhindrer division med nul eller meget små værdier
    private const double MinimumStandardDeviation = 1.0;

    // Verificerer et skriveforsøg mod en referenceprofil
    public VerificationResult Verify(BiometricProfile profile, KeystrokeSample sample, double threshold = DefaultThreshold)
    {
        // Kontrollerer, at skriveforsøget indeholder målinger
        if (sample.DwellTimes == null || sample.FlightTimes == null ||
            sample.DwellTimes.Count == 0 || sample.FlightTimes.Count == 0)
        {
            throw new ArgumentException("Skriveforsøget indeholder ikke tilstrækkelige målinger.");
        }

        // Kontrollerer, at tidsmålingerne er gyldige
        if (sample.DwellTimes.Any(value => !double.IsFinite(value) || value < 0) || sample.FlightTimes.Any(value => !double.IsFinite(value)))
        {
            throw new ArgumentException("Skriveforsøget indeholder ugyldige målinger.");
        }

        // Kontrollerer tærskelværdien
        if (!double.IsFinite(threshold) || threshold <= 0)
        {
            throw new ArgumentException("Tærskelværdien skal være større end nul.");
        }

        // Beregner gennemsnittet af det nye skriveforsøg
        double averageDwellTime = sample.DwellTimes.Average();

        double averageFlightTime = sample.FlightTimes.Average();

        // Beregner den normaliserede afvigelse for Dwell Time
        double dwellDistance = CalculateDistance(averageDwellTime,profile.AverageDwellTime, profile.DwellTimeStandardDeviation);

        // Beregner den normaliserede afvigelse for Flight Time
        double flightDistance = CalculateDistance(averageFlightTime, profile.AverageFlightTime, profile.FlightTimeStandardDeviation);
        // Beregner den samlede Distance Score ved hjælp af normaliseret Manhattan Distance
        double distanceScore = dwellDistance + flightDistance;
        // Vurderer, om afvigelsen er inden for tærskelværdien
        bool isAccepted = distanceScore <= threshold;

        // Returnerer resultatet af verificeringen
        return new VerificationResult
        {
            UserId = profile.UserId,
            AverageDwellTime = averageDwellTime,
            AverageFlightTime = averageFlightTime,
            DwellTimeDistance = dwellDistance,
            FlightTimeDistance = flightDistance,
            DistanceScore = distanceScore,
            Threshold = threshold,
            IsAccepted = isAccepted,
            Message = isAccepted
                ? "Skrivemønsteret matcher referenceprofilen."
                : "Skrivemønsteret afviger fra referenceprofilen.",

            CreatedAt = DateTime.UtcNow
        };
    }

    // Beregner afvigelsen i forhold til brugerens normale variation i skrivemønsteret
    private double CalculateDistance(double currentValue, double referenceValue, double standardDeviation)
    {
        // Sikrer, at vi ikke dividerer med nul
        double safeStandardDeviation = Math.Max(standardDeviation, MinimumStandardDeviation);

        // Beregner den absolutte normaliserede afstand
        return Math.Abs(currentValue - referenceValue) / safeStandardDeviation;
    }
}