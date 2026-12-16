// Personalidad en tres capas separadas (Dwarf Fortress):
//   traits (facetas con intensidad 0-100), valores, motivaciones (1-100).
// Además: gustos/aversiones por etiqueta, adicciones, fobias y metas con prioridad.

export type TraitKey =
  | "valentia"
  | "cobardia"
  | "diligencia"
  | "pereza"
  | "curiosidad"
  | "sociabilidad" // interna, distinta del atributo
  | "ambicion"
  | "impulsividad"
  | "desconfianza"
  | "paciencia"
  | "empatia"
  | "altruismo"
  | "egoismo"
  | "arrogancia"
  | "templanza"
  | "optimismo"
  | "terquedad";

export const TRAIT_KEYS: TraitKey[] = [
  "valentia", "cobardia", "diligencia", "pereza", "curiosidad", "sociabilidad",
  "ambicion", "impulsividad", "desconfianza", "paciencia", "empatia",
  "altruismo", "egoismo", "arrogancia", "templanza", "optimismo", "terquedad",
];

export type Traits = Record<TraitKey, number>; // 0..100

export type ValueKey = "moralidad" | "honestidad" | "lealtad" | "honor" | "religion" | "libertad" | "justicia" | "familia" | "riqueza" | "conocimiento";
export const VALUE_KEYS: ValueKey[] = [
  "moralidad", "honestidad", "lealtad", "honor", "religion", "libertad", "justicia", "familia", "riqueza", "conocimiento",
];
export type Values = Record<ValueKey, number>; // 0..100

/** Motivaciones confirmadas por el diseño, escaladas 1..100. */
export type MotivationKey =
  | "seguridad"
  | "atencion_social"
  | "deseo"
  | "orgullo"
  | "carino"
  | "aprobacion"
  | "financiero"
  | "poder"
  | "conocimiento"
  | "libertad"
  | "aventura"
  | "estabilidad_familiar";

export const MOTIVATION_KEYS: MotivationKey[] = [
  "seguridad", "atencion_social", "deseo", "orgullo", "carino", "aprobacion",
  "financiero", "poder", "conocimiento", "libertad", "aventura", "estabilidad_familiar",
];
export type Motivations = Record<MotivationKey, number>; // 1..100

export type Tag =
  | "aventura" | "juegos_de_mesa" | "apuestas" | "alcohol" | "lectura"
  | "musica" | "cocina" | "deporte" | "artesania" | "conversacion"
  | "naturaleza" | "comida_buena" | "lujo" | "espiritus" | "peleas";

export interface Addiction {
  tag: Tag;
  /** 0..100 — intensidad de la dependencia; crece con el uso, decrece con abstinencia. */
  intensity: number;
  /** Horas desde la última consumición/partida. */
  hoursSinceIndulgence: number;
}

export interface Phobia {
  tag: Tag;
  intensity: number; // 0..100
}

export type GoalKind =
  | "riqueza" | "maestria_profesional" | "familia" | "reconocimiento"
  | "aventura" | "formacion" | "negocio" | "vida_tranquila" | "redencion";

/** Horizonte temporal de la meta: pondera su peso en la decisión. */
export type GoalHorizon = "inmediata" | "corto" | "mediano" | "largo";

/** Peso de cada horizonte en la matriz de decisión (lo urgente pesa más). */
export const GOAL_HORIZON_WEIGHT: Record<GoalHorizon, number> = {
  inmediata: 1.0,
  corto: 0.9,
  mediano: 0.75,
  largo: 0.6,
};

export interface Goal {
  id: string;
  kind: GoalKind;
  description: string;
  /** 1..100 — se re-escala con experiencias (decisión #40). */
  priority: number;
  /** Progreso 0..1 si aplica. */
  progress: number;
  deadlineDays?: number;
  /** Horizonte temporal (por defecto "corto"). */
  horizon?: GoalHorizon;
}

export interface Personality {
  traits: Traits;
  values: Values;
  motivations: Motivations;
  likes: Partial<Record<Tag, number>>;   // -100..100 (negativo = aversión)
  addictions: Addiction[];
  phobias: Phobia[];
  goals: Goal[];
}

export function createPersonality(
  traits: Partial<Traits>,
  motivations: Partial<Motivations>,
  values: Partial<Values>,
): Personality {
  const t = {} as Traits;
  for (const k of TRAIT_KEYS) t[k] = traits[k] ?? 50;
  const v = {} as Values;
  for (const k of VALUE_KEYS) v[k] = values[k] ?? 50;
  const m = {} as Motivations;
  for (const k of MOTIVATION_KEYS) m[k] = motivations[k] ?? 30;
  return {
    traits: t,
    values: v,
    motivations: m,
    likes: {},
    addictions: [],
    phobias: [],
    goals: [],
  };
}

/**
 * Incongruencia ética/personal de una acción (CK3 stress): suma las fricciones
 * entre la acción y valores/traits. 0 = coherente; >0 = coste psicológico.
 * La devuelve el catálogo de acciones como etiquetas, y aquí se pondera.
 */
export interface ActionEthics {
  /** Puntos de valores que la acción viola, con intensidad 0..1. */
  violates?: Partial<Record<ValueKey, number>>;
  /** Traits que la acción contradice, con intensidad 0..1. */
  contradicts?: Partial<Record<TraitKey, number>>;
}

export function ethicalTension(p: Personality, ethics: ActionEthics): number {
  let tension = 0;
  if (ethics.violates) {
    for (const [k, w] of Object.entries(ethics.violates)) {
      const key = k as ValueKey;
      tension += (p.values[key] / 100) * (w ?? 1) * 30;
    }
  }
  if (ethics.contradicts) {
    for (const [k, w] of Object.entries(ethics.contradicts)) {
      const key = k as TraitKey;
      tension += (p.traits[key] / 100) * (w ?? 1) * 20;
    }
  }
  return tension;
}
