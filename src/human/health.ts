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
 * Riesgo anual de muerte (0..1). Antes de los 55: riesgo base bajo más la
 * carga de condiciones y salud. Desde los 55: chequeo de mortalidad natural
 * P = ((edad−50)^2.2 / 10000) × (2.0 − CON/100) × modificadores de enfermedad.
 * La muerte definitiva solo se evita con Pergaminos de Resurrección o
 * Transferencia de Alma (habilidades de deidad, fase futura).
 */
export function annualDeathRisk(h: HealthState, age: number, constitution: number): number {
  let risk: number;
  if (age >= 55) {
    risk = Math.pow(age - 50, 2.2) / 10000 * (2.0 - constitution / 100);
    if (h.salud < 50) risk *= 1.5;
  } else {
    risk = 0.0005;
  }
  risk += conditionBurden(h) / 2500;
  return Math.max(0, Math.min(0.9, risk));
}

export function applyDailyHealth(h: HealthState, needs: { energia: number; hambre: number; higiene: number }, resting: boolean): void {
  const recovery = resting && needs.energia > 60 && needs.hambre > 40 ? 0.5 : 0.15;
  const malnutrition = needs.hambre < 15 ? -0.8 : 0;
  const squalor = needs.higiene < 20 ? -0.3 : 0;
  h.salud = Math.max(0, Math.min(100, h.salud + recovery + malnutrition + squalor));
}
