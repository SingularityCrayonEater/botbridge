param(
  [Parameter(Mandatory = $true)][string]$Stage,
  [Parameter(Mandatory = $true)][string]$Out,
  [Parameter(Mandatory = $true)][string]$Version
)

$iscc = @(
  "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
  "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
  "ISCC.exe"
) | Where-Object { $_ -eq "ISCC.exe" -or (Test-Path $_) } | Select-Object -First 1

if (-not $iscc) {
  Write-Warning "Inno Setup was not found. Skipping BotBridge-Setup.exe."
  exit 0
}

$env:BOTBRIDGE_VERSION = $Version
$env:BOTBRIDGE_PAYLOAD = (Resolve-Path $Stage).Path
$env:BOTBRIDGE_OUT = (Resolve-Path $Out).Path
$iss = Join-Path $PSScriptRoot "BotBridge.iss"
& $iscc $iss
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
