# Builds dist\LarpcordSetup.exe from a clean checkout.
#   .\build-installer.ps1            build the installer
#   .\build-installer.ps1 -Publish   build and publish a GitHub release (needs $env:GH_TOKEN)
param([switch]$Publish)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host 'Installing dependencies...' -ForegroundColor Magenta
npm ci
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host 'Checking sources...' -ForegroundColor Magenta
npm run check
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($Publish) {
  if (-not $env:GH_TOKEN) { throw 'Set $env:GH_TOKEN to publish a release.' }
  Write-Host 'Building and publishing...' -ForegroundColor Magenta
  npx electron-builder --win nsis --publish always
} else {
  Write-Host 'Building installer...' -ForegroundColor Magenta
  npx electron-builder --win nsis --publish never
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host "Done: $(Join-Path $PSScriptRoot 'dist\LarpcordSetup.exe')" -ForegroundColor Green
