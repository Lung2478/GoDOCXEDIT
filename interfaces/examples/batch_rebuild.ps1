<#
.SYNOPSIS
    GoDOCXEDIT safe batch rebuild example (PowerShell).
    Runs info -> audit -> batch (to a separate output folder) without modifying source files.
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ExePath,

    [Parameter(Mandatory = $true)]
    [string]$SourceDir,

    [Parameter(Mandatory = $true)]
    [string]$OutputDir,

    [ValidateSet("docx", "odt", "rtf", "html", "md", "txt")]
    [string]$Format = "docx",

    [string]$CjkFont = "Microsoft JhengHei",

    [string]$LatinFont = "Calibri",

    [string]$Extensions = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $ExePath -PathType Leaf)) {
    throw "GoDOCXEDIT.exe not found: $ExePath"
}

$ReportDir = Join-Path $env:TEMP ("godocxedit_reports_" + (Get-Date -Format "yyyyMMdd_HHmmss"))
New-Item -ItemType Directory -Path $ReportDir -Force | Out-Null

function Invoke-GoDOCXEDIT {
    param([string[]]$CliArgs)
    $proc = Start-Process -FilePath $ExePath -ArgumentList $CliArgs -Wait -PassThru -NoNewWindow
    return $proc.ExitCode
}

Write-Host "[1/3] Checking GoDOCXEDIT info..."
$infoReport = Join-Path $ReportDir "info.json"
$code = Invoke-GoDOCXEDIT @("info", "--json", "--report", $infoReport)
if ($code -ne 0) { throw "info failed with exit code $code" }
Get-Content -Encoding UTF8 $infoReport

Write-Host "`n[2/3] Running read-only compatibility audit on $SourceDir ..."
$auditReport = Join-Path $ReportDir "audit.json"
$auditArgs = @("audit", $SourceDir, "--json", "--report", $auditReport)
if ($Extensions) { $auditArgs += @("--extensions", $Extensions) }
$code = Invoke-GoDOCXEDIT $auditArgs
if ($code -ne 0) { throw "audit failed with exit code $code" }
$auditJson = Get-Content -Encoding UTF8 $auditReport -Raw | ConvertFrom-Json
Write-Host ("  Total: {0}, Needs normalization: {1}, Clean: {2}, Skipped: {3}" -f `
    $auditJson.summary.total, $auditJson.summary.needsNormalization, $auditJson.summary.cleanCompatible, $auditJson.summary.skipped)

Write-Host "`n[3/3] Running safe batch rebuild to separate folder $OutputDir ..."
$batchReport = Join-Path $ReportDir "batch.json"
$batchArgs = @("batch", $SourceDir, "--output", $OutputDir, "--format", $Format, "--json", "--report", $batchReport)
if ($CjkFont) { $batchArgs += @("--cjk-font", $CjkFont) }
if ($LatinFont) { $batchArgs += @("--latin-font", $LatinFont) }
if ($Extensions) { $batchArgs += @("--extensions", $Extensions) }
$code = Invoke-GoDOCXEDIT $batchArgs
if ($code -ne 0) {
    if (Test-Path -LiteralPath $batchReport) { Get-Content -Encoding UTF8 $batchReport }
    throw "batch failed with exit code $code"
}
$batchJson = Get-Content -Encoding UTF8 $batchReport -Raw | ConvertFrom-Json
Write-Host ("  Succeeded: {0}, Normalized: {1}, Skipped: {2}, Failed: {3}" -f `
    $batchJson.summary.succeeded, $batchJson.summary.normalized, $batchJson.summary.skipped, $batchJson.summary.failed)
Write-Host "Reports saved in: $ReportDir"
exit $code
