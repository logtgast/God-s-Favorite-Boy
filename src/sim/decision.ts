// Utility AI (spec §6.2): opciones vivas → score = Σ recursos/peso/factor →
// × factor de personalidad × factor de necesidad × factor de meta actual.

import { clamp } from "../core/rng.ts";
import type { Rng } from "../core/rng.ts";
import type { Clock } from "../core/time.ts";
import type { HumanState } from "../human/human.ts";
import { needUrgency, averageNeed, severeNeeds, NEED_DEFS } from "../human/needs.ts";
import { aggregateMood, type Emotions } from "../human/emotions.ts";
import { ethicalTension, phobiaPenalty } from "../human/personality.ts";
import { goalBonus, progressGoal } from "../human/goals.ts";
import { findProfession, professionEligible } from "../human/skills.ts";
import { findLocation, travelMinutes, type LocationDef, type Weather } from "../world/world.ts";
import type { Econ } from "../world/economy.ts";
import { ALL_ACTIONS, isTravel, travelTarget, type ActionDef } from "./actions.ts";

export interface DecisionContext {
  human: HumanState;
  clock: Clock;
  weather: Weather;
  econ: Econ;
  habitCounts: Record<string, number>;
  /** Sesgo del último susurro divino -1..1 por acción, o null. */
  whisperBias: Record<string, number> | null;
  rng: Rng;
}

export interface ActionScore {
  action: ActionDef;
  score: number;
  breakdown: Record<string, number>;
}

function locationAllows(loc: LocationDef, action: ActionDef): boolean {
  if (action.locations) return action.locations.includes(loc.id);
  if (!action.services || action.services.length === 0) return true;
  return action.services.every((s) => loc.services.includes(s));
}

function isActionAvailable(h: HumanState, action: ActionDef, loc: LocationDef, clock: Clock, weather: Weather): { ok: boolean; reason?: string } {
  if (!locationAllows(loc, action)) return { ok: false, reason: "lugar" };
  if (isTravel(action.id) && action.id === `viajar_${loc.id}`) return { ok: false, reason: "ya está aquí" };
  if (isTravel(action.id)) {
    const target = findLocation(travelTarget(action.id));
    if (travelMinutes(loc.id, target.id, weather) > 420) return { ok: false, reason: "demasiado lejos" };
  }
  if (!action.nightOk && (clock.hourOfDay < 6 || clock.hourOfDay >= 22)) return { ok: false, reason: "noche" };
  if (action.cost !== undefined && h.money < action.cost && !(action.freeAt ?? []).includes(loc.id)) {
    const creditOk = !action.noCredit && action.cost <= h.money + 30 && h.debt < 50;
    if (!creditOk) return { ok: false, reason: "dinero" };
  }
  if (action.id === "trabajar") {
    if (h.professionId) {
      const prof = findProfession(h.professionId);
      if (!prof || !professionEligible(prof, h.skills)) return { ok: false, reason: "oficio" };
    }
  }
  if (action.id === "dormir" && h.needs.sueno > 90) return { ok: false, reason: "descansado" };
  if (action.id === "comer" && h.needs.hambre > 92) return { ok: false, reason: "saciado" };
  return { ok: true };
}

