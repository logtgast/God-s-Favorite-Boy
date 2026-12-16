# Bases mecánicas del motor del humano

Documento de diseño operativo: qué fórmulas gobiernan la simulación y por qué.
Referencias de diseño mapeadas en `docs/reference-mechanics.md`.

## 1. Tiempo (Godville)

- **20 minutos reales = 1 día de juego** (`REAL_MS_PER_GAME_MINUTE` en `src/core/time.ts`).
- Reloj en **minutos de juego** (entero). 1440 min = 1 día; `day`, `hourOfDay`, `minuteOfDay` derivados.
- **Catch-up**: al reabrir, `catchUp(world, realMs)` convierte ausencia real en minutos de juego y ejecuta `step` en slices; el mundo no se detiene nunca. La crónica sirve de guía de "qué pasó mientras no estabas".

## 2. Determinismo (Dwarf Fortress)

- RNG **mulberry32** con semilla (`src/core/rng.ts`): misma semilla → misma crónica completa (test 6).
- Al restaurar un snapshot se re-siembra con `seed ^ clockT`: determinista por estado, no por secuencia global.

## 3. Necesidades (The Sims)

8 necesidades 0..100 (`hambre, sed, energia, higiene, social, ocio, libido, confort`).

- Decay por hora definido por necesidad; multiplicadores (enfermedad, edad, acción en curso).
- **Urgencia aplanada**: `urg(d) = d * (1 + (d/100)² * 2.2)` donde `d = 100 - valor`.
  - Lineal en la zona cómoda, cuadrática en crisis. Evita el patológico "solo bebe en agonía" que producía la exponencial.
- **Dinero como necesidad virtual**: `finUrg = clamp((25 - money) * 6 + debt * 2, 0, 200)`; trabajar "satisface" con `pressure = min(170, finUrg * (0.6 + wage))`.

## 4. Emociones, estrés y ánimo (RimWorld + CK3)

- 12 emociones como **moodlets con decay exponencial** por half-life (6–20 h),
  incluidas `satisfaccion` y `desesperacion`.
- Convención: magnitud positiva 0..100; las de valencia negativa se restan en el agregado.
- `aggregateMood` = emociones (55%) + necesidades (65% × desviación de 55) + salud (40% × desviación de 70), amortiguado por entereza `(compostura + voluntad)/2`.
- **Colapso mental** si mood < umbral (`-55 + resistencia*0.25 − estrés*0.1`): apático / ansioso / iracundo según emoción dominante.
- **Reglas de transición** (`emotionImpulses`, deterministas y sin estado oculto):
  - Tristeza > 80 → drena alegría 2/h.
  - Ansiedad > 90 → penalización temporal de disciplina (−25).
  - Ira > 70 con percepción < 45 → **acciones impulsivas** (+18 a beber/apostar).
  - Desesperación > 70 → el estrés sube 2/h.
- **Estrés como stat (CK3 stress engine)** 0..100 en `HumanState.stress`:
  - Sube 5/h con hambre o energía < 10 (y drena salud 1/h); desesperación añade 2/h.
  - Baja 2×(compostura/100)/h, +1.5/h extra durmiendo.
  - Estrés > 50 penaliza el esfuerzo sostenido y busca alivio (confort, dormir, lavarse).
  - Acerca el umbral de colapso (−0.1 por punto).

## 4b. Emergencias de necesidades

- Umbral severo: valor < 15 → `severeNeeds`.
- Cada necesidad mapea su **acción requerida** (`comer`, `beber_agua`, `dormir`, `higiene`, `socializar`).
- La emergencia **siempre interrumpe** la acción en curso (ver §11).

## 5. Personalidad y decisión (CK3 + utilidad multi-factor)

- **17 traits** (0..100), incluidos pereza, cobardía, altruismo, egoísmo y arrogancia.
  - Pereza frena el esfuerzo sostenido (trabajar/estudiar/entrenar −12 máx).
  - Cobardía evita riesgo físico (peleas/aventura −20 máx).
- **10 valores**, incluidos moralidad y justicia (tensión ética).
- `scoreAction` suma 9 factores ponderados:

1. Satisfacción de necesidades: Σ `satisfies[n] × urg(n)` — dominante.
2. Motivaciones (1..100) por tipo de acción.
3. Traits (diligencia, curiosidad, templanza…).
4. Tensión ética (valores violados penalizan).
5. Ánimo (mood bajo reduce acciones exigentes).
6. Gustos / fobias / antojos / **objetivos con horizonte** (inmediata 1.0, corto 0.9, mediano 0.75, largo 0.6).
7. Presión económica (finUrg).
8. Hábito: repetir una acción reciente tiene coste/beneficio (rutinas emergentes).
9. Sesgo de susurro + ruido gaussiano.

- **Deber laboral**: hábito +20 + diligencia×16 en horario 8–18 h con profesión.
- **Espontaneidad 8%**: elige la 2ª/3ª opción — variabilidad emergente sin romper el determinismo (el 8% viene del RNG con semilla).
- **Regla de compromiso (+25)**: la acción en curso solo se abandona si la mejor alternativa la supera en +25 puntos, salvo emergencia de necesidad crítica (siempre interrumpe). Solo ciertas acciones son interrumpibles (social, ocio, rezar, lavarse, beber, apostar); dormir/comer/viajar se completan.
- Viajes como acciones (`viajar_<loc>`): heredan urgencia de lo que resuelven en destino.

## 6. Habilidades y estudio (regla canónica #21)

- 14 skills, XP por uso/entrenamiento; **sin estudio el ritmo cae a x1/3**.
- **El nivel 3+ exige estudio formal**: 40 h acumuladas por nivel marcan `studied`.
- Multiplicadores: aptitud del atributo rector, capacidad de aprendizaje, edad (`ageFactor`: 1.0 hasta 30).

## 7. Relaciones multidimensionales (10 ejes)

`confianza, afecto, amistad, respeto, deseo, admiracion, miedo, resentimiento, rivalidad, odio` (odio solo crece, 0..100).

- **Eventos canónicos** (`applyRelationEvent`) con intensidad 1..10:
  - fidelidad: confianza +2i, amistad +i
  - traicion: confianza −3i, resentimiento +2i, odio +i
  - generosidad: afecto +1.5i, amistad +i
  - insulto: afecto −i, resentimiento +1.5i
  - amenaza: miedo +2i, confianza −i
  - heroismo: admiración +2i, respeto +i
- **Sentimientos contrapuestos**: amistad > 50 y odio > 50 pueden coexistir (flag `sentimientosContrapuestos`).
- Los encuentros sociales registran `keyKind: "traicion"` en las discusiones → episodio clave del marco memorial.

## 7b. Marco memorial (listo para la IA)

- **Episódica**: memorias consolidadas con carga emocional (decay suave >30 días).
- **Semántica**: `professions`, `technologies`, `loci` (`learnSemantic`).
- **Episodios clave**: promesas / traiciones / descubrimientos — nunca se recortan primero.
- **Resumen diario mecánico** (últimos 60 días; la IA lo sustituirá).
- **`getRelevantContext(t, queryType, charsLimit=12000)`**: episodios clave → memorias salientes → hechos semánticos → eventos recientes → resúmenes diarios, truncado al presupuesto de caracteres. Verificado: ~3.000 chars tras 1 año simulado.

## 8. Salud y muerte (CK3)

- Barra de salud + condiciones con severidad y progresión por hora (reposo cura).
- Enfermedad diaria probabilística (higiene, edad).
- **Mortalidad natural** (chequeo diario): antes de los 55 riesgo base bajo + carga de condiciones; desde los 55:
  `P = ((edad−50)^2.2 / 10000) × (2.0 − CON/100)`, ×1.5 si salud < 50, + carga de condiciones.
  Fallo orgánico/paro cardíaco. Muerte del humano = muerte de la deidad, salvo Pergaminos de Resurrección o Transferencia de Alma (fase futura).

## 9. Economía

- Precios por servicio; `pay` con **crédito de emergencia ≤30 y solo si deuda < 50** (si no, la acción falla).
- `comer` gratis en cuartos del castillo (`freeAt`); `comer_bien` es lujo (`noCredit: true`).
- Salarios de entrada: mozo 0.35, apaniguado 0.5, escribano aprendiz… (por hora de juego).
- Interés diario sobre deuda. Balance verificado: deuda 265 → 19.7 en 60 días con comer-gratis + lujo-sin-crédito.

## 10. Deidad y susurros (fase 1)

