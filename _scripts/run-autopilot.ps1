<#
.SYNOPSIS
    Runs the QAB (@qabid1) automated Shorts pipeline (scout -> transcribe -> direct -> render -> upload).

.EXAMPLE
    .\_scripts\run-autopilot.ps1 -Demo
.EXAMPLE
    .\_scripts\run-autopilot.ps1 -DryRun
.EXAMPLE
    .\_scripts\run-autopilot.ps1
#>

[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Demo
)

$ErrorActionPreference = "Stop"
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$automationDir = Join-Path $workspaceRoot "automation"

if (-not (Test-Path (Join-Path $automationDir "node_modules"))) {
    throw "automation\node_modules is missing. Run 'npm install' inside $automationDir first."
}

Push-Location $automationDir
try {
    if ($Demo) {
        npm run autopilot:demo
    }
    elseif ($DryRun) {
        npm run autopilot:dry
    }
    else {
        npm run autopilot
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Autopilot exited with code $LASTEXITCODE"
    }
}
finally {
    Pop-Location
}
