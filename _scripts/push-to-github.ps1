<#
.SYNOPSIS
    Initializes Git (if needed), verifies secrets are excluded, and pushes the QAB workspace to GitHub.

.EXAMPLE
    .\_scripts\push-to-github.ps1 -RepoUrl "https://github.com/YOUR_USERNAME/qab-autopilot.git"
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$RepoUrl,

    [Parameter(Mandatory = $false)]
    [string]$CommitMessage = "chore: sync QAB YouTube Shorts cloud autopilot"
)

$ErrorActionPreference = "Stop"
$workspaceRoot = Split-Path -Parent $PSScriptRoot

Push-Location $workspaceRoot
try {
    if (-not (Test-Path ".git")) {
        git init -b main
        if ($LASTEXITCODE -ne 0) { throw "git init failed." }
    }

    $remotes = @(git remote)
    if ($remotes -contains "origin") {
        git remote set-url origin $RepoUrl
    }
    else {
        git remote add origin $RepoUrl
    }
    if ($LASTEXITCODE -ne 0) { throw "Failed to configure origin remote." }

    git add -A
    if ($LASTEXITCODE -ne 0) { throw "git add failed." }

    # Safety check: never push .env or OAuth secret JSON files
    $staged = @(git diff --cached --name-only)
    $forbidden = @($staged | Where-Object {
        $_ -match "^automation/\.env$" -or
        $_ -match "^automation/secrets/.*\.json$"
    })
    if ($forbidden.Count -gt 0) {
        git reset HEAD -- $forbidden
        throw "Blocked accidental commit of secret files: $($forbidden -join ', ')"
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    git diff --cached --quiet
    $hasChanges = ($LASTEXITCODE -ne 0)
    $ErrorActionPreference = $prevPref

    if ($hasChanges) {
        git commit -m $CommitMessage
        if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
    }
    else {
        Write-Host "No new changes to commit." -ForegroundColor Yellow
    }

    git push -u origin main
    if ($LASTEXITCODE -ne 0) { throw "git push failed." }

    Write-Host ""
    Write-Host "Pushed cleanly to $RepoUrl (main)!" -ForegroundColor Green
    Write-Host "Next: add YOUTUBE_CLIENT_SECRET_JSON & YOUTUBE_TOKEN_JSON in GitHub -> Settings -> Secrets -> Actions." -ForegroundColor Cyan
}
finally {
    Pop-Location
}
