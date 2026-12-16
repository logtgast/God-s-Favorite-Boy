// Sistema de metas (spec §5): jerarquía por horizonte con pesos de decisión.

import type { Rng } from "../core/rng.ts";
import { clamp } from "../core/rng.ts";

export type GoalKind =
  | "seguridad" | "recompensa" | "placer"
  | "carrera" | "relacion" | "conocimiento"
  | "estatus" | "finanzas" | "influencia"
  | "legado" | "inmortalidad" | "redencion";

export type GoalHorizon = "inmediato" | "corto" | "mediano" | "largo";

export interface Goal {
  kind: GoalKind;
  description: string;
  priority: number;
  progress: number;
  horizon: GoalHorizon;
}

export const GOAL_HORIZON_WEIGHT: Record<GoalHorizon, number> = {
  inmediato: 1.0,
  corto: 0.85,
  mediano: 0.7,
  largo: 0.6,
};

const DESCRIPTIONS: Record<GoalKind, string> = {
  seguridad: "Sentirse a salvo hoy",
  recompensa: "Conseguir algo valioso pronto",
  placer: "Disfrutar un rato",
  carrera: "Aprender un oficio decente",
  relacion: "Tener gente que importe",
  conocimiento: "Entender cómo funciona el mundo",
  estatus: "Que respeten su nombre",
  finanzas: "Dejar de contar monedas",
  influencia: "Que lo que dice cambie algo",
  legado: "Dejar algo que dure",
  inmortalidad: "No ser olvidado jamás",
  redencion: "Pagar sus deudas con el mundo",
};

const HORIZON_OF: Record<GoalKind, GoalHorizon> = {
  seguridad: "inmediato", recompensa: "inmediato", placer: "inmediato",
  carrera: "corto", relacion: "corto", conocimiento: "corto",
  estatus: "mediano", finanzas: "mediano", influencia: "mediano",
  legado: "largo", inmortalidad: "largo", redencion: "largo",
};

const ALL_KINDS = Object.keys(DESCRIPTIONS) as GoalKind[];

export function createGoals(rng: Rng, maxGoals = 5): Goal[] {
  const picked = [...ALL_KINDS].sort(() => rng.next() - 0.5).slice(0, maxGoals);
  return picked.map((kind) => ({
    kind,
    description: DESCRIPTIONS[kind],
    priority: Math.round(clamp(rng.gauss(50, 20), 15, 90)),
    progress: 0,
    horizon: HORIZON_OF[kind],
  }));
}

/** El peso de una meta para una acción dada (spec §5.2). */
export function goalBonus(goals: Goal[], actionKind: GoalKind | undefined): number {
  if (!actionKind) return 0;
  let bonus = 0;
  for (const g of goals) {
    if (g.kind !== actionKind) continue;
    bonus += (g.priority / 100) * 25 * GOAL_HORIZON_WEIGHT[g.horizon];
  }
  return bonus;
}

export function progressGoal(goals: Goal[], kind: GoalKind, amount: number): void {
  for (const g of goals) {
    if (g.kind !== kind) continue;
    g.progress = clamp(g.progress + amount, 0, 100);
  }
}
