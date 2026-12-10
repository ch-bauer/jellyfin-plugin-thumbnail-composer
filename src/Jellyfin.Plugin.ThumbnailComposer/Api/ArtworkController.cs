using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Providers;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Providers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.ThumbnailComposer.Api;

/// <summary>Fetches a selected provider image through Jellyfin so it can be drawn on a canvas.</summary>
[ApiController]
[Route("ThumbnailComposer")]
[Authorize(Policy = "RequiresElevation")]
public sealed class ArtworkController : ControllerBase
{
    private const int MaxImageBytes = 25 * 1024 * 1024;
    private static readonly HttpClient ImageClient = new(new HttpClientHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false
    })
    {
        Timeout = TimeSpan.FromSeconds(25)
    };

    private readonly ILibraryManager _libraryManager;
    private readonly IProviderManager _providerManager;

    public ArtworkController(ILibraryManager libraryManager, IProviderManager providerManager)
    {
        _libraryManager = libraryManager;
        _providerManager = providerManager;
    }

    [HttpGet("Artwork")]
    public async Task<IActionResult> GetArtwork(
        [FromQuery] Guid itemId,
        [FromQuery] ImageType type,
        [FromQuery] string imageUrl,
        CancellationToken cancellationToken)
    {
        if (itemId == Guid.Empty || type is not (ImageType.Backdrop or ImageType.Logo)
            || !Uri.TryCreate(imageUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
        {
            return BadRequest();
        }

        var item = _libraryManager.GetItemById(itemId);
        if (item is null)
        {
            return NotFound();
        }

        // Never fetch a caller-supplied URL unless it is an exact image offered
        // for this item and type by Jellyfin's configured image providers.
        var offered = await _providerManager.GetAvailableRemoteImages(
            item,
            new RemoteImageQuery(string.Empty)
            {
                ImageType = type,
                IncludeAllLanguages = true,
                IncludeDisabledProviders = true
            },
            cancellationToken).ConfigureAwait(false);
        if (!offered.Any(image => string.Equals(image.Url, imageUrl, StringComparison.Ordinal)))
        {
            return NotFound();
        }

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            using var response = await ImageClient.SendAsync(
                request, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
            {
                return StatusCode(StatusCodes.Status502BadGateway);
            }

            var contentType = response.Content.Headers.ContentType?.MediaType;
            if (contentType is not ("image/jpeg" or "image/png" or "image/webp" or "image/gif" or "image/avif"))
            {
                return StatusCode(StatusCodes.Status415UnsupportedMediaType);
            }

            if (response.Content.Headers.ContentLength > MaxImageBytes)
            {
                return StatusCode(StatusCodes.Status413PayloadTooLarge);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
            await using var output = new MemoryStream();
            var buffer = new byte[81920];
            int count;
            while ((count = await stream.ReadAsync(buffer, cancellationToken).ConfigureAwait(false)) != 0)
            {
                if (output.Length + count > MaxImageBytes)
                {
                    return StatusCode(StatusCodes.Status413PayloadTooLarge);
                }

                await output.WriteAsync(buffer.AsMemory(0, count), cancellationToken).ConfigureAwait(false);
            }

            return File(output.ToArray(), contentType);
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status502BadGateway);
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status504GatewayTimeout);
        }
    }
}
