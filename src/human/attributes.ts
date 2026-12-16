// Atributos base (1-100) + atributos derivados en tiempo real + curvas de edad.

import { clamp, type Rng } from "../core/rng.ts";

export type AttributeKey =
  | "fuerza" | "vigor" | "agilidad" | "destreza" | "constitucion"
  | "wit" | "compostura" | "memoria" | "concentracion" | "inteligencia"
  | "voluntad" | "percepcion" | "disciplina"
  | "carisma" | "encanto" | "sociabilidad";

export const ATTRIBUTE_KEYS: AttributeKey[] = [
  "fuerza", "vigor", "agilidad", "destreza", "constitucion",
  "wit", "compostura", "memoria", "concentracion", "inteligencia",
  "voluntad", "percepcion", "disciplina",
  "carisma", "encanto", "sociabilidad",
];

export type Attributes = Record<AttributeKey, number>;

export interface DerivedAttributes {
  /** (Agilidad + Destreza + Vigor/2) / 3 */
  velocidadAccion: number;
  /** Salud * (1 + Constitución/100) — se alimenta del need salud. */
  resistenciaFisica: number;
  /** Inteligencia * (1 + Disciplina/100) */
  capacidadAprendizaje: number;
  /** Sabiduría práctica con freno perceptivo (evita extremos). */
  fortuna: number;
}

export function createAttributes(rng: Rng, overrides?: Partial<Attributes>): Attributes {
  const attrs = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    // Don nadie: atributos modestos con variación humana (gaussiana).
    attrs[key] = Math.round(clamp(rng.gauss(45, 12), 10, 85));
  }
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      attrs[k as AttributeKey] = Math.round(clamp(v, 1, 100));
    }
  }
  return attrs;
}

export function computeDerived(attrs: Attributes, salud: number): DerivedAttributes {
  return {
    velocidadAccion: (attrs.agilidad + attrs.destreza + attrs.vigor / 2) / 3,
    resistenciaFisica: salud * (1 + attrs.constitucion / 100),
    capacidadAprendizaje: attrs.inteligencia * (1 + attrs.disciplina / 100),
    fortuna: ((attrs.memoria + attrs.concentracion) / 2) / (1 + attrs.percepcion / 100),
  };
}

/**
 * Curvas de edad (spec §9.1): crecimiento <25, plenitud 25-50, declive
 * 50-70, penalizaciones severas 70+. Devuelve modificadores por atributo.
 */
export function ageEffects(ageYears: number): Partial<Attributes> {
  const eff: Partial<Attributes> = {};
  const grow = (k: AttributeKey, rate: number, cap: number) => {
    eff[k] = Math.min(cap, ageYears * rate);
  };
  if (ageYears < 25) {
    grow("fuerza", 0.5, 12.5);
    grow("vigor", 0.3, 7.5);
  } else if (ageYears < 50) {
    eff.fuerza = 12.5;
    eff.vigor = 7.5;
  } else if (ageYears < 70) {
    const decline = ageYears - 50;
    eff.fuerza = 12.5 - decline * 0.8;
    eff.vigor = 7.5 - decline * 0.6;
  } else {
    const decline = ageYears - 50;
    eff.fuerza = 12.5 - decline * 1.1;
    eff.vigor = 7.5 - decline * 0.9;
    eff.agilidad = -decline * 0.5;
    eff.wit = -decline * 0.15;
  }
  return eff;
}

/** Atributos efectivos = base + curva de edad, acotado a 1..100. */
export function effectiveAttributes(base: Attributes, ageYears: number): Attributes {
  const eff = ageEffects(ageYears);
  const out = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    out[key] = Math.round(clamp(base[key] + (eff[key] ?? 0), 1, 100));
  }
  return out;
}
