#!/usr/bin/env bash
# God's Favorite Boy — lanzador de un solo archivo para Linux.
# Lleva el motor embebido en base64: al ejecutarlo se extrae en el directorio
# de datos del usuario (solo si cambió) y abre la sesión interactiva.
# Requiere Node.js >= 22.6. Regenerar con: tools/build-launcher.sh
set -euo pipefail

INSTALL_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/godville-engine"
MARKER="__GODVILLE_PAYLOAD__"

NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  echo "Error: Node.js no está instalado. Instálalo (v22 o superior): https://nodejs.org" >&2
  exit 1
fi
MAJOR="$("$NODE_BIN" -p 'parseInt(process.versions.node, 10)')"
if [ "$MAJOR" -lt 22 ]; then
  echo "Error: se requiere Node.js >= 22 (encontrado v$MAJOR). Actualiza Node.js." >&2
  exit 1
fi

PAYLOAD_SHA="$(sed -n '/^__GODVILLE_PAYLOAD__$/,$p' "$0" | tail -n +2 | sha256sum | cut -d' ' -f1)"
INSTALLED_SHA="$(cat "$INSTALL_DIR/.payload.sha" 2>/dev/null || true)"
if [ "$PAYLOAD_SHA" != "$INSTALLED_SHA" ]; then
  mkdir -p "$INSTALL_DIR"
  sed -n '/^__GODVILLE_PAYLOAD__$/,$p' "$0" | tail -n +2 | base64 -d | tar -xzf - -C "$INSTALL_DIR"
  printf '%s' "$PAYLOAD_SHA" > "$INSTALL_DIR/.payload.sha"
fi

# Modo web (por defecto): servidor con interfaz viva; --cli: consola clásica.
if [ "${1:-}" = "--cli" ]; then
  shift
  exec "$NODE_BIN" "$INSTALL_DIR/src/interactive.ts" "$@"
fi
# Intenta abrir el navegador con el mundo (falla en silencio si no hay GUI).
if command -v xdg-open >/dev/null 2>&1; then
  (sleep 2 && xdg-open "http://127.0.0.1:${PORT:-6171}" >/dev/null 2>&1) &
fi
exec "$NODE_BIN" "$INSTALL_DIR/src/server.ts" "$@"
exit 0
