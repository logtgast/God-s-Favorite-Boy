// Ambiente autónomo: el mundo vive solo. Cada evento lleva mode
// "scripted" | "emergent" — los emergentes son el puerto exacto de la IA
// futura (reescribir/encadenar/sustituir); el resto del motor no distingue.

import { clamp } from "../core/rng.ts";
import type { Rng } from "../core/rng.ts";
import type { Weather } from "./world.ts";
import type { GameEvent, EmotionKey } from "../core/events.ts";

export interface AmbientState {
  animoCastillo: number;
  rumorMercado: number;
  tensionCallejera: number;
  presenciaDivina: number;
  weather: Weather;
}

export function createAmbience(rng: Rng): AmbientState {
  return {
    animoCastillo: Math.round(rng.range(-10, 10)),
    rumorMercado: rng.range(0, 20),
    tensionCallejera: rng.range(0, 15),
    presenciaDivina: rng.range(5, 20),
    weather: rng.pick<Weather>(["despejado", "despejado", "nublado", "lluvia", "niebla", "tormenta"]),
  };
}

export interface WorldEventDef {
  id: string;
  description: string;
  mode: "scripted" | "emergent";
  /** Probabilidad base por hora de tick. */
  chance: (a: AmbientState, hourOfDay: number) => number;
  /** "all" o ids de localización donde se percibe. */
  reach: "all" | string[];
  ambient?: Partial<Pick<AmbientState, "animoCastillo" | "rumorMercado" | "tensionCallejera" | "presenciaDivina" | "weather">>;
  emotions?: Partial<Record<EmotionKey, number>>;
  stress?: number;
  charge?: number;
}

export const EVENTS: WorldEventDef[] = [
  // — Emergentes (sociales/espirituales: la IA escribirá aquí) —
  { id: "rumor_escandaloso", mode: "emergent", description: "Corre un rumor escandaloso sobre un noble de la casa; el mercado no habla de otra cosa.", chance: (a) => 0.02 + a.rumorMercado / 4000, reach: ["mercado_este", "taberna_gamusino", "plaza_rio", "castillo_zeal"], ambient: { rumorMercado: 12, animoCastillo: -4 }, emotions: { aburrimiento: -6 }, charge: 5 },
  { id: "fiesta_improvisada", mode: "emergent", description: "Alguien sacó un violín y media calle empezó a bailar sin pedir permiso.", chance: (_a, h) => h >= 18 && h <= 23 ? 0.03 : 0.005, reach: ["plaza_rio", "taberna_gamusino", "mercado_este"], ambient: { tensionCallejera: -5, animoCastillo: 3 }, emotions: { felicidad: 10, aburrimiento: -10 }, stress: -2, charge: 7 },
  { id: "robo_en_el_mercado", mode: "emergent", description: "Un carterista pasó como una sombra; ahora hay gritos y un pobre diablo buscando sus bolsas.", chance: (a) => 0.015 + a.tensionCallejera / 5000, reach: ["mercado_este", "plaza_rio"], ambient: { tensionCallejera: 8 }, emotions: { miedo: 6 }, stress: 3, charge: -5 },
  { id: "predicador_ardiente", mode: "emergent", description: "Un predicador proclama el fin de los tiempos; la mitad se ríe, la otra mitad reza.", chance: (_a, h) => h >= 9 && h <= 19 ? 0.012 : 0, reach: ["plaza_rio", "mercado_este", "puerto_fluvial"], emotions: { ansiedad: 5, aburrimiento: -4 }, charge: 3 },
  { id: "peleas_taberna", mode: "emergent", description: "Dos borrachos se agarraron del cuello; la taberna entera hace coro.", chance: (a, h) => h >= 20 ? 0.04 + a.tensionCallejera / 4000 : 0.008, reach: ["taberna_gamusino", "puerto_fluvial"], ambient: { tensionCallejera: 5 }, emotions: { ansiedad: 6 }, stress: 2, charge: -4 },
  { id: "ninos_jugando", mode: "emergent", description: "Los niños juegan a los caballeros en la plaza; por un rato el mundo pesa menos.", chance: (_a, h) => h >= 10 && h <= 18 ? 0.03 : 0, reach: ["plaza_rio", "aldea_ribera", "mercado_este"], emotions: { felicidad: 6, tristeza: -4, aburrimiento: -6 }, charge: 4 },
  { id: "susurro_espiritual", mode: "emergent", description: "Un susurro sin dueño recorre la estancia; las velas se inclinan sin viento.", chance: (a) => 0.006 + a.presenciaDivina / 5000, reach: "all", ambient: { presenciaDivina: 4 }, emotions: { miedo: 8, ansiedad: 4 }, charge: 6 },
  { id: "presagio_en_el_cielo", mode: "emergent", description: "Una luz rara cruza el cielo entero y desaparece. Nadie sabe explicarlo; nadie lo olvida.", chance: () => 0.004, reach: "all", ambient: { presenciaDivina: 8 }, emotions: { miedo: 5, felicidad: 3 }, charge: 9 },

  // — Scripted (clima, economía, casa nobiliaria: reglas fijas) —
  { id: "tormenta_rompe", mode: "scripted", description: "La tormenta rompe de golpe; el agua entra por todas partes y el frío muerde.", chance: (a) => a.weather === "nublado" ? 0.05 : 0, reach: "all", ambient: { weather: "tormenta" }, emotions: { miedo: 4 }, stress: 2, charge: -3 },
  { id: "niebla_espesa", mode: "scripted", description: "Una niebla espesa se instala; las siluetas aparecen tarde y asustan.", chance: (a) => a.weather === "nublado" || a.weather === "lluvia" ? 0.04 : 0, reach: "all", ambient: { weather: "niebla" }, charge: 1 },
  { id: "precios_buenos", mode: "scripted", description: "Ha llegado una caravana con grano barato; los precios caen por unos días.", chance: () => 0.01, reach: ["mercado_este", "castillo_zeal", "aldea_ribera"], ambient: { animoCastillo: 5 }, emotions: { felicidad: 4 }, charge: 3 },
  { id: "escasez_cara", mode: "scripted", description: "Mala cosecha aguas arriba: el pan sube y las caras se alargan.", chance: () => 0.008, reach: "all", ambient: { animoCastillo: -6 }, emotions: { ansiedad: 6 }, stress: 2, charge: -4 },
  { id: "visita_nobiliaria", mode: "scripted", description: "La comitiva de la casa Zeal cruza la calle; todos bajan la mirada, menos los guardias.", chance: (_a, h) => h >= 10 && h <= 16 ? 0.015 : 0, reach: ["castillo_zeal", "mercado_este", "plaza_rio"], ambient: { animoCastillo: 2, tensionCallejera: 3 }, emotions: { verguenza: 3 }, charge: 2 },
  { id: "sirviente_castigado", mode: "scripted", description: "Azotan a un criado en el patio por romper una jarra. Nadie dice nada. Todos lo oyen.", chance: () => 0.008, reach: ["cuartos_servicio", "castillo_zeal"], emotions: { miedo: 8, tristeza: 5 }, stress: 4, charge: -8 },
];

