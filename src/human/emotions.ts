// Emociones como moodlets con decay exponencial (RimWorld) + ánimo agregado +
// umbral de colapso mental dependiente de compostura/voluntad.

export type EmotionKey =
  | "alegria"
  | "miedo"
  | "ira"
  | "tristeza"
  | "estres"
  | "frustracion"
  | "ansiedad"
  | "motivacion"
  | "aburrimiento"
  | "verguenza"
  | "satisfaccion"
  | "desesperacion";

export type Emotions = Record<EmotionKey, number>; // -100..100

export const EMOTION_KEYS: EmotionKey[] = [
  "alegria", "miedo", "ira", "tristeza", "estres",
  "frustracion", "ansiedad", "motivacion", "aburrimiento", "verguenza",
  "satisfaccion", "desesperacion",
];

/** Half-life en horas de juego por emoción. */
export const EMOTION_HALF_LIFE_H: Record<EmotionKey, number> = {
  alegria: 10, miedo: 6, ira: 8, tristeza: 16, estres: 8,
  frustracion: 10, ansiedad: 12, motivacion: 14, aburrimiento: 6, verguenza: 10,
  satisfaccion: 12, desesperacion: 20,
};

export function createEmotions(): Emotions {
  const e = {} as Emotions;
  for (const k of EMOTION_KEYS) e[k] = 0;
  return e;
}

export function addEmotion(emotions: Emotions, key: EmotionKey, delta: number): void {
  emotions[key] = Math.max(-100, Math.min(100, emotions[key] + delta));
}

export function decayEmotions(emotions: Emotions, hours: number): void {
  for (const k of EMOTION_KEYS) {
    const halfLife = EMOTION_HALF_LIFE_H[k];
    const factor = Math.pow(0.5, hours / halfLife);
    emotions[k] *= factor;
    if (Math.abs(emotions[k]) < 0.5) emotions[k] = 0;
  }
}

export interface MoodContext {
  emotions: Emotions;
  /** Media de necesidades 0..100. */
  averageNeed: number;
  compostura: number;
  voluntad: number;
  /** Salud 0..100. */
  salud: number;
}

/**
 * Ánimo agregado -100..100. Combina emociones + necesidades + salud.
 * (RimWorld: mood = media ponderada de moodlets + baseline.)
 */
export function aggregateMood(ctx: MoodContext): number {
  const e = ctx.emotions;
  const emotionScore =
    e.alegria * 1.0 +
    e.motivacion * 0.6 +
    -e.miedo * 0.8 +
    -e.ira * 0.7 +
    -e.tristeza * 0.9 +
    -e.estres * 0.9 +
    -e.frustracion * 0.7 +
    -e.ansiedad * 0.8 +
    -e.aburrimiento * 0.4 +
    -e.verguenza * 0.5 +
    e.satisfaccion * 0.5 +
    -e.desesperacion * 1.2;
  const needScore = (ctx.averageNeed - 55) * 1.2;
  const healthScore = (ctx.salud - 70) * 0.4;
  const resilience = (ctx.compostura + ctx.voluntad) / 2;
  // La entereza amortigua los picos negativos.
  const damp = 1 - resilience / 400; // 0.5..1
  const raw = emotionScore * 0.55 + needScore * 0.65 + healthScore;
  return Math.max(-100, Math.min(100, raw * (raw < 0 ? damp : 1)));
}

export type BreakdownState = "ninguno" | "apatico" | "ansioso" | "iracundo";

/** Umbral de colapso: cuanto mayor la resistencia mental, más bajo el umbral. */
export function breakdownThreshold(resistenciaMental: number): number {
  return -55 + resistenciaMental * 0.25; // ~-55 (frágil) .. -30 (fortísimo)
}

export function evaluateBreakdown(
  mood: number,
  emotions: Emotions,
  threshold: number,
): BreakdownState {
  if (mood > threshold) return "ninguno";
  if (emotions.ira > 20 || emotions.frustracion > 20) return "iracundo";
  if (emotions.miedo > 15 || emotions.ansiedad > 15) return "ansioso";
  return "apatico";
}

// ---------------- Reglas de transición emocional ----------------

export interface EmotionImpulses {
  /** Drenaje de alegría por hora cuando la tristeza domina (>80). */
  alegriaDrainPerHour: number;
  /** Penalización temporal de disciplina mientras ansiedad > 90. */
  disciplinaPenalty: number;
  /** Ira > 70 con percepción baja => acciones impulsivas (factor en decisión). */
  impulsive: boolean;
  /** Desesperación > 70: colapso inminente, la voluntad casi no amortigua. */
  desperate: boolean;
}

/**
 * Reglas de transición (deterministas, sin estado oculto): se evalúan cada
 * paso y el simulador aplica los efectos proporcionales a las horas transcurridas.
 */
export function emotionImpulses(emotions: Emotions, percepcion: number): EmotionImpulses {
  return {
    alegriaDrainPerHour: emotions.tristeza > 80 ? 2 : 0,
    disciplinaPenalty: emotions.ansiedad > 90 ? 25 : 0,
    impulsive: emotions.ira > 70 && percepcion < 45,
    desperate: emotions.desesperacion > 70,
  };
}
