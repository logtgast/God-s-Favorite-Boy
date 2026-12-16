#!/usr/bin/env bash
# Plantilla del lanzador autoextraíble de God's Favorite Boy.
# build-launcher.sh sustituye __GODVILLE_PAYLOAD__ por un tar.gz base64 del repo.
set -euo pipefail

APP_DIR="${HOME}/.local/share/gods-favorite-boy"
MARKER="__GODVILLE_PAYLOAD__"

err() { echo "godville: $*" >&2; exit 1; }

# Node >= 22 (type stripping del motor)
if ! command -v node >/dev/null 2>&1; then
  err "Necesitas Node.js 22 o superior. Instálalo de https://nodejs.org"
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || err "Node 22+ requerido (tienes $(node -v))."

# Desempaquetar solo si el payload cambió o no existe la instalación.
PAYLOAD_B64="$(sed -n "/^${MARKER}$/{n;p;}" "$0" | tr -d '\n')"
[ -n "$PAYLOAD_B64" ] || err "payload ausente: el archivo está roto."
PAYLOAD_HASH="$(printf '%s' "$PAYLOAD_B64" | cksum | cut -d' ' -f1)"
INSTALLED_HASH=""
[ -f "$APP_DIR/.payload-hash" ] && INSTALLED_HASH="$(cat "$APP_DIR/.payload-hash")"

if [ "$PAYLOAD_HASH" != "$INSTALLED_HASH" ]; then
  echo "godville: instalando/actualizando en $APP_DIR…"
  rm -rf "$APP_DIR"
  mkdir -p "$APP_DIR"
  printf '%s' "$PAYLOAD_B64" | base64 -d | tar -xzf - -C "$APP_DIR"
  printf '%s' "$PAYLOAD_HASH" > "$APP_DIR/.payload-hash"
fi

MODE="${1:-}"
case "$MODE" in
  --cli)
    shift || true
    exec node "$APP_DIR/src/run.ts" --interactive "$@"
    ;;
  --help|-h)
    echo "Uso: gods-favorite-boy [--cli] [--days N | --seed S]"
    echo "  Sin argumentos: abre la interfaz web en el navegador."
    echo "  --cli: modo deidad en la terminal."
    exit 0
    ;;
esac

# Modo por defecto: servidor web + navegador.
URL="http://127.0.0.1:7275"
node "$APP_DIR/src/server.ts" &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1.5
for opener in xdg-open gio open firefox chromium chromium-browser google-chrome; do
  if command -v "$opener" >/dev/null 2>&1; then
    "$opener" "$URL" >/dev/null 2>&1 || true
    break
  fi
done
echo "godville: motor corriendo en $URL (Ctrl+C para salir)"
wait $SRV

exit 0

# Payload (nunca se ejecuta: el shell salió arriba).
__GODVILLE_PAYLOAD__
