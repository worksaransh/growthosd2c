# Makes the Windows shortcuts that start the Command Center (see scripts/app.mjs):
#   Desktop      "D2C Command Center"                   starts what isn't running and opens the app's window
#   Start menu   "D2C Command Center" and "Stop D2C Command Center"
# Optionally, shortcuts that start it in the background when you sign in to Windows (no window opens):
#   npm run app:shortcuts -- -Autostart on      (turn it off again with -Autostart off)
# To remove every shortcut this makes:
#   npm run app:shortcuts -- -Action remove
param(
  [ValidateSet("create", "remove")] [string]$Action = "create",
  [ValidateSet("", "on", "off")] [string]$Autostart = ""
)
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source
$icon = Join-Path $root "public\icons\app.ico"
$shell = New-Object -ComObject WScript.Shell

$desktop = [Environment]::GetFolderPath("Desktop")
$menuFolder = Join-Path ([Environment]::GetFolderPath("Programs")) "D2C Command Center"
$startupFolder = [Environment]::GetFolderPath("Startup")

$startLink = Join-Path $desktop "D2C Command Center.lnk"
$menuStart = Join-Path $menuFolder "D2C Command Center.lnk"
$menuStop = Join-Path $menuFolder "Stop D2C Command Center.lnk"
$autoLink = Join-Path $startupFolder "D2C Command Center (starts with Windows).lnk"

function Write-Link([string]$Path, [string]$Arguments, [string]$Description, [int]$WindowStyle) {
  $link = $shell.CreateShortcut($Path)
  $link.TargetPath = $node
  $link.Arguments = $Arguments
  $link.WorkingDirectory = $root
  $link.Description = $Description
  $link.IconLocation = "$icon,0"
  $link.WindowStyle = $WindowStyle   # 1 normal, 7 minimized
  $link.Save()
  Write-Host "  made   $Path"
}

function Remove-Link([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    Remove-Item -LiteralPath $Path -Force
    Write-Host "  removed $Path"
  }
}

$launcher = "--env-file=.env scripts\app.mjs"

if ($Action -eq "remove") {
  Remove-Link $startLink
  Remove-Link $menuStart
  Remove-Link $menuStop
  Remove-Link $autoLink
  if ((Test-Path -LiteralPath $menuFolder) -and -not (Get-ChildItem -LiteralPath $menuFolder)) { Remove-Item -LiteralPath $menuFolder }
  Write-Host "Done."
  exit 0
}

if ($Autostart -eq "on") {
  Write-Link $autoLink "$launcher start --no-open" "Starts the D2C Command Center in the background when you sign in to Windows" 7
  Write-Host "Done. The Command Center will start by itself when you sign in to Windows."
  exit 0
}
if ($Autostart -eq "off") {
  Remove-Link $autoLink
  Write-Host "Done. It will no longer start by itself."
  exit 0
}

if (-not (Test-Path -LiteralPath $icon)) { throw "The icon file is missing: $icon" }
New-Item -ItemType Directory -Force -Path $menuFolder | Out-Null
Write-Link $startLink "$launcher start --pause" "Start the D2C Command Center and open its window" 1
Write-Link $menuStart "$launcher start --pause" "Start the D2C Command Center and open its window" 1
Write-Link $menuStop "$launcher stop --pause" "Stop the D2C Command Center and its database" 1
Write-Host "Done. Double-click 'D2C Command Center' on your desktop to start the app."
