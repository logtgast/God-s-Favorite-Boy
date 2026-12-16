// Sistema de decisión por utilidad (The Sims + CK3 + Dwarf Fortress):
// score = Σ satisfies[necesidad] × urgencia(necesidad)
//       + Σ motivación × peso_motivación × urgencia_normalizada
//       + boosts de traits − inhibiciones de traits
//       − tensión ética (violar valores cuesta estrés)
//       + objetivos + gustos + antojos de adicción + sesgo de rutina + ruido.
// Las necesidades críticas dominan por diseño (curva exponencial).

import type { HumanState } from "../human/human.ts";
import { NEED_KEYS, needUrgency, averageNeed, requiredEmergencyAction } from "../human/needs.ts";
import type { NeedKey } from "../human/needs.ts";
import { aggregateMood, EMOTION_KEYS, emotionImpulses } from "../human/emotions.ts";
import { ethicalTension, GOAL_HORIZON_WEIGHT } from "../human/personality.ts";
import type { Tag } from "../human/personality.ts";
import { Rng } from "../core/rng.ts";
import { findLocation } from "../world/world.ts";
import type { LocationDef } from "../world/world.ts";
import { ALL_ACTIONS, isTravel, travelTarget } from "./actions.ts";
import type { ActionDef, ServiceKind } from "./actions.ts";
import { findProfession, professionEligible } from "../human/skills.ts";
import { Clock, MINUTES_PER_DAY } from "../core/time.ts";

export interface ActionScore {
  action: ActionDef;
  score: number;
  breakdown: Record<string, number>;
}

export interface DecisionContext {
  human: HumanState;
  clock: Clock;
  relations: Record<string, unknown>;
  econ: { prices: Record<string, number> };
  /** Sesgos aprendidos: contador de veces que se ha elegido cada acción. */
  habitCounts: Record<string, number>;
  /** Influencia del último susurro divino -1..1 por acción, o null. */
  whisperBias: Record<string, number> | null;
  rng: Rng;
}

function locationAllows(loc: LocationDef, action: ActionDef): boolean {
  if (action.locations) return action.locations.includes(loc.id);
  if (!action.services || action.services.length === 0) return true;
  return action.services.every((s) => loc.services.includes(s as ServiceKind));
}

function likeBonus(human: HumanState, action: ActionDef): number {
  let bonus = 0;
  for (const tag of action.tags ?? []) {
    const v = human.personality.likes[tag as Tag];
    if (v !== undefined) bonus += v * 0.06;
  }
  return bonus;
}

function addictionCraving(human: HumanState, action: ActionDef): number {
  let craving = 0;
  for (const add of human.personality.addictions) {
    if (!(action.tags ?? []).includes(add.tag)) continue;
    // Antojo crece con las horas sin consumir y con la intensidad.
    craving += (add.intensity / 100) * Math.min(30, add.hoursSinceIndulgence * 0.25);
  }
  return craving;
}

function goalBonus(human: HumanState, action: ActionDef): number {
  if (!action.goalKind) return 0;
  let bonus = 0;
  for (const g of human.personality.goals) {
    if (g.kind !== action.goalKind) continue;
    // Las metas de horizonte cercano pesan más (inmediata 1.0 … largo 0.6).
    const hw = GOAL_HORIZON_WEIGHT[g.horizon ?? "corto"];
    bonus += (g.priority / 100) * 25 * hw;
  }
  return bonus;
}

function phobiaPenalty(human: HumanState, action: ActionDef): number {
  let penalty = 0;
  for (const ph of human.personality.phobias) {
    if (!(action.tags ?? []).includes(ph.tag)) continue;
    penalty += (ph.intensity / 100) * 40;
  }
  return penalty;
}

