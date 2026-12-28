# Aether Pilot — Windows Quick Installer
# Usage: irm https://raw.githubusercontent.com/Haikalfnda/Aether-Pilot/main/scripts/install.ps1 | iex

$ErrorActionPreference = 'Stop'

Write-Host "`n  ⚡ Installing Aether Pilot (Multi-AI Desktop Copilot)...`n" -ForegroundColor Cyan

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "Error: Git is required. Download from https://git-scm.com/" -ForegroundColor Red
    exit 1
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "Error: Node.js 20+ is required. Download from https://nodejs.org/" -ForegroundColor Red
    exit 1
}

$InstallDir = Join-Path $env:LOCALAPPDATA "AetherPilot"

if (Test-Path (Join-Path $InstallDir ".git")) {
    Write-Host "Updating existing Aether Pilot installation in $InstallDir..." -ForegroundColor Yellow
    Push-Location $InstallDir
    git pull origin main
} else {
    Write-Host "Cloning Aether Pilot to $InstallDir..." -ForegroundColor Cyan
    git clone https://github.com/Haikalfnda/Aether-Pilot.git $InstallDir
    Push-Location $InstallDir
}

Write-Host "Installing dependencies..." -ForegroundColor Cyan
npm install

Write-Host "Building Aether Pilot..." -ForegroundColor Cyan
npm run icons
npm run build

# Create Desktop launcher (.cmd + .lnk shortcut)
$LauncherCmd = Join-Path $InstallDir "Launch-Aether-Pilot.cmd"
@"
@echo off
cd /d "$InstallDir"
start "" npx electron .
"@ | Set-Content -Path $LauncherCmd -Encoding ASCII

$Desktop = [Environment]::GetFolderPath('Desktop')
$ShortcutPath = Join-Path $Desktop "Aether Pilot.lnk"
$WScript = New-Object -ComObject WScript.Shell
$Shortcut = $WScript.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $LauncherCmd
$Shortcut.WorkingDirectory = $InstallDir
$Shortcut.IconLocation = Join-Path $InstallDir "assets\icon.ico"
$Shortcut.WindowStyle = 7
$Shortcut.Save()

Pop-Location

Write-Host "`n  ✅ Aether Pilot installed successfully!" -ForegroundColor Green
Write-Host "  Desktop shortcut created: $ShortcutPath" -ForegroundColor Gray
Write-Host "  Launching Aether Pilot now...`n" -ForegroundColor Cyan

Start-Process $LauncherCmd
