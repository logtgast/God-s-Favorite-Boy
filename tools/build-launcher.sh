#!/usr/bin/env bash
# Regenera el lanzador de un solo archivo (godville) con el motor embebido.
# Uso: tools/build-launcher.sh   (desde cualquier directorio)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
tar -czf "$TMP/payload.tar.gz" -C "$ROOT" src
{
  cat "$ROOT/tools/launcher-template.sh"
  echo "__GODVILLE_PAYLOAD__"
  base64 -w0 "$TMP/payload.tar.gz"
  echo
} > "$ROOT/godville"
chmod +x "$ROOT/godville"
echo "Generado: $ROOT/godville ($(wc -c < "$ROOT/godville") bytes)"
