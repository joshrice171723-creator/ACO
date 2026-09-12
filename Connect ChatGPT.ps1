$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    Write-Host 'Connect Atlas using ChatGPT/Codex subscription OAuth. Do not choose API-key authentication.'
    & node 'scripts/openclaw.js' 'models' 'auth' 'login' '--provider' 'openai' '--agent' 'ceo'
    if ($LASTEXITCODE -ne 0) { throw 'Login did not finish. Keep this window open and review the message above.' }
} finally { Pop-Location }
