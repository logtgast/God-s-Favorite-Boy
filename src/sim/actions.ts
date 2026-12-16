// Catálogo de acciones (spec §6): recursos, consecuencias, requisitos.
// Las acciones de viaje se generan del mapa (declarativo, ampliable).

import { LOCATIONS } from "../world/world.ts";
import type { NeedKey } from "../human/needs.ts";
import type { EmotionKey } from "../core/events.ts";
import type { TraitKey, ValueKey } from "../human/personality.ts";
import type { GoalKind } from "../human/goals.ts";
import type { ServiceKind } from "../world/world.ts";

export interface ActionDef {
  id: string;
  label: string;
  description: string;
  minMinutes: number;
  maxMinutes: number;
  /** Recuperación de necesidades por hora (negativo = drena). */
  restores: Partial<Record<NeedKey, number>>;
  /** Drenaje extra multiplicador durante la acción. */
  drains?: Partial<Record<NeedKey, number>>;
  /** Motivaciones que empujan esta acción (peso 0..1). */
  motivations: Partial<Record<string, number>>;
  traitBoost?: Partial<Record<TraitKey, number>>;
  traitInhibit?: Partial<Record<TraitKey, number>>;
  /** Coste ético: violar valores cuesta estrés. */
  ethics: Partial<Record<ValueKey, number>>;
  emotions?: Partial<Record<EmotionKey, number>>;
  cost?: number;
  freeAt?: string[];
  noCredit?: boolean;
  wagePerHour?: number;
  /** Solo en estas localizaciones (si no, regen por services). */
  locations?: string[];
  services?: ServiceKind[];
  nightOk?: boolean;
  requiresSkill?: { key: string; level: number };
  goalKind?: GoalKind;
  tags?: string[];
  /** Carga de eventos ambientales por hora. */
  eventCharge?: number;
}

