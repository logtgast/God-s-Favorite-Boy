// Salud: barra general + condiciones (lesiones/enfermedades/crónicas) con
// severidad y recuperación (RimWorld simplificado) + envejecimiento y riesgo
// de muerte (CK3: curvas por edad; decisión #73: la muerte depende de
// enfermedades, traits y genética; esperanza típica 60-70 años).

export interface HealthCondition {
  id: string;
  kind: "lesion" | "enfermedad" | "cronica";
  /** 0..100. */
  severity: number;
  /** Puntos/hora de agravamiento (positivo) o recuperación (negativo) en reposo. */
  progressionPerHour: number;
  description: string;
  /** Multiplicador de decay para necesidades mientras dura. */
  needPenalty: number; // 0..0.5
}

export interface HealthState {
  /** 0..100. */
  salud: number;
  conditions: HealthCondition[];
  /** Edad genética de expectativa (años). Fijada en la creación. */
  geneticLifespan: number;
}

export function createHealth(geneticLifespan: number): HealthState {
  return { salud: 90, conditions: [], geneticLifespan };
}

export function addCondition(h: HealthState, c: HealthCondition): void {
  const existing = h.conditions.find((x) => x.id === c.id);
  if (existing) {
    existing.severity = Math.min(100, existing.severity + c.severity);
  } else {
    h.conditions.push(c);
  }
}

export function progressConditions(h: HealthState, hours: number, resting: boolean): void {
  for (const c of h.conditions) {
    const restFactor = resting ? 0.35 : 1;
    c.severity = Math.max(0, c.severity + c.progressionPerHour * hours * restFactor);
  }
  h.conditions = h.conditions.filter((c) => c.severity > 0.5);
}

export function conditionBurden(h: HealthState): number {
  let burden = 0;
  for (const c of h.conditions) burden += c.severity * (c.kind === "cronica" ? 0.6 : 1);
  return burden;
}

/** Probabilidad diaria de contraer enfermedad según higiene/salud/edad. */
export function dailyIllnessChance(h: HealthState, hygiene: number, age: number): number {
  const base = 0.004;
  const hygieneFactor = 1 + (50 - hygiene) / 60; // mala higiene => más riesgo
  const healthFactor = 1 + (70 - h.salud) / 90;
  const ageFactor = age < 15 ? 1.2 : age < 50 ? 1 : 1 + (age - 50) / 60;
  return Math.max(0.0002, base * hygieneFactor * healthFactor * ageFactor);
}

/**
 * Riesgo anual de muerte (0..1). Considera edad vs. expectativa genética,
 * salud y carga de condiciones. Decisión #73: sin simulación compleja de
 * causas, factor condicionado por atributos y circunstancias.
 */
export function annualDeathRisk(h: HealthState, age: number, constitution: number): number {
  const yearsPast = Math.max(0, age - (h.geneticLifespan - 12));
  let risk = 0.0012 + 0.0035 * Math.pow(yearsPast / 12, 1.8);
  if (h.salud < 40) risk += (40 - h.salud) / 300;
  risk += conditionBurden(h) / 2500;
  risk *= 1 + (50 - constitution) / 120;
  return Math.max(0, Math.min(0.9, risk));
}

export function applyDailyHealth(h: HealthState, needs: { energia: number; hambre: number; higiene: number }, resting: boolean): void {
  const recovery = resting && needs.energia > 60 && needs.hambre > 40 ? 0.5 : 0.15;
  const malnutrition = needs.hambre < 15 ? -0.8 : 0;
  const squalor = needs.higiene < 20 ? -0.3 : 0;
  h.salud = Math.max(0, Math.min(100, h.salud + recovery + malnutrition + squalor));
}
