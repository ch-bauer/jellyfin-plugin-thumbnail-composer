using System.Reflection;

namespace Jellyfin.Plugin.ThumbnailComposer.Services;

public static class TransformationPatches
{
    public static string IndexHtml(PatchRequestPayload payload)
    {
        string html = payload.Contents ?? string.Empty;
        const string marker = "<!-- Thumbnail Composer -->";
        int headEnd = html.LastIndexOf("</head>", StringComparison.OrdinalIgnoreCase);
        if (headEnd < 0 || html.Contains(marker, StringComparison.Ordinal))
        {
            return html;
        }

        string css = ReadResource("Web.thumbnailcomposer.css");
        string js = ReadResource("Web.thumbnailcomposer.js");
        return html.Insert(headEnd, $"\n{marker}\n<style>\n{css}\n</style>\n<script>\n{js}\n</script>\n");
    }

    private static string ReadResource(string suffix)
    {
        string name = "Jellyfin.Plugin.ThumbnailComposer." + suffix;
        using Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)
            ?? throw new InvalidOperationException($"Missing embedded resource: {name}");
        using StreamReader reader = new(stream);
        return reader.ReadToEnd();
    }
}
