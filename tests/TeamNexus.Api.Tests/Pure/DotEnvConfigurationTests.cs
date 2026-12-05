using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Configuration.EnvironmentVariables;
using Microsoft.Extensions.Configuration.Json;
using Microsoft.Extensions.Configuration.Memory;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using TeamNexus.Api.Configuration;
using Xunit;

namespace TeamNexus.Api.Tests.Pure;

public sealed class DotEnvConfigurationTests
{
    [Fact]
    public void ParseLines_NormalizesDoubleUnderscoreAndHandlesQuotesCommentsAndExport()
    {
        var lines = new[]
        {
            "\uFEFF# Comment đầu file",
            "   ",
            "Jev__ProviderMode=Cascade # comment cuối dòng",
            "export Jev__CascadeConfidenceThreshold = 0.75",
            "Jev__LocalModelsDir=\"ml-models\"",
            "DeepSeek__Model='deepseek-chat' # giữ nguyên trong nháy đơn",
            "Jev__DecisionsPath=\"/api/alpha/decisions\"",
            "InvalidLineWithoutEquals",
            "=MissingKey",
            "Jev__ProviderMode=LocalOnly", // dòng sau ghi đè dòng trước
        };

        var parsed = DotEnvParser.ParseLines(lines);

        Assert.Equal("LocalOnly", parsed["Jev:ProviderMode"]);
        Assert.Equal("0.75", parsed["Jev:CascadeConfidenceThreshold"]);
        Assert.Equal("ml-models", parsed["Jev:LocalModelsDir"]);
        Assert.Equal("deepseek-chat", parsed["DeepSeek:Model"]);
        Assert.Equal("/api/alpha/decisions", parsed["Jev:DecisionsPath"]);
        Assert.Equal(5, parsed.Count);
    }

