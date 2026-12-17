
using System.Collections.Concurrent;
using IdentityGuard.API.Models;

namespace IdentityGuard.API.Repositories;

public class SessionSecurityRepository
{
    // Trådsikker opbevaring af sikkerhedssessioner
    private readonly ConcurrentDictionary<string, SessionSecurity> _sessions = new();

    // Opbevarer sessionernes udløbstidspunkter
    private readonly ConcurrentDictionary<string, DateTime> _expirationTimes = new();

    // Sessionens maksimale levetid
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromMinutes(30);

    // OPRET SIKKERHEDSSESSION
    public SessionSecurity Create(int userId)
    {
        if (userId <= 0)
        {
            throw new ArgumentException("Ugyldigt bruger-ID.");
        }

        // Fjerner tidligere udløbne sessioner
        RemoveExpiredSessions();

        var session = new SessionSecurity
        {
            SessionId = Guid.NewGuid().ToString(),
            UserId = userId,
            State = SecurityState.Trusted,
            ConsecutiveDeviations = 0,
            LastStateChange = DateTime.UtcNow
        };

        // Registrerer sessionens udløbstidspunkt
        _expirationTimes[session.SessionId] = DateTime.UtcNow.Add(SessionLifetime);

        // Gemmer sikkerhedssessionen
        _sessions[session.SessionId] = session;

        return session;
    }
    
    // HENT SIKKERHEDSSESSION
   
    public SessionSecurity? GetById(string sessionId)
    {
        if (string.IsNullOrWhiteSpace(sessionId))
        {
            return null;
        }

        // Kontrollerer, om sessionen eksisterer
        if (!_sessions.TryGetValue(sessionId, out var session))
        {
            return null;
        }

        // Kontrollerer sessionens udløbstidspunkt
        if (!_expirationTimes.TryGetValue(sessionId, out var expirationTime) || DateTime.UtcNow >= expirationTime)
        {
            // Fjerner den udløbne session
            Remove(sessionId);

            return null;
        }

        return session;
    }

    
    // FJERN SIKKERHEDSSESSION
    public void Remove(string sessionId)
    {
        // Fjerner sessionen fra hukommelsen
        _sessions.TryRemove(sessionId, out _);

        // Fjerner det tilhørende udløbstidspunkt
        _expirationTimes.TryRemove(sessionId, out _);
    }
    
    // FJERN UDLØBNE SESSIONER
    public void RemoveExpiredSessions()
    {
        var currentTime = DateTime.UtcNow;

        foreach (var expiration in _expirationTimes)
        {
            // Kontrollerer, om sessionen er udløbet
            if (currentTime >= expiration.Value)
            {
                Remove(expiration.Key);
            }
        }
    }
    
    // KONTROLLER SESSIONENS GYLDIGHED
    public bool IsSessionActive(string sessionId)
    {
        return GetById(sessionId) != null;
    }
}
