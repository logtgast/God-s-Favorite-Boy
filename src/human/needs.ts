// Sistema de necesidades (spec §4): clase Necesidad con degradación por hora
// de juego, recuperación por acción, estado de emergencia y acción requerida.
// Interacción: las críticas drenan salud y salud mental, y elevan el estrés.

import { clamp } from "../core/rng.ts";

export type NeedKey =
  | "hambre" | "sed" | "sueno" | "higiene"
  | "salud" | "libido" | "saludMental"
  | "social" | "ocio" | "confort";

export const NEED_KEYS: NeedKey[] = [
  "hambre", "sed", "sueno", "higiene", "salud", "libido", "saludMental",
  "social", "ocio", "confort",
];

export type Needs = Record<NeedKey, number>;

export interface NeedDef {
  key: NeedKey;
  valorMaximo: number;
  /** Puntos por HORA de juego en condiciones normales (0 = la mantiene otro sistema). */
  tasaDegradacion: number;
  /** Puntos por hora cuando la acción que la satisface está en curso. */
  tasaRecuperacion: number;
  /** Umbral de emergencia. */
  umbralCritico: number;
  /** Acción mínima requerida al volverse crítica. */
  accionRequerida: string;
}

export const NEED_DEFS: Record<NeedKey, NeedDef> = {
  hambre:      { key: "hambre",      valorMaximo: 100, tasaDegradacion: 3.0, tasaRecuperacion: 55, umbralCritico: 18, accionRequerida: "comer" },
  sed:         { key: "sed",         valorMaximo: 100, tasaDegradacion: 3.8, tasaRecuperacion: 70, umbralCritico: 12, accionRequerida: "beber_agua" },
  sueno:       { key: "sueno",       valorMaximo: 100, tasaDegradacion: 3.0, tasaRecuperacion: 15, umbralCritico: 12, accionRequerida: "dormir" },
  higiene:     { key: "higiene",     valorMaximo: 100, tasaDegradacion: 1.1, tasaRecuperacion: 30, umbralCritico: 18, accionRequerida: "higiene" },
  salud:       { key: "salud",       valorMaximo: 100, tasaDegradacion: 0,   tasaRecuperacion: 4,  umbralCritico: 28, accionRequerida: "dormir" },
  libido:      { key: "libido",      valorMaximo: 100, tasaDegradacion: 0.9, tasaRecuperacion: 40, umbralCritico: 8,  accionRequerida: "socializar" },
  saludMental: { key: "saludMental", valorMaximo: 100, tasaDegradacion: 1.1, tasaRecuperacion: 14, umbralCritico: 22, accionRequerida: "pasear" },
  social:      { key: "social",      valorMaximo: 100, tasaDegradacion: 1.6, tasaRecuperacion: 26, umbralCritico: 16, accionRequerida: "socializar" },
  ocio:        { key: "ocio",        valorMaximo: 100, tasaDegradacion: 1.5, tasaRecuperacion: 22, umbralCritico: 12, accionRequerida: "pasear" },
  confort:     { key: "confort",     valorMaximo: 100, tasaDegradacion: 1.2, tasaRecuperacion: 20, umbralCritico: 12, accionRequerida: "esperar" },
};

export function createNeeds(): Needs {
  const needs = {} as Needs;
  for (const key of NEED_KEYS) needs[key] = 90;
  return needs;
}

/** Necesidades en emergencia (bajo su umbral crítico). */
export function severeNeeds(needs: Needs): NeedKey[] {
  return NEED_KEYS.filter((k) => needs[k] < NEED_DEFS[k].umbralCritico);
}

export function needUrgency(value: number): number {
  const deficit = 100 - clamp(value, 0, 100);
  if (deficit <= 0) return 0;
  // Zona cómoda (déficit < 55): presión casi lineal. Zona grave: se dispara
  // para que la supervivencia gane solo cuando de verdad urge.
  const grave = Math.max(0, (deficit - 55) / 45);
  return deficit * (1 + grave * grave * 2.5);
}

export function averageNeed(needs: Needs): number {
  return NEED_KEYS.reduce((a, k) => a + needs[k], 0) / NEED_KEYS.length;
}

export interface NeedTickResult {
  /** Acción automática exigida por la necesidad crítica más urgente, si hay. */
  autoAction: string | null;
  stressDelta: number;
  saludDelta: number;
  saludMentalDelta: number;
}

/**
 * Un tick de necesidades: degradación por horas + interacciones entre ellas
 * (hambre/sueño críticos drenan salud; soledad y malestar drenan la salud
 * mental). Devuelve lo que el motor debe aplicar.
 */
export function tickNeeds(needs: Needs, hours: number, drainMult: Partial<Record<NeedKey, number>> = {}): NeedTickResult {
  const res: NeedTickResult = { autoAction: null, stressDelta: 0, saludDelta: 0, saludMentalDelta: 0 };

  for (const key of NEED_KEYS) {
    const def = NEED_DEFS[key];
    if (def.tasaDegradacion <= 0) continue;
    const mult = drainMult[key] ?? 1;
    needs[key] = clamp(needs[key] - def.tasaDegradacion * mult * hours, 0, def.valorMaximo);
  }

  // Interacciones (spec §4.3): las críticas se cobran en salud y mente.
  const severe = severeNeeds(needs);
  if (severe.includes("hambre") || severe.includes("sed")) {
    res.saludDelta -= 1.2 * hours;
    res.stressDelta += 4 * hours;
  }
  if (severe.includes("sueno")) {
    res.saludDelta -= 0.6 * hours;
    res.saludMentalDelta -= 2 * hours;
    res.stressDelta += 2.5 * hours;
  }
  if (severe.includes("social")) {
    res.saludMentalDelta -= 1.5 * hours;
  }
  if (severe.includes("higiene")) {
    res.saludMentalDelta -= 0.5 * hours;
  }
  needs.salud = clamp(needs.salud + res.saludDelta, 0, 100);
  needs.saludMental = clamp(needs.saludMental + res.saludMentalDelta, 0, 100);

  const urgent = [...severe].sort((a, b) => needUrgency(needs[b]) - needUrgency(needs[a]));
  res.autoAction = urgent.length > 0 ? NEED_DEFS[urgent[0]].accionRequerida : null;
  return res;
}
