#!/usr/bin/env bash
# npm run online:linux / online:dev:linux: the Linux and macOS version of online.ps1.
# Sourcing this file only defines the functions, so tests can call them without starting anything.
set -euo pipefail

fail() {
    echo "$1" >&2
    exit 1
}

# Prints the first quick tunnel address in cloudflared's log, or nothing yet
extract_tunnel_url() {
    local log="$1"
    if [[ ! -f $log ]]; then
        return 0
    fi
    grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$log" | head -n 1 || true
}

tunnel_pid=""

stop_tunnel() {
    if [[ -n $tunnel_pid ]]; then
        kill "$tunnel_pid" 2>/dev/null || true
        wait "$tunnel_pid" 2>/dev/null || true
        tunnel_pid=""
    fi
}

main() {
    local mode="${1:-prod}" log="${TMPDIR:-/tmp}/etheryn-cloudflared.log" url="" attempt tool
    if [[ $mode != "prod" && $mode != "dev" ]]; then
        echo "Usage: scripts/online.sh prod|dev" >&2
        exit 2
    fi
    cd "$(dirname "${BASH_SOURCE[0]}")/.."
    for tool in cloudflared node; do
        if ! command -v "$tool" >/dev/null 2>&1; then
            fail "$tool isn't installed or isn't on PATH."
        fi
    done

    # Ctrl+C or kill exits through the EXIT trap, which stops cloudflared
    trap stop_tunnel EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM

    rm -f "$log"
    # --config /dev/null skips ~/.cloudflared/config.yml, whose catch-all rule 404s quick tunnels
    cloudflared tunnel --config /dev/null --url http://localhost:3000 2>"$log" &
    tunnel_pid=$!

    for ((attempt = 0; attempt < 30; attempt++)); do
        sleep 1
        url="$(extract_tunnel_url "$log")"
        if [[ -n $url ]]; then
            break
        fi
        if ! kill -0 "$tunnel_pid" 2>/dev/null; then
            fail "cloudflared stopped. Its log is in $log"
        fi
    done
    if [[ -z $url ]]; then
        fail "No tunnel address after 30 seconds. Check your connection and try again."
    fi

    echo ""
    echo "  Share this address: $url"
    if [[ $mode == "prod" ]]; then
        echo "  Add to Google redirect URIs:  $url/google-callback"
        echo "  Set GitHub callback URL to:   $url/github-callback"
    else
        echo "  Dev mode: anyone with this link can join as any hero name. Stop it after the session."
    fi
    echo "  It can take a minute to start working. Ctrl+C stops everything."
    echo ""

    # No exec: this shell must stay alive so the EXIT trap stops cloudflared
    if [[ $mode == "prod" ]]; then
        BASE_URL="$url" node --env-file-if-exists=.env server/index.js
    else
        node server/index.js --dev
    fi
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    main "$@"
fi
