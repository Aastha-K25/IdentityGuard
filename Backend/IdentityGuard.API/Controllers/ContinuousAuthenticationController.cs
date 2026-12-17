
using System.Security.Claims;
using IdentityGuard.API.Models;
using IdentityGuard.API.Repositories;
using IdentityGuard.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace IdentityGuard.API.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class ContinuousAuthenticationController : ControllerBase
{
    private readonly BiometricProfileRepository _repository;
    private readonly VerificationService _verificationService;
    private readonly SessionSecurityRepository _sessionRepository;
    private readonly SessionSecurityService _securityService;
    private readonly ExperimentService _experimentService;

    // Biometrisk tærskelværdi
    private const double Threshold = 2.5;

    // Dependency Injection
    public ContinuousAuthenticationController(BiometricProfileRepository repository, VerificationService verificationService,
        SessionSecurityRepository sessionRepository, SessionSecurityService securityService, ExperimentService experimentService)
    {
        _repository = repository;
        _verificationService = verificationService;
        _sessionRepository = sessionRepository;
        _securityService = securityService;
        _experimentService = experimentService;
    }


    [HttpPost("analyse")]
    public IActionResult Analyse([FromBody] KeystrokeSample sample)
    {
        // Registrerer tidspunktet, hvor controlleren modtager analysen
        DateTime analysisStartedAt = DateTime.UtcNow;

        
        // KONTROL AF BRUGER OG SESSION
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);

        var sessionId = User.FindFirstValue("SessionId");

        if (!int.TryParse(userIdClaim, out int userId) || string.IsNullOrEmpty(sessionId))
        {
            return Unauthorized("Ugyldig session.");
        }

        // Henter den aktive sikkerhedssession
        var session = _sessionRepository.GetById(sessionId);

        if (session == null || session.UserId != userId)
        {
            return Unauthorized("Sessionen er ikke længere gyldig.");
        }

        // Forhindrer samtidige ændringer af sessionen
        lock (session)
        {
            // Kontrollerer igen, om sessionen stadig eksisterer efter at låsen er blevet opnået
            if (_sessionRepository.GetById(sessionId) != session)
            {
                return Unauthorized("Sessionen er ikke længere gyldig.");
            }
            
            // KONTROL AF SIKKERHEDSTILSTAND
            if (session.State == SecurityState.Restricted)
            {
                return StatusCode(403, new
                {
                    SecurityState = session.State.ToString(),

                    IsRestricted = true,

                    RequiresReauthentication = true,

                    Message = "Sessionen kræver genautentifikation."
                });
            }

            // KONTROL AF FORSINKET ANALYSE
            // Afviser analyser, der blev modtaget før forsøgets start eller sessionsovertagelsen
            if (_experimentService.IsAnalysisOutdated(userId, sessionId, analysisStartedAt))
            {
                return Conflict("Analysen er forældet og er ikke registreret. " + "Indsaml nye tastetryksmålinger.");
            }
            
            // HENT REFERENCEPROFIL
            var profile = _repository.GetByUserId(userId, "FreeText");

            if (profile == null)
            {
                return NotFound("Der findes ingen Free Text-referenceprofil.");
            }
            
            // VALIDERING AF MÅLINGER
            if (sample == null || sample.DwellTimes == null || sample.FlightTimes == null ||
                sample.DwellTimes.Count != 30 || sample.FlightTimes.Count != 29)
            {
                return BadRequest("Der kræves 30 Dwell Times og 29 Flight Times.");
            }

            // Dwell Time skal være positiv og endelig
            if (sample.DwellTimes.Any(value => !double.IsFinite(value) || value <= 0))
            {
                return BadRequest("Ugyldige Dwell Time-målinger.");
            }

            // Flight Time må gerne være negativ ved overlappende
            // tastetryk, men værdien skal være endelig
            if (sample.FlightTimes.Any(value => !double.IsFinite(value)))
            {
                return BadRequest("Ugyldige Flight Time-målinger.");
            }


            try
            {
                // BIOMETRISK VERIFICERING
                var result = _verificationService.Verify(profile, sample, Threshold);

                // Gemmer sikkerhedstilstanden før analysen
                var previousState = session.State;

                // Opdaterer sessionens sikkerhedstilstand
                _securityService.Evaluate(session, result);
                
                // REGISTRERING AF FORSØGSDATA
                bool experimentLoggingFailed = false;

                try
                {
                    // Gemmer analysen i det aktive forsøg
                    _experimentService.RegisterMeasurement(sample, result, previousState, session, analysisStartedAt
                    );
                }
                catch (Exception exception)
                {
                    // Fejl ved datalagring må ikke forhindre systemets sikkerhedsreaktion
                    experimentLoggingFailed = true;

                    Console.WriteLine("Fejl ved forsøgsregistrering: " + exception.Message
                    );
                }
                
                // RETURNERER ANALYSERESULTAT
                return Ok(new
                {
                    result.UserId,
                    result.AverageDwellTime,
                    result.AverageFlightTime,
                    result.DwellTimeDistance,
                    result.FlightTimeDistance,
                    result.DistanceScore,
                    result.Threshold,
                    result.IsAccepted,
                    result.Message,
                    result.CreatedAt,
                    // Sikkerhedstilstanden før analysen
                    PreviousState = previousState.ToString(),

                    // Sikkerhedstilstanden efter analysen
                    SecurityState = session.State.ToString(),
                    session.ConsecutiveDeviations,
                    session.LastStateChange,

                    IsRestricted = session.State == SecurityState.Restricted,

                    RequiresReauthentication = session.State == SecurityState.Restricted,

                    // Informerer frontenden om fejl ved datalagring
                    ExperimentLoggingFailed = experimentLoggingFailed
                });
            }
            catch (ArgumentException exception)
            {
                return BadRequest(exception.Message);
            }
        }
    }
}
