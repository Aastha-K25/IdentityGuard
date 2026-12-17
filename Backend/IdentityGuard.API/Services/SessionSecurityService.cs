
using IdentityGuard.API.Models;

namespace IdentityGuard.API.Services;

// Håndterer overgange mellem sessionens sikkerhedstilstande
public class SessionSecurityService
{
    // Antal afvigelser før sessionen begrænses
    private const int MaximumDeviations = 2;

    // Opdaterer sessionens sikkerhedstilstand
    public void Evaluate(SessionSecurity session, VerificationResult result)
    {
        // En begrænset session kræver genautentifikation
        if (session.State == SecurityState.Restricted)
        {
            return;
        }
        session.LastDistanceScore = result.DistanceScore;
        session.LastAnalysisAt = DateTime.UtcNow;

        if (result.IsAccepted)
        {
            // Godkendt skrivemønster nulstiller afvigelser
            session.ConsecutiveDeviations = 0;

            ChangeState(session, SecurityState.Trusted);
        }
        else
        {
            // Registrerer en biometrisk afvigelse
            session.ConsecutiveDeviations++;

            if (session.ConsecutiveDeviations >= MaximumDeviations)
            {
                // Begrænser sessionen efter gentagne afvigelser
                ChangeState(session, SecurityState.Restricted);
            }
            else
            {
                // Marker sessionen som mistænkelig
                ChangeState(session, SecurityState.Suspicious);
            }
        }
    }

    // Gendanner sessionen efter vellykket genautentifikation
    public void RestoreSession(SessionSecurity session)
    {
        session.ConsecutiveDeviations = 0;
        session.LastDistanceScore = null;
        session.LastAnalysisAt = null;

        ChangeState(session, SecurityState.Trusted);
    }

    // Ændrer sikkerhedstilstanden
    private void ChangeState(SessionSecurity session, SecurityState newState)
    {
        if (session.State != newState)
        {
            session.State = newState;
            session.LastStateChange = DateTime.UtcNow;
        }
    }
}
