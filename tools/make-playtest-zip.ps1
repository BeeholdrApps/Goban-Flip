# Makes the zip to send to play testers: only the game and the feedback form.
# Run it again after changing the game (and make-feedback-form.ps1 first, if the form changed).

param([string]$Out = (Join-Path $PSScriptRoot '..\..\goban-flip-playtest.zip'))

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$game = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$files = 'index.html', 'style.css', 'store.js', 'rules.js', 'levels.js', 'levels13.js', 'sound.js', 'view.js', 'game.js', 'screens.js', 'vendor/three.js', 'feedback-form.pdf'
foreach ($f in $files) { if (-not (Test-Path (Join-Path $game $f))) { throw "Missing: $f" } }

$path = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
if (Test-Path $path) { Remove-Item $path }
$zip = [IO.Compression.ZipFile]::Open($path, 'Create')
try {
  foreach ($f in $files) {
    # Forward slashes, so it also unpacks into a folder on a Mac
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $game $f), "Goban Flip/$f")
  }
} finally { $zip.Dispose() }
"Made $path"
