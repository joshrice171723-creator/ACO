$ErrorActionPreference = 'Stop'
$astraRoot = $PSScriptRoot
$astraNode = (Get-Command node -ErrorAction Stop).Source
$astraLogs = Join-Path $astraRoot '.runtime'
if (-not (Test-Path -LiteralPath (Join-Path $astraLogs 'secrets.json'))) {
    Push-Location $astraRoot
    try { & $astraNode (Join-Path $astraRoot 'scripts/setup-openclaw.js') } finally { Pop-Location }
}
if (-not (Test-Path -LiteralPath (Join-Path $astraRoot 'dist/index.html'))) {
    throw 'Build Astra first: open a terminal in this folder and run npm run build.'
}
# Patch must remain reachable even when gateway admission or inspection fails.
if (-not (Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 4310 -State Listen -ErrorAction SilentlyContinue)) {
    $astraServer = Join-Path $astraRoot 'server/index.js'
    Start-Process -FilePath $astraNode -ArgumentList ('"{0}" --production' -f $astraServer) -WorkingDirectory $astraRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $astraLogs 'server.log') -RedirectStandardError (Join-Path $astraLogs 'server-error.log')
}
Write-Host 'Astra is starting at http://127.0.0.1:4310. Patch diagnostics remain available while the gateway is offline.'
try {
    if (-not (Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq 18879 })) {
        # The Node controller owns the shared start/recovery lock, marker and logs.
        $astraLauncher = Join-Path $astraRoot 'scripts/openclaw.js'
        $astraStart = Start-Process -FilePath $astraNode -ArgumentList ('"{0}" gateway run' -f $astraLauncher) -WorkingDirectory $astraRoot -WindowStyle Hidden -Wait -PassThru
        if ($astraStart.ExitCode -ne 0) { throw 'Gateway admission failed.' }
        Write-Host 'Gateway startup requested. OpenClaw may take longer on its first start; readiness is not yet verified.'
    }
} catch {
    Write-Warning 'Gateway startup was blocked or unavailable. Astra remains available; use Patch diagnostics and inspect gateway ownership/lock metadata before retrying.'
}
