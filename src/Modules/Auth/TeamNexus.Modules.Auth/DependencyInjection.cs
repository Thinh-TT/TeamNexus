using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;
using TeamNexus.Modules.Auth.Endpoints;
using TeamNexus.Modules.Auth.Options;
using TeamNexus.Modules.Auth.Services;
using TeamNexus.Persistence;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;
using TeamNexus.Shared.Endpoints;
using AspNet.Security.OAuth.GitHub;

namespace TeamNexus.Modules.Auth;

/// <summary>
/// DI registration entry point for the Auth module (modular monolith pattern):
/// persistence (single DbContext), ASP.NET Core Identity, JWT bearer auth that reads
/// the access token from an HttpOnly cookie, OAuth providers (GitHub now, Google later)
/// and authorization policies (Phase 1 §3).
/// </summary>
public static class DependencyInjection
{
    public static IServiceCollection AddAuthModule(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        // Single DbContext + migration chain shared by all modules.
        services.AddTeamNexusPersistence(configuration);

        services.AddHttpContextAccessor();

        // ---- Cookie transport options (Phase 8 D7) --------------------------
        // One value drives BOTH the auth cookies and the antiforgery cookie below, so a split
        // deployment (cross-site frontend/API) switches the whole cookie contract with one setting.
        services.AddOptions<AuthOptions>()
            .Bind(configuration.GetSection(AuthOptions.SectionName))
            .Validate(
                o => Enum.IsDefined(o.CookieSameSite),
                "Auth:CookieSameSite must be one of Lax|Strict|None|Unspecified.")
            .ValidateOnStart();

        // ---- JWT options ---------------------------------------------------
        services.AddOptions<JwtOptions>()
            .Bind(configuration.GetSection(JwtOptions.SectionName))
            .Validate(o =>
                !string.IsNullOrWhiteSpace(o.SigningKey)
                && Encoding.UTF8.GetByteCount(o.SigningKey) >= 32,
                "Jwt:SigningKey must be at least 32 bytes. Set it via User Secrets.")
            .ValidateOnStart();

        // ---- ASP.NET Core Identity (users/roles backed by TeamNexusDbContext) --
        services.AddIdentityCore<ApplicationUser>(options =>
            {
                options.User.RequireUniqueEmail = true;
                options.SignIn.RequireConfirmedEmail = false;
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<TeamNexusDbContext>();

        // ---- Authentication -------------------------------------------------
        var jwtOptions = configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>()
            ?? new JwtOptions();

        // Same instance the antiforgery block below reads: one setting, one cookie contract.
        var authOptions = configuration.GetSection(AuthOptions.SectionName).Get<AuthOptions>()
            ?? new AuthOptions();

        var authBuilder = services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            // Access token travels in an HttpOnly cookie; the JwtBearer middleware
            // picks it up from there instead of the Authorization header.
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = jwtOptions.Issuer,
                    ValidateAudience = true,
                    ValidAudience = jwtOptions.Audience,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(
                        Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(1),
                };

                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        // Primary: JWT in the HttpOnly cookie (REST calls).
                        var token = context.Request.Cookies[AuthConstants.AccessTokenCookie];

                        // SignalR: browser WebSocket clients cannot set the Authorization
                        // header, so the standard SignalR pattern passes the token as the
                        // access_token query parameter. Accept it for /hubs/* only so REST
                        // tokens never leak into URLs/logs.
                        if (string.IsNullOrEmpty(token)
                            && context.Request.Path.StartsWithSegments("/hubs"))
                        {
                            token = context.Request.Query["access_token"];
                        }

                        if (!string.IsNullOrEmpty(token))
                        {
                            context.Token = token;
                        }

                        return Task.CompletedTask;
                    },
                };
            })
            // Temporary cookie used only inside the external OAuth login flow.
            .AddCookie(AuthConstants.ExternalScheme, options =>
            {
                options.Cookie.Name = ".TeamNexus.External";
                options.Cookie.HttpOnly = true;
                options.Cookie.SameSite = SameSiteMode.Lax;
                options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
                options.ExpireTimeSpan = TimeSpan.FromMinutes(15);
                options.SlidingExpiration = true;
                options.Events = new CookieAuthenticationEvents
                {
                    OnRedirectToLogin = ctx =>
                    {
                        ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                        return Task.CompletedTask;
                    },
                    OnRedirectToAccessDenied = ctx =>
                    {
                        ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                        return Task.CompletedTask;
                    },
                };
            });

        // ---- OAuth providers (Phase 1 §3.1) ----------------------------------
        // Each provider registers only when its credentials are configured, so the
        // app still boots with a subset (login/{provider} answers 400 otherwise).
        var frontendBaseUrl = (configuration["Frontend:BaseUrl"] ?? "http://localhost:5173").TrimEnd('/');
        var githubClientId = configuration["Authentication:GitHub:ClientId"]?.Trim();
        var githubClientSecret = configuration["Authentication:GitHub:ClientSecret"]?.Trim();

        if (!string.IsNullOrWhiteSpace(githubClientId) && !string.IsNullOrWhiteSpace(githubClientSecret))
        {
            authBuilder.AddGitHub(options =>
            {
                options.ClientId = githubClientId;
                options.ClientSecret = githubClientSecret;
                options.SignInScheme = AuthConstants.ExternalScheme;
                options.CallbackPath = AuthConstants.GitHubCallbackPath;
                options.Scope.Add("user:email"); // private e-mail addresses

                // The provider handler does not surface the avatar; map it ourselves
                // (JSON key "avatar_url" from GitHub's /user endpoint).
                options.ClaimActions.MapJsonKey("urn:github:avatar", "avatar_url");

                options.Events.OnRemoteFailure = context =>
                {
                    var logger = context.HttpContext.RequestServices
                        .GetRequiredService<ILoggerFactory>()
                        .CreateLogger("TeamNexus.Modules.Auth.OAuthRemoteFailure");
                    logger.LogWarning(context.Failure, "External OAuth remote failure for scheme {Scheme}.", context.Scheme.Name);
                    context.Response.Redirect($"{frontendBaseUrl}/login?auth=error");
                    context.HandleResponse();
                    return Task.CompletedTask;
                };
            });
        }

        var googleClientId = configuration["Authentication:Google:ClientId"]?.Trim();
        var googleClientSecret = configuration["Authentication:Google:ClientSecret"]?.Trim();

        if (!string.IsNullOrWhiteSpace(googleClientId) && !string.IsNullOrWhiteSpace(googleClientSecret))
        {
            authBuilder.AddGoogle(options =>
            {
                options.ClientId = googleClientId;
                options.ClientSecret = googleClientSecret;
                options.SignInScheme = AuthConstants.ExternalScheme;
                options.CallbackPath = AuthConstants.GoogleCallbackPath;
                options.Scope.Add("email");
                options.Scope.Add("profile");

                // GoogleOptions maps name/email but NOT the profile picture
                // (verified against dotnet/aspnetcore release/10.0 GoogleOptions.cs),
                // so map "picture" from the userinfo endpoint explicitly.
                options.ClaimActions.MapJsonKey("urn:google:picture", "picture");

                options.Events.OnRemoteFailure = context =>
                {
                    var logger = context.HttpContext.RequestServices
                        .GetRequiredService<ILoggerFactory>()
                        .CreateLogger("TeamNexus.Modules.Auth.OAuthRemoteFailure");
                    logger.LogWarning(context.Failure, "External OAuth remote failure for scheme {Scheme}.", context.Scheme.Name);
                    context.Response.Redirect($"{frontendBaseUrl}/login?auth=error");
                    context.HandleResponse();
                    return Task.CompletedTask;
                };
            });
        }

        // ---- Authorization policies (Phase 9 — simplified role architecture) -----------
        // SystemAdminPolicy: Identity role = "Admin" — for platform-level admin endpoints only.
        // All workspace-level endpoints use plain .RequireAuthorization() (authenticated user)
        // and enforce workspace_members.role inside the service layer (WorkspaceAccess).
        services.AddAuthorization(options =>
        {
            options.AddPolicy(AuthConstants.SystemAdminPolicy, policy =>
                policy.RequireClaim(ClaimTypes.Role, "Admin"));
        });

        // ---- Anti-CSRF -------------------------------------------------------
        services.AddAntiforgery(options =>
        {
            options.HeaderName = AuthConstants.XsrfRequestHeader;
            options.Cookie.Name = "TeamNexus.Antiforgery";
            options.Cookie.HttpOnly = true;
            // Must match the auth cookies (Phase 8 D7): if the antiforgery cookie stays Lax while the
            // session crosses sites, every POST/PUT/DELETE answers 403 on production while local
            // development stays green — the hardest kind of regression to spot.
            options.Cookie.SameSite = authOptions.CookieSameSite;
            options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        });

        // ---- App services ----------------------------------------------------
        services.AddSingleton<JwtService>();
        services.AddScoped<AuthService>();
        services.AddScoped<TokenCookieService>();
        services.AddTransient<AntiforgeryValidationEndpointFilter>();

        return services;
    }
}
