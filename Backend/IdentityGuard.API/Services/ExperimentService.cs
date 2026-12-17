
using System.Text.RegularExpressions;
using IdentityGuard.API.Models;
using IdentityGuard.API.Repositories;

namespace IdentityGuard.API.Services;

public class ExperimentService
{
    private readonly ExperimentRepository _repository;

    public ExperimentService(ExperimentRepository repository)
    {
        _repository = repository;
    }
    
    // START FORSØG
    public Experiment StartExperiment(string participantId, bool isLegitimateUser, int userId, string sessionId)
    {
        // Validerer testpersonens anonyme ID
        if (string.IsNullOrWhiteSpace(participantId))
        {
            throw new ArgumentException("Testpersonens ID skal udfyldes.");
        }

        participantId = participantId.Trim().ToUpperInvariant();

        if (!Regex.IsMatch(participantId, @"^P[0-9]{2,5}$"))
        {
            throw new ArgumentException("Brug et anonymt testperson-ID, eksempelvis P01.");
        }

        if (userId <= 0 || string.IsNullOrWhiteSpace(sessionId))
        {
            throw new ArgumentException("Ugyldig bruger eller session.");
        }

        var experiment = new Experiment
        {
            ParticipantId = participantId,
            UserId = userId,
            SessionId = sessionId,
            IsLegitimateUser = isLegitimateUser,
            StartedAt = DateTime.UtcNow,
            IsActive = true
        };

        return _repository.Add(experiment);
    }
    
    // REGISTRER SESSIONSOVERTAGELSE
    public Experiment? RegisterTakeover(int experimentId, int userId, string sessionId)
    {
        return _repository.Update(experimentId, experiment =>
        {
            ValidateSession(experiment, userId, sessionId);

            if (!experiment.IsActive)
            {
                throw new InvalidOperationException("Forsøget er ikke aktivt.");
            }

            if (experiment.IsLegitimateUser)
            {
                throw new InvalidOperationException("Dette er et forsøg med den legitime bruger.");
            }

            if (experiment.TakeoverAt.HasValue)
            {
                throw new InvalidOperationException("Overtagelsen er allerede registreret.");
            }

            // Kræver mindst én måling fra den legitime bruger
            if (!experiment.Measurements.Any(measurement => measurement.IsLegitimateUser))
            {
                throw new InvalidOperationException("Der skal registreres mindst én analyse " + "fra den legitime bruger før overtagelsen.");
            }

            // Registrerer overtagelsestidspunktet på serveren
            experiment.TakeoverAt = DateTime.UtcNow;
        });
    }
    
    // KONTROL AF ANALYSENS TIDSPUNKT
    public bool IsAnalysisOutdated(int userId, string sessionId, DateTime analysisStartedAt)
    {
        var experiment = GetActiveExperiment(userId, sessionId);

        if (experiment == null)
        {
            return false;
        }

        // Analysen må ikke være startet før forsøget
        if (analysisStartedAt < experiment.StartedAt)
        {
            return true;
        }

        // Afviser forsinkede analyser fra før overtagelsen
        if (experiment.TakeoverAt.HasValue && analysisStartedAt < experiment.TakeoverAt.Value)
        {
            return true;
        }

        return false;
    }
    