export function scoreAction(ctx: DecisionContext, action: ActionDef): ActionScore {
  const h = ctx.human;
  const breakdown: Record<string, number> = {};

  // 1) Factor de necesidad (dominante): restauraciones × urgencia exponencial.
  // Las necesidades biológicas mandan; las psicológicas empujan, no dictan.
  const NEED_WEIGHT: Record<string, number> = {
    hambre: 1, sed: 1, sueno: 1, salud: 1, higiene: 0.8,
    saludMental: 0.55, social: 0.55, ocio: 0.5, confort: 0.45, libido: 0.4,
  };
  let needScore = 0;
  for (const [key, restore] of Object.entries(action.restores)) {
    if (!restore) continue;
    const weight = NEED_WEIGHT[key] ?? 0.7;
    needScore += (restore / 20) * needUrgency(h.needs[key as keyof typeof h.needs]) * weight;
  }
  breakdown.necesidades = needScore;

  // 2) Factor de personalidad: traitBoost − traitInhibit.
  let traitScore = 0;
  for (const [k, w] of Object.entries(action.traitBoost ?? {})) {
    traitScore += ((h.personality.traits[k as keyof typeof h.personality.traits] ?? 50) / 100) * (w ?? 0) * 18;
  }
  for (const [k, w] of Object.entries(action.traitInhibit ?? {})) {
    traitScore -= ((h.personality.traits[k as keyof typeof h.personality.traits] ?? 50) / 100) * (w ?? 0) * 18;
  }
  if (action.id === "trabajar" || action.id === "estudiar" || action.id === "entrenar_combate") {
    traitScore -= (h.personality.traits.pereza / 100) * 12;
  }
  if ((action.tags ?? []).some((t) => t === "aventura" || t === "combate")) {
    traitScore -= (h.personality.traits.cobardia / 100) * 20;
  }
  breakdown.personalidad = traitScore;

  // 3) Factor de meta actual (jerarquía por horizonte, spec §5.2).
  const meta = goalBonus(h.goals, action.goalKind);
  breakdown.metas = meta;

  // 4) Motivaciones latentes derivadas de la personalidad (puente spec §2↔§5).
  const avgDeficit = (100 - averageNeed(h.needs)) / 100;
  let motScore = 0;
  const traitToMotivation: Record<string, string> = {
    recompensa: "ambicion", placer: "curiosidad", carrera: "diligencia",
    relacion: "sociabilidad", conocimiento: "curiosidad", estatus: "arrogancia",
    finanzas: "ambicion", influencia: "ambicion", seguridad: "templanza",
    libertad: "curiosidad", legado: "ambicion", redencion: "empatia",
  };
  for (const [k, w] of Object.entries(action.motivations)) {
    const traitKey = traitToMotivation[k];
    const traitValue = traitKey ? h.personality.traits[traitKey as keyof typeof h.personality.traits] ?? 50 : 50;
    motScore += (traitValue / 100) * (w ?? 0) * 30;
  }
  motScore *= 0.6 + 0.4 * (1 - avgDeficit);
  breakdown.motivaciones = motScore;

  // 5) Tensión ética + fobias.
  const tension = ethicalTension(h.personality.values, action.ethics);
  breakdown.tension_etica = -tension;
  const fobias = -phobiaPenalty(h.personality.phobias, action.tags ?? []);
  breakdown.fobias = fobias;

  // 6) Estado emocional y ánimo.
  const mood = aggregateMood(h.emotions as Emotions, h.needs.salud, h.needs.saludMental);
  let moodScore = 0;
  if (h.emotions.aburrimiento > 15) {
    if ((action.tags ?? []).some((t) => t === "apuestas" || t === "juegos_de_mesa") || action.id === "pasear") {
      moodScore += h.emotions.aburrimiento * 0.3;
    }
  }
  if (h.emotions.motivacion > 15 && (action.id === "estudiar" || action.id === "entrenar_combate" || action.id === "trabajar")) {
    moodScore += h.emotions.motivacion * 0.25;
  }
  if (h.stress > 50 && action.restores.confort) moodScore += (h.stress - 50) * 0.2;
  if (h.stress > 50 && (action.id === "trabajar" || action.id === "estudiar")) moodScore -= (h.stress - 50) * 0.3;
  if (h.breakdown === "apatico") moodScore -= 10;
  if (h.breakdown === "iracundo" && action.id === "beber") moodScore += 15;
  if (h.breakdown === "ansioso" && action.id === "rezar") moodScore += 12;
  if (h.emotions.ira > 70 && h.effective.percepcion < 45 && (action.id === "apostar" || action.id === "beber")) {
    moodScore += 18;
  }
  breakdown.animo = moodScore;

  // 7) Presión económica: el dinero como necesidad virtual. También empuja
  // a VIAJAR hacia donde hay trabajo (sin esto, el pobre se queda en casa).
  let moneyPressure = 0;
  const finUrg = clamp((25 - h.money) * 8 + h.debt * 4, 0, 300);
  if (action.wagePerHour) {
    moneyPressure = Math.min(420, finUrg * (0.6 + action.wagePerHour));
  }
  if (isTravel(action.id) && findLocation(travelTarget(action.id)).services.includes("trabajo")) {
    moneyPressure = Math.max(moneyPressure, Math.min(420, finUrg * 1.2));
  }
  breakdown.presion_economica = moneyPressure;

  // 8) Rutina/hábito + deber laboral (spec §10: 08-18 son horas de oficio).
  const hour = ctx.clock.hourOfDay;
  let habit = 0;
  if (action.id === "dormir" && (hour >= 22 || hour < 5)) habit += 30;
  if (action.id === "comer" && ((hour >= 7 && hour < 9) || (hour >= 13 && hour < 15) || (hour >= 20 && hour < 22))) habit += 20;
  if (action.id === "trabajar" && hour >= 8 && hour < 18) {
    if (h.professionId) {
      habit += 85 * (0.55 + (h.personality.traits.diligencia / 100) * 0.9);
    } else {
      habit += 55 * (0.55 + (h.personality.traits.ambicion / 100) * 0.9);
    }
  }
  if (action.id === "trabajar" && (hour < 6 || hour >= 22)) habit -= 25;
  if ((action.id === "socializar" || action.id === "pasear" || action.id === "apostar") && hour >= 8 && hour < 18) habit -= 25;
  // Asueto: cada 7º día el cuerpo se niega a la rutina y pide mundo.
  const restDay = ctx.clock.day % 7 === 6;
  if (restDay && hour >= 8 && hour < 18) {
    if (action.id === "trabajar") habit -= 60;
    const wildTrip = action.id === "explorar" || (isTravel(action.id) && (() => { const t = findLocation(travelTarget(action.id)); return t.services.includes("naturaleza") && !t.services.includes("trabajo"); })());
    if (wildTrip) habit += 130;
    else if (action.id === "pasear") habit += 40;
  }
  habit += Math.min(8, (ctx.habitCounts[action.id] ?? 0) * 0.15);
  breakdown.habito = habit;

  // 9) Susurro divino (influencia, nunca control).
  let susurro = 0;
  if (ctx.whisperBias && ctx.whisperBias[action.id]) susurro = ctx.whisperBias[action.id] * 22;
  breakdown.susurro = susurro;

  // 10) Inquietud de mundo: horas sin pisar la naturaleza pura.
  let wanderlust = 0;
  const here = findLocation(h.locationId);
  const wildHere = here.services.includes("naturaleza") && !here.services.includes("trabajo");
  const wildTarget = isTravel(action.id)
    ? (() => { const t = findLocation(travelTarget(action.id)); return t.services.includes("naturaleza") && !t.services.includes("trabajo"); })()
    : false;
  if (wildTarget || wildHere || action.id === "explorar") {
    const hoursWild = Math.max(0, (ctx.clock.t - h.lastWildVisit) / 60);
    wanderlust = Math.min(210, hoursWild * 1.4 * (0.5 + h.personality.traits.curiosidad / 100));
    // Con deudas, nadie peregrina por gusto.
    wanderlust *= clamp(1 - h.debt / 120, 0.3, 1);
  }
  breakdown.inquietud = wanderlust;

  // 11) Curiosidad al llegar a un sitio nuevo del salvaje (decae por horas
  // y se agota al explorarlo: la novedad tarda días en regenerarse).
  let explorarAqui = 0;
  if (action.id === "explorar" && here.km >= 3 && wildHere) {
    const hoursHere = Math.max(0, (ctx.clock.t - h.locationSince) / 60);
    const lastExplored = h.exploredAt[here.id];
    const repHours = lastExplored === undefined ? 999 : Math.max(0, (ctx.clock.t - lastExplored) / 60);
    const novelty = Math.max(0, 1 - repHours / 96);
    explorarAqui = Math.max(0, (250 + (h.personality.traits.curiosidad / 100) * 60 - here.danger * 3 - hoursHere * 6) * (1 - novelty * 0.85));
  }
  breakdown.explorar_aqui = explorarAqui;

  // 12) Nadie camina horas para darse la vuelta enseguida.
  let retornoInmediato = 0;
  if (isTravel(action.id)) {
    const target = findLocation(travelTarget(action.id));
    const hoursHere = Math.max(0, (ctx.clock.t - h.locationSince) / 60);
    if (here.km >= 3 && wildHere && hoursHere < 5) {
      // Acaba de llegar al salvaje: primero mira lo que hay.
      retornoInmediato -= Math.max(0, 90 - hoursHere * 18);
    } else if (here.km >= 3 && target.km < 3) {
      retornoInmediato = -Math.max(0, 45 - hoursHere * 3);
    }
  }
  breakdown.retorno_inmediato = retornoInmediato;

  // 13) Ruido: espontaneidad emergente.
  const noise = ctx.rng.gauss(0, 6);
  breakdown.ruido = noise;

  const total = needScore + traitScore + meta + motScore - tension + fobias
    + moodScore + moneyPressure + habit + susurro + wanderlust + explorarAqui
    + retornoInmediato + noise;

  return { action, score: total, breakdown };
}

