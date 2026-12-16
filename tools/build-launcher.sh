#!/usr/bin/env bash
# Construye gods-favorite-boy.sh: un único archivo ejecutable que contiene
# el motor completo. Requiere Node 22+ para ejecutarlo (no para construirlo).
set -euo pipefail
cd "$(dirname "$0")/.."

OUT="dist/gods-favorite-boy.sh"
mkdir -p dist

echo "Empaquetando el motor…"
tar -czf - \
  --exclude='save.json' --exclude='dist' --exclude='.git' \
  --exclude='node_modules' --exclude='*.log' \
  package.json src test web tools README.md docs \
  | base64 -w0 > /tmp/godville-payload.b64

cp tools/launcher-template.sh "$OUT"
chmod +x "$OUT"
# Inserta el payload justo tras el marcador.
sed -i "/^__GODVILLE_PAYLOAD__$/r /tmp/godville-payload.b64" "$OUT"
# La plantilla lee la línea SIGUIENTE al marcador: verificar coherencia.
LINE="$(grep -n "^__GODVILLE_PAYLOAD__$" "$OUT" | cut -d: -f1)"
NEXT="$(sed -n "$((LINE+1))p" "$OUT")"
if [ ${#NEXT} -lt 100 ]; then
  echo "Fallo al incrustar el payload." >&2
  exit 1
fi

echo "OK: $OUT ($(du -h "$OUT" | cut -f1)). Ejecútalo con: ./$OUT"
