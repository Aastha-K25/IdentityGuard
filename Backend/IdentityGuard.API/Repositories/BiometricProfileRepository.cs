
using System.Text.Json;
using IdentityGuard.API.Models;

namespace IdentityGuard.API.Repositories;

public class BiometricProfileRepository
{
    private readonly List<BiometricProfile> _profiles;
    private readonly object _lock = new();
    private readonly string _filePath;
    private int _nextId;

    public BiometricProfileRepository()
    {
        // Finder den permanente mappe på computeren
        string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "IdentityGuard");

        Directory.CreateDirectory(directory);

        _filePath = Path.Combine(directory, "biometricProfiles.json");

        // Indlæser eksisterende referenceprofiler
        _profiles = LoadProfiles();

        // Finder næste ledige ID
        _nextId = _profiles.Count == 0 ? 1 : _profiles.Max(p => p.Id) + 1;
    }

    // Indlæser referenceprofiler fra JSON
    private List<BiometricProfile> LoadProfiles()
    {
        if (!File.Exists(_filePath))
        {
            return new List<BiometricProfile>();
        }

        string json = File.ReadAllText(_filePath);

        return JsonSerializer.Deserialize<List<BiometricProfile>>(json) ?? new List<BiometricProfile>();
    }

    // Gemmer referenceprofiler permanent
    private void SaveProfiles()
    {
        var options = new JsonSerializerOptions
        {
            WriteIndented = true
        };

        string json = JsonSerializer.Serialize(_profiles, options);

        // Gemmer først i en midlertidig fil
        string tempPath = _filePath + ".tmp";

        File.WriteAllText(tempPath, json);
        File.Move(tempPath, _filePath, true);

        Console.WriteLine($"Referenceprofiler gemt i: {_filePath}");
    }

    // Opretter eller opdaterer en referenceprofil
    public BiometricProfile Save(BiometricProfile profile)
    {
        lock (_lock)
        {
            // Søger efter både bruger-ID og profiltype
            var existingProfile = _profiles.FirstOrDefault(p => p.UserId == profile.UserId && p.ProfileType == profile.ProfileType);

            if (existingProfile != null)
            {
                profile.Id = existingProfile.Id;
                _profiles.Remove(existingProfile);
            }
            else
            {
                profile.Id = _nextId++;
            }

            _profiles.Add(profile);

            SaveProfiles();

            return profile;
        }
    }

    // Henter en bestemt type referenceprofil
    public BiometricProfile? GetByUserId(int userId, string profileType = "FixedText")
    {
        lock (_lock)
        {
            return _profiles.FirstOrDefault(p => p.UserId == userId && p.ProfileType == profileType);
        }
    }
}
