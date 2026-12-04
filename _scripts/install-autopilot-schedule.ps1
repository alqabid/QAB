<#
.SYNOPSIS
    Registers or removes a Windows Task Scheduler job to run QAB Autopilot automatically.

.EXAMPLE
    .\_scripts\install-autopilot-schedule.ps1 -IntervalHours 6
.EXAMPLE
    .\_scripts\install-autopilot-schedule.ps1 -Uninstall
#>

[CmdletBinding()]
param(
    [int]$IntervalHours = 6,
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$taskName = "QAB-YouTube-Autopilot"

if ($Uninstall) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Removed scheduled task: $taskName" -ForegroundColor Yellow
    exit 0
}

if ($IntervalHours -lt 1 -or $IntervalHours -gt 24) {
    throw "-IntervalHours must be between 1 and 24."
}

$workspaceRoot = Split-Path -Parent $PSScriptRoot
$runnerScript = Join-Path $workspaceRoot "_scripts\run-autopilot.ps1"

$action = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runnerScript`"" `
    -WorkingDirectory $workspaceRoot

$trigger = New-ScheduledTaskTrigger `
    -Once `
    -At (Get-Date).AddMinutes(2) `
    -RepetitionInterval (New-TimeSpan -Hours $IntervalHours)

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "Zero-touch QAB (@qabid1) YouTube Shorts scout, render, and upload pipeline." `
    -Force | Out-Null

Write-Host ""
Write-Host "Scheduled task '$taskName' installed (runs every $IntervalHours hours)." -ForegroundColor Green
Write-Host "To remove it later: .\_scripts\install-autopilot-schedule.ps1 -Uninstall"
