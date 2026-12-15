# Godville Engine — Motor del Humano

Prototipo del motor de simulación para un juego estilo Godville modernizado con
jugabilidad emergente: un humano simulado minuto a minuto que vive, decide,
trabaja, sufre y envejece, anclado al alma de una deidad desterrada (el jugador)
que solo puede susurrarle.

**Estado**: base mecánica funcional, 14/14 tests en verde. La IA y las memorias
avanzadas se integran sobre esta base (puertos ya preparados, ver abajo).

## Requisitos

- Node.js ≥ 22.6 (type-stripping nativo: no hay build, no hay dependencias).

## Uso

```bash
npm test                          # 14 tests de humo
npm run sim                       # 60 días con seed 42
node src/run.ts --days 90 --seed 42 --whisper "trabaja duro" --catchup-minutes 240
```

Flags: `--days N` (días simulados), `--seed N` (misma semilla = misma crónica),
`--whisper "texto"` (susurro de la deidad, máx. 30 caracteres),
`--catchup-minutes N` (simula una ausencia de N minutos reales al final).

## Arquitectura

```
src/core/       rng (mulberry32 determinista), time (20 min reales = 1 día),
                events (log canónico + memoria episódica)
src/human/      attributes, needs, emotions, personality, skills, health, human (agregado)
src/world/      world (localizaciones + NPCs + relaciones 7 ejes), economy
src/sim/        actions (catálogo declarativo), decision (scoring por utilidad),
                simulation (step, startAction/finishAction, dailyUpkeep, catch-up, save/load)
src/run.ts      CLI de demo y verificación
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
2. **Memoria**: `EpisodicMemory.consolidate` resume mecánicamente (umbral de
   carga emocional). Reemplazar por consolidación con modelo; el EventLog ya
   guarda `emotionalCharge` por evento.
3. **`perceivedIntent`**: hoy heurístico; es el stat clave ("lo que el humano
   cree que la deidad quiere") y el punto natural de entrada de narrativa IA.

Ver `docs/engine-design.md` para las fórmulas completas.
