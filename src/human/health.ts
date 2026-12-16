// Salud, condiciones y mortalidad natural (spec §9.2): chequeo diario desde
// los 55 con la fórmula P = ((edad-50)^2.2)/10000 × (2.0 - CON/100) × mods.

import { clamp } from "../core/rng.ts";
import type { Rng } from "../core/rng.ts";

export interface HealthCondition {
  id: string;
  description: string;
  /** Multiplicador de riesgo de mortalidad mientras dure. */
  mortalityMod: number;
  /** Horas restantes; -1 = crónico. */
  hoursLeft: number;
}

export interface HealthState {
  condiciones: HealthCondition[];
}

export function createHealth(): HealthState {
  return { condiciones: [] };
}

export function addCondition(health: HealthCondition[], condition: HealthCondition): void {
  if (!health.some((c) => c.id === condition.id)) health.push(condition);
}

export function tickConditions(health: HealthCondition[], hours: number): void {
  for (const c of health) {
    if (c.hoursLeft > 0) c.hoursLeft -= hours;
  }
  const alive = health.filter((c) => c.hoursLeft !== 0);
  health.length = 0;
  health.push(...alive);
}

/**
 * Chequeo de mortalidad natural (tick de cambio de día desde los 55).
 * Si falla y no hay poderes de resurrección: muerte definitiva.
 */
export function naturalDeathCheck(ageYears: number, constitucion: number, rng: Rng, mortalityMod = 1): boolean {
  if (ageYears < 55) return false;
  const p = (Math.pow(ageYears - 50, 2.2) / 10000) * (2.0 - constitucion / 100) * mortalityMod;
  return rng.chance(clamp(p, 0, 1));
}

export function mortalityModOf(health: HealthCondition[]): number {
  return health.reduce((m, c) => m * c.mortalityMod, 1);
}
