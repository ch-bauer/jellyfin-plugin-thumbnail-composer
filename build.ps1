param([string]$Configuration = 'Release')

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$project = Join-Path $root 'src/Jellyfin.Plugin.ThumbnailComposer/Jellyfin.Plugin.ThumbnailComposer.csproj'
$version = '1.0.2.0'
$publish = Join-Path $root 'publish'
$package = Join-Path $root 'package'
$dist = Join-Path $root 'dist'

node --test (Join-Path $root 'tests/composer.test.js')
if ($LASTEXITCODE -ne 0) { throw 'JavaScript tests failed.' }
dotnet publish $project -c $Configuration -o $publish
if ($LASTEXITCODE -ne 0) { throw 'Plugin build failed.' }

if (Test-Path -LiteralPath $package) { Remove-Item -LiteralPath $package -Recurse -Force }
New-Item -ItemType Directory -Path $package, $dist -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $publish 'Jellyfin.Plugin.ThumbnailComposer.dll') -Destination $package
Copy-Item -LiteralPath (Join-Path $root 'meta.json') -Destination $package
$archive = Join-Path $dist "thumbnail-composer_$version.zip"
Compress-Archive -Path (Join-Path $package '*') -DestinationPath $archive -Force
Write-Host "Created $archive"
Write-Host "MD5: $((Get-FileHash -LiteralPath $archive -Algorithm MD5).Hash.ToLowerInvariant())"
