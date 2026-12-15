// Necesidades biológicas (0 = crítica, 100 = saciada) con decay por hora de juego.
// Curvas de urgencia tipo Sims: bajo 50% crecen linealmente, por encima de forma
// exponencial; hambre/sueño críticos dominan cualquier otra puntuación.

export type NeedKey =
  | "hambre"
  | "sed"
  | "energia"
  | "higiene"
  | "social"
  | "ocio"
  | "libido"
  | "confort";

export const NEED_KEYS: NeedKey[] = [
  "hambre", "sed", "energia", "higiene", "social", "ocio", "libido", "confort",
];

export type Needs = Record<NeedKey, number>;

/** Decay por hora de juego (puntos/hora) en condiciones normales. */
export const NEED_DECAY: Record<NeedKey, number> = {
  hambre: 4.2,
  sed: 5.5,
  energia: 3.8,
  higiene: 1.6,
  social: 2.2,
  ocio: 2.0,
  libido: 1.2,
  confort: 1.8,
};

/** Multiplicador de urgencia para el sistema de decisión.
 *  Curva con dos tramos: crece suave (mantenimiento proactivo) y se dispara
 *  solo cerca del colapso, sin dejar valles donde "esperar la crisis" gane. */
export function needUrgency(value: number): number {
  const v = Math.max(0, Math.min(100, value));
  const deficit = 100 - v;
  if (deficit <= 0) return 0;
  // Base lineal + cuadrática moderada: 50% => ~1.5x, 0% => ~3.2x.
  return deficit * (1 + Math.pow(deficit / 100, 2) * 2.2);
}

export function clampNeed(v: number): number {
  return Math.max(0, Math.min(100, v));
}

export function decayNeeds(needs: Needs, hours: number, multipliers: Partial<Record<NeedKey, number>> = {}): void {
  for (const key of NEED_KEYS) {
    const rate = NEED_DECAY[key] * (multipliers[key] ?? 1);
    needs[key] = clampNeed(needs[key] - rate * hours);
  }
}

export function averageNeed(needs: Needs): number {
  let sum = 0;
  for (const k of NEED_KEYS) sum += needs[k];
  return sum / NEED_KEYS.length;
}

export function createNeeds(initial: Partial<Needs> = {}): Needs {
  const needs = {} as Needs;
  for (const k of NEED_KEYS) {
    needs[k] = initial[k] ?? 85;
  }
  return needs;
}
