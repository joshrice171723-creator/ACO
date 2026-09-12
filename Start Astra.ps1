$ErrorActionPreference = 'Stop'
$astraRoot = $PSScriptRoot
$astraNode = (Get-Command node -ErrorAction Stop).Source
$astraLogs = Join-Path $astraRoot '.runtime'
if (-not (Test-Path -LiteralPath (Join-Path $astraLogs 'secrets.json'))) {
    Push-Location $astraRoot
    try { & $astraNode 'scripts/setup-openclaw.js' } finally { Pop-Location }
}
if (-not (Test-Path -LiteralPath (Join-Path $astraRoot 'dist/index.html'))) {
    throw 'Build Astra first: open a terminal in this folder and run npm run build.'
}
if (-not (Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 18879 -State Listen -ErrorAction SilentlyContinue)) {
    Start-Process -FilePath $astraNode -ArgumentList 'scripts/openclaw.js','gateway','run' -WorkingDirectory $astraRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $astraLogs 'gateway.log') -RedirectStandardError (Join-Path $astraLogs 'gateway-error.log')
}
if (-not (Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 4310 -State Listen -ErrorAction SilentlyContinue)) {
    Start-Process -FilePath $astraNode -ArgumentList 'server/index.js','--production' -WorkingDirectory $astraRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $astraLogs 'server.log') -RedirectStandardError (Join-Path $astraLogs 'server-error.log')
}
Write-Host 'Astra is starting at http://127.0.0.1:4310. OpenClaw may take longer on its first start.'
