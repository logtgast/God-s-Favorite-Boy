# Godville Engine — Motor del Humano

Prototipo del motor de simulación para un juego estilo Godville modernizado con
jugabilidad emergente: un humano simulado minuto a minuto que vive, decide,
trabaja, sufre y envejece, anclado al alma de una deidad desterrada (el jugador)
que solo puede susurrarle.

**Estado**: base mecánica extendida, 27/27 tests en verde. Incluye estrés (CK3),
transiciones emocionales, metas por horizonte, relaciones de 10 ejes con eventos,
marco memorial con episodios clave y contexto para IA (12.000 chars), mortalidad
natural desde los 55 y regla de interrupción de acciones. La IA local y las
memorias inteligentes se integran sobre esta base (puertos ya preparados).

## Requisitos

- Node.js ≥ 22.6 (type-stripping nativo: no hay build, no hay dependencias).

## Uso

### Lanzador de un solo archivo (Linux)

`godville` es un script autoextraíble con el motor embebido: no necesita el
repositorio, solo Node.js ≥ 22.6. Copia ese único archivo a cualquier máquina
Linux y ejecútalo:

```bash
./godville                     # abre la sesión interactiva del motor
```

Al abrirlo extrae el motor en `~/.local/share/godville-engine` (solo si cambió
la versión embebida) y arranca la consola de la deidad. La partida se guarda en
`~/.local/share/godville-engine/save.json` (o `$GODVILLE_SAVE`) y **al reabrir
el mundo avanza el tiempo transcurrido** (20 min reales = 1 día de juego).

Regenerarlo tras cambiar `src/`: `tools/build-launcher.sh`.

### Consola interactiva

```bash
node src/interactive.ts        # o: npm run play
```

Comandos: `estado`, `tiempo <N[m|h|d]>`, `susurro <texto>` (máx. 30 caracteres),
`cronica [N]`, `salvar`, `salir`.

### Simulación por lotes

```bash
npm test                          # 27 tests (humo + mecánicas extendidas)
npm run sim                       # 60 días con seed 42
node src/run.ts --days 90 --seed 42 --whisper "trabaja duro" --catchup-minutes 240
```

Flags: `--days N` (días simulados), `--seed N` (misma semilla = misma crónica),
`--whisper "texto"` (susurro de la deidad, máx. 30 caracteres),
`--catchup-minutes N` (simula una ausencia de N minutos reales al final).

## Arquitectura

```
godville        lanzador de un solo archivo (autoextraíble, Linux)
src/            motor completo + interactive.ts (consola de la deidad)
tools/          build-launcher.sh + template del lanzador
test/           tests de humo (npm test)
docs/           reference-mechanics.md (mapeo CK3/Godville/Sims/RimWorld/DF/Victoria 3/DREDGE)
                engine-design.md (fórmulas y bases mecánicas)
```

- **Data-driven** (estilo RimWorld): acciones, traits, skills y profesiones son
  catálogos declarativos; añadir contenido no toca el motor.
- **Estado plano y serializable**: `saveWorld`/`loadWorld` (snapshot v1) hacen
  roundtrip completo; el catch-up cronológico reconstruye lo ocurrido.
- **Determinismo**: misma semilla produce la misma crónica.

## Puertos para la integración de IA (fase 2)

1. **Susurros**: `sendWhisper` usa hoy un keyword-map → bias. Reemplazar por
   interpretación LLM que produzca el mismo `bias` estructurado.
2. **Memoria**: el marco memorial ya tiene episodios clave (promesas, traiciones,
   descubrimientos), memoria semántica y resúmenes diarios. `getRelevantContext`
   entrega el contexto priorizado y truncado a 12.000 chars — la IA solo tiene
   que reemplazar el resumen mecánico por consolidación con modelo; el EventLog
   ya guarda `emotionalCharge` por evento.
3. **`perceivedIntent`**: hoy heurístico; es el stat clave ("lo que el humano
   cree que la deidad quiere") y el punto natural de entrada de narrativa IA.

Ver `docs/engine-design.md` para las fórmulas completas.
