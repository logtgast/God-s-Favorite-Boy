# God's Favorite Boy — Motor del Humano

Simulación determinista de una vida completa, estilo **Godville**, potenciada con
**Utility AI**, **emociones**, **memoria** y una **conversación deidad⇄humano**
con creencia que evoluciona en 7 etapas. Sin dependencias: solo Node 22+.

> Eres un dios pequeño y desterrado. Tu único creyente es un don nadie con hambre,
> deudas y un colchón en los cuartos de servicio de la casa Zeal. Susúrrale.

## Ejecutar

Opción única archivo (Linux):

```bash
tools/build-launcher.sh          # construye dist/gods-favorite-boy.sh
./dist/gods-favorite-boy.sh      # instala en ~/.local/share y abre la web
./dist/gods-favorite-boy.sh --cli
```

Desde el repositorio:

```bash
node src/server.ts               # interfaz web en http://127.0.0.1:7275
node src/run.ts --interactive    # deidad en la terminal
node src/run.ts --days 90 --seed 42
node --test test/engine.test.ts  # suite del motor (26 pruebas)
```

Escala de tiempo: **20 minutos reales = 1 día de juego**.

## Qué simula el motor (determinista, sin IA obligatoria)

| Sistema | Contenido |
|---|---|
| **Atributos** | 16 (1-100) + 4 derivados en tiempo real; curvas de edad del spec §9.1 |
| **Necesidades** | 10 con degradación por hora, restauración por acción, umbrales críticos, acción automática exigida e interacciones (hambre crítica drena salud y sube estrés) |
| **Emociones** | 12 con transiciones del spec §3.4 (tristeza>80 → felicidad−30, etc.) y breakdowns (iracundo/apático/ansioso) |
| **Personalidad** | 17 rasgos 0-100 con **deriva por experiencias** (traiciones, éxitos, peligros, generosidad…), 7 valores, preferencias, adicciones y fobias |
| **Metas** | 12 clases en 4 horizontes (inmediato → legado) con pesos de decisión §5 |
| **Decisiones** | Utility AI: 13+ factores (urgencias, rasgos, metas, motivaciones, tensión ética, fobias, ánimo, presión económica, hábitos y rutina laboral 08-18, asueto semanal, inquietud de mundo, susurro divino, retorno, ruido gaussiano); las emergencias (score 9999) interrumpen pero se retoman |
| **Relaciones** | 10 ejes −100..100 independientes, **sentimientos contrapuestos** (amistad+odio simultáneos) y reglas §7.2 exactas |
| **Memoria** | Crónica episódica, consolidación diaria, memoria semántica, episodios clave inmutables y `getRelevantContext` (12.000 chars — el puerto exacto para la IA local) |
| **Mundo** | 18 localizaciones (km, peligro, servicios), clima, 14 eventos de ambiente con `mode: "emergent" \| "scripted"`, economía con deriva de precios |
| **Vida y muerte** | Envejecimiento por curvas, profesiones con XP por uso, condiciones de salud, mortalidad natural desde los 55 con la fórmula §9.2 exacta |
| **Conversación** | Susurros de ≤30 caracteres → recepción según vínculo/estrés → reacción diferida 4-25 min → confianza/devoción/etapa de creencia (7 etapas) |
| **Offline** | Catch-up por bloques de 4 h (duerme de noche, rutinas de día, incidentes con dados) — event-sourcing ligero, crónica completa de la ausencia |
| **Persistencia** | Snapshot JSON completo con estado del RNG: continuación **exactamente determinista** |

## Arquitectura

```
src/core/      rng (mulberry32), reloj (20 min = 1 día), log de eventos + memoria
src/human/     atributos, necesidades, emociones, personalidad, metas,
               relaciones, salud/mortalidad, oficios
src/world/     18 localizaciones, economía, ambiente emergente/scripted
src/sim/       ~17 acciones base, utility AI (decisión), diálogo con la deidad,
               descubrimientos, bucle de simulación + catch-up
src/server.ts  web local (loopback) con SSE — los datos cambian solos
src/run.ts     CLI interactivo
web/           interfaz (paleta piedra/ámbar/morado, JetBrains Mono)
tools/         lanzador autoextraíble de un solo archivo
```

## Frontera de la IA (decisión de diseño)

- El **humano** es 100% mecánico: sus acciones nacen de sus estadísticas, rasgos
  y pensamientos. No llama a ningún modelo.
- La **IA** (futura) solo tendrá potestad en el **mundo** y en los **eventos
  emergentes** (`mode: "emergent"`), y en **simular las reacciones** de
  conversación. El motor ya reserva las interfaces: `EVENTS[].mode`,
  `getRelevantContext(queryType)` y `pendingReactions`.

## Documentación

- `docs/engine-design.md` — diseño mecánico detallado y referentes (Godville,
  CK3, The Sims, RimWorld, Dwarf Fortress).