export function isActionAvailable(
  human: HumanState,
  action: ActionDef,
  loc: LocationDef,
  clock: Clock,
): { ok: boolean; reason?: string } {
  if (!locationAllows(loc, action)) return { ok: false, reason: "lugar" };
  if (action.id.startsWith("viajar_") && action.id === `viajar_${loc.id}`) {
    return { ok: false, reason: "ya está aquí" };
  }
  if (!action.nightOk && Clock.isNight(clock.hourOfDay)) return { ok: false, reason: "noche" };
  if (action.cost && human.money < action.cost && !(action.freeAt ?? []).includes(loc.id)) {
    const creditOk = !action.noCredit && action.cost <= human.money + 30 && human.debt < 50;
    if (!creditOk) return { ok: false, reason: "dinero" };
  }
  if (action.requiresProfession) {
    if (human.professionId) {
      const prof = findProfession(human.professionId);
      if (!prof || !professionEligible(prof, human.skills, human.baseAttributes as unknown as Record<string, number>)) {
        return { ok: false, reason: "requisitos" };
      }
    }
    // Sin profesión aún: el puesto de entrada se asigna al iniciar la acción.
  }
  if (action.id === "dormir" && human.needs.energia > 90) {
    return { ok: false, reason: "descansado" };
  }
  if (action.id === "comer" && human.needs.hambre > 92) {
    return { ok: false, reason: "saciado" };
  }
  if (action.requiresSkill) {
    if (human.skills[action.requiresSkill.key].level < action.requiresSkill.level) {
      return { ok: false, reason: "skill" };
    }
  }
  return { ok: true };
}

