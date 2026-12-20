# npm run online / online:dev: opens a Cloudflare quick tunnel to port 3000 and starts the server behind it.
# Prod mode gets BASE_URL set to the tunnel address for this run only; .env is never changed.
param([ValidateSet("prod", "dev")][string]$Mode = "prod")
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot)

foreach ($tool in "cloudflared", "node") {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool isn't installed or isn't on PATH." }
}

$log = Join-Path $env:TEMP "etheryn-cloudflared.log"
Remove-Item $log -ErrorAction SilentlyContinue
# --config NUL skips %USERPROFILE%\.cloudflared\config.yml, whose catch-all rule 404s quick tunnels
$tunnel = Start-Process cloudflared -ArgumentList "tunnel", "--config", "NUL", "--url", "http://localhost:3000" `
    -RedirectStandardError $log -WindowStyle Hidden -PassThru

try {
    $url = $null
    for ($i = 0; $i -lt 30 -and -not $url; $i++) {
        Start-Sleep 1
        if (Test-Path $log) {
            $match = Select-String -Path $log -Pattern "https://[a-z0-9-]+\.trycloudflare\.com" | Select-Object -First 1
            if ($match) { $url = $match.Matches[0].Value }
        }
        if ($tunnel.HasExited) { throw "cloudflared stopped. Its log is in $log" }
    }
    if (-not $url) { throw "No tunnel address after 30 seconds. Check your connection and try again." }

    Set-Clipboard $url
    Write-Host ""
    Write-Host "  Share this address (copied): $url"
    if ($Mode -eq "prod") {
        Write-Host "  Add to Google redirect URIs:  $url/google-callback"
        Write-Host "  Set GitHub callback URL to:   $url/github-callback"
    } else {
        Write-Host "  Dev mode: anyone with this link can join as any hero name. Stop it after the session."
    }
    Write-Host "  It can take a minute to start working. Ctrl+C stops everything."
    Write-Host ""

    if ($Mode -eq "prod") {
        $env:BASE_URL = $url
        node --env-file-if-exists=.env server/index.js
    } else {
        node server/index.js --dev
    }
} finally {
    if (-not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force }
}
