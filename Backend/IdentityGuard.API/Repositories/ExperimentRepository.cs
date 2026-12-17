
using System.Text.Json;
using IdentityGuard.API.Models;

namespace IdentityGuard.API.Repositories;

public class ExperimentRepository
{
    private readonly List<Experiment> _experiments;
    private readonly object _lock = new();
    private readonly string _filePath;
    private readonly SessionSecurityRepository _sessionRepository;
    private int _nextId;
    
    // 1. CONSTRUCTOR
    public ExperimentRepository(SessionSecurityRepository sessionRepository)
    {
        _sessionRepository = sessionRepository;

        // Opretter mappe til permanent datalagring
        string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "IdentityGuard");

        Directory.CreateDirectory(directory);

        _filePath = Path.Combine(directory, "experiments.json");

        // Indlæser tidligere forsøg
        _experiments = LoadExperiments();

        // Finder forsøg, der blev afbrudt ved genstart
        var interruptedExperiments = _experiments
            .Where(e => e.IsActive)
            .ToList();

        foreach (var experiment in interruptedExperiments)
        {
            experiment.IsActive = false;
            experiment.EndedAt = null;
        }

        if (interruptedExperiments.Count > 0)
        {
            SaveExperiments(_experiments);
        }

        // Finder næste ledige forsøgs-ID
        _nextId = _experiments.Count == 0
            ? 1
            : _experiments.Max(e => e.Id) + 1;
    }
    
    // INDLÆSNING AF FORSØG
    private List<Experiment> LoadExperiments()
    {
        if (!File.Exists(_filePath))
        {
            return new List<Experiment>();
        }

        string json = File.ReadAllText(_filePath);

        return JsonSerializer.Deserialize<List<Experiment>>(json) ?? new List<Experiment>();
    }
    
    // PERMANENT LAGRING
    private void SaveExperiments(List<Experiment> experiments)
    {
        var options = new JsonSerializerOptions
        {
            WriteIndented = true
        };

        string json = JsonSerializer.Serialize(experiments, options);

        // Gemmer først i en midlertidig fil
        string tempPath = _filePath + ".tmp";

        File.WriteAllText(tempPath, json);

        // Begrænser filadgangen til computerens bruger
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(tempPath, UnixFileMode.UserRead | UnixFileMode.UserWrite
            );
        }

        // Erstatter først filen, når skrivningen er færdig
        File.Move(tempPath, _filePath, true);

        Console.WriteLine(
            $"Forsøgsresultater gemt i: {_filePath}"
        );
    }
    
    // OPRET FORSØG
    public Experiment Add(Experiment experiment)
    {
        lock (_lock)
        {
            // Afbryder forsøg med udløbne sessioner
            AbortExpiredExperiments();

            // Tillader kun ét aktivt forsøg ad gangen
            if (_experiments.Any(e => e.IsActive))
            {
                throw new InvalidOperationException("Der findes allerede et aktivt forsøg.");
            }

            // Kontrollerer den tilhørende session
            if (!_sessionRepository.IsSessionActive(experiment.SessionId))
            {
                throw new InvalidOperationException("Sikkerhedssessionen er udløbet.");
            }

            var newExperiment = CopyExperiment(experiment);

            newExperiment.Id = _nextId;

            // Opretter en midlertidig liste
            var updatedExperiments = new List<Experiment>(_experiments)
                {
                    newExperiment
                };

            // Gemmer på disken før hukommelsen opdateres
            SaveExperiments(updatedExperiments);
            _experiments.Add(newExperiment);
            _nextId++;
            return CopyExperiment(newExperiment);
        }
    }
    
    // HENT ALLE FORSØG
    public List<Experiment> GetAll()
    {
        lock (_lock)
        {
            AbortExpiredExperiments();

            return _experiments
                .OrderByDescending(e => e.StartedAt)
                .Select(CopyExperiment)
                .ToList();
        }
    }

    // HENT FORSØG EFTER ID
    public Experiment? GetById(int id)
    {
        lock (_lock)
        {
            AbortExpiredExperiments();

            var experiment = _experiments.FirstOrDefault(e => e.Id == id);

            return experiment == null? null : CopyExperiment(experiment);
        }
    }
    
    // HENT AKTIVT FORSØG
    public Experiment? GetActiveExperiment()
    {
        lock (_lock)
        {
            AbortExpiredExperiments();

            var experiment = _experiments.FirstOrDefault(e => e.IsActive);

            return experiment == null? null : CopyExperiment(experiment);
        }
    }
    
    // OPDATER FORSØG
    public Experiment? Update(int id, Action<Experiment> updateAction)
    {
        lock (_lock)
        {
            AbortExpiredExperiments();

            var experiment = _experiments.FirstOrDefault(e => e.Id == id);

            if (experiment == null)
            {
                return null;
            }

            // Opretter en kopi før ændringerne
            var updatedExperiment = CopyExperiment(experiment);

            updateAction(updatedExperiment);

            int index = _experiments.IndexOf(experiment);

            var updatedExperiments = new List<Experiment>(_experiments);

            updatedExperiments[index] = updatedExperiment;

            // Gemmer permanent før hukommelsen ændres
            SaveExperiments(updatedExperiments);

            _experiments[index] = updatedExperiment;

            return CopyExperiment(updatedExperiment);
        }
    }
    
    // AFBRYD FORSØG MED UDLØBNE SESSIONER
    private void AbortExpiredExperiments()
    {
        var updatedExperiments = new List<Experiment>(_experiments);

        bool hasChanges = false;

        for (int i = 0; i < _experiments.Count; i++)
        {
            var experiment = _experiments[i];

            // Afsluttede forsøg ændres ikke
            if (!experiment.IsActive)
            {
                continue;
            }

            // Kontrollerer forsøgets sikkerhedssession
            if (!_sessionRepository.IsSessionActive(experiment.SessionId))
            {
                var interruptedExperiment = CopyExperiment(experiment);

                // Markerer forsøget som afbrudt
                interruptedExperiment.IsActive = false;

                interruptedExperiment.EndedAt = null;

                updatedExperiments[i] =
                    interruptedExperiment;

                hasChanges = true;
            }
        }

        if (hasChanges)
        {
            // Gemmer ændringerne permanent
            SaveExperiments(updatedExperiments);

            _experiments.Clear();

            _experiments.AddRange(updatedExperiments);
        }
    }
    
    //  KOPIER FORSØG
    private Experiment CopyExperiment(Experiment experiment)
    {
        // Forhindrer direkte ændringer af repositoryets data
        string json = JsonSerializer.Serialize(experiment);

        return JsonSerializer
            .Deserialize<Experiment>(json)!;
    }
}