    [Fact]
    public void ParseLines_UnescapesDoubleQuotedSequences()
    {
        var parsed = DotEnvParser.ParseLines([
            @"Custom__Note=""line1\nline2\t\""quoted\""\\end""",
            @"Custom__Literal='keep\nliteral'",
        ]);

        Assert.Equal("line1\nline2\t\"quoted\"\\end", parsed["Custom:Note"]);
        Assert.Equal(@"keep\nliteral", parsed["Custom:Literal"]);
    }

    [Fact]
    public void FindInsertionIndex_PlacesDotEnvBeforeSecretsJsonAndAppEnvVars()
    {
        var sources = new List<IConfigurationSource>
        {
            new JsonConfigurationSource { Path = "appsettings.json" },
            new JsonConfigurationSource { Path = "appsettings.Development.json" },
            new JsonConfigurationSource { Path = "secrets.json" },
            new EnvironmentVariablesConfigurationSource(),
        };

        var index = DotEnvConfigurationExtensions.FindInsertionIndex(sources);

        Assert.Equal(2, index);
    }

    [Fact]
    public void FindInsertionIndex_FallsBackToBeforeAppEnvVarsWhenNoSecretsJson()
    {
        var sources = new List<IConfigurationSource>
        {
            new EnvironmentVariablesConfigurationSource { Prefix = "ASPNETCORE_" },
            new JsonConfigurationSource { Path = "appsettings.json" },
            new EnvironmentVariablesConfigurationSource(),
        };

        var index = DotEnvConfigurationExtensions.FindInsertionIndex(sources);

        Assert.Equal(2, index);
    }

    [Fact]
    public void AddRepoDotEnv_LoadsInDevelopment_OverridesAppSettings_AndYieldsToUserSecrets()
    {
        var tempRoot = CreateTempRepo(dotEnvContent: """
            Jev__ProviderMode=Cascade
            Jev__CascadeConfidenceThreshold=0.75
            Jev__ApiKey=should-not-override-user-secrets
            """);

        try
        {
            var apiDir = Path.Combine(tempRoot, "src", "TeamNexus.Api");
            var config = new ConfigurationManager();
            config.Sources.Clear();

            // Giả lập đúng thứ tự chuẩn của WebApplication.CreateBuilder:
            // appsettings -> secrets.json -> OS env
            config.Sources.Add(new MemoryConfigurationSource
            {
                InitialData = new Dictionary<string, string?>
                {
                    ["Jev:ProviderMode"] = "Cloud",
                    ["Jev:CascadeConfidenceThreshold"] = "0.85",
                },
            });

            var secretsPath = Path.Combine(tempRoot, "secrets.json");
            File.WriteAllText(secretsPath, """{"Jev:ApiKey": "real-secret-from-user-secrets"}""");
            config.Sources.Add(new JsonConfigurationSource
            {
                FileProvider = new PhysicalFileProvider(tempRoot),
                Path = "secrets.json",
                Optional = false,
            });

            var env = new StubHostEnvironment(Environments.Development, apiDir);
            var result = config.AddRepoDotEnv(env);

            Assert.True(result.Loaded);
            Assert.Equal(3, result.KeyCount);
            Assert.Equal("Cascade", config["Jev:ProviderMode"]);
            Assert.Equal("0.75", config["Jev:CascadeConfidenceThreshold"]);
            // User Secrets đứng sau .env nên luôn thắng nếu có key trùng:
            Assert.Equal("real-secret-from-user-secrets", config["Jev:ApiKey"]);
        }
        finally
        {
            Directory.Delete(tempRoot, recursive: true);
        }
    }

    [Fact]
    public void AddRepoDotEnv_SkipsInProductionAndWhenDisabled()
    {
        var tempRoot = CreateTempRepo("Jev__ProviderMode=LocalOnly");

        try
        {
            var apiDir = Path.Combine(tempRoot, "src", "TeamNexus.Api");

            // 1. Production environment => bỏ qua
            var prodConfig = new ConfigurationManager();
            var prodResult = prodConfig.AddRepoDotEnv(new StubHostEnvironment(Environments.Production, apiDir));
            Assert.False(prodResult.Loaded);
            Assert.Null(prodConfig["Jev:ProviderMode"]);

            // 2. Development nhưng TeamNexus:DisableDotEnv = true (như TeamNexusApiFactory) => bỏ qua
            var testConfig = new ConfigurationManager();
            testConfig.AddInMemoryCollection(new Dictionary<string, string?>
            {
                [DotEnvConfigurationExtensions.DisableSettingKey] = "true",
            });
            var testResult = testConfig.AddRepoDotEnv(new StubHostEnvironment(Environments.Development, apiDir));
            Assert.False(testResult.Loaded);
            Assert.Null(testConfig["Jev:ProviderMode"]);
        }
        finally
        {
            Directory.Delete(tempRoot, recursive: true);
        }
    }

    [Fact]
    public void FindRepoDotEnvPath_StopsAtSolutionBoundaryAndDoesNotReadParentDotEnv()
    {
        var outerDir = Path.Combine(Path.GetTempPath(), "tn-dotenv-outer-" + Guid.NewGuid().ToString("N"));
        var repoDir = Path.Combine(outerDir, "repo");
        var apiDir = Path.Combine(repoDir, "src", "TeamNexus.Api");
        Directory.CreateDirectory(apiDir);

        try
        {
            File.WriteAllText(Path.Combine(outerDir, ".env"), "Jev__ProviderMode=LocalOnly");
            File.WriteAllText(Path.Combine(repoDir, "TeamNexus.sln"), string.Empty);

            var resolved = DotEnvConfigurationExtensions.FindRepoDotEnvPath(apiDir);

            Assert.Null(resolved);
        }
        finally
        {
            Directory.Delete(outerDir, recursive: true);
        }
    }

    private static string CreateTempRepo(string dotEnvContent)
    {
        var root = Path.Combine(Path.GetTempPath(), "tn-dotenv-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(root, "src", "TeamNexus.Api"));
        File.WriteAllText(Path.Combine(root, "TeamNexus.sln"), string.Empty);
        File.WriteAllText(Path.Combine(root, ".env"), dotEnvContent);
        return root;
    }

    private sealed class StubHostEnvironment(string environmentName, string contentRootPath) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = environmentName;
        public string ApplicationName { get; set; } = "TeamNexus.Api.Tests";
        public string ContentRootPath { get; set; } = contentRootPath;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
