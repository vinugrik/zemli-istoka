# Publish only the built site (no source code).
#
# Builds the PWA and copies the ready files into a separate folder that is a git
# repository for the public site. Sources, docs and the game catalog stay local.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File tools\publish-site.ps1 -RepoDir C:\ai\pult-site
#   powershell -ExecutionPolicy Bypass -File tools\publish-site.ps1 -RepoDir C:\ai\pult-site -Push
#
# ASCII only on purpose: Windows PowerShell 5.1 reads BOM-less scripts as ANSI.

param(
  [Parameter(Mandatory = $true)][string]$RepoDir,
  [switch]$Push,
  [switch]$SkipBuild,
  [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'app'
$dist = Join-Path $app 'dist'

if (-not (Test-Path $app)) { throw "App folder not found: $app" }

if (-not $SkipBuild) {
  Write-Host 'Building app...'
  Push-Location $app
  $oldTemp = $env:TEMP
  $oldTmp = $env:TMP
  try {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) { throw 'Node.js not found in PATH. Install Node.js or run "npm run build" in app folder.' }
    # esbuild works with temporary files; keep them inside the project so build
    # never depends on system temp permissions.
    $tempDir = Join-Path $app '.tmp'
    New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
    $env:TEMP = $tempDir
    $env:TMP = $tempDir
    if (-not $SkipTests) {
      Write-Host 'Running tests...'
      & $nodeCmd.Source 'node_modules\vitest\vitest.mjs' run
      if ($LASTEXITCODE -ne 0) { throw 'Tests failed - build was not published' }
    }
    & $nodeCmd.Source 'node_modules\vite\bin\vite.js' build
    if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
  } finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
    Pop-Location
  }
}

if (-not (Test-Path $dist)) { throw "No build output: $dist" }

if (-not (Test-Path $RepoDir)) {
  New-Item -ItemType Directory -Path $RepoDir | Out-Null
  Write-Host "Created folder: $RepoDir"
}

Get-ChildItem -Path $RepoDir -Force | Where-Object { $_.Name -ne '.git' } | ForEach-Object {
  Remove-Item $_.FullName -Recurse -Force
}

Copy-Item -Path (Join-Path $dist '*') -Destination $RepoDir -Recurse -Force
New-Item -ItemType File -Path (Join-Path $RepoDir '.nojekyll') -Force | Out-Null
# Просим поисковые системы не индексировать сайт: это не защита, но меньше публичности.
Set-Content -Path (Join-Path $RepoDir 'robots.txt') -Value "User-agent: *`nDisallow: /`n" -Encoding ascii -NoNewline

$size = [math]::Round(((Get-ChildItem $RepoDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 2)
Write-Host "Copied: $size MB to $RepoDir"

if (Test-Path (Join-Path $RepoDir '.git')) {
  Push-Location $RepoDir
  try {
    git add -A
    $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
    git commit -m "Pult: build $stamp" | Out-Host
    if ($Push) {
      git push | Out-Host
      Write-Host 'Pushed. GitHub Pages will update within a minute.'
    } else {
      Write-Host 'Commit created. Run "git push" in the repo folder to publish.'
    }
  } finally {
    Pop-Location
  }
} else {
  Write-Host "No git repository in $RepoDir. Files are copied only; init a repository and push."
}
