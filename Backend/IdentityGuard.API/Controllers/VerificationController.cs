using IdentityGuard.API.Models;
using IdentityGuard.API.Repositories;
using IdentityGuard.API.Services;
using Microsoft.AspNetCore.Mvc;

namespace IdentityGuard.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VerificationController : ControllerBase
{
    // Repository til biometriske referenceprofiler
    private readonly BiometricProfileRepository _repository;

    // Service til sammenligning af skrivemønstre
    private readonly VerificationService _verificationService;

    // Dependency Injection
    public VerificationController(BiometricProfileRepository repository, VerificationService verificationService)
    {
        _repository = repository;
        _verificationService = verificationService;
    }

    // Modtager et nyt skriveforsøg til verificering
    [HttpPost("{userId}")]
    public ActionResult<VerificationResult> Verify(int userId, [FromBody] KeystrokeSample sample, [FromQuery] double threshold = 2.5)
    {
        // Henter brugerens biometriske referenceprofil
        var profile = _repository.GetByUserId(userId);

        // Kontrollerer, om referenceprofilen eksisterer
        if (profile == null)
        {
            return NotFound("Der findes ingen biometrisk referenceprofil.");
        }

        try
        {
            // Sammenligner skriveforsøget med referenceprofilen
            var result = _verificationService.Verify(profile, sample, threshold);

            // Returnerer resultatet med HTTP 200
            return Ok(result);
        }
        catch (ArgumentException exception)
        {
            // Returnerer HTTP 400 ved ugyldige målinger
            return BadRequest(exception.Message);
        }
    }
}