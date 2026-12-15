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

## 4. Emociones y ánimo (RimWorld)

- 10 emociones como **moodlets con decay exponencial** por half-life (6–16 h).
- Convención: magnitud positiva 0..100; las de valencia negativa se restan en el agregado.
- `aggregateMood` = emociones (55%) + necesidades (65% × desviación de 55) + salud (40% × desviación de 70), amortiguado por entereza `(compostura + voluntad)/2`.
- **Colapso mental** si mood < umbral (`-55 + resistencia*0.25`): apático / ansioso / iracundo según emoción dominante.

## 5. Personalidad y decisión (CK3 + utilidad multi-factor)

`scoreAction` suma 9 factores ponderados:

1. Satisfacción de necesidades: Σ `satisfies[n] × urg(n)` — dominante.
2. Motivaciones (1..100) por tipo de acción.
3. Traits (diligencia, curiosidad, templanza…).
4. Tensión ética (valores violados penalizan).
5. Ánimo (mood bajo reduce acciones exigentes).
6. Gustos / fobias / antojos / metas activas.
7. Presión económica (finUrg).
8. Hábito: repetir una acción reciente tiene coste/beneficio (rutinas emergentes).
9. Sesgo de susurro + ruido gaussiano.

- **Deber laboral**: hábito +20 + diligencia×16 en horario 8–18 h con profesión.
- **Espontaneidad 8%**: elige la 2ª/3ª opción — variabilidad emergente sin romper el determinismo (el 8% viene del RNG con semilla).
- Viajes como acciones (`viajar_<loc>`): heredan urgencia de lo que resuelven en destino.

## 6. Habilidades y estudio (regla canónica #21)

- 14 skills, XP por uso/entrenamiento; **sin estudio el ritmo cae a x1/3**.
- **El nivel 3+ exige estudio formal**: 40 h acumuladas por nivel marcan `studied`.
- Multiplicadores: aptitud del atributo rector, capacidad de aprendizaje, edad (`ageFactor`: 1.0 hasta 30).

## 7. Salud y muerte (CK3)

- Barra de salud + condiciones con severidad y progresión por hora (reposo cura).
- Enfermedad diaria probabilística (higiene, edad).
- **Muerte anual**: `risk = 0.0012 + 0.0035·(años_pasados_del_prime_genético/12)^1.8`, ajustada por salud, carga de condiciones y constitución. Muerte del humano = muerte de la deidad (salvo habilidades futuras).

## 8. Economía

- Precios por servicio; `pay` con **crédito de emergencia ≤30 y solo si deuda < 50** (si no, la acción falla).
- `comer` gratis en cuartos del castillo (`freeAt`); `comer_bien` es lujo (`noCredit: true`).
- Salarios de entrada: mozo 0.35, apaniguado 0.5, escribano aprendiz… (por hora de juego).
- Interés diario sobre deuda. Balance verificado: deuda 265 → 19.7 en 60 días con comer-gratis + lujo-sin-crédito.

## 9. Deidad y susurros (fase 1)

- **Susurros de 30 caracteres**, sin límite de cantidad. Historial en `deityWhisperHistory`.
- Palabras clave → **sesgo de decisión** (bias en el scoring de acciones correspondientes).
- `DeityBond`: `trust`, `perceivedIntent` (lo que el humano cree que la deidad quiere — stat clave), `devotion` (decae con el upkeep diario).
- **Puerto de IA** (fase 2): reemplazar el keyword-map de `sendWhisper` por interpretación LLM, y el resumen mecánico de `EpisodicMemory.consolidate` por consolidación con modelo. El EventLog ya guarda carga emocional por evento para eso.

## 10. Ciclo de paso (`step`)

Slices ≤ 60 min:
1. Decay de necesidades + restauración de la acción en curso.
2. Decay de emociones.
3. Fin de acción → efectos (`finishAction`: pagar/cobrar, viajes, resaca, apuestas, estudio, adicciones).
4. Colapso mental posible.
5. Nueva decisión (`decideNextAction`) → `startAction` (paga, asigna primer empleo si no hay profesión, sociales con NPCs del lugar).
6. Al cambiar de día: `dailyUpkeep` (salud, enfermedad, interés, riesgo de muerte, adicciones, consolidación de recuerdos, devoción).

## Estado actual verificado (seed 42, 90 días)

Vive, come/bebe/duerme con necesidades estables, se mueve por 8 localizaciones, socializa, estudia, consigue oficio, apuesta y desarrolla adicciones, enferma ocasionalmente, obedece susurros con sesgo, catch-up y save/load correctos. 14/14 tests de humo en verde (`npm test`).