const ACTIONS: ActionDef[] = [
  {
    id: "dormir", label: "Dormir", description: "Rendirse al cansancio.",
    minMinutes: 240, maxMinutes: 540, nightOk: true,
    restores: { sueno: 14, salud: 2, confort: 3, saludMental: 2 },
    motivations: { seguridad: 0.2, placer: 0.1 }, traitInhibit: { diligencia: 0.2 },
    ethics: {}, emotions: {},
  },
  {
    id: "comer", label: "Comer", description: "Algo rápido y barato que llenar el estómago.",
    minMinutes: 20, maxMinutes: 40, cost: 0.9, freeAt: ["castillo_zeal", "cuartos_servicio", "aldea_ribera", "plaza_rio", "puerto_fluvial", "mercado_este", "granja_aislada"],
    restores: { hambre: 45 }, motivations: { seguridad: 0.3, placer: 0.3 },
    traitBoost: { templanza: 0.3 }, ethics: {}, emotions: { satisfaccion: 3 },
  },
  {
    id: "comer_bien", label: "Comer algo bueno", description: "Su comida favorita, si el bolsillo aguanta.",
    minMinutes: 40, maxMinutes: 70, cost: 3, noCredit: true,
    restores: { hambre: 50, confort: 10, ocio: 6 }, motivations: { placer: 0.8 },
    traitInhibit: { templanza: 0.5 }, ethics: {}, emotions: { felicidad: 6, satisfaccion: 5 },
    tags: ["comida"],
  },
  {
    id: "buscar_comida", label: "Buscar comida", description: "Mendigar, rebuscar en toneles, cambiar trabajo por sopa. No hay dignidad aquí, hay cena.",
    minMinutes: 60, maxMinutes: 120,
    restores: { hambre: 25, ocio: -4 },
    motivations: { seguridad: 0.8 },
    traitInhibit: { arrogancia: 0.6, templanza: 0.1 },
    ethics: { honor: 0.5 },
    emotions: { verguenza: 3, tristeza: 2 },
    tags: ["supervivencia"],
  },
  {
    id: "beber_agua", label: "Beber agua", description: "Gratis si sabes dónde buscarla.",
    minMinutes: 5, maxMinutes: 10, cost: 0.1, freeAt: ["plaza_rio", "aldea_ribera", "puerto_fluvial", "cuartos_servicio", "castillo_zeal", "colinas_pastoriles"],
    restores: { sed: 60 }, motivations: { seguridad: 0.2 },
    ethics: {}, emotions: {},
  },
  {
    id: "trabajar", label: "Trabajar", description: "Monedas a cambio de horas de vida.",
    minMinutes: 120, maxMinutes: 360,
    restores: { ocio: -6, confort: -2 }, drains: { sueno: 0.3 },
    wagePerHour: 0.9, locations: ["castillo_zeal", "cuartos_servicio", "herreria_oeste", "minas_zeal", "puerto_fluvial", "granja_aislada"],
    motivations: { finanzas: 0.9, recompensa: 0.4, carrera: 0.7, seguridad: 0.4 },
    traitBoost: { diligencia: 0.8, ambicion: 0.4 }, traitInhibit: { pereza: 0.8 },
    ethics: {}, emotions: { motivacion: 4, aburrimiento: 2 },
    tags: ["esfuerzo"],
  },
  {
    id: "estudiar", label: "Estudiar", description: "Leer hasta que las palabras cobren sentido.",
    minMinutes: 90, maxMinutes: 240, services: ["compra"],
    restores: { ocio: 5 }, drains: {},
    motivations: { conocimiento: 0.9, carrera: 0.6 },
    traitBoost: { diligencia: 0.6, curiosidad: 0.7 }, traitInhibit: { pereza: 0.7, impulsividad: 0.3 },
    ethics: {}, emotions: { motivacion: 5 },
    goalKind: "conocimiento", tags: ["estudio"],
  },
  {
    id: "entrenar_combate", label: "Entrenar combate", description: "Puñetazos al aire y callos en las manos.",
    minMinutes: 90, maxMinutes: 180, services: ["entrenamiento"],
    restores: { ocio: 4, higiene: -12 }, drains: { hambre: 0.4, sed: 0.5 },
    motivations: { seguridad: 0.6, estatus: 0.5, recompensa: 0.3 },
    traitBoost: { valentia: 0.7, diligencia: 0.5 }, traitInhibit: { cobardia: 0.7, pereza: 0.6 },
    ethics: {}, emotions: { motivacion: 6, orgullo: 3 },
    goalKind: "seguridad", tags: ["esfuerzo", "combate"],
  },
  {
    id: "socializar", label: "Socializar", description: "Hablar, escuchar, existir delante de alguien.",
    minMinutes: 60, maxMinutes: 150, services: ["social"],
    restores: { social: 22, ocio: 8, libido: 6 }, motivations: { relacion: 0.9, placer: 0.4, estatus: 0.3 },
    traitBoost: { sociabilidad: 0.9, empatia: 0.4 }, traitInhibit: { desconfianza: 0.5, cobardia: 0.3 },
    ethics: {}, emotions: { felicidad: 5 },
    goalKind: "relacion", tags: ["conversacion"],
  },
  {
    id: "pasear", label: "Pasear", description: "Caminar sin rumbo hasta que la cabeza se ordene.",
    minMinutes: 40, maxMinutes: 120, locations: ["plaza_rio", "camino_real", "puente_viejo", "colinas_pastoriles", "mercado_este", "aldea_ribera", "bosque_sombrio", "puerto_fluvial"],
    restores: { saludMental: 10, ocio: 12, confort: 3 }, motivations: { placer: 0.5, libertad: 0.6, seguridad: 0.1 },
    traitBoost: { curiosidad: 0.5, optimismo: 0.3 }, traitInhibit: { pereza: 0.3 },
    ethics: {}, emotions: { aburrimiento: -8, felicidad: 3 },
    tags: ["naturaleza"],
  },
  {
    id: "higiene", label: "Lavarse", description: "Agua fría, jabón barato y vergüenza ajena.",
    minMinutes: 20, maxMinutes: 40, cost: 0.3, freeAt: ["cuartos_servicio", "plaza_rio"],
    restores: { higiene: 55, confort: 5 }, motivations: { seguridad: 0.2, estatus: 0.3 },
    ethics: {}, emotions: { satisfaccion: 3 },
  },
  {
    id: "rezar", label: "Rezar", description: "Hablar con la voz que vive en su cabeza.",
    minMinutes: 15, maxMinutes: 40, locations: ["ermita_del_ermitano", "cuartos_servicio", "castillo_zeal", "ermita_del_ermitano"],
    restores: { saludMental: 8, confort: 4 }, motivations: { redencion: 0.7, seguridad: 0.4, legado: 0.3 },
    traitBoost: { optimismo: 0.4 }, traitInhibit: { desconfianza: 0.4 },
    ethics: {}, emotions: { satisfaccion: 4, miedo: -2 },
    tags: ["espiritus"],
  },
  {
    id: "beber", label: "Beber vino", description: "Olvidar la jornada por unas monedas.",
    minMinutes: 60, maxMinutes: 150, cost: 1, noCredit: true, services: ["bebida"], nightOk: true,
    restores: { confort: 12, ocio: 8, saludMental: 4 }, drains: { higiene: 0.2, salud: 0.1 },
    motivations: { placer: 0.7 }, traitInhibit: { templanza: 0.8 }, traitBoost: { impulsividad: 0.4 },
    ethics: { moralidad: 1 }, emotions: { felicidad: 4, ira: -2 },
    tags: ["bebida"],
  },
  {
    id: "apostar", label: "Apostar", description: "Los dados no perdonan, pero prometen.",
    minMinutes: 30, maxMinutes: 120, cost: 1, noCredit: true, services: ["social"], nightOk: true,
    restores: { ocio: 10 }, motivations: { recompensa: 0.8, placer: 0.5, finanzas: 0.3 },
    traitBoost: { impulsividad: 0.8, ambicion: 0.3 }, traitInhibit: { templanza: 0.7 },
    ethics: { honestidad: 0.5 }, emotions: { motivacion: 5 },
    tags: ["apuestas", "juegos_de_mesa"],
  },
  {
    id: "explorar", label: "Explorar los alrededores", description: "Salir a mirar qué hay fuera del camino conocido. El mundo es grande y nadie te espera.",
    minMinutes: 90, maxMinutes: 180,
    services: ["naturaleza"],
    restores: { ocio: 18, social: 5, sed: -4, hambre: -3 },
    motivations: { recompensa: 0.6, conocimiento: 0.6, placer: 0.3 },
    traitBoost: { curiosidad: 0.9, valentia: 0.5 }, traitInhibit: { pereza: 0.5, cobardia: 0.5 },
    ethics: {}, emotions: { motivacion: 6 },
    eventCharge: 4, goalKind: "recompensa", tags: ["aventura", "naturaleza"],
  },
  {
    id: "esperar", label: "Dejarse estar", description: "Mirar el techo y dejar que el tiempo pase.",
    minMinutes: 30, maxMinutes: 90, nightOk: true,
    restores: { confort: 2 }, motivations: {},
    traitBoost: { pereza: 0.6 }, traitInhibit: { diligencia: 0.4 },
    ethics: {}, emotions: { aburrimiento: 6 },
  },
];

