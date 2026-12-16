// Sistema de ambiente: el mundo vive y cambia con el paso del tiempo sin que
// nadie actúe. Clima, ánimo del castillo, rumores del mercado, tensión callejera
// y presencia divina derivan solos; los eventos de mundo tiran dados por hora y
// aplican efectos al ambiente y al humano (emociones, estrés) si le alcanzan.
// Determinista: todo sale del RNG del mundo, misma semilla => mismo mundo.

import type { EmotionKey } from "../human/emotions.ts";
import { addEmotion } from "../human/emotions.ts";
import type { GameEvent } from "../core/events.ts";

export type Weather = "despejado" | "nublado" | "lluvia" | "tormenta" | "niebla";
export type Season = "primavera" | "verano" | "otono" | "invierno";

export interface AmbientState {
  weather: Weather;
  /** -100..100 — humor general de la casa y sus sirvientes. */
  animoCastillo: number;
  /** 0..100 — qué tanto se habla en el mercado (decae solo). */
  rumorMercado: number;
  /** 0..100 — tensión en las calles (peleas, guardias, miedo). */
  tensionCallejera: number;
  /** 0..100 — cuán presente siente el mundo lo sobrenatural. */
  presenciaDivina: number;
  /** Día del último tick de ambiente. */
  lastTickDay: number;
}

export function createAmbience(): AmbientState {
  return {
    weather: "despejado",
    animoCastillo: 10,
    rumorMercado: 5,
    tensionCallejera: 5,
    presenciaDivina: 8,
    lastTickDay: -1,
  };
}

export function seasonOf(day: number): Season {
  return (["primavera", "verano", "otono", "invierno"] as Season[])[Math.floor(day / 91) % 4];
}

/** Multiplicador de decay de confort según el clima. */
export const WEATHER_COMFORT_DRAIN: Record<Weather, number> = {
  despejado: 1.0,
  nublado: 1.05,
  lluvia: 1.3,
  tormenta: 1.6,
  niebla: 1.15,
};

interface WorldEventDef {
  id: string;
  description: string;
  /**
   * "scripted" = evento regido por reglas fijas (clima, economía, casa).
   * "emergent" = evento social/espiritual que la IA (capa futura) podrá
   * reescribir, encadenar o sustituir. El resto del motor no distingue.
   */
  mode: "scripted" | "emergent";
  /** Probabilidad base por hora de tick de ambiente (dado por hora). */
  chance: (a: AmbientState, hourOfDay: number, season: Season) => number;
  /** Dónde le llega al humano; "all" = en todo el mapa (clima, presagios). */
  reach: "all" | string[];
  /** Efectos en el ambiente. */
  ambient: {
    animoCastillo?: number;
    rumorMercado?: number;
    tensionCallejera?: number;
    presenciaDivina?: number;
    weather?: Weather;
  };
  /** Efectos emocionales en el humano si está dentro del alcance. */
  emotions?: Partial<Record<EmotionKey, number>>;
  stress?: number;
  charge?: number;
}

export const EVENTS: WorldEventDef[] = [
  {
    id: "rumor_escandaloso",
    mode: "emergent",
    description: "Corre un rumor escandaloso sobre un noble de la casa; el mercado no habla de otra cosa.",
    chance: (a) => 0.02 + a.rumorMercado / 4000,
    reach: ["mercado_este", "taberna_gamusino", "plaza_rio"],
    ambient: { rumorMercado: 12, tensionCallejera: 3 },
    emotions: { aburrimiento: -6, motivacion: 4 },
    charge: 4,
  },
  {
    id: "fiesta_improvisada",
    mode: "emergent",
    description: "Músicos ambulantes montan una fiesta improvisada; hay baile y vino barato.",
    chance: (_a, h) => (h >= 17 && h <= 22 ? 0.03 : 0.004),
    reach: ["plaza_rio", "taberna_gamusino", "mercado_este"],
    ambient: { animoCastillo: 8, tensionCallejera: -4 },
    emotions: { alegria: 14, aburrimiento: -10, satisfaccion: 6 },
    charge: 10,
  },
  {
    id: "robo_en_el_mercado",
    mode: "emergent",
    description: "Han robado en el mercado a plena luz; los guardias interrogan a los vendedores.",
    chance: (a) => 0.015 + a.tensionCallejera / 3000,
    reach: ["mercado_este"],
    ambient: { rumorMercado: 15, tensionCallejera: 10 },
    emotions: { miedo: 8, ansiedad: 6 },
    stress: 4,
    charge: -8,
  },
  {
    id: "visita_nobiliaria",
    mode: "scripted",
    description: "Una comitiva nobiliaria llega al castillo; los sirvientes corren puliendo todo.",
    chance: (_a, h) => (h >= 8 && h <= 14 ? 0.012 : 0.002),
    reach: ["castillo_zeal", "cuartos_servicio"],
    ambient: { animoCastillo: -6, tensionCallejera: 2 },
    emotions: { ansiedad: 10, estres: 8 },
    stress: 6,
    charge: -6,
  },
  {
    id: "presagio_en_el_cielo",
    mode: "emergent",
    description: "Una luz extraña cruza el cielo de noche; los supersticiosos murmuran presagios.",
    chance: (_a, h) => (h >= 0 && h <= 4 ? 0.015 : 0),
    reach: "all",
    ambient: { presenciaDivina: 18, rumorMercado: 8 },
    emotions: { miedo: 10, ansiedad: 6, motivacion: 3 },
    charge: 6,
  },
  {
    id: "tormenta_rompe",
    mode: "scripted",
    description: "Una tormenta rompe contra los tejados; el agua entra por todas partes.",
    chance: (a, _h, s) => (a.weather === "nublado" ? (s === "invierno" ? 0.06 : 0.035) : 0),
    reach: "all",
    ambient: { weather: "tormenta", animoCastillo: -5 },
    emotions: { estres: 6, miedo: 4 },
    stress: 3,
    charge: -4,
  },
  {
    id: "niebla_espesa",
    mode: "scripted",
    description: "Una niebla espesa cubre las calles; se camina a tientas.",
    chance: (a, _h, s) => (a.weather === "nublado" && s !== "verano" ? 0.04 : 0.008),
    reach: "all",
    ambient: { weather: "niebla", tensionCallejera: 4 },
    emotions: { ansiedad: 4 },
    charge: -2,
  },
  {
    id: "precios_buenos",
    mode: "scripted",
    description: "Ha llegado una caravana con grano barato; los precios caen por unos días.",
    chance: () => 0.01,
    reach: "all",
    ambient: { animoCastillo: 6, rumorMercado: -5 },
    emotions: { satisfaccion: 5 },
    charge: 5,
  },
  {
    id: "escasez_cara",
    mode: "scripted",
    description: "Escasez de harina: el pan sube y las malas lenguas también.",
    chance: (_a, _h, s) => (s === "invierno" ? 0.025 : 0.012),
    reach: "all",
    ambient: { rumorMercado: 12, tensionCallejera: 6, animoCastillo: -8 },
    emotions: { ansiedad: 8, frustracion: 5 },
    stress: 4,
    charge: -7,
  },
  {
    id: "predicador_ardiente",
    mode: "emergent",
    description: "Un predicador ardiente jutga a los pecadores en la plaza; la multitud se divide.",
    chance: (_a, h) => (h >= 9 && h <= 17 ? 0.012 : 0.002),
    reach: ["plaza_rio", "mercado_este", "santuario_mayor"],
    ambient: { presenciaDivina: 10, tensionCallejera: 5 },
    emotions: { verguenza: 6, ansiedad: 5, motivacion: 4 },
    charge: 3,
  },
  {
    id: "peleas_taberna",
    mode: "emergent",
    description: "Las peleas estallan en la taberna; sillas volando y guardias al acecho.",
    chance: (a, h) => (h >= 19 ? 0.02 + a.tensionCallejera / 2500 : 0),
    reach: ["taberna_gamusino"],
    ambient: { tensionCallejera: 12, animoCastillo: -3 },
    emotions: { miedo: 12, motivacion: -4 },
    stress: 5,
    charge: -9,
  },
  {
    id: "ninos_jugando",
    mode: "emergent",
    description: "Los niños juegan a los caballeros en la plaza; por un rato el mundo pesa menos.",
    chance: (_a, h) => (h >= 10 && h <= 17 ? 0.025 : 0),
    reach: ["plaza_rio"],
    ambient: { animoCastillo: 4, tensionCallejera: -3 },
    emotions: { alegria: 8, tristeza: -4 },
    charge: 8,
  },
  {
    id: "sirviente_castigado",
    mode: "scripted",
    description: "Azotan a un sirviente en el patio; la casa no quiere comentarios.",
    chance: (_a, h) => (h >= 7 && h <= 19 ? 0.012 : 0.003),
    reach: ["castillo_zeal", "cuartos_servicio"],
    ambient: { animoCastillo: -12, tensionCallejera: 3 },
    emotions: { miedo: 14, ira: 10, tristeza: 8 },
    stress: 8,
    charge: -14,
  },
  {
    id: "susurro_espiritual",
    mode: "emergent",
    description: "Los espíritus inquietan el corredor viejo; las velas se apagan solas.",
    chance: (a, h) => (h >= 22 || h <= 3 ? 0.01 + a.presenciaDivina / 3000 : 0),
    reach: ["castillo_zeal", "cuartos_servicio", "santuario_mayor"],
    ambient: { presenciaDivina: 14 },
    emotions: { miedo: 9, motivacion: 5 },
    charge: 5,
  },
];

