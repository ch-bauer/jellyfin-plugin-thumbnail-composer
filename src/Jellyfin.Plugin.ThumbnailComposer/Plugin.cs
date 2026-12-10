using Jellyfin.Plugin.ThumbnailComposer.Configuration;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.ThumbnailComposer;

public sealed class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
    }

    public override string Name => "Thumbnail Composer";

    public override Guid Id => Guid.Parse("3cc6ccaa-1c11-4929-b70e-e11807bbfe4c");

    public override string Description => "Create an item's thumbnail from a backdrop and a freely positioned logo in Jellyfin Web.";

    public IEnumerable<PluginPageInfo> GetPages()
    {
        yield return new PluginPageInfo
        {
            Name = "ThumbnailComposer",
            EmbeddedResourcePath = GetType().Namespace + ".Configuration.config.html"
        };
    }
}
