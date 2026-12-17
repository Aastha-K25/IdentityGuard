using System.Collections.Concurrent;

namespace IdentityGuard.API.Repositories;

// Opbevarer medarbejdernes arbejdsdokumenter
public class DocumentRepository
{
    private readonly ConcurrentDictionary<int, string> _documents = new();

    // Henter medarbejderens dokument
    public string GetDocument(int userId)
    {
        return _documents.TryGetValue(userId, out var content)? content : string.Empty;
    }

    // Gemmer medarbejderens dokument
    public void SaveDocument(int userId, string content)
    {
        _documents[userId] = content;
    }
}