
using System.Security.Claims;
using System.Threading.RateLimiting;
using IdentityGuard.API.Services;
using IdentityGuard.API.Repositories;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;

var builder = WebApplication.CreateBuilder(args);  //Oprettelse af applikationen



// REGISTRERING AF SERVICES
builder.Services.AddControllers(); // Gør det muligt at anvende mine API-controllers
builder.Services.AddEndpointsApiExplorer(); //Indsamler inofrmation om mine endpints
builder.Services.AddSwaggerGen(); //generere dokumentationen til swagger

// Biometrisk registrering og verificering
builder.Services.AddScoped<EnrollmentService>();
builder.Services.AddScoped<VerificationService>();
builder.Services.AddSingleton<BiometricProfileRepository>();

// Medarbejdere og sikkerhedssessioner
builder.Services.AddSingleton<EmployeeRepository>();
builder.Services.AddSingleton<SessionSecurityRepository>();
builder.Services.AddSingleton<SessionSecurityService>();

// Arbejdsdokumenter
builder.Services.AddSingleton<DocumentRepository>();

// Forsøgsregistrering
builder.Services.AddSingleton<ExperimentRepository>();
builder.Services.AddSingleton<ExperimentService>();



// CORS
// Tilladte frontend-adresser
var allowedOrigins = new[]
{
    "http://localhost:5500",
    "http://127.0.0.1:5500"
};

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
    {
        policy
            .WithOrigins(allowedOrigins) //angiver tilladte freontend-orgins
            .AllowAnyHeader() //Tillader alle request-headers
            .AllowAnyMethod() //Tillader alle HTTP-metoder
            .AllowCredentials(); //Tillader requests med fx autentifikationscookie
    });
});


// RATE LIMITING
builder.Services.AddRateLimiter(options =>
{
    // HTTP 429 ved for mange requests
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Begrænser loginforsøg pr. IP-adresse
    options.AddPolicy("LoginPolicy", context =>
    {
        var ipAddress = context.Connection.RemoteIpAddress?.ToString()
                        ?? "unknown";

        return RateLimitPartition.GetFixedWindowLimiter(ipAddress, _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });

    // Begrænser genautentifikationsforsøg pr. bruger
    options.AddPolicy("ReauthenticationPolicy", context =>
    {
        var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier)
                     ?? context.Connection.RemoteIpAddress?.ToString()
                     ?? "unknown";

        return RateLimitPartition.GetFixedWindowLimiter(userId, _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });

    // Returnerer en forståelig fejlbesked
    options.OnRejected = async (context, cancellationToken) =>
    {
        await context.HttpContext.Response.WriteAsJsonAsync(
            new
            {
                Message =
                    "For mange forsøg. Vent lidt, og prøv igen."
            },
            cancellationToken: cancellationToken
        );
    };
});


// COOKIE-BASERET AUTENTIFIKATION
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        // Beskytter autentifikationscookien
        options.Cookie.Name = "IdentityGuard.Auth";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Strict;
        options.Cookie.IsEssential = true;

        // HTTP tillades kun i udviklingsmiljøet
        options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest
                : CookieSecurePolicy.Always;

        // Sessionen udløber efter 30 minutter
        options.ExpireTimeSpan = TimeSpan.FromMinutes(30);
        options.SlidingExpiration = false;

        
        // CENTRAL SESSIONSVALIDERING
        options.Events.OnValidatePrincipal = async context =>
        {
            var userIdClaim = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);

            var sessionId = context.Principal?.FindFirstValue("SessionId");

            var sessionRepository = context.HttpContext.RequestServices.GetRequiredService<SessionSecurityRepository>();

            // Kontrollerer brugerens claims
            if (!int.TryParse(userIdClaim, out int userId) || string.IsNullOrWhiteSpace(sessionId))
            {
                context.RejectPrincipal();
                await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                return;
            }

            // Kontrollerer den serverbaserede session
            var session = sessionRepository.GetById(sessionId);

            if (session == null || session.UserId != userId)
            {
                context.RejectPrincipal();

                await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            }
        };


        // Returnerer HTTP 401 frem for redirect
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };

        // Returnerer HTTP 403 ved manglende adgang
        options.Events.OnRedirectToAccessDenied = context =>
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;

            return Task.CompletedTask;
        };
    });

builder.Services.AddAuthorization();

//  OPBYGNING AF WEB API
var app = builder.Build();

// Swagger anvendes kun under udvikling
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

// ROUTING OG CORS
app.UseRouting();

app.UseCors("FrontendPolicy");

// SIKKERHEDSMIDDLEWARE
app.Use(async (context, next) =>
{
    // Forhindrer MIME-type sniffing
    context.Response.Headers["X-Content-Type-Options"] =
        "nosniff";

    // Forhindrer indlejring i fremmede frames
    context.Response.Headers["X-Frame-Options"] =
        "DENY";

    // Begrænser videregivelse af URL-oplysninger
    context.Response.Headers["Referrer-Policy"] =
        "no-referrer";

    if (context.Request.Path.StartsWithSegments("/api"))
    {
        // Følsomme API-responses må ikke caches
        context.Response.Headers["Cache-Control"] =
            "no-store";

        context.Response.Headers["Pragma"] =
            "no-cache";

        // Kontrollerer oprindelsen af requests,
        // som kan ændre data på serveren
        bool changesData =
            HttpMethods.IsPost(context.Request.Method) ||
            HttpMethods.IsPut(context.Request.Method) ||
            HttpMethods.IsPatch(context.Request.Method) ||
            HttpMethods.IsDelete(context.Request.Method);

        if (changesData)
        {
            var origin =
                context.Request.Headers["Origin"].ToString();

            var apiOrigin =
                $"{context.Request.Scheme}://" +
                $"{context.Request.Host}";

            // Afviser requests fra ukendte browser-origins
            if (!string.IsNullOrEmpty(origin) && !allowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase) &&
                !string.Equals(origin, apiOrigin, StringComparison.OrdinalIgnoreCase))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;

                await context.Response.WriteAsJsonAsync(
                    new
                    {
                        Message = "Requestens oprindelse er ikke tilladt."
                    });

                return;
            }
        }
    }

    await next();
});

app.UseAuthentication(); // Identificerer brugeren

app.UseRateLimiter(); // Begrænser gentagne requests på valgte endpoints

app.UseAuthorization(); // Kontrollerer brugerens adgang

app.MapControllers();

app.Run(); // Starter Web API
