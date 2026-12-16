// Ensamblaje del humano: estado completo + vínculo con la deidad.

import type { Rng } from "../core/rng.ts";
import { createAttributes, computeDerived, effectiveAttributes, type Attributes, type DerivedAttributes } from "./attributes.ts";
import { createNeeds, type Needs } from "./needs.ts";
import { createEmotions, type Emotions } from "./emotions.ts";
import { createPersonality, type Personality } from "./personality.ts";
import { createGoals, type Goal } from "./goals.ts";
import { createSkills, startingMoney, type SkillsT } from "./skills.ts";
import { createHealth, type HealthState } from "./health.ts";

export interface DeityBond {
  /** -100..100 — caerle bien es el juego. */
  trust: number;
  /** 0..100 */
  devotion: number;
  /** Lo que el humano cree que quieres de él (evoluciona en etapas). */
  perceivedIntent: string;
  /** Límite canónico de caracteres del susurro. */
  whisperCharLimit: number;
  pendingWhisper: { text: string; receivedAt: number } | null;
}

export interface CurrentAction {
  id: string;
  label: string;
  startedAt: number;
  endsAt: number;
}

export interface HumanState {
  id: string;
  name: string;
  bornAt: number;
  ageYears: number;

  baseAttributes: Attributes;
  effective: Attributes;
  derived: DerivedAttributes;

  needs: Needs;
  emotions: Emotions;
  personality: Personality;
  goals: Goal[];
  skills: SkillsT;
  health: HealthState;

  money: number;
  debt: number;
  professionId: string | null;

  locationId: string;
  homeLocationId: string;
  locationSince: number;
  lastWildVisit: number;
  /** Última vez que exploró cada localización (la novedad se agota). */
  exploredAt: Record<string, number>;

  stress: number;
  breakdown: string;
  breakdownUntil: number;

  deity: DeityBond;
  currentAction: CurrentAction | null;
  /** Acción interrumpida por emergencia: se retoma al acabar la emergencia. */
  resumeAction: CurrentAction | null;
  alive: boolean;
  deathCause: string | null;
}

export interface HumanCreationOptions {
  name?: string;
  bornAt?: number;
  attributes?: Partial<Attributes>;
  personality?: { traits?: Record<string, number>; values?: Record<string, number> };
}

export function createHuman(rng: Rng, opts: HumanCreationOptions = {}): HumanState {
  const baseAttributes = createAttributes(rng, opts.attributes);
  const needs = createNeeds();
  const human: HumanState = {
    id: "humano",
    name: opts.name ?? "Aldric",
    bornAt: opts.bornAt ?? 0,
    ageYears: 0,
    baseAttributes,
    effective: { ...baseAttributes },
    derived: computeDerived(baseAttributes, needs.salud),
    needs,
    emotions: createEmotions(),
    personality: createPersonality(rng, opts.personality),
    goals: createGoals(rng),
    skills: createSkills(),
    health: createHealth(),
    money: startingMoney(rng),
    debt: 0,
    professionId: null,
    locationId: "cuartos_servicio",
    homeLocationId: "cuartos_servicio",
    locationSince: opts.bornAt ?? 0,
    lastWildVisit: 0,
    exploredAt: {},
    stress: 0,
    breakdown: "ninguno",
    breakdownUntil: 0,
    deity: {
      trust: 0,
      devotion: 0,
      perceivedIntent: "No sé qué es esta voz ni qué quiere de mí.",
      whisperCharLimit: 30,
      pendingWhisper: null,
    },
    currentAction: null,
    resumeAction: null,
    alive: true,
    deathCause: null,
  };
  human.effective = effectiveAttributes(baseAttributes, human.ageYears);
  human.derived = computeDerived(human.effective, needs.salud);
  return human;
}

/** Recalcula edad y atributos efectivos (se llama en el tick de día). */
export function ageOneDay(h: HumanState, clockT: number): boolean {
  h.ageYears = (clockT - h.bornAt) / (1440 * 360);
  h.effective = effectiveAttributes(h.baseAttributes, h.ageYears);
  h.derived = computeDerived(h.effective, h.needs.salud);
  return true;
}