export function decideNextAction(ctx: DecisionContext): ActionScore | null {
  const h = ctx.human;
  const loc = findLocation(h.locationId);

  // Emergencia: la necesidad crítica dicta la acción mínima requerida.
  const severe = severeNeeds(h.needs);
  if (severe.length > 0) {
    const worst = severe.sort((a, b) => needUrgency(h.needs[b]) - needUrgency(h.needs[a]))[0];
    const requiredId = NEED_DEFS[worst].accionRequerida;
    const emergency = ALL_ACTIONS.find((a) => a.id === requiredId);
    if (emergency && isActionAvailable(h, emergency, loc, ctx.clock, ctx.weather).ok) {
      progressGoal(h.goals, "seguridad", 1);
      return { action: emergency, score: 9999, breakdown: { emergencia: 9999 } };
    }
  }

  const candidates: ActionScore[] = [];
  for (const action of ALL_ACTIONS) {
    if (!isActionAvailable(h, action, loc, ctx.clock, ctx.weather).ok) continue;
    candidates.push(scoreAction(ctx, action));
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > 2 && ctx.rng.chance(0.08)) {
    const idx = ctx.rng.int(1, Math.min(2, candidates.length - 1));
    return candidates[idx];
  }
  return candidates[0];
}

export function actionDuration(rng: Rng, action: ActionDef): number {
  return Math.floor(rng.range(action.minMinutes, action.maxMinutes));
}