- **Susurros de 30 caracteres**, sin límite de cantidad. Historial en `deityWhisperHistory`.
- Palabras clave → **sesgo de decisión** (bias en el scoring de acciones correspondientes).
- `DeityBond`: `trust`, `perceivedIntent` (lo que el humano cree que la deidad quiere — stat clave), `devotion` (decae con el upkeep diario).
- **Puerto de IA** (fase 2): reemplazar el keyword-map de `sendWhisper` por interpretación LLM, y el resumen mecánico de `EpisodicMemory.consolidate` por consolidación con modelo. El EventLog ya guarda carga emocional por evento para eso.

## 11. Ciclo de paso (`step`)

Slices ≤ 60 min:
1. Decay de necesidades + restauración de la acción en curso.
2. Decay de emociones + **estrés** (acumulación/disipación) + transiciones emocionales.
3. Fin de acción → efectos (`finishAction`: pagar/cobrar, viajes, resaca, apuestas, estudio, adicciones).
4. Si la acción sigue activa: **regla de compromiso** — interrupción si la mejor alternativa supera +25 (o emergencia).
5. Colapso mental posible (umbral con estrés).
6. Nueva decisión (`decideNextAction`) → `startAction` (paga, asigna primer empleo + promesa si no hay profesión, sociales con eventos de relación).
7. Al cambiar de día: `dailyUpkeep` (salud, enfermedad, interés, riesgo de muerte, adicciones, consolidación de recuerdos + resumen diario, devoción).

## Estado actual verificado (seed 42, 365 días)

Vive, come/bebe/duerme con necesidades estables, se mueve por 8 localizaciones, socializa, estudia (1 estudio formal completo), consigue oficio y trabaja ~98 veces, apuesta, desarrolla adicciones, interrumpe actividades por emergencias (~1/día, sin thrash), enferma ocasionalmente, obedece susurros con sesgo, catch-up y save/load correctos, contexto IA ~3.000 chars tras un año. **27/27 tests en verde** (`npm test`).

## 12. Ambiente: el mundo vive solo

`src/world/ambience.ts` — la pieza que hace que "los datos cambien con el pasar
del tiempo sin reaccionar ni hacer nada".

**Indicadores derivantes** (un tick por hora simulada, también en catch-up):
- `animoCastillo` −100..100: deriva a 0 (×0.995/h), los eventos lo empujan.
- `rumorMercado`, `tensionCallejera`, `presenciaDivina` 0..100: decaen solos
  (1.2/0.8/0.4 por hora) y los eventos los levantan.
- `weather`: cadena de estados (despejado ⇄ nublado, lluvia → tormenta → lluvia,
  niebla → nublado) con transiciones por dado; `tormenta`/`lluvia`/`niebla`
  drenan confort ×1.6/×1.3/×1.15 mientras duren.
- Los precios reaccionan: `precio = base × (1 + tensión/500 − ánimo/800)`.

**Eventos de mundo** (15 tipos, dados por hora según condiciones): rumores,
fiestas, robos, visitas nobiliarias, presagios nocturnos, tormentas, nieblas,
precios buenos/malos, predicadores, peleas de taberna, niños jugando,
castigos en el patio, susurros espirituales. Cada evento:
1. Empuja los indicadores del mundo (siempre).
2. Si el humano está dentro de su alcance (`reach: "all" | localizaciones`),
   le aplica emociones y estrés — el mundo le toca sin que nadie actúe.
3. Entra en la crónica con carga emocional (y en el marco memorial si pesa).

El catálogo es declarativo y es el **puerto exacto de la IA de mundo**: el
modelo propondrá eventos/opciones/escenas aquí; el humano nunca es manejado
por la IA — decide solo con sus estadísticas, pensamientos y el mundo que le
toca. La deidad solo susurra.

## 13. Servidor e interfaz viva

- `src/server.ts`: node:http sin dependencias, solo loopback (127.0.0.1:6171).
  Tick cada segundo real (⏸/×1 canónica/×10/×60), estado completo por SSE
  (`/api/stream`), `/api/whisper`, `/api/speed`, `/api/skip`, `/api/save`.
  Autosave cada 60 s y en SIGINT; catch-up real al arrancar.