export interface AmbienceTickResult {
  events: GameEvent[];
  humanAffected: boolean;
}

interface AmbienceHost {
  ambience: AmbientState;
  rng: { next(): number; chance(p: number): boolean; range(lo: number, hi: number): number; pick<T>(arr: T[]): T };
  human: {
    locationId: string;
    emotions: Record<string, number>;
    stress: number;
  };
  econ: { prices: Record<string, number> };
  clock: { t: number; day: number; hourOfDay: number };
  log: { push(e: GameEvent): void };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Un tick de ambiente (se llama una vez por hora simulada). Deriva los
 * indicadores y tira los dados de eventos. Devuelve los eventos ocurridos.
 */
export function tickAmbience(host: AmbienceHost): AmbienceTickResult {
  const a = host.ambience;
  const season = seasonOf(host.clock.day);

  // Deriva natural de los indicadores.
  a.animoCastillo = clamp(a.animoCastillo * 0.995 + (a.animoCastillo < 0 ? 0.4 : -0.2), -100, 100);
  a.rumorMercado = clamp(a.rumorMercado - 1.2, 0, 100);
  a.tensionCallejera = clamp(a.tensionCallejera - 0.8, 0, 100);
  a.presenciaDivina = clamp(a.presenciaDivina - 0.4, 0, 100);

  // El clima evoluciona con transiciones simples (cadena de estados).
  const weatherRoll = host.rng.next();
  if (a.weather === "despejado" && weatherRoll < 0.02) a.weather = "nublado";
  else if (a.weather === "nublado" && weatherRoll < 0.015) a.weather = "despejado";
  // lluvia/tormenta/niebla solo las fija eventos; se disuelven solas.
  if (a.weather === "lluvia" && host.rng.chance(0.04)) a.weather = "nublado";
  if (a.weather === "tormenta" && host.rng.chance(0.03)) a.weather = "lluvia";
  if (a.weather === "niebla" && host.rng.chance(0.05)) a.weather = "nublado";

  // Precios reaccionan al ambiente (escasez/abundancia).
  const priceMod = 1 + a.tensionCallejera / 500 - a.animoCastillo / 800;
  host.econ.prices.comida = clamp(1.2 * priceMod, 0.8, 4);
  host.econ.prices.bebida = clamp(1.5 * priceMod, 1.0, 5);

  const out: GameEvent[] = [];
  for (const def of EVENTS) {
    if (!host.rng.chance(def.chance(a, host.clock.hourOfDay, season))) continue;

    // Efectos de ambiente (siempre que el evento ocurre).
    if (def.ambient.animoCastillo) a.animoCastillo = clamp(a.animoCastillo + def.ambient.animoCastillo, -100, 100);
    if (def.ambient.rumorMercado) a.rumorMercado = clamp(a.rumorMercado + def.ambient.rumorMercado, 0, 100);
    if (def.ambient.tensionCallejera) a.tensionCallejera = clamp(a.tensionCallejera + def.ambient.tensionCallejera, 0, 100);
    if (def.ambient.presenciaDivina) a.presenciaDivina = clamp(a.presenciaDivina + def.ambient.presenciaDivina, 0, 100);
    if (def.ambient.weather) a.weather = def.ambient.weather;

    const reach = def.reach === "all" || (def.reach as string[]).includes(host.human.locationId);
    const e: GameEvent = {
      t: host.clock.t,
      category: "world",
      type: def.id,
      description: def.description,
      emotionalCharge: reach ? (def.charge ?? 0) : 0,
      data: { reach },
    };
    host.log.push(e);
    out.push(e);

    if (reach) {
      for (const [k, v] of Object.entries(def.emotions ?? {})) {
        if (v) addEmotion(host.human.emotions as never, k as never, v as number);
      }
      if (def.stress) host.human.stress = clamp(host.human.stress + def.stress, 0, 100);
    }
  }
  return { events: out, humanAffected: out.some((e) => e.data?.reach === true) };
}
