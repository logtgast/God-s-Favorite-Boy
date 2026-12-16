// Personalidad (spec §3): rasgos con intensidad 0-100 que derivan con las
// experiencias vividas, valores personales, y preferencias/intereses.

import type { Rng } from "../core/rng.ts";
import { clamp } from "../core/rng.ts";

export type TraitKey =
  | "ambicion" | "cobardia" | "valentia" | "pereza" | "altruismo" | "egoismo"
  | "arrogancia" | "paciencia" | "impulsividad" | "desconfianza"
  | "curiosidad" | "sociabilidad" | "diligencia" | "templanza" | "optimismo"
  | "terquedad" | "empatia";

export const TRAIT_KEYS: TraitKey[] = [
  "ambicion", "cobardia", "valentia", "pereza", "altruismo", "egoismo",
  "arrogancia", "paciencia", "impulsividad", "desconfianza",
  "curiosidad", "sociabilidad", "diligencia", "templanza", "optimismo",
  "terquedad", "empatia",
];

export type Traits = Record<TraitKey, number>;

export type ValueKey =
  | "moralidad" | "honestidad" | "lealtad" | "honor" | "libertad" | "justicia" | "familia";

export const VALUE_KEYS: ValueKey[] = [
  "moralidad", "honestidad", "lealtad", "honor", "libertad", "justicia", "familia",
];

export type Values = Record<ValueKey, number>;

export interface Preferences {
  comidaFavorita: string;
  actividades: string[];
  adicciones: string[];
  aversiones: string[];
  aficiones: string[];
  miedos: string[];
}

export interface Addiction {
  tag: string;
  intensidad: number;
  horasSinConsumir: number;
}

export interface Phobia {
  tag: string;
  intensidad: number;
}

export interface Personality {
  traits: Traits;
  values: Values;
  preferences: Preferences;
  addictions: Addiction[];
  phobias: Phobia[];
}

const FOODS = ["pan con grasa", "gachas de avena", "sopa de pescado", "queso curado", "manzanas asadas", "estofado de cebada"];
const ACTIVITIES = ["caminar junto al río", "escuchar historias", "jugar a las cartas", "mirar el amanecer", "cocinar"];
const VICES = ["apuestas", "bebida", "juegos_de_mesa"] as const;
const AVERSIONS = ["la sangre", "los gritos", "el hedor de las alcantarillas", "las multitudes", "los perros grandes"];
const HOBBIES = ["tallar madera", "coleccionar piedras raras", "leer carteles viejos", "cantar bajo"];
const FEARS = ["las alturas", "el agua profunda", "los espacios cerrados", "la oscuridad total", "las ratas"];

export function createPersonality(rng: Rng, overrides?: {
  traits?: Partial<Traits>;
  values?: Partial<Values>;
}): Personality {
  const traits = {} as Traits;
  for (const k of TRAIT_KEYS) traits[k] = Math.round(clamp(rng.gauss(50, 18), 5, 95));
  const values = {} as Values;
  for (const k of VALUE_KEYS) values[k] = Math.round(clamp(rng.gauss(50, 20), 5, 95));
  if (overrides?.traits) Object.assign(traits, overrides.traits);
  if (overrides?.values) Object.assign(values, overrides.values);

  const addictions: Addiction[] = [];
  if (rng.chance(0.25)) {
    const tag = rng.pick(VICES);
    addictions.push({ tag, intensidad: rng.range(20, 60), horasSinConsumir: 0 });
  }
  const phobias: Phobia[] = [];
  if (rng.chance(0.3)) {
    phobias.push({ tag: rng.pick(FEARS), intensidad: rng.range(30, 80) });
  }

  return {
    traits,
    values,
    preferences: {
      comidaFavorita: rng.pick(FOODS),
      actividades: [rng.pick(ACTIVITIES), rng.pick(ACTIVITIES)],
      adicciones: addictions.map((a) => a.tag),
      aversiones: [rng.pick(AVERSIONS)],
      aficiones: [rng.pick(HOBBIES)],
      miedos: phobias.map((p) => p.tag),
    },
    addictions,
    phobias,
  };
}

export interface TraitExperience {
  kind: "traicion" | "exito" | "fracaso" | "peligro" | "generosidad" | "humillacion" | "descubrimiento";
  intensidad: number;
}

/** Deriva de rasgos por experiencias (spec: influencia dinámica). */
export function applyExperience(traits: Traits, exp: TraitExperience): void {
  const d = clamp(exp.intensidad, 0, 2);
  switch (exp.kind) {
    case "traicion": traits.desconfianza = clamp(traits.desconfianza + 2 * d, 0, 100); break;
    case "exito": traits.ambicion = clamp(traits.ambicion + 1 * d, 0, 100); traits.optimismo = clamp(traits.optimismo + 1 * d, 0, 100); break;
    case "fracaso": traits.optimismo = clamp(traits.optimismo - 1.5 * d, 0, 100); traits.paciencia = clamp(traits.paciencia + 0.5 * d, 0, 100); break;
    case "peligro": traits.valentia = clamp(traits.valentia + 1.5 * d, 0, 100); traits.cobardia = clamp(traits.cobardia - 1 * d, 0, 100); break;
    case "generosidad": traits.altruismo = clamp(traits.altruismo + 1 * d, 0, 100); traits.empatia = clamp(traits.empatia + 0.5 * d, 0, 100); break;
    case "humillacion": traits.arrogancia = clamp(traits.arrogancia - 1.5 * d, 0, 100); traits.terquedad = clamp(traits.terquedad + 0.5 * d, 0, 100); break;
    case "descubrimiento": traits.curiosidad = clamp(traits.curiosidad + 1.5 * d, 0, 100); break;
  }
}

/** Tensión ética: actuar contra los propios valores cuesta estrés (CK3). */
export function ethicalTension(values: Values, ethics: Partial<Record<ValueKey, number>>): number {
  let tension = 0;
  for (const [k, w] of Object.entries(ethics)) {
    tension += ((values[k as ValueKey] ?? 50) / 100) * (w ?? 0);
  }
  return tension;
}

/** Tensión por fobias: tag presente en la acción penaliza. */
export function phobiaPenalty(phobias: Phobia[], tags: string[]): number {
  let penalty = 0;
  for (const ph of phobias) {
    if (tags.some((t) => ph.tag.includes(t) || t.includes(ph.tag))) {
      penalty += (ph.intensidad / 100) * 40;
    }
  }
  return penalty;
}