export function seasonWeatherBase(hourOfDay: number, rng: Rng): Weather {
  void hourOfDay;
  return rng.pick<Weather>(["despejado", "despejado", "despejado", "nublado", "nublado", "lluvia", "niebla"]);
}

export interface AmbienceHost {
  ambience: AmbientState;
  rng: Rng;
  human: {
    locationId: string;
    emotions: Record<string, number>;
    stress: number;
  };
  clock: { t: number; day: number; hourOfDay: number };
  log: { push(e: GameEvent): void };
}

export interface AmbienceTickResult {
  events: GameEvent[];
  humanAffected: boolean;
}

/** Un tick de ambiente (una vez por hora simulada). */
export function tickAmbience(host: AmbienceHost): AmbienceTickResult {
  const a = host.ambience;
  const occurred: GameEvent[] = [];
  let humanAffected = false;

  // Deriva natural de indicadores.
  a.animoCastillo = clamp(a.animoCastillo * 0.997 + (a.animoCastillo < 0 ? 0.3 : -0.15), -100, 100);
  a.rumorMercado = clamp(a.rumorMercado - 1.1, 0, 100);
  a.tensionCallejera = clamp(a.tensionCallejera - 0.9, 0, 100);
  a.presenciaDivina = clamp(a.presenciaDivina - 0.4, 0, 100);

  // El clima tiende a volver a su base.
  if (host.rng.chance(0.12) && a.weather !== "despejado") {
    a.weather = seasonWeatherBase(host.clock.hourOfDay, host.rng);
  }

  for (const def of EVENTS) {
    if (!host.rng.chance(def.chance(a, host.clock.hourOfDay))) continue;
    if (def.reach !== "all" && !def.reach.includes(host.human.locationId)) continue;

    if (def.ambient) {
      if (def.ambient.animoCastillo) a.animoCastillo = clamp(a.animoCastillo + def.ambient.animoCastillo, -100, 100);
      if (def.ambient.rumorMercado) a.rumorMercado = clamp(a.rumorMercado + def.ambient.rumorMercado, 0, 100);
      if (def.ambient.tensionCallejera) a.tensionCallejera = clamp(a.tensionCallejera + def.ambient.tensionCallejera, 0, 100);
      if (def.ambient.presenciaDivina) a.presenciaDivina = clamp(a.presenciaDivina + def.ambient.presenciaDivina, 0, 100);
      if (def.ambient.weather) a.weather = def.ambient.weather;
    }
    const event: GameEvent = {
      t: host.clock.t,
      category: "world",
      type: def.id,
      description: def.description,
      emotionalCharge: def.charge,
    };
    host.log.push(event);
    occurred.push(event);

    if (def.reach === "all" || def.reach.includes(host.human.locationId)) {
      humanAffected = true;
      if (def.emotions) {
        for (const [k, v] of Object.entries(def.emotions)) {
          host.human.emotions[k] = (host.human.emotions[k] ?? 0) + (v ?? 0);
        }
      }
      if (def.stress) host.human.stress = clamp(host.human.stress + def.stress, 0, 100);
    }
  }

  return { events: occurred, humanAffected };
}
