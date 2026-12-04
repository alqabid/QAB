<#
.SYNOPSIS
    Scaffolds a new QAB (@qabid1) Short (9:16) or Compilation (16:9) project folder.

.EXAMPLE
    .\_scripts\new-project.ps1 -Type short -Streamer "Kai Cenat" -Slug "chair-rage"
.EXAMPLE
    .\_scripts\new-project.ps1 -Type compilation -Slug "wildest-week-in-streaming"
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("short", "compilation")]
    [string]$Type,

    [Parameter(Mandatory = $true)]
    [string]$Slug,

    [Parameter(Mandatory = $false)]
    [string]$Streamer,

    [Parameter(Mandatory = $false)]
    [string]$Date = (Get-Date -Format "yyyy-MM-dd")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function ConvertTo-KebabCase {
    param([string]$InputText)
    $clean = $InputText.Trim().ToLowerInvariant()
    $clean = [regex]::Replace($clean, "[^a-z0-9]+", "-")
    $clean = $clean.Trim("-")
    return $clean
}

if ($Date -notmatch "^\d{4}-\d{2}-\d{2}$") {
    throw "Invalid -Date '$Date'. Expected YYYY-MM-DD (e.g. 2026-12-04)."
}

$cleanSlug = ConvertTo-KebabCase -InputText $Slug
if ([string]::IsNullOrWhiteSpace($cleanSlug)) {
    throw "Slug '$Slug' produced an empty kebab-case name. Use letters or numbers."
}

$workspaceRoot = Split-Path -Parent $PSScriptRoot

if ($Type -eq "short") {
    if ([string]::IsNullOrWhiteSpace($Streamer)) {
        throw "-Streamer is required when -Type is 'short' (e.g. -Streamer 'kai-cenat')."
    }
    $cleanStreamer = ConvertTo-KebabCase -InputText $Streamer
    if ([string]::IsNullOrWhiteSpace($cleanStreamer)) {
        throw "Streamer '$Streamer' produced an empty kebab-case name."
    }

    $projectId = "${Date}_${cleanStreamer}_${cleanSlug}"
    $templateDir = Join-Path $workspaceRoot "_templates\short-template"
    $destParent = Join-Path $workspaceRoot "shorts"
    $streamerValue = $cleanStreamer
}
else {
    $projectId = "${Date}_${cleanSlug}"
    $templateDir = Join-Path $workspaceRoot "_templates\compilation-template"
    $destParent = Join-Path $workspaceRoot "compilations"
    $streamerValue = "multi-streamer"
}

if (-not (Test-Path $templateDir)) {
    throw "Template directory not found: $templateDir"
}

if (-not (Test-Path $destParent)) {
    New-Item -ItemType Directory -Path $destParent -Force | Out-Null
}

$destDir = Join-Path $destParent $projectId
if (Test-Path $destDir) {
    throw "Project folder already exists and will not be overwritten: $destDir"
}

Copy-Item -Path $templateDir -Destination $destDir -Recurse -Force

$filesToPopulate = @(
    (Join-Path $destDir "clip-log.md"),
    (Join-Path $destDir "pre-publish-checklist.md")
)

foreach ($file in $filesToPopulate) {
    if (Test-Path $file) {
        $content = Get-Content -Path $file -Raw -Encoding UTF8
        $content = $content.Replace("{{PROJECT_ID}}", $projectId)
        $content = $content.Replace("{{DATE}}", $Date)
        $content = $content.Replace("{{STREAMER}}", $streamerValue)
        $content = $content.Replace("{{SLUG}}", $cleanSlug)
        Set-Content -Path $file -Value $content -Encoding UTF8 -NoNewline
    }
}

Write-Host ""
Write-Host "Created $Type project: $destDir" -ForegroundColor Green
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Check streamer permission in _ops\streamer-permissions.csv"
Write-Host "  2. Log clip URL & hook inside $projectId\clip-log.md"
Write-Host "  3. Drop _brand\overlays\shorts-safe-zone-1080x1920.svg on top CapCut track (Shorts)"
Write-Host "  4. Complete $projectId\pre-publish-checklist.md before uploading to @qabid1"
Write-Host ""
