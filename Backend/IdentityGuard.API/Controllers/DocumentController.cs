
using System.Security.Claims;
using IdentityGuard.API.Models;
using IdentityGuard.API.Repositories;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace IdentityGuard.API.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class DocumentController : ControllerBase
{
    private readonly DocumentRepository _documentRepository;
    private readonly SessionSecurityRepository _sessionRepository;

    // Dependency Injection
    public DocumentController(DocumentRepository documentRepository, SessionSecurityRepository sessionRepository)
    {
        _documentRepository = documentRepository;
        _sessionRepository = sessionRepository;
    }

    
    // HENT ARBEJDSDOKUMENT
    [HttpGet]
    public IActionResult GetDocument()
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
                return Unauthorized("Sessionen er ikke længere gyldig.");
            }

            // Blokerer adgang i en begrænset session
            if (session.State == SecurityState.Restricted)
            {
                return RestrictedResponse();
            }

            // Henter kun den autentificerede brugers dokument
            var content = _documentRepository.GetDocument(session.UserId);
            
            return Ok(new
            {
                Content = content
            });
        }
    }
    
    // GEM ARBEJDSDOKUMENT
    [HttpPut]
    [RequestSizeLimit(512_000)]
    public IActionResult SaveDocument([FromBody] DocumentRequest request)
    {
        var session = GetCurrentSession();

        if (session == null)
        {
            return Unauthorized("Ugyldig session.");
        }

        lock (session)
        {
            // Kontrollerer sessionen efter opnåelse af låsen
            if (!IsSessionValid(session))
            {
                return Unauthorized(
                    "Sessionen er ikke længere gyldig.");
            }

            // Forhindrer ændringer i en begrænset session
            if (session.State == SecurityState.Restricted)
            {
                return RestrictedResponse();
            }

            // Validerer dokumentets indhold og størrelse
            if (request.Content == null || request.Content.Length > 50000)
            {
                return BadRequest(
                    "Dokumentet må maksimalt indeholde " + "50.000 tegn.");
            }

            // Gemmer kun dokumentet for den aktuelle bruger
            _documentRepository.SaveDocument(session.UserId, request.Content);

            return Ok(new
            {
                Message = "Dokumentet er gemt.",

                SavedAt = DateTime.UtcNow
            });
        }
    }

    //  HENT AKTIV SIKKERHEDSSESSION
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

    
    // KONTROLLER SESSIONENS GYLDIGHED
    private bool IsSessionValid(SessionSecurity session)
    {
        // Afviser sessioner, der er fjernet eller udløbet
        return _sessionRepository.GetById(session.SessionId) == session;
    }
     
    // AFVIS BEGRÆNSET SESSION
    private IActionResult RestrictedResponse()
    {
        return StatusCode(403, new
        {
            SecurityState = "Restricted",
            IsRestricted = true,
            RequiresReauthentication = true,
            Message = "Adgang nægtet. Genautentifikation kræves."
        });
    }
}
