// Estados emocionales dinámicos (spec §3.4) con reglas de transición.

import { clamp } from "../core/rng.ts";

export type EmotionKey =
  | "felicidad" | "tristeza" | "ansiedad" | "ira" | "miedo"
  | "frustracion" | "satisfaccion" | "desesperacion"
  | "aburrimiento" | "motivacion" | "verguenza" | "orgullo";

export const EMOTION_KEYS: EmotionKey[] = [
  "felicidad", "tristeza", "ansiedad", "ira", "miedo",
  "frustracion", "satisfaccion", "desesperacion",
  "aburrimiento", "motivacion", "verguenza", "orgullo",
];

export type Emotions = Record<EmotionKey, number>;

/** felicidad vive en -100..100; el resto 0..100. */
export function clampEmotion(key: EmotionKey, v: number): number {
  return key === "felicidad" ? clamp(v, -100, 100) : clamp(v, 0, 100);
}

export function createEmotions(): Emotions {
  const e = {} as Emotions;
  for (const k of EMOTION_KEYS) e[k] = 0;
  return e;
}

export function addEmotion(emotions: Emotions, key: EmotionKey, delta: number): void {
  emotions[key] = clampEmotion(key, emotions[key] + delta);
}

export interface EmotionalImpulses {
  /** Ira > 70 con percepción baja → acción impulsiva (apuestas, peleas). */
  impulsive: boolean;
  /** Ansiedad > 90 → pérdida temporal de disciplina (spec §3.4). */
  disciplineLost: boolean;
  /** Desesperación > 80 → riesgo de colapso. */
  desperate: boolean;
  /** Tristeza > 80 golpeó la felicidad en este tick. */
  sadnessCrushedJoy: boolean;
}

/** Reglas de transición (spec §3.4) aplicadas por tick. */
export function emotionTransitions(emotions: Emotions, percepcion: number): EmotionalImpulses {
  const impulses: EmotionalImpulses = {
    impulsive: false, disciplineLost: false, desperate: false, sadnessCrushedJoy: false,
  };

  if (emotions.tristeza > 80 && emotions.felicidad > -100) {
    addEmotion(emotions, "felicidad", -30);
    impulses.sadnessCrushedJoy = true;
  }
  if (emotions.ira > 70 && percepcion < 45) {
    impulses.impulsive = true;
  }
  if (emotions.ansiedad > 90) {
    impulses.disciplineLost = true;
  }
  if (emotions.desesperacion > 80) {
    impulses.desperate = true;
  }
  // Coherencia: la satisfacción contrarresta la frustración; el miedo alimenta
  // la ansiedad; la alegría se come la tristeza.
  if (emotions.satisfaccion > 60 && emotions.frustracion > 10) {
    addEmotion(emotions, "frustracion", -3);
  }
  if (emotions.miedo > 60) addEmotion(emotions, "ansiedad", 2);
  if (emotions.felicidad > 50) addEmotion(emotions, "tristeza", -3);
  return impulses;
}

/** Deriva hacia la línea base: las emociones se apagan solas con el tiempo. */
export function decayEmotions(emotions: Emotions, hours: number): void {
  const base: Record<EmotionKey, number> = {
    felicidad: 0, tristeza: 0, ansiedad: 0, ira: 0, miedo: 0,
    frustracion: 0, satisfaccion: 0, desesperacion: 0,
    aburrimiento: 5, motivacion: 5, verguenza: 0, orgullo: 0,
  };
  const rate = 0.9 * hours;
  for (const k of EMOTION_KEYS) {
    emotions[k] += (base[k] - emotions[k]) * Math.min(1, rate / 20);
    emotions[k] = clampEmotion(k, emotions[k]);
  }
}

/** Ánimo agregado (-100..100) para decisiones y reacciones divinas. */
export function aggregateMood(emotions: Emotions, salud: number, saludMental: number): number {
  const positives = emotions.felicidad * 0.9 + emotions.satisfaccion * 0.5
    + emotions.motivacion * 0.3 + emotions.orgullo * 0.4;
  const negatives = emotions.tristeza * 0.8 + emotions.ansiedad * 0.6 + emotions.ira * 0.6
    + emotions.miedo * 0.5 + emotions.frustracion * 0.5 + emotions.desesperacion * 1.2
    + emotions.verguenza * 0.4 + emotions.aburrimiento * 0.2;
  const body = (salud + saludMental) / 2 - 50;
  return clamp(positives - negatives + body * 0.3, -100, 100);
}

/** Colapso mental estilo RimWorld: umbral que dispara breaks. */
export function breakdownThreshold(saludMental: number, compostura: number, voluntad: number): number {
  return clamp(30 + compostura * 0.3 + voluntad * 0.2 - (100 - saludMental) * 0.2, 10, 80);
}

export function evaluateBreakdown(emotions: Emotions, saludMental: number, compostura: number, voluntad: number): string | null {
  const threshold = breakdownThreshold(saludMental, compostura, voluntad);
  const pressure = emotions.ansiedad * 0.4 + emotions.tristeza * 0.4 + emotions.desesperacion * 0.8
    + emotions.frustracion * 0.3 - emotions.felicidad * 0.2 - emotions.satisfaccion * 0.2;
  if (pressure < threshold) return null;
  if (emotions.ira > emotions.tristeza && emotions.ira > 40) return "iracundo";
  if (emotions.desesperacion > 50) return "apatico";
  return "ansioso";
}
