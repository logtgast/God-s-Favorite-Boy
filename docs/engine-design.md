# Diseño del motor — God's Favorite Boy

Documento vivo del motor mecánico. Referentes aplicados: **Godville** (autonomía
del avatar, reacción a órdenes, muerte/transferencia), **Crusader Kings 3**
(traits con intensidad, stress engine, decisiones por pesos, relaciones
multidimensionales), **The Sims / RimWorld / Dwarf Fortress** (needs engine
decreciente, acciones reactivas, supervivencia).

## 1. Bucle de simulación

`step(world, minutes)` avanza en trozos ≤60 min:

1. `tickNeeds` — degradación por hora + interacciones (críticos drenan salud y suben estrés).
2. Restauración por hora de la acción en curso.
3. Emociones: decaimiento + transiciones del spec §3.4.
4. Reloj (20 min reales = 1 día de juego).
5. Reacciones pendientes de la conversación (retraso 4-25 min).
6. Ambiente: un tick por hora cruzada; el mundo vive solo.
7. Acción: ¿termina? ¿se interrumpe? Las emergencias (9999) interrumpen siempre
   excepto a otra emergencia biológica; lo interrumpido se retoma (`resumeAction`)
   y el trabajo se liquida prorrateado aunque se interrumpa.
8. Utility AI elige la siguiente acción.

## 2. Utility AI (factores y calibración)

| Factor | Detalle |
|---|---|
| Necesidades | restauración × urgencia exponencial (dispara solo en déficit>55) × peso (biológicas 1.0, psicológicas 0.4-0.55) |
| Personalidad | traitBoost − traitInhibit (×18) |
| Metas | bono por horizonte (§5.2) |
| Motivaciones | puente traits → motivaciones latentes |
| Ética / fobias | tensión ética y penalización de fobias |
| Ánimo | emociones agregadas + breakdowns (impulsividad iracunda, apatía) |
| Presión económica | finUrg = (25−dinero)×8 + deuda×4, cap 420; empuja viajar a sitios con trabajo |
| Rutina | comer en horas, dormir de noche, **trabajar 08-18** (×diligencia), asueto semanal (cada 7º día: excursión +130, trabajo −60) |
| Susurro | sesgo de la deidad ×22 (influencia, nunca control) |
| Inquietud | horas sin pisar naturaleza pura ×curiosidad; damp por deuda |
| Novedad | `explorar_aqui` al llegar a salvaje (km≥3, naturaleza pura), se agota al explorarlo (96 h de regeneración) |
| Retorno | nadie se va en <5 h de llegar al salvaje |
| Ruido | gaussiano (espontaneidad emergente) |

Emergencia: la necesidad crítica dicta su `accionRequerida` con score 9999.

## 3. Balance verificado (90 días × 5 semillas)

- 5/5 sobreviven; todos consiguen oficio (mozo) y skills nivel 2-4.
- Reparto del día: dormir ~35%, trabajar ~15%, social ~13%, comer/beber ~12%,
  ocio ~10%, exploración ~1 día de cada 4-5 (excursiones al salvaje en asuetos).
- Dinero positivo sostenido (2-13 monedas a los 90 días), deuda 0 tras la inicial.
- 4-11 descubrimientos por corrida, 60-90 relaciones tejidas, 3-8 primeros
  descubrimientos "PRIMERA VEZ" archivados como episodios clave.

## 4. Conversación (creencia en 7 etapas)

`inicio → escucha → temor → ordenes → cuidado → guia → fe`

- Tonos: burla / consuelo / orden / pregunta / misterio (normalización de
  acentos; el consuelo sube confianza, la burla la hunde).
- Apertura = trust×0.5 + devoción×0.3 − estrés×0.2 + ánimo×0.15 − desconfianza×0.2.
- <−10: no oye nada (pensamiento interno); con vínculo: reacción escrita y,
  cuando cambia la etapa, anuncio en la crónica.
- Reacción diferida 4-25 min (el humano no responde al instante: piensa).

## 5. Offline (event-sourcing por bloques)

`catchUpMinutes` reconstruye la ausencia en bloques de 4 h: noche = dormir
(directo, sin decisiones si no hay emergencias), día/tarde = rutinas del
Utility AI; dados de incidentes por bloque (fiebre 3%, apuestas descontroladas,
cruces sociales 5%). Todo queda en la crónica consultable.

## 6. Mortalidad (spec §9.2)

`P = ((edad−50)^2.2)/10000 × (2.0 − CON/100) × mod_condiciones`, chequeo diario
desde los 55. Verificado: 8/8 ancianos de 62-73 años mueren en ≤400 días;
nadie muere antes de 55 por esta vía.

## 7. Interfaces reservadas para la IA (fase 2)

- `EVENTS[].mode: "emergent" | "scripted"` — la IA narrará los emergentes.
- `log.getRelevantContext(queryType, t, charsLimit=12000)` — contexto listo
  para un LLM local con budget de caracteres.
- `pendingReactions` — la reacción de conversación puede ser generada por IA.
- El humano nunca llama a un modelo: sigue siendo 100% determinista.