export function scoreAction(ctx: DecisionContext, action: ActionDef): ActionScore {
  const h = ctx.human;
  const breakdown: Record<string, number> = {};

  // Estar en plena naturaleza tira a mirar alrededor (Godville: el mundo se
  // explora cuando estás en él). La curiosidad es máxima al llegar y se
  // desinfla con las horas; el peligro modera; los cobardes miran para otro lado.
  const here = findLocation(h.locationId);
  let explorarAqui = 0;
  if (action.id === "explorar" && here.km >= 3) {
    const curiosity = (h.personality.traits.curiosidad ?? 50) / 100;
    const hoursHere = Math.max(0, (ctx.clock.t - (h.locationSince ?? ctx.clock.t)) / 60);
    explorarAqui = Math.max(0, 135 + curiosity * 30 - here.danger * 2.5 - hoursHere * 10);
  }
  breakdown.explorar_aqui = explorarAqui;

  // Nadie camina horas hasta un sitio para darse la vuelta en cuanto llega:
  // desde el mundo abierto, volver a la ciudad pesa hasta que pasan horas.
  let retornoInmediato = 0;
  if (here.km >= 3 && isTravel(action.id)) {
    const target = findLocation(travelTarget(action.id));
    if (target.km < 3) {
      const hoursHere = Math.max(0, (ctx.clock.t - (h.locationSince ?? ctx.clock.t)) / 60);
      retornoInmediato = -Math.max(0, 45 - hoursHere * 3);
    }
  }
  breakdown.retorno_inmediato = retornoInmediato;

  // 1. Necesidades que satisface (dominante).
  let needScore = 0;
  for (const key of NEED_KEYS) {
    const restore = action.restores[key];
    if (!restore) continue;
    const urgency = needUrgency(h.needs[key]);
    needScore += (restore / 20) * urgency;
  }
  breakdown.necesidades = needScore;

  // 2. Motivaciones.
  const avgUrg = (100 - averageNeed(h.needs)) / 100;
  let motScore = 0;
  for (const [k, w] of Object.entries(action.motivations)) {
    const m = h.personality.motivations[k as keyof typeof h.personality.motivations] ?? 30;
    motScore += (m / 100) * (w ?? 0) * 40;
  }
  motScore *= 0.6 + 0.4 * (1 - avgUrg); // las motivaciones pesan más cuando las necesidades están cubiertas
  breakdown.motivaciones = motScore;

  // 3. Traits.
  let traitScore = 0;
  for (const [k, w] of Object.entries(action.traitBoost ?? {})) {
    traitScore += ((h.personality.traits[k as keyof typeof h.personality.traits] ?? 50) / 100) * (w ?? 0) * 18;
  }
  for (const [k, w] of Object.entries(action.traitInhibit ?? {})) {
    traitScore -= ((h.personality.traits[k as keyof typeof h.personality.traits] ?? 50) / 100) * (w ?? 0) * 18;
  }
  // Facetas nuevas: la pereza frena el esfuerzo sostenido; la cobardía evita
  // el riesgo físico; el egoísmo desincenta el favor social gratuito.
  const isEffort = action.id === "trabajar" || action.id === "estudiar" || action.id === "entrenar_combate";
  if (isEffort) traitScore -= (h.personality.traits.pereza / 100) * 12;
  if ((action.tags ?? []).some((t) => t === "peleas" || t === "aventura")) {
    traitScore -= (h.personality.traits.cobardia / 100) * 20;
  }
  breakdown.traits = traitScore;

  // 4. Tensión ética (CK3 stress): coste de actuar contra los propios valores.
  const tension = ethicalTension(h.personality, action.ethics);
  breakdown.tension_etica = -tension;

  // 5. Estado emocional y ánimo.
  const mood = aggregateMood({
    emotions: h.emotions, averageNeed: averageNeed(h.needs),
    compostura: h.baseAttributes.compostura, voluntad: h.baseAttributes.voluntad,
    salud: h.health.salud,
  });
  let moodScore = 0;
  // Aburrido => busca ocio/apuestas/paseos. Motivado => estudia/trabaja/entrena.
  if (h.emotions.aburrimiento > 15) {
    if ((action.tags ?? []).some((t) => t === "apuestas" || t === "juegos_de_mesa") || action.id === "pasear") moodScore += h.emotions.aburrimiento * 0.3;
    // Las paredes conocidas aburren: el mundo abierto llama (Godville).
    if (isTravel(action.id) || action.id === "explorar") moodScore += h.emotions.aburrimiento * 0.45;
  }
  if (h.emotions.motivacion > 15 && (action.id === "estudiar" || action.id === "entrenar_combate" || action.id === "trabajar")) {
    moodScore += h.emotions.motivacion * 0.25;
  }
  if (h.emotions.estres > 20 && action.restores.confort) moodScore += h.emotions.estres * 0.2;
  // Colapso mental: conducta alterada (RimWorld break).
  if (h.breakdown === "apatico") moodScore -= 10;
  if (h.breakdown === "iracundo" && action.id === "beber") moodScore += 15;
  if (h.breakdown === "ansioso" && action.id === "rezar") moodScore += 12;
  // Transición emocional: ira > 70 con percepción baja => impulsividad.
  if (emotionImpulses(h.emotions, h.baseAttributes.percepcion).impulsive && (action.id === "beber" || action.id === "apostar")) {
    moodScore += 18;
  }
  // Estrés acumulado (CK3): paraliza el esfuerzo, busca alivio inmediato.
  if (h.stress > 50 && isEffort) moodScore -= (h.stress - 50) * 0.3;
  if (h.stress > 50 && (action.restores.confort || action.id === "higiene" || action.id === "dormir")) {
    moodScore += (h.stress - 50) * 0.2;
  }
  breakdown.animo = moodScore;

  // 6. Gustos, fobias, adicciones, objetivos.
  breakdown.gustos = likeBonus(h, action);
  breakdown.fobias = -phobiaPenalty(h, action);
  breakdown.antojo = addictionCraving(h, action);
  breakdown.objetivos = goalBonus(h, action);

  // 6b. Presión económica: el dinero funciona como necesidad virtual. La
  // urgencia financiera escala con lo vacía que está la bolsa y la deuda,
  // ponderada por el salario del puesto (trabajar "satisface" esa urgencia).
  let moneyPressure = 0;
  if (action.wagePerHour) {
    const finUrg = Math.max(0, Math.min(200, (25 - h.money) * 6 + h.debt * 2));
    moneyPressure = Math.min(170, finUrg * (0.6 + action.wagePerHour));
  }
  breakdown.presion_economica = moneyPressure;

  // 7. Rutina/hábito (DF: las rutinas estabilizan el día).
  const habitCount = ctx.habitCounts[action.id] ?? 0;
  const hour = ctx.clock.hourOfDay;
  let habit = 0;
  if (action.id === "dormir" && (hour >= 22 || hour < 5)) habit += 30;
  if (action.id === "comer" && (hour >= 7 && hour < 9 || hour >= 13 && hour < 15 || hour >= 20 && hour < 22)) habit += 20;
  // Deber laboral: con oficio, el día laborable empuja con fuerza (prioridad de
  // trabajo estilo RimWorld), matizada por la diligencia del personaje.
  if (action.id === "trabajar" && hour >= 8 && hour < 18 && h.professionId) {
    habit += 20 + (h.personality.traits.diligencia / 100) * 16;
  }
  if (action.id === "trabajar" && (Clock.isNight(hour))) habit -= 25;
  habit += Math.min(8, habitCount * 0.15);
  breakdown.habito = habit;

  // 8. Susurro divino pendiente (influencia, nunca control).
  if (ctx.whisperBias && ctx.whisperBias[action.id]) {
    breakdown.susurro = ctx.whisperBias[action.id] * 22;
  }

  // 9. Ruido para conducta emergente.
  const noise = ctx.rng.gauss(0, 6);
  breakdown.ruido = noise;

  // 10. Inquietud de mundo: cuantas más horas sin pisar el mundo abierto
  // (km >= 3), más tira hacia explorar y viajar a zonas lejanas. Los saltos
  // entre sitios de la ciudad NO la reinician. Pesada por la curiosidad.
  let wanderlust = 0;
  const wildTarget = isTravel(action.id)
    ? findLocation(travelTarget(action.id)).km >= 3
    : false;
  if (wildTarget || action.id === "explorar") {
    const hoursWild = Math.max(0, (ctx.clock.t - (h.lastWildVisit ?? 0)) / 60);
    const curiosity = (h.personality.traits.curiosidad ?? 50) / 100;
    wanderlust = Math.min(90, hoursWild * 0.9 * (0.5 + curiosity));
  }
  breakdown.inquietud = wanderlust;

  const total = needScore + motScore + traitScore - tension + moodScore
    + breakdown.gustos + breakdown.fobias + breakdown.antojo
    + breakdown.objetivos + moneyPressure + habit + (breakdown.susurro ?? 0)
    + wanderlust + explorarAqui + retornoInmediato + noise;

  return { action, score: total, breakdown };
}

