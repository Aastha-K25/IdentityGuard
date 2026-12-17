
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
public class ExperimentController : ControllerBase
{
    private readonly ExperimentService _experimentService;
    private readonly SessionSecurityRepository _sessionRepository;

    // Dependency Injection
    public ExperimentController(ExperimentService experimentService, SessionSecurityRepository sessionRepository)
    {
        _experimentService = experimentService;
        _sessionRepository = sessionRepository;
    }

    // START FORSØG
    [HttpPost("start")]
    public IActionResult StartExperiment([FromBody] StartExperimentRequest request)
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        lock (session)
        {
            // Kontrollerer, om sessionen stadig er gyldig
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er udløbet.");
            }

            // Begrænsede sessioner må ikke starte forsøg
            if (session.State == SecurityState.Restricted)
            {
                return StatusCode(403,
                    "Genautentifikation kræves.");
            }

            // Alle forsøg skal starte fra Trusted
            if (session.State != SecurityState.Trusted || session.ConsecutiveDeviations != 0)
            {
                return Conflict(
                    "Sessionen skal være Trusted før forsøgets start.");
            }

            try
            {
                var experiment = _experimentService.StartExperiment(
                    request.ParticipantId,
                    request.IsLegitimateUser,
                    session.UserId,
                    session.SessionId
                );

                return CreatedAtAction(nameof(GetById), new { id = experiment.Id }, CreateResponse(experiment)
                );
            }
            catch (ArgumentException exception)
            {
                return BadRequest(exception.Message);
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(exception.Message);
            }
        }
    }
    
    // REGISTRER SESSIONSOVERTAGELSE
    [HttpPost("{id:int}/takeover")]
    public IActionResult RegisterTakeover(int id)
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        lock (session)
        {
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er udløbet.");
            }

            if (session.State == SecurityState.Restricted)
            {
                return StatusCode(403, "Genautentifikation kræves.");
            }

            // Sikrer ensartede startbetingelser for testpersonerne
            // Tidligere afvigelser må ikke påvirke overtagelsen
            if (session.State != SecurityState.Trusted || session.ConsecutiveDeviations != 0)
            {
                return Conflict(
                    "Sessionen skal være Trusted før overtagelsen. " +
                    "Lad den legitime bruger fortsætte med at skrive.");
            }

            try
            {
                var experiment = _experimentService.RegisterTakeover(id, session.UserId, session.SessionId);

                if (experiment == null)
                {
                    return NotFound("Forsøget blev ikke fundet.");
                }

                return Ok(CreateResponse(experiment));
            }
            catch (UnauthorizedAccessException)
            {
                return StatusCode(403, "Du har ikke adgang til dette forsøg.");
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(exception.Message);
            }
        }
    }
    
    // AFSLUT FORSØG
    [HttpPost("{id:int}/end")]
    public IActionResult EndExperiment(int id)
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        lock (session)
        {
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er udløbet.");
            }

            if (session.State == SecurityState.Restricted)
            {
                return StatusCode(403, "Genautentifikation kræves.");
            }

            try
            {
                var experiment = _experimentService.EndExperiment(id, session.UserId, session.SessionId);

                if (experiment == null)
                {
                    return NotFound("Forsøget blev ikke fundet.");
                }

                return Ok(CreateResponse(experiment));
            }
            catch (UnauthorizedAccessException)
            {
                return StatusCode(403, "Du har ikke adgang til dette forsøg.");
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(exception.Message);
            }
        }
    }

    
    //  HENT ALLE BRUGERENS FORSØG
    [HttpGet]
    public IActionResult GetAll()
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        lock (session)
        {
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er udløbet.");
            }

            if (session.State == SecurityState.Restricted)
            {
                return StatusCode(403,
                    "Genautentifikation kræves.");
            }

            var experiments =
                _experimentService.GetAll(session.UserId);

            return Ok(
                experiments.Select(CreateResponse).ToList()
            );
        }
    }

    // 5. HENT ET BESTEMT FORSØG
    [HttpGet("{id:int}")]
    public IActionResult GetById(int id)
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        lock (session)
        {
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er udløbet.");
            }

            if (session.State == SecurityState.Restricted)
            {
                return StatusCode(403, "Genautentifikation kræves.");
            }

            var experiment = _experimentService.GetById(id, session.UserId);

            if (experiment == null)
            {
                return NotFound("Forsøget blev ikke fundet.");
            }

            return Ok(CreateResponse(experiment));
        }
    }

    //  HENT AKTIVT FORSØG
    [HttpGet("active")]
    public IActionResult GetActiveExperiment()
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        lock (session)
        {
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er udløbet.");
            }

            if (session.State == SecurityState.Restricted)
            {
                return StatusCode(403, "Genautentifikation kræves.");
            }

            var experiment = _experimentService.GetActiveExperiment(session.UserId, session.SessionId);

            if (experiment == null)
            {
                return NotFound("Der findes intet aktivt forsøg.");
            }

            return Ok(CreateResponse(experiment));
        }
    }


    // HENT BRUGERENS SESSION
    private SessionSecurity? GetCurrentSession()
    {
        // Henter brugerens oplysninger fra autentifikationen
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);

        var sessionId = User.FindFirstValue("SessionId");

        if (!int.TryParse(userIdClaim, out int userId) || string.IsNullOrEmpty(sessionId))
        {
            return null;
        }

        var session = _sessionRepository.GetById(sessionId);

        // Kontrollerer, at sessionen tilhører brugeren
        if (session == null || session.UserId != userId)
        {
            return null;
        }

        return session;
    }

    
    // KONTROLLER SESSIONENS GYLDIGHED
    private bool IsSessionValid(SessionSecurity session)
    {
        // Kontrollerer, at sessionen ikke er blevet fjernet af en anden request, eksempelvis ved logout
        return _sessionRepository.GetById(session.SessionId) == session;
    }


    // OPRET API-RESPONSE
    private object CreateResponse(Experiment experiment)
    {
        // Sessionens interne ID sendes ikke til frontenden
        return new
        {
            experiment.Id,
            experiment.ParticipantId,
            experiment.UserId,
            experiment.IsLegitimateUser,
            experiment.StartedAt,
            experiment.TakeoverAt,
            experiment.DetectedAt,
            experiment.RestrictedAt,
            experiment.EndedAt,
            experiment.IsActive,

            // Tid fra overtagelse til første mistanke
            DetectionTimeSeconds = experiment.TakeoverAt.HasValue && experiment.DetectedAt.HasValue
                    ? (experiment.DetectedAt.Value - experiment.TakeoverAt.Value).TotalSeconds
                    : (double?)null,

            // Tid fra overtagelse til adgangsbegrænsning
            RestrictionTimeSeconds = experiment.TakeoverAt.HasValue && experiment.RestrictedAt.HasValue
                    ? (experiment.RestrictedAt.Value - experiment.TakeoverAt.Value).TotalSeconds
                    : (double?)null,

            // Antal registrerede biometriske analyser
            MeasurementCount = experiment.Measurements.Count,

            experiment.Measurements
        };
    }
}
