# Install BotBridge for the current user on Windows.
param(
  [switch]$Yes
)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$payload = $here
if (Test-Path (Join-Path $here "payload")) { $payload = Join-Path $here "payload" }

$prefix = if ($env:BOTBRIDGE_PREFIX) { $env:BOTBRIDGE_PREFIX } else { Join-Path $env:LOCALAPPDATA "BotBridge" }
$existing = Join-Path $prefix "botbridge.cmd"
if (Test-Path $existing) {
  try { & $existing stop | Out-Null } catch { }
  Start-Sleep -Milliseconds 400
}
New-Item -ItemType Directory -Force -Path $prefix | Out-Null
# BotBridge-Setup.exe has already put the files in place, so there is nothing to copy.
if ((Resolve-Path $payload).Path.TrimEnd("\") -ne (Resolve-Path $prefix).Path.TrimEnd("\")) {
  $nodePath = Join-Path $prefix "node.exe"
  if (Test-Path $nodePath) { Remove-Item -Force $nodePath }
  Copy-Item -Path (Join-Path $payload "*") -Destination $prefix -Recurse -Force
}

$cmd = Join-Path $prefix "botbridge.cmd"
# The files below find their own folder, so any Windows user name works, including spaces and accents.
@'
@echo off
set "BOTBRIDGE_COMMAND=%~f0"
"%~dp0node.exe" "%~dp0app\botbridge.cjs" %*
'@ | Set-Content -Encoding ASCII $cmd

$env:BOTBRIDGE_COMMAND = $cmd
$env:Path = "$prefix;" + $env:Path

# Lets the Start menu open the window without a black box flashing up.
@'
folder = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
CreateObject("Wscript.Shell").Run """" & folder & "\botbridge.cmd"" open", 0, False
'@ | Set-Content -Encoding ASCII (Join-Path $prefix "open.vbs")

if ($Yes) {
  & $cmd setup --yes
} else {
  & $cmd install-autostart | Out-Null
  & $cmd open
}

Write-Host ""
Write-Host "BotBridge is installed."
Write-Host "Command: $cmd"
Write-Host "Mailbox folder: $env:USERPROFILE\BotBridge"
if ($Yes) {
  Write-Host "Setup finished. Restart your AI apps so they load BotBridge."
}