export function decideNextAction(ctx: DecisionContext): ActionScore | null {
  const loc = findLocation(ctx.human.locationId);
  const candidates: ActionScore[] = [];
  for (const action of ALL_ACTIONS) {
    const avail = isActionAvailable(ctx.human, action, loc, ctx.clock);
    if (!avail.ok) continue;
    candidates.push(scoreAction(ctx, action));
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  // Con baja probabilidad elige la 2ª o 3ª opción: espontaneidad emergente.
  if (candidates.length > 2 && ctx.rng.chance(0.08)) {
    const idx = ctx.rng.int(1, Math.min(2, candidates.length - 1));
    return candidates[idx];
  }
  return candidates[0];
}

export function actionDuration(rng: Rng, action: ActionDef): number {
  return Math.floor(rng.range(action.minMinutes, action.maxMinutes));
}

/** Acciones que el humano abandona si surge algo claramente mejor (regla +25). */
const INTERRUPTIBLE = new Set([
  "socializar", "pasear", "rezar", "holgazanear", "higiene", "beber", "apostar",
]);

/**
 * Regla de compromiso de la matriz de decisión: solo cambia de acción si la
 * nueva supera a la actual en +25 puntos, salvo emergencia de necesidad
 * crítica (esa siempre interrumpe).
 */
export function considerInterrupt(ctx: DecisionContext, currentId: string): ActionScore | null {
  const h = ctx.human;
  const emergency = requiredEmergencyAction(h.needs);

  if (!INTERRUPTIBLE.has(currentId)) {
    // Una acción no interrumpible solo se abandona por emergencia distinta de ella.
    if (!emergency || emergency === currentId) return null;
  }

  const curDef = ALL_ACTIONS.find((a) => a.id === currentId);
  const curScore = curDef ? scoreAction(ctx, curDef).score : -1000;

  const loc = findLocation(h.locationId);
  let best: ActionScore | null = null;
  for (const action of ALL_ACTIONS) {
    const avail = isActionAvailable(h, action, loc, ctx.clock);
    if (!avail.ok) continue;
    const s = scoreAction(ctx, action);
    if (!best || s.score > best.score) best = s;
  }
  if (!best) return null;
  if (best.action.id === currentId) return null;
  const margin = emergency && best.action.id === emergency ? 0 : 25;
  if (best.score > curScore + margin) return best;
  return null;
}
