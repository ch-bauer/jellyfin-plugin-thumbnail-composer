using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json;
using MediaBrowser.Model.Tasks;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.ThumbnailComposer.Services;

public sealed class StartupService : IScheduledTask
{
    private readonly ILogger<StartupService> _logger;

    public StartupService(ILogger<StartupService> logger)
    {
        _logger = logger;
    }

    public string Name => "Thumbnail Composer Startup";
    public string Key => "Jellyfin.Plugin.ThumbnailComposer.Startup";
    public string Description => "Adds the thumbnail composer to Jellyfin Web's image editor.";
    public string Category => "Startup Services";

    public Task ExecuteAsync(IProgress<double> progress, CancellationToken cancellationToken)
    {
        Assembly? assembly = AssemblyLoadContext.All.SelectMany(context => context.Assemblies)
            .FirstOrDefault(candidate => candidate.FullName?.Contains(".FileTransformation", StringComparison.Ordinal) == true);
        MethodInfo? register = assembly?.GetType("Jellyfin.Plugin.FileTransformation.PluginInterface")
            ?.GetMethod("RegisterTransformation");
        if (register == null || register.GetParameters().Length != 1)
        {
            _logger.LogWarning("File Transformation is required for Thumbnail Composer. Install and enable it, then restart Jellyfin.");
            return Task.CompletedTask;
        }

        string json = JsonSerializer.Serialize(new
        {
            id = "37251a3a-44f4-4881-ab0c-1586567a1d9f",
            fileNamePattern = "index.html",
            callbackAssembly = GetType().Assembly.FullName,
            callbackClass = typeof(TransformationPatches).FullName,
            callbackMethod = nameof(TransformationPatches.IndexHtml)
        });
        Type argumentType = register.GetParameters()[0].ParameterType;
        MethodInfo? parse = argumentType.GetMethod("Parse", new[] { typeof(string) });
        if (parse == null)
        {
            _logger.LogWarning("File Transformation registration format is not supported by this plugin.");
            return Task.CompletedTask;
        }

        object? argument = parse.Invoke(null, new object?[] { json });
        register.Invoke(null, new[] { argument });
        _logger.LogInformation("Thumbnail Composer web transformation registered.");
        return Task.CompletedTask;
    }

    public IEnumerable<TaskTriggerInfo> GetDefaultTriggers()
    {
        yield return new TaskTriggerInfo { Type = TaskTriggerInfoType.StartupTrigger };
    }
}
