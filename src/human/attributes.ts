// Atributos del humano en tres niveles (decisión confirmada #26):
//   básicos (estables, crecen lento), derivados (calculados), estados (temporales).
// Rango humano estándar: 1..100.

export interface BaseAttributes {
  // Físicos
  fuerza: number;
  vigor: number;
  agilidad: number;
  destreza: number;
  constitucion: number;
  // Mentales
  wit: number;
  compostura: number;
  memoria: number;
  concentracion: number;
  inteligencia: number;
  percepcion: number;
  // Volitivos
  voluntad: number;
  disciplina: number;
  // Sociales
  carisma: number;
  encanto: number;
  sociabilidad: number;
  // Personal
  libido: number;
}

export type AttributeKey = keyof BaseAttributes;

export const ALL_ATTRIBUTES: AttributeKey[] = [
  "fuerza", "vigor", "agilidad", "destreza", "constitucion",
  "wit", "compostura", "memoria", "concentracion", "inteligencia", "percepcion",
  "voluntad", "disciplina",
  "carisma", "encanto", "sociabilidad",
  "libido",
];

export interface DerivedAttributes {
  resistenciaFisica: number;
  resistenciaMental: number;
  capacidadAprendizaje: number;
  recuperacionFisica: number;
  persuasion: number;
  sigilo: number;
  /** Rapidez de ejecución: (agilidad + destreza + vigor/2) / 3. */
  velocidadAccion: number;
  /** Fortuna con inversa de percepción para evitar valores extremos. */
  fortuna: number;
}

export function computeDerived(b: BaseAttributes, age: number): DerivedAttributes {
  const ageFactor = physicalPrimeFactor(age);
  return {
    resistenciaFisica: (b.constitucion * 0.5 + b.vigor * 0.3 + b.fuerza * 0.2) * ageFactor,
    resistenciaMental: (b.voluntad * 0.4 + b.compostura * 0.35 + b.disciplina * 0.25),
    capacidadAprendizaje: (b.inteligencia * 0.35 + b.memoria * 0.2 + b.concentracion * 0.2 + b.wit * 0.25),
    recuperacionFisica: (b.vigor * 0.5 + b.constitucion * 0.5) * ageFactor,
    persuasion: (b.carisma * 0.4 + b.encanto * 0.35 + b.wit * 0.25),
    sigilo: (b.agilidad * 0.5 + b.percepcion * 0.3 + b.destreza * 0.2),
    velocidadAccion: (b.agilidad + b.destreza + b.vigor / 2) / 3,
    // Inversa de la percepción: menos percepción "percibida" => más suerte aparente.
    fortuna: (b.wit * 100) / (b.percepcion + 50),
  };
}

/**
 * Curva de "prime" físico por edad. 1.0 en la etapa de máximo rendimiento,
 * crecimiento en la juventud, declive progresivo en la vejez (decisión #72:
 * arco claro — primero más fuerte, luego más débil).
 */
export function physicalPrimeFactor(age: number): number {
  if (age <= 15) return 0.55 + 0.02 * age;
  if (age <= 25) return 0.85 + 0.015 * (age - 15);
  if (age <= 35) return 1.0;
  if (age <= 45) return 1.0 - 0.008 * (age - 35);
  if (age <= 60) return 0.92 - 0.018 * (age - 45);
  return Math.max(0.35, 0.65 - 0.03 * (age - 60));
}

/** Curva mental: la experiencia compensa el declive hasta edades avanzadas. */
export function mentalPrimeFactor(age: number): number {
  if (age <= 20) return 0.7 + 0.015 * (age - 15);
  if (age <= 55) return 1.0;
  return Math.max(0.5, 1.0 - 0.012 * (age - 55));
}

export function clampAttr(v: number): number {
  return Math.max(1, Math.min(100, v));
}