    // REGISTRER BIOMETRISK ANALYSE
    public void RegisterMeasurement(KeystrokeSample sample, VerificationResult result, SecurityState previousState, SessionSecurity session, DateTime analysisStartedAt)
    {
        var activeExperiment = GetActiveExperiment(session.UserId, session.SessionId);

        if (activeExperiment == null)
        {
            return;
        }

        _repository.Update(activeExperiment.Id, experiment =>
        {
            if (!experiment.IsActive)
            {
                return;
            }

            ValidateSession(experiment, session.UserId, session.SessionId);

            // Ignorerer analyser startet før forsøget
            if (analysisStartedAt < experiment.StartedAt)
            {
                return;
            }

            // Ignorerer forsinkede analyser fra før overtagelsen
            if (experiment.TakeoverAt.HasValue && analysisStartedAt < experiment.TakeoverAt.Value)
            {
                return;
            }

            // Klassificerer målingen efter forsøgets fase
            bool isLegitimateUser = experiment.IsLegitimateUser || !experiment.TakeoverAt.HasValue;

            var measurement = new ExperimentMeasurement
            {
                Id = experiment.Measurements.Count + 1,
                CreatedAt = result.CreatedAt,
                IsLegitimateUser = isLegitimateUser,
                DwellTimes = sample.DwellTimes.ToList(),
                FlightTimes = sample.FlightTimes.ToList(),
                AverageDwellTime = result.AverageDwellTime,
                AverageFlightTime = result.AverageFlightTime,
                DistanceScore = result.DistanceScore,
                Threshold = result.Threshold,
                IsAccepted = result.IsAccepted,
                PreviousState = previousState,
                CurrentState = session.State,
                ConsecutiveDeviations = session.ConsecutiveDeviations
            };

            experiment.Measurements.Add(measurement);

            // Registrerer første mistanke efter overtagelsen
            if (!isLegitimateUser && !experiment.DetectedAt.HasValue && !result.IsAccepted)
            {
                experiment.DetectedAt = result.CreatedAt;
            }

            // Registrerer tidspunktet for adgangsbegrænsning
            if (!isLegitimateUser && !experiment.RestrictedAt.HasValue && session.State == SecurityState.Restricted)
            {
                experiment.RestrictedAt = result.CreatedAt;
            }

            // Afslutter automatisk forsøget ved Restricted
            if (session.State == SecurityState.Restricted)
            {
                experiment.EndedAt = result.CreatedAt;
                experiment.IsActive = false;
            }
        });
    }

    // AFSLUT FORSØG MANUELT
    public Experiment? EndExperiment(int experimentId, int userId, string sessionId)
    {
        return _repository.Update(experimentId, experiment =>
        {
            ValidateSession(experiment, userId, sessionId);

            if (!experiment.IsActive)
            {
                throw new InvalidOperationException("Forsøget er allerede afsluttet.");
            }

            experiment.EndedAt = DateTime.UtcNow;
            experiment.IsActive = false;
        });
    }

    // AFBRYD FORSØG
    public void AbortActiveExperiment(string sessionId)
    {
        var experiment = _repository.GetActiveExperiment();

        if (experiment == null || experiment.SessionId != sessionId)
        {
            return;
        }

        _repository.Update(experiment.Id, currentExperiment =>
        {
            if (!currentExperiment.IsActive || currentExperiment.SessionId != sessionId)
            {
                return;
            }

            // Bevarer allerede registrerede målinger
            currentExperiment.IsActive = false;

            // Null angiver et afbrudt forsøg
            currentExperiment.EndedAt = null;
        });
    }

    
    // HENT ALLE BRUGERENS FORSØG
    public List<Experiment> GetAll(int userId)
    {
        return _repository.GetAll()
            .Where(e => e.UserId == userId)
            .ToList();
    }

    // HENT ET BESTEMT FORSØG
    public Experiment? GetById(int id, int userId)
    {
        var experiment = _repository.GetById(id);

        if (experiment == null || experiment.UserId != userId)
        {
            return null;
        }

        return experiment;
    }

    // HENT AKTIVT FORSØG
    public Experiment? GetActiveExperiment(int userId, string sessionId)
    {
        var experiment = _repository.GetActiveExperiment();

        if (experiment == null || experiment.UserId != userId || experiment.SessionId != sessionId)
        {
            return null;
        }

        return experiment;
    }


    // VALIDER SESSION
    private void ValidateSession(Experiment experiment, int userId, string sessionId)
    {
        if (experiment.UserId != userId || experiment.SessionId != sessionId)
        {
            throw new UnauthorizedAccessException("Du har ikke adgang til dette forsøg.");
        }
    }
}