// —— Viajes urbanos: servicios de cada location (regenerativo) ——
const CITY_LOCATIONS = LOCATIONS.filter((l) => l.km <= 3);
const TRAVEL_ACTIONS: ActionDef[] = CITY_LOCATIONS.map((loc) => ({
  id: `viajar_${loc.id}`,
  label: `Ir a ${loc.name}`,
  description: `Caminar hasta ${loc.name}.`,
  minMinutes: 15, maxMinutes: 30,
  restores: { ocio: 6, confort: 2 },
  motivations: { placer: 0.2, libertad: 0.3 },
  traitBoost: { curiosidad: 0.3 },
  ethics: {}, emotions: {},
}));

// —— Viajes al mundo salvaje (km > 3), generados del mapa ——
const WILD_TRAVEL_ACTIONS: ActionDef[] = LOCATIONS.filter((l) => l.km > 3).map((loc) => ({
  id: `viajar_${loc.id}`,
  label: `Ir a ${loc.name}`,
  description: `Caminar hasta ${loc.name} (${loc.km} km, peligro ${loc.danger}/5).`,
  minMinutes: 20, maxMinutes: 45,
  restores: { ocio: 8, confort: 2, social: loc.danger <= 2 ? 6 : 0 },
  motivations: { recompensa: 0.4, placer: 0.2, libertad: 0.4 },
  traitBoost: { curiosidad: 0.6, valentia: loc.danger >= 3 ? 0.5 : 0.2, ambicion: loc.km >= 10 ? 0.3 : 0 },
  traitInhibit: { cobardia: loc.danger >= 3 ? 0.6 : 0.2, pereza: loc.km >= 8 ? 0.4 : 0.1 },
  ethics: {}, emotions: {},
}));

export const ALL_ACTIONS: ActionDef[] = [...ACTIONS, ...TRAVEL_ACTIONS, ...WILD_TRAVEL_ACTIONS];

const EXPLORAR = ALL_ACTIONS.find((a) => a.id === "explorar")!;
EXPLORAR.locations = LOCATIONS.filter((l) => l.outdoor).map((l) => l.id);

export function findAction(id: string): ActionDef {
  return ALL_ACTIONS.find((a) => a.id === id) ?? ALL_ACTIONS[ALL_ACTIONS.length - 1];
}

export function isTravel(actionId: string): boolean {
  return actionId.startsWith("viajar_");
}

export function travelTarget(actionId: string): string {
  return actionId.slice("viajar_".length);
}
