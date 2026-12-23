# Validates the pack and builds dist/ChestOrganizer.mcaddon.
# Usage: ./.github/scripts/build.ps1 [-Tag v1.2.1]
param(
    [string]$Tag = ''
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$packFiles = @('manifest.json', 'pack_icon.png', 'LICENSE')

$manifest = Get-Content (Join-Path $root 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $manifest.header.version -join '.'

foreach ($module in $manifest.modules) {
    if (($module.version -join '.') -ne $version) {
        throw "Module version $($module.version -join '.') does not match pack version $version in manifest.json"
    }
    if ($module.entry -and -not (Test-Path (Join-Path $root $module.entry))) {
        throw "Script entry '$($module.entry)' in manifest.json does not exist"
    }
}
if ($Tag -and $Tag -ne "v$version") {
    throw "Tag '$Tag' does not match manifest.json version. Expected 'v$version'"
}

$files = @($packFiles | ForEach-Object { Get-Item (Join-Path $root $_) })
$files += @(Get-ChildItem (Join-Path $root 'scripts') -Recurse -File)

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$output = Join-Path $dist 'ChestOrganizer.mcaddon'
if (Test-Path $output) { Remove-Item $output }

# Entries are added one by one because zip paths must use forward slashes on every platform
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($output, 'Create')
try {
    foreach ($file in $files) {
        $relative = $file.FullName.Substring($root.Length + 1).Replace('\', '/')
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, "ChestOrganizer/$relative")
    }
} finally {
    $zip.Dispose()
}

Write-Host "Built $output (version $version)"