- `web/index.html`: una sola página sin framework. Paleta Wayward: piedra
  oscura (#1c1917/#292524), ámbar (#f59e0b) para lo humano y vivo, glow morado
  (#7c3aed) para el panel del vínculo divino, verde esmeralda/rojo para
  bien/mal, Inter + JetBrains Mono para números. Tres columnas: humano (barras
  con transición suave — se ven cambiar sin tocar nada), crónica viva, mundo +
  deidad.

## 14. Mundo abierto (18 localizaciones + viajes + exploración)

- `src/world/world.ts`: el mapa ya no es la ciudad. 18 localizaciones con
  `km` (distancia al centro urbano), `danger` (0-5) y `outdoor`. De las
  8 canónicas salen rutas: camino real (3 km), puente viejo (5), bosque
  sombrío (6, peligro 3), aldea de la ribera (7), colinas pastoriles (9),
  ermita del ermitaño (11), minas Zeal (12, canon), pantano bajo (14,
  peligro 5), ruinas olvidadas (15), puerto fluvial (18).
- `travelMinutes(from, to, weather)`: km × 9 min, multiplicado por clima
  (despejado 1.0, niebla 1.25, lluvia 1.3, tormenta 1.5). `startAction`
  aplica la duración real del mapa a las acciones `viajar_*`.
- Eventos de ruta (`resolveTravelEvents`): asalto proporcional al peligro
  (robo del 20-50% del dinero), paisajes, viajeros con rumores, accidentes
  (torceduras), tormentas que calan confort e higiene.
- Exploración (`explorar`, solo en zonas `outdoor`): éxito p ≈ 0.3 +
  curiosidad/300 + percepción/400. 9 descubrimientos declarativos con
  dinero/emociones/presencia divina/XP; la primera vez se registran en el
  marco memorial como episodios clave (`keyKind: "descubrimiento"`).
- **Inquietud de mundo** (`decision.ts` §10): cuantas más horas sin pisar
  una zona de km ≥ 3, más empuja viajar al salvaje y explorar. Los saltos
  entre sitios de la ciudad NO la reinician. Ponderada por curiosidad;
  los cobardes evitan rutas peligrosas (traits).
- Nadie camina horas para darse la vuelta: volver a la ciudad desde el
  salvaje pesa negativo durante las primeras horas (`retorno_inmediato`).
- Verificado (120 días, semillas 42/7/99/123): el don nadie sale 5-8 veces
  al mundo salvaje, explora 3-6 veces y trae 1-3 descubrimientos de
  "PRIMERA VEZ" al marco memorial.

## 15. Conversación deidad ⇄ humano (`src/human/dialogue.ts`)

- `classifyWhisper`: tono del susurro → orden / consuelo / burla / pregunta
  / misterio (listas de palabras + signos).
- El humano reacciona CON RETRASO (4-25 min de juego): `pendingReactions`
  se procesan en `step` tras avanzar el reloj (fix: antes se perdían las
  reacciones vencidas dentro del slice). `generateReaction` abre con
  apertura = confianza×0.5 + devoción×0.3 − estrés×0.2 + ánimo×0.15 −
  desconfianza×0.2; por debajo de −10 ni siquiera la oye (pensamiento de
  negación). Tiers: murmullo/pensamiento → respuesta según tono (matizada
  por terquedad). En compañía responde en voz alta; solo, piensa.
- **El trato mueve el vínculo**: consolar +2.2 confianza, burlar −3.2,
  ordenar −0.6 (la obediencia por miedo no es cariño). La conversación es
  el camino para caerle bien.
- **Creencia evolutiva** (`beliefStage`): 7 etapas (inicio → escucha →
  temor/órdenes → cuidado → guía → fe) derivadas de confianza, devoción y
  trato acumulado (`ordersHeard/comfortsHeard/mocksHeard`). Al cambiar de
  etapa se anuncia en la crónica: "Ahora cree que la voz es esto: …".
- Oraciones: el humano habla HACIA la voz por iniciativa propia (al rezar).
- Interfaz: chat estilo mensajería (susurros morado a la derecha, humano a
  la izquierda; pensamientos en itálica tenue; oraciones destacadas en
  ámbar). En CLI: comando `hablar`.

## 16. Frontera de la IA (decisión de diseño)

- Los eventos del catálogo llevan `mode: "scripted" | "emergent"`
  (`src/world/ambience.ts`, exportado como `EVENTS`). Emergentes: rumor
  escandaloso, fiesta improvisada, robo en el mercado, predicador,
  peleas de taberna, niños jugando, susurro espiritual, presagio.
  Scripted: clima, economía, casa nobiliaria.
- La IA (capa futura) actuará SOLO sobre los emergentes: reescribir,
  encadenar o sustituir. También simulará las reacciones conversacionales.
  El resto del motor no distingue: los emergentes usan la misma estructura
  que los scripted, así que la integración no toca la lógica central.
