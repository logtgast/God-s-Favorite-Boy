# Godville Engine — Motor del Humano

Prototipo del motor de simulación para un juego estilo Godville modernizado con
jugabilidad emergente: un humano simulado minuto a minuto que vive, decide,
trabaja, sufre y envejece, anclado al alma de una deidad desterrada (el jugador)
que solo puede susurrarle.

**Estado**: base mecánica extendida, 44/44 tests en verde. Incluye estrés (CK3),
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
./godville            # abre la interfaz viva en http://127.0.0.1:6171
./godville --cli      # consola clásica de la deidad
```

Al abrirlo extrae el motor en `~/.local/share/godville-engine` (solo si cambió
la versión embebida) y arranca el **servidor del mundo**: el tiempo corre solo
(sin tocar nada, las barras bajan y el mundo genera eventos), la partida se
guarda en `~/.local/share/godville-engine/save.json` y al reabrir el mundo
avanza el tiempo real transcurrido (20 min reales = 1 día de juego a ×1).

Regenerarlo tras cambiar `src/` o `web/`: `tools/build-launcher.sh`.

### Interfaz viva (web)

```bash
npm run serve                     # http://127.0.0.1:6171
node src/server.ts --speed x10 --seed 42 --nueva
```

- **El mundo avanza solo**: tick por segundo real; velocidades ⏸ / ×1 (canónica)
  / ×10 / ×60. Las barras de necesidades, el ánimo del castillo, los rumores,
  la tensión callejera y la presencia divina cambian sin que nadie actúe.
- **Eventos de mundo** (15 tipos, marcados `scripted`/`emergent`): rumores,
  fiestas, robos, visitas nobiliarias, presagios, tormentas, escaseces,
  predicadores, peleas de taberna, espíritus… suben y bajan el ambiente y
  alcanzan al humano con emociones y estrés según dónde esté.
- **Mundo abierto**: mapa de 18 zonas (del centro urbano al puerto fluvial, a
  18 km) con distancias, peligro y clima real de viaje. El humano sale solo
  (inquietud de mundo según su curiosidad), sufre asaltos y tormentas en la
  ruta, explora en las zonas abiertas y trae descubrimientos "PRIMERA VEZ" que
  quedan en su memoria. Panel de mapa con la posición actual en vivo.
- **Conversación deidad ⇄ humano**: el humano reacciona a los susurros con
  retraso realista (4-25 min), en voz alta si hay gente y en pensamientos si
  está solo; consolar, burlarse u ordenar mueve la confianza, y lo que cree
  que eres evoluciona en 7 etapas (de "las voces no existen" a "mi dios").
  Chat de conversación en la interfaz y oraciones que él inicia.
- **Susurros de 30 caracteres** con contador y registro; panel del vínculo con
  glow (confianza, devoción y lo que el humano cree que quieres).
- Paleta y estética inspiradas en Wayward (piedra oscura, ámbar, morado divino).

### Consola interactiva

```bash
node src/interactive.ts        # o: npm run play
```

Comandos: `estado`, `tiempo <N[m|h|d]>`, `susurro <texto>` (máx. 30 caracteres),
`hablar` (últimas palabras con el humano), `cronica [N]`, `salvar`, `salir`.

### Simulación por lotes

```bash
npm test                          # 44 tests (humo + mecánicas + ambiente + mundo abierto)
npm run sim                       # 60 días con seed 42
node src/run.ts --days 90 --seed 42 --whisper "trabaja duro" --catchup-minutes 240
```

Flags: `--days N` (días simulados), `--seed N` (misma semilla = misma crónica),
`--whisper "texto"` (susurro de la deidad, máx. 30 caracteres),
`--catchup-minutes N` (simula una ausencia de N minutos reales al final).

## Arquitectura

```
godville        lanzador de un solo archivo (autoextraíble, Linux)
src/            motor completo + interactive.ts (consola) + server.ts (web vivo)
web/            interfaz viva (una sola página, sin dependencias, SSE)
tools/          build-launcher.sh + template del lanzador
test/           tests (npm test)
docs/           reference-mechanics.md (mapeo CK3/Godville/Sims/RimWorld/DF/Victoria 3/DREDGE)
                engine-design.md (fórmulas y bases mecánicas)
```

- **Data-driven** (estilo RimWorld): acciones, traits, skills y profesiones son
  catálogos declarativos; añadir contenido no toca el motor.
- **Estado plano y serializable**: `saveWorld`/`loadWorld` (snapshot v1) hacen
  roundtrip completo; el catch-up cronológico reconstruye lo ocurrido.
- **Determinismo**: misma semilla produce la misma crónica.

## Puertos para la integración de IA (fase 2)

La frontera de potestad ya está trazada en el código: **la IA solo tendrá el
mundo** (eventos, opciones, escenas emergentes); el humano decide por sí mismo
desde sus estadísticas y el mundo que le toca, y la deidad solo susurra.

1. **Susurros**: `sendWhisper` usa hoy un keyword-map → bias. Reemplazar por
   interpretación LLM que produzca el mismo `bias` estructurado.
2. **Mundo**: el catálogo de eventos de `src/world/ambience.ts` es declarativo
   y es el punto exacto donde la IA generará eventos y opciones emergentes
   (hoy: 15 tipos con dados por hora; después: el modelo propone el evento,
   sus efectos y su texto usando `getRelevantContext` como memoria).
3. **Memoria**: el marco memorial ya tiene episodios clave (promesas, traiciones,
   descubrimientos), memoria semántica y resúmenes diarios. `getRelevantContext`
   entrega el contexto priorizado y truncado a 12.000 chars.
4. **`perceivedIntent`**: hoy heurístico; es el stat clave ("lo que el humano
   cree que la deidad quiere") y el punto natural de entrada de narrativa IA.

Ver `docs/engine-design.md` para las fórmulas completas.
