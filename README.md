<div align="center">
  <img src="images/icon.png" alt="Thumbnail Composer icon" width="128" />
  <h1>Thumbnail Composer for Jellyfin (Proof of Concept)</h1>
</div>

> [!CAUTION]
> **This is a proof of concept, written with AI.** It is provided for testing, with no
> guarantee of support, bug fixes or troubleshooting. Test it before relying on it on a
> production server.

Thumbnail Composer adds **Compose thumbnail** to Jellyfin Web's **Edit images / Bilder bearbeiten** dialog. It creates a standard Jellyfin **Thumb / Miniaturansicht** image for the selected item.

## Use

1. Open a movie, series, season, or other item in Jellyfin Web and choose **Edit images**.
2. Select **Compose thumbnail**. The image editor closes and the composer opens in its place.
3. Choose a backdrop and a logo from Jellyfin's artwork provider results. You can also use images already saved on the item, upload either image from your device, or enter an image URL.
4. Drag or click the preview to position the logo. Use arrow keys for fine movement and the slider to change its size.
5. Select **Save as thumbnail**. Reopen **Edit images** to see the new Thumb card.

The output is a 1920 × 1080 JPEG. The original backdrop and logo are not changed. Saving a new thumbnail updates the item's existing Thumb image if it has one. The browser sends the generated image through Jellyfin's normal image upload API; no media file is modified.

Artwork chosen from Jellyfin's provider list is fetched by the Jellyfin server and loaded through the plugin, avoiding browser image-host restrictions. A directly entered image URL still needs browser image access (CORS). If a direct URL cannot be loaded, download the image and use the file upload option.

## Requirements

- Jellyfin 10.11.11 / .NET 9.
- [File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation) installed and enabled. This plugin adds the button to Jellyfin Web without changing `index.html` on disk.
- Permission to edit the item's images.

## Install

Add the plugin repository URL in **Dashboard → Plugins → Repositories**:

```text
https://raw.githubusercontent.com/ch-bauer/jellyfin-plugin-thumbnail-composer/main/manifest.json
```

Install **Thumbnail Composer**, restart Jellyfin, and refresh the browser. Install File Transformation first if it is not already present.

For a manual install, extract `thumbnail-composer_1.0.2.0.zip` into its own folder under Jellyfin's `plugins` directory, then restart Jellyfin.

Common plugin directories are `/config/plugins/` in the official Docker image and
`%ProgramData%\Jellyfin\Server\plugins\` on Windows.

## Build

With the .NET 9 SDK and Node.js installed, run `./build.ps1`. The package is written to `dist/`.

GitHub Actions builds and tests every push. A matching `v*` tag creates a release zip
and updates the checksum in `manifest.json`.

## How it works

At Jellyfin startup, the plugin registers an `index.html` transformation with File
Transformation. The injected browser script adds a composer control to Jellyfin Web's
existing image editor. It retrieves both the item's saved images and Jellyfin's available
remote Backdrop and Logo artwork through the Jellyfin API. Selected provider images are fetched by the plugin only after Jellyfin confirms they belong to the item's provider list. The browser combines the selected sources on a canvas, then uploads the finished
JPEG as image type `Thumb` using Jellyfin's normal image upload method.

The plugin does not change Jellyfin Web files on disk and does not run an external
image-processing service.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
