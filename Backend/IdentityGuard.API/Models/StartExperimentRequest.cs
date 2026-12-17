namespace IdentityGuard.API.Models;

public class StartExperimentRequest
{
    // Testpersonens anonyme ID
    public string ParticipantId { get; set; } = "";

    // Angiver om forsøget er med den legitime bruger
    public bool IsLegitimateUser { get; set; }
}