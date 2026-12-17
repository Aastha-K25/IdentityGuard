
using System.Security.Claims;
using IdentityGuard.API.Models;
using IdentityGuard.API.Repositories;
using IdentityGuard.API.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace IdentityGuard.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly EmployeeRepository _repository;
    private readonly SessionSecurityRepository _sessionRepository;
    private readonly SessionSecurityService _securityService;
    private readonly ExperimentService _experimentService;

    // Dependency Injection
    public AuthController(EmployeeRepository repository, SessionSecurityRepository sessionRepository, SessionSecurityService securityService, ExperimentService experimentService)
    {
        _repository = repository;
        _sessionRepository = sessionRepository;
        _securityService = securityService;
        _experimentService = experimentService;
    }

    
    // LOGIN
    [AllowAnonymous]
    [EnableRateLimiting("LoginPolicy")]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        // Validerer loginoplysninger
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password) ||
            request.Username.Length > 100 || request.Password.Length > 256)
        {
            return BadRequest("Ugyldige loginoplysninger.");
        }

        // Finder medarbejderen
        var employee = _repository.GetByUsername(request.Username.Trim());

        if (employee == null)
        {
            return Unauthorized("Forkert brugernavn eller adgangskode.");
        }

        // Kontrollerer den hashede adgangskode
        var passwordHasher = new PasswordHasher<Employee>();

        var result = passwordHasher.VerifyHashedPassword(employee, employee.PasswordHash, request.Password);

        if (result == PasswordVerificationResult.Failed)
        {
            return Unauthorized("Forkert brugernavn eller adgangskode.");
        }

        // Finder en eventuel tidligere session
        var previousSessionId = User.FindFirstValue("SessionId");

        if (!string.IsNullOrEmpty(previousSessionId))
        {
            CloseSession(previousSessionId);
        }

        // Opretter en ny unik sikkerhedssession
        var session = _sessionRepository.Create(employee.Id);

        // Opretter brugerens claims
        var claims = new List<Claim>
        {
            new Claim(ClaimTypes.NameIdentifier, employee.Id.ToString()),

            new Claim(
                ClaimTypes.Name,
                employee.Name),

            new Claim(
                ClaimTypes.Role,
                "Employee"),

            new Claim(
                "Username",
                employee.Username),

            new Claim(
                "SessionId",
                session.SessionId)
        };

        var identity = new ClaimsIdentity(
            claims,
            CookieAuthenticationDefaults.AuthenticationScheme);

        // Konfigurerer autentifikationens levetid
        var authenticationProperties = new AuthenticationProperties
            {
                IsPersistent = false,
                AllowRefresh = false,
                IssuedUtc = DateTimeOffset.UtcNow,
                ExpiresUtc = DateTimeOffset.UtcNow.AddMinutes(30)
            };

        // Opretter autentifikationscookien
        try
        {
            await HttpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity), authenticationProperties);
        }
        catch
        {
            // Fjerner sessionen, hvis login ikke gennemføres
            CloseSession(session.SessionId);

            throw;
        }

        return Ok(new
        {
            employee.Id,
            employee.Name,
            SecurityState = session.State.ToString(),
            Message = "Login gennemført."
        });
    }
    
    // KONTROL AF AKTIV SESSION
    [Authorize]
    [HttpGet("session")]
    public async Task<IActionResult> GetSession()
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);

            return Unauthorized("Sessionen er ikke længere gyldig.");
        }

        lock (session)
        {
            // Kontrollerer sessionen efter opnåelse af låsen
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er ikke længere gyldig.");
            }

            return Ok(new
            {
                UserId = session.UserId,
                Name = User.Identity?.Name,
                IsAuthenticated = true,
                SecurityState = session.State.ToString(),
                session.ConsecutiveDeviations,
                session.LastDistanceScore,
                session.LastAnalysisAt,
                session.LastStateChange,
                IsRestricted = session.State == SecurityState.Restricted
            });
        }
    }
    
    //  LOGOUT
    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var sessionId = User.FindFirstValue("SessionId");

        if (!string.IsNullOrEmpty(sessionId))
        {
            // Fjerner sessionen og afbryder aktive forsøg
            CloseSession(sessionId);
        }

        // Fjerner autentifikationscookien
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);

        return Ok(new
        {
            Message = "Du er nu logget ud."
        });
    }
    
    // GENAUTENTIFIKATION
    [Authorize]
    [EnableRateLimiting("ReauthenticationPolicy")]
    [HttpPost("reauthenticate")]
    public IActionResult Reauthenticate([FromBody] ReauthenticationRequest request)
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Sessionen er ikke længere gyldig.");
        }

        var username = User.FindFirstValue("Username");

        if (string.IsNullOrWhiteSpace(username))
        {
            return Unauthorized("Ugyldig bruger.");
        }

        // Validerer adgangskoden
        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length > 256)
        {
            return BadRequest("Ugyldig adgangskode.");
        }

        // Finder den autentificerede medarbejder
        var employee = _repository.GetByUsername(username);

        if (employee == null || employee.Id != session.UserId)
        {
            return Unauthorized("Brugeren blev ikke fundet.");
        }

        lock (session)
        {
            // Kontrollerer, om sessionen stadig er gyldig
            if (!IsSessionValid(session))
            {
                return Unauthorized("Sessionen er ikke længere gyldig.");
            }

            // Genautentifikation anvendes ved Restricted
            if (session.State != SecurityState.Restricted)
            {
                return BadRequest("Sessionen kræver ikke genautentifikation.");
            }

            // Kontrollerer medarbejderens adgangskode
            var passwordHasher = new PasswordHasher<Employee>();

            var result = passwordHasher.VerifyHashedPassword(employee, employee.PasswordHash, request.Password);

            if (result == PasswordVerificationResult.Failed)
            {
                return Unauthorized("Forkert adgangskode.");
            }

            // Afbryder et eventuelt resterende aktivt forsøg
            TryAbortExperiment(session.SessionId);

            // Gendanner sikkerhedstilstanden
            _securityService.RestoreSession(session);

            return Ok(new
            {
                SecurityState = session.State.ToString(),
                session.ConsecutiveDeviations,
                IsRestricted = false,
                Message = "Genautentifikation gennemført."
            });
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
    
    // LUK SIKKERHEDSSESSION
    private void CloseSession(string sessionId)
    {
        var session = _sessionRepository.GetById(sessionId);

        if (session != null)
        {
            lock (session)
            {
                // Fjerner sessionen fra repositoryet
                _sessionRepository.Remove(sessionId);

                // Afbryder tilhørende forsøg
                TryAbortExperiment(sessionId);
            }
        }
        else
        {
            TryAbortExperiment(sessionId);
        }
    }
    
    // AFBRYD AKTIVT FORSØG
    private void TryAbortExperiment(string sessionId)
    {
        try
        {
            _experimentService.AbortActiveExperiment(sessionId);
        }
        catch (Exception exception)
        {
            // Fejl ved forsøgsregistrering må ikke forhindre login eller logout
            Console.WriteLine("Fejl ved afbrydelse af forsøg: " + exception.Message);
        }
    }
}
