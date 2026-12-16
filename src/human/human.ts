// Estado agregado del humano. Todo el estado es plano y serializable a JSON
// (decisión de arquitectura: save/load sin lógica, catch-up determinista).

import { computeDerived, physicalPrimeFactor } from "./attributes.ts";
import type { BaseAttributes, DerivedAttributes } from "./attributes.ts";
import { createNeeds, decayNeeds } from "./needs.ts";
import type { Needs } from "./needs.ts";
import { createEmotions } from "./emotions.ts";
import type { Emotions } from "./emotions.ts";
import type { Personality } from "./personality.ts";
import { createSkills } from "./skills.ts";
import type { Skills } from "./skills.ts";
import type { HealthState } from "./health.ts";

export interface HumanState {
  id: string;
  name: string;

  /** Minuto de juego del nacimiento (para edad exacta). */
  bornAt: number;
  /** Minuto de juego actual lo mantiene el Clock de la simulación. */

  ageYears: number; // recalculado
  baseAttributes: BaseAttributes;
  derived: DerivedAttributes;

  needs: Needs;
  emotions: Emotions;
  personality: Personality;
  skills: SkillsT;
  health: HealthState;

  /** Económico. */
  money: number;
  debt: number;
  professionId: string | null;

  /** Ubicación actual. */
  locationId: string;
  homeLocationId: string;
  /** Minuto de juego en que llegó a la ubicación actual (inquietud de lugar). */
  locationSince: number;
  /** Última vez que pisó el mundo abierto (km > 0): alimenta la inquietud. */
  lastWildVisit: number;

  /** Estado alterado activo (RimWorld break). */
  breakdown: string; // BreakdownState
  breakdownUntil: number; // minuto de juego

  /** Estrés acumulado 0..100 (CK3 stress engine): sube con necesidades
   *  críticas y actos contra los valores; baja con descanso y entereza. */
  stress: number;

  /** Vínculo con la deidad (stub para la IA futura). */
  deity: DeityBond;

  /** Estudios completados ya anunciados en el log (evita duplicados). */
  announcedStudies: string[];

  /** Acción en curso. */
  currentAction: { id: string; startedAt: number; endsAt: number } | null;

  alive: boolean;
}

export interface DeityBond {
  /** Confianza en la presencia divina -100..100. */
  trust: number;
  /** Lo que el humano cree que la deidad quiere (decisión #47): texto libre. */
  perceivedIntent: string;
  /** Canal de susurros: límite de caracteres actual (30 al inicio). */
  whisperCharLimit: number;
  /** Recepción actual de un susurro pendiente de interpretar. */
  pendingWhisper: { text: string; receivedAt: number } | null;
  /** Devoción personal 0..100. */
  devotion: number;
}

export function createDeityBond(): DeityBond {
  return {
    trust: -10,
    perceivedIntent: "No sé qué es esta voz ni qué quiere de mí.",
    whisperCharLimit: 30,
    pendingWhisper: null,
    devotion: 5,
  };
}

export interface HumanCreationOptions {
  name: string;
  bornAt?: number;
  attributes?: Partial<BaseAttributes>;
  geneticLifespan?: number;
  homeLocationId?: string;
}

export function createHuman(opts: HumanCreationOptions): HumanState {
  const defaults: BaseAttributes = {
    fuerza: 45, vigor: 50, agilidad: 50, destreza: 48, constitucion: 50,
    wit: 52, compostura: 48, memoria: 50, concentracion: 46, inteligencia: 50,
    percepcion: 50, voluntad: 47, disciplina: 44,
    carisma: 50, encanto: 49, sociabilidad: 52,
    libido: 55,
  };
  const attrs = { ...defaults, ...opts.attributes };
  const bornAt = opts.bornAt ?? 0;
  const age = 15; // decisión: siempre se comienza a los 15
  const derived = computeDerived(attrs, age);
  return {
    id: "human",
    name: opts.name,
    bornAt,
    ageYears: age,
    baseAttributes: attrs,
    derived,
    needs: createNeeds(),
    emotions: createEmotions(),
    personality: { traits: {} as never, values: {} as never, motivations: {} as never, likes: {}, addictions: [], phobias: [], goals: [] }, // lo rellena el generador
    skills: createSkills(),
    health: { salud: 90, conditions: [], geneticLifespan: opts.geneticLifespan ?? 66 },
    money: 12,
    debt: 0,
    professionId: null,
    locationId: opts.homeLocationId ?? "castillo_zeal",
    locationSince: 0,
    lastWildVisit: 0,
    homeLocationId: opts.homeLocationId ?? "castillo_zeal",
    breakdown: "ninguno",
    breakdownUntil: 0,
    stress: 0,
    deity: createDeityBond(),
    announcedStudies: [],
    currentAction: null,
    alive: true,
  };
}

/** Actualiza edad y derivados; debe llamarse al menos una vez por día simulado. */
export function refreshHuman(h: HumanState, nowT: number): void {
  const years = (nowT - h.bornAt) / (1440 * 365);
  h.ageYears = 15 + Math.max(0, years);
  h.derived = computeDerived(h.baseAttributes, h.ageYears);
}

export function physicalDecayMultiplier(h: HumanState): number {
  return physicalPrimeFactor(h.ageYears);
}

/** Conveniencia para decay de necesidades con modificadores de condición. */
export function tickNeeds(h: HumanState, hours: number): void {
  const multipliers: Partial<Record<keyof Needs, number>> = {};
  let penalty = 0;
  for (const c of h.health.conditions) penalty += c.needPenalty;
  if (penalty > 0) {
    multipliers.hambre = 1 + penalty;
    multipliers.energia = 1 + penalty;
  }
  if (h.breakdown !== "ninguno") {
    multipliers.social = 1.5;
    multipliers.ocio = 1.4;
  }
  decayNeeds(h.needs, hours, multipliers);
}

// Re-export para uso del simulador.
export type { Skills };
