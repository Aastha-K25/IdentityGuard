
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;
using IdentityGuard.API.Models;
using IdentityGuard.API.Services;
using IdentityGuard.API.Repositories;

namespace IdentityGuard.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class EnrollmentController : ControllerBase
{
    private readonly EnrollmentService _enrollmentService;
    private readonly BiometricProfileRepository _repository;
    private readonly SessionSecurityRepository _sessionRepository;

    // Forhindrer samtidige oprettelser af Free Text-profiler
    private static readonly object EnrollmentLock = new();

    // Dependency Injection
    public EnrollmentController(EnrollmentService enrollmentService, BiometricProfileRepository repository, SessionSecurityRepository sessionRepository)
    {
        _enrollmentService = enrollmentService;
        _repository = repository;
        _sessionRepository = sessionRepository;
    }
    
    // FIXED TEXT ENROLLMENT
    [HttpPost("{userId:int}")]
    [RequestSizeLimit(512_000)]
    public ActionResult<BiometricProfile> CreateProfile(int userId, [FromBody] List<KeystrokeSample> samples)
    {
        // Fixed Text anvendes i det lokale testlaboratorium
        if (userId <= 0)
        {
            return BadRequest("Ugyldigt bruger-ID.");
        }

        if (samples == null || samples.Count < 2 || samples.Count > 10 || samples.Any(sample => sample == null))
        {
            return BadRequest("Der kræves mellem 2 og 10 gyldige skriveforsøg.");
        }

        try
        {
            // Beregner Fixed Text-referenceprofilen
            var profile = _enrollmentService.CreateProfile(userId, samples);

            profile.ProfileType = "FixedText";

            // Gemmer referenceprofilen
            _repository.Save(profile);

            return Ok(profile);
        }
        catch (ArgumentException exception)
        {
            return BadRequest(exception.Message);
        }
    }

    // HENT FIXED TEXT-REFERENCEPROFIL
    [HttpGet("{userId:int}")]
    public ActionResult<BiometricProfile> GetProfile(int userId)
    {
        if (userId <= 0)
        {
            return BadRequest("Ugyldigt bruger-ID.");
        }

        var profile = _repository.GetByUserId(userId, "FixedText");

        if (profile == null)
        {
            return NotFound("Ingen referenceprofil fundet.");
        }

        return Ok(profile);
    }
    
    // FREE TEXT ENROLLMENT
    [Authorize]
    [HttpPost("{userId:int}/free-text")]
    [RequestSizeLimit(128_000)]
    public ActionResult<BiometricProfile> CreateFreeTextProfile(int userId, [FromBody] List<KeystrokeSample> samples)
    {
        // Henter den autentificerede sikkerhedssession
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        // Brugeren må kun oprette sin egen referenceprofil
        if (session.UserId != userId)
        {
            return Forbid();
        }

        lock (session)
        {
            // Kontrollerer sessionens gyldighed
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er ikke længere gyldig.");
            }

            // Blokerer biometrisk registrering ved afvigelser
            if (session.State != SecurityState.Trusted)
            {
                return StatusCode(403, new
                {
                    SecurityState = session.State.ToString(),

                    Message = "Sessionen skal være Trusted " + "for at oprette en referenceprofil."
                });
            }

            // Kræver præcis 10 skriveforsøg
            if (samples == null || samples.Count != 10)
            {
                return BadRequest("Der kræves præcis 10 skriveforsøg.");
            }

            // Validerer hvert enkelt skriveforsøg
            foreach (var sample in samples)
            {
                if (sample == null ||
                    sample.DwellTimes == null ||
                    sample.FlightTimes == null ||
                    sample.DwellTimes.Count != 30 ||
                    sample.FlightTimes.Count != 29)
                {
                    return BadRequest("Hvert skriveforsøg skal indeholde " + "30 Dwell Times og 29 Flight Times.");
                }

                // Dwell Time skal være positiv og endelig
                if (sample.DwellTimes.Any(value => !double.IsFinite(value) || value <= 0))
                {
                    return BadRequest("Ugyldige Dwell Time-målinger.");
                }

                // Negative Flight Times tillades ved overlap
                if (sample.FlightTimes.Any(value => !double.IsFinite(value)))
                {
                    return BadRequest("Ugyldige Flight Time-målinger.");
                }
            }

            // Beskytter mod samtidige oprettelser
            lock (EnrollmentLock)
            {
                // Kontrollerer sessionen igen
                if (!IsSessionValid(session))
                {
                    return Unauthorized("Sessionen er ikke længere gyldig.");
                }

                // Forhindrer overskrivning af referenceprofilen
                if (_repository.GetByUserId(userId, "FreeText") != null)
                {
                    return Conflict("Der findes allerede en " + "Free Text-referenceprofil.");
                }

                try
                {
                    // Beregner den biometriske referenceprofil
                    var profile = _enrollmentService.CreateProfile(userId, samples);

                    profile.ProfileType = "FreeText";

                    // Gemmer referenceprofilen permanent
                    _repository.Save(profile);

                    return Ok(profile);
                }
                catch (ArgumentException exception)
                {
                    return BadRequest(exception.Message);
                }
            }
        }
    }
    
    // HENT FREE TEXT-REFERENCEPROFIL
    [Authorize]
    [HttpGet("{userId:int}/free-text")]
    public ActionResult<BiometricProfile> GetFreeTextProfile(int userId)
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        // Kontrollerer ejerskab
        if (session.UserId != userId)
        {
            return Forbid();
        }

        lock (session)
        {
            // Kontrollerer sessionens gyldighed
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er ikke længere gyldig.");
            }

            // Beskytter referenceprofilen ved afvigelser
            if (session.State != SecurityState.Trusted)
            {
                return StatusCode(403, new
                {
                    SecurityState = session.State.ToString(),

                    Message = "Adgang til referenceprofilen er begrænset."
                });
            }

            var profile = _repository.GetByUserId(userId, "FreeText");

            if (profile == null)
            {
                return NotFound("Ingen Free Text-referenceprofil fundet.");
            }

            return Ok(profile);
        }
    }
    
    // HENT AKTIV SIKKERHEDSSESSION
    private SessionSecurity? GetCurrentSession()
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);

        var sessionId = User.FindFirstValue("SessionId");

        if (!int.TryParse(userIdClaim, out int userId) || string.IsNullOrWhiteSpace(sessionId))
        {
            return null;
        }

        var session = _sessionRepository.GetById(sessionId);

        // Kontrollerer sessionens ejerskab
        if (session == null || session.UserId != userId)
        {
            return null;
        }

        return session;
    }
    
    // VALIDER SESSION
    private bool IsSessionValid(SessionSecurity session)
    {
        return _sessionRepository.GetById(session.SessionId) == session;
    }
}
