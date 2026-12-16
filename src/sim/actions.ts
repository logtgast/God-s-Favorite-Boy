// Catálogo declarativo de acciones (RimWorld: contenido en datos, no en código).
// Cada acción declara: dónde se puede, cuánto dura, qué necesidades satisface
// por hora, qué motivaciones le dan peso, qué traits la impulsan o inhiben,
// qué tensión ética genera y qué gana el humano con ella.

import type { NeedKey } from "../human/needs.ts";
import type { MotivationKey, TraitKey, ActionEthics } from "../human/personality.ts";
import type { EmotionKey } from "../human/emotions.ts";
import type { SkillKey } from "../human/skills.ts";
import type { Tag } from "../human/personality.ts";

export type ServiceKind = "comida" | "bebida" | "compra" | "trabajo" | "estudio" | "social" | "entrenamiento" | "descanso" | "culto";

export interface ActionDef {
  id: string;
  label: string;
  description: string;

  minMinutes: number;
  maxMinutes: number;

  /** Dónde puede realizarse: si se define `locations`, filtra por id exacto. */
  locations?: string[];
  /** Si no hay `locations`, exige que la localización ofrezca estos servicios. */
  services?: ServiceKind[];
  nightOk?: boolean; // puede hacerse de noche (default: true)

  /** Restauración de necesidades por hora de juego (puntos/hora). */
  restores: Partial<Record<NeedKey, number>>;
  /** Gasto extra de necesidades por hora (multiplicadores de decay). */
  drains?: Partial<Record<NeedKey, number>>;

  /** Peso por motivación 0..1. */
  motivations: Partial<Record<MotivationKey, number>>;
  /** Traits que empujan (+) o frenan (-) la acción, 0..1. */
  traitBoost?: Partial<Record<TraitKey, number>>;
  traitInhibit?: Partial<Record<TraitKey, number>>;

  ethics: ActionEthics;

  /** Coste en monedas (instantáneo, al iniciar). */
  cost?: number;
  /** Localizaciones donde la acción es gratuita (casa/comunidad). */
  freeAt?: string[];
  /** No admite fiado: requiere dinero contante. */
  noCredit?: boolean;
  /** Requiere dinero mínimo. */
  minMoney?: number;

  /** Ganancia de skill por hora. */
  skillGain?: { key: SkillKey; xpPerHour: number };
  /** Requisito de nivel de skill. */
  requiresSkill?: { key: SkillKey; level: number };

  /** Requiere profesión activa. */
  requiresProfession?: boolean;
  /** Salario por hora (trabajos). */
  wagePerHour?: number;

  /** Interacción social: quién está presente y qué efecto base tiene. */
  social?: { npcIds: string[]; effects: { confianza: number; afecto: number; resentimiento: number } };

  /** Efectos emocionales instantáneos (al iniciar / proporcional a duración). */
  emotions?: Partial<Record<EmotionKey, number>>;

  /** Etiquetas de gusto/adicción asociadas. */
  tags?: Tag[];

  /** Carga emocional base del evento (alegría de comer bien, tedio del trabajo...). */
  eventCharge?: number;

  /** Bonus si hay un objetivo de este tipo. */
  goalKind?: string;
}

export const ACTIONS: ActionDef[] = [
  {
    id: "dormir", label: "Dormir",
    description: "Recuperar energía durmiendo.",
    minMinutes: 300, maxMinutes: 540, nightOk: true,
    services: ["descanso"],
    restores: { energia: 16, confort: 4 },
    motivations: { seguridad: 0.5 },
    traitBoost: { diligencia: 0.2 },
    ethics: {},
    eventCharge: 0,
  },
  {
    id: "beber_agua", label: "Beber agua",
    description: "Un cubo del pozo, una vasija, el río.",
    minMinutes: 10, maxMinutes: 20,
    restores: { sed: 70 },
    motivations: {},
    traitBoost: {},
    ethics: {},
    eventCharge: 0,
  },
  {
    id: "comer", label: "Comer",
    description: "Saciar el hambre (comida de la casa o del puesto).",
    minMinutes: 30, maxMinutes: 60,
    services: ["comida"],
    restores: { hambre: 55, confort: 6 },
    motivations: {},
    traitBoost: {},
    ethics: {},
    cost: 1.2,
    freeAt: ["castillo_zeal", "cuartos_servicio"],
    emotions: { alegria: 4 },
    tags: ["comida_buena"],
    eventCharge: 2,
  },
  {
    id: "comer_bien", label: "Comer algo bueno",
    description: "Un plato decente en la taberna.",
    minMinutes: 45, maxMinutes: 90,
    locations: ["taberna_gamusino", "castillo_zeal"],
    services: ["comida"],
    restores: { hambre: 60, confort: 15, social: 8 },
    motivations: { orgullo: 0.4, deseo: 0.3 },
    traitBoost: {},
    ethics: {},
    cost: 3.5,
    noCredit: true,
    emotions: { alegria: 10 },
    tags: ["comida_buena"],
    eventCharge: 5,
  },
  {
    id: "trabajar", label: "Trabajar",
    description: "Cumplir con el oficio actual.",
    minMinutes: 240, maxMinutes: 600,
    services: ["trabajo"],
    nightOk: false,
    restores: {},
    drains: { energia: 1.6, hambre: 1.5, ocio: 1.3, higiene: 1.4 },
    motivations: { financiero: 1.0, aprobacion: 0.5, orgullo: 0.3 },
    traitBoost: { diligencia: 0.8, ambicion: 0.4 },
    traitInhibit: { impulsividad: 0.3 },
    ethics: {},
    requiresProfession: true,
    goalKind: "riqueza",
    wagePerHour: 1, // se multiplica por el salario de la profesión
    skillGain: undefined, // se resuelve con la profesión
    emotions: { aburrimiento: 6, motivacion: -2 },
    eventCharge: -1,
  },
  {
    id: "estudiar", label: "Estudiar",
    description: "Leer y repasar con un lector o en solitario.",
    minMinutes: 90, maxMinutes: 240,
    services: ["estudio"],
    nightOk: true,
    restores: {},
    drains: { energia: 1.3, ocio: 1.2 },
    motivations: { conocimiento: 1.0, financiero: 0.3, poder: 0.2 },
    goalKind: "formacion",
    traitBoost: { curiosidad: 0.9, diligencia: 0.5, paciencia: 0.4 },
    traitInhibit: { impulsividad: 0.5 },
    ethics: {},
    emotions: { motivacion: 6 },
    eventCharge: 1,
  },
  {
    id: "entrenar_combate", label: "Entrenar combate",
    description: "Ejercicios con armas en el patio.",
    minMinutes: 60, maxMinutes: 180,
    services: ["entrenamiento"],
    nightOk: false,
    restores: {},
    drains: { energia: 2.0, hambre: 1.6 },
    motivations: { poder: 0.7, orgullo: 0.6, aventura: 0.5 },
    traitBoost: { valentia: 0.7, ambicion: 0.5 },
    ethics: {},
    skillGain: { key: "combate", xpPerHour: 2.2 },
    emotions: { motivacion: 5 },
    eventCharge: 2,
  },
  {
    id: "socializar", label: "Socializar",
    description: "Charlar con conocidos del lugar.",
    minMinutes: 45, maxMinutes: 180,
    services: ["social"],
    restores: { social: 22, ocio: 8, confort: 4, libido: 10 },
    motivations: { atencion_social: 1.0, carino: 0.6, aprobacion: 0.5 },
    traitBoost: { sociabilidad: 0.9, empatia: 0.4 },
    traitInhibit: { desconfianza: 0.6 },
    ethics: {},
    emotions: { alegria: 6 },
    tags: ["conversacion"],
    eventCharge: 4,
  },
  {
    id: "beber", label: "Beber en la taberna",
    description: "Vino, ruido y compañía.",
    minMinutes: 60, maxMinutes: 240,
    locations: ["taberna_gamusino"],
    services: ["bebida"],
    restores: { social: 18, ocio: 20, confort: 10 },
    drains: { energia: 1.2, higiene: 1.1 },
    motivations: { deseo: 0.6, atencion_social: 0.5 },
    traitBoost: { impulsividad: 0.6, sociabilidad: 0.5 },
    traitInhibit: { templanza: 0.9 },
    ethics: {},
    cost: 1.5,
    emotions: { alegria: 8 },
    tags: ["alcohol"],
    eventCharge: 3,
  },
  {
    id: "apostar", label: "Apostar a los dados",
    description: "El gamusino siempre ronda por la taberna.",
    minMinutes: 45, maxMinutes: 150,
    locations: ["taberna_gamusino"],
    services: ["social"],
    restores: { ocio: 24, social: 10 },
    motivations: { deseo: 0.7, financiero: 0.5, orgullo: 0.4 },
    traitBoost: { impulsividad: 0.8 },
    traitInhibit: { templanza: 0.8, paciencia: 0.4 },
    ethics: {},
    cost: 2,
    emotions: { motivacion: 8, estres: 4 },
    tags: ["apuestas", "juegos_de_mesa"],
    eventCharge: 2,
  },
  {
    id: "rezar", label: "Rezar",
    description: "Palabras al cielo, sea quien sea el que las escuche.",
    minMinutes: 20, maxMinutes: 60,
    locations: ["santuario_mayor", "castillo_zeal", "cuartos_servicio"],
    services: ["culto"],
    restores: { confort: 10, social: 4 },
    motivations: { seguridad: 0.6, aprobacion: 0.4 },
    traitBoost: {},
    ethics: {},
    emotions: { alegria: 3, ansiedad: -3 },
    eventCharge: 1,
  },
  {
    id: "pasear", label: "Pasear",
    description: "Aire, río y pensamientos.",
    minMinutes: 30, maxMinutes: 120,
    locations: ["plaza_rio", "mercado_este", "exterior"],
    services: [],
    restores: { ocio: 14, confort: 8, energia: 3 },
    motivations: { libertad: 0.7, aventura: 0.4 },
    traitBoost: { curiosidad: 0.5, optimismo: 0.4 },
    ethics: {},
    emotions: { aburrimiento: -6 },
    tags: ["naturaleza"],
    eventCharge: 2,
  },
  {
    id: "higiene", label: "Lavarse",
    description: "Agua, jabón y un rato de paz.",
    minMinutes: 20, maxMinutes: 40,
    services: ["descanso"],
    restores: { higiene: 60, confort: 6 },
    motivations: { atencion_social: 0.2, aprobacion: 0.3 },
    traitBoost: {},
    ethics: {},
    eventCharge: 1,
  },
  {
    id: "holgazanear", label: "Holgazanear",
    description: "No hacer nada en absoluto.",
    minMinutes: 30, maxMinutes: 120,
    services: [],
    restores: { energia: 5, confort: 4 },
    motivations: { libertad: 0.5 },
    traitBoost: { impulsividad: 0.2 },
    traitInhibit: { diligencia: 0.9, ambicion: 0.5 },
    ethics: {},
    emotions: { aburrimiento: 8 },
    eventCharge: 0,
  },
  {
    id: "explorar", label: "Explorar los alrededores",
    description: "Salir a mirar qué hay fuera del camino conocido. El mundo es grande y nadie te espera.",
    minMinutes: 90, maxMinutes: 180,
    restores: { ocio: 18, sed: -10, hambre: -8, energia: -6, social: 5 },
    motivations: { aventura: 0.9, conocimiento: 0.6, libertad: 0.7, deseo: 0.3 },
    traitBoost: { curiosidad: 0.9, valentia: 0.5, optimismo: 0.3 },
    traitInhibit: { pereza: 0.5, cobardia: 0.5 },
    ethics: {},
    emotions: { motivacion: 6 },
    eventCharge: 4,
    goalKind: "aventura",
    tags: ["aventura", "naturaleza"],
  },
];

/** Acciones de desplazamiento: cambian la localización al terminar. */
export const TRAVEL_ACTIONS: ActionDef[] = [
  {
    id: "viajar_castillo_zeal", label: "Ir al castillo",
    description: "Caminar hasta el castillo de la casa Zeal.",
    minMinutes: 20, maxMinutes: 45,
    restores: { hambre: 26, sed: 30, energia: 8, higiene: 16, ocio: 6, confort: 2 },
    motivations: { aprobacion: 0.4, financiero: 0.4, conocimiento: 0.3 },
    traitBoost: { diligencia: 0.4, ambicion: 0.3 },
    ethics: {},
    emotions: {},
    eventCharge: 0,
  },
  {
    id: "viajar_mercado_este", label: "Ir al mercado del Este",
    description: "Caminar hasta el mercado.",
    minMinutes: 25, maxMinutes: 50,
    restores: { social: 10, ocio: 8, confort: 2, hambre: 14, sed: 16 },
    motivations: { financiero: 0.5, atencion_social: 0.4, libertad: 0.3 },
    traitBoost: { curiosidad: 0.5, sociabilidad: 0.3 },
    ethics: {},
    emotions: {},
    eventCharge: 0,
  },
  {
    id: "viajar_taberna_gamusino", label: "Ir a la taberna El Gamusino",
    description: "Caminar hasta la taberna.",
    minMinutes: 25, maxMinutes: 50,
    restores: { social: 12, ocio: 12, confort: 4, hambre: 12, sed: 14 },
    motivations: { deseo: 0.5, atencion_social: 0.5, libertad: 0.3 },
    traitBoost: { sociabilidad: 0.5, impulsividad: 0.4 },
    traitInhibit: { templanza: 0.4 },
    ethics: {},
    emotions: {},
    eventCharge: 0,
  },
  {
    id: "viajar_academia_menor", label: "Ir a la academia menor",
    description: "Caminar hasta la academia.",
    minMinutes: 25, maxMinutes: 50,
    restores: { ocio: 4, confort: 2, sed: 10, hambre: 8 },
    motivations: { conocimiento: 0.8, financiero: 0.3, poder: 0.3 },
    traitBoost: { curiosidad: 0.8, diligencia: 0.5, paciencia: 0.3 },
    traitInhibit: { impulsividad: 0.4 },
    ethics: {},
    emotions: {},
    eventCharge: 0,
  },
  {
    id: "viajar_santuario_mayor", label: "Ir al santuario mayor",
    description: "Caminar hasta el santuario.",
    minMinutes: 30, maxMinutes: 60,
    restores: { confort: 6, social: 4, sed: 10 },
    motivations: { seguridad: 0.5, aprobacion: 0.3 },
    traitBoost: {},
    ethics: {},
    emotions: {},
    eventCharge: 0,
  },
  {
    id: "viajar_herreria_oeste", label: "Ir a la herrería del Oeste",
    description: "Caminar hasta la herrería.",
    minMinutes: 30, maxMinutes: 60,
    restores: { confort: 2, sed: 10, hambre: 8 },
    motivations: { financiero: 0.5, poder: 0.3 },
    traitBoost: { diligencia: 0.4, ambicion: 0.3 },
    ethics: {},
    emotions: {},
    eventCharge: 0,
  },
  {
    id: "viajar_plaza_rio", label: "Ir a la plaza del río",
    description: "Caminar hasta la plaza junto al río.",
    minMinutes: 20, maxMinutes: 45,
    restores: { social: 10, ocio: 10, confort: 5, sed: 12, higiene: 8 },
    motivations: { libertad: 0.6, aventura: 0.4, atencion_social: 0.3 },
    traitBoost: { curiosidad: 0.5, optimismo: 0.4, sociabilidad: 0.3 },
    ethics: {},
    emotions: {},
    tags: ["naturaleza"],
    eventCharge: 0,
  },
];

// —— Viajes al mundo abierto, generados del mapa (declarativo, ampliable) ——
import { LOCATIONS } from "../world/world.ts";

const WILD_TRAVEL_FLAVOR: Record<string, { motivations: ActionDef["motivations"]; tags?: ActionDef["tags"] }> = {
  cuartos_servicio: { motivations: { seguridad: 0.6, libertad: 0.4 } },
  camino_real: { motivations: { aventura: 0.6, libertad: 0.5 }, tags: ["naturaleza"] },
  puente_viejo: { motivations: { aventura: 0.5, conocimiento: 0.3 }, tags: ["naturaleza"] },
  aldea_ribera: { motivations: { atencion_social: 0.6, financiero: 0.4, aventura: 0.3 }, tags: ["conversacion"] },
  bosque_sombrio: { motivations: { aventura: 0.9, conocimiento: 0.4 }, tags: ["aventura", "naturaleza"] },
  colinas_pastoriles: { motivations: { libertad: 0.8, aventura: 0.4 }, tags: ["naturaleza"] },
  ermita_del_ermitano: { motivations: { seguridad: 0.5, conocimiento: 0.5 }, tags: ["espiritus"] },
  minas_zeal: { motivations: { financiero: 0.7, orgullo: 0.4 }, tags: [] },
  ruinas_olvidadas: { motivations: { aventura: 0.9, conocimiento: 0.8, poder: 0.3 }, tags: ["aventura"] },
  pantano_bajo: { motivations: { aventura: 0.8, deseo: 0.3 }, tags: ["aventura"] },
  puerto_fluvial: { motivations: { aventura: 0.6, atencion_social: 0.5, libertad: 0.6 }, tags: ["conversacion", "naturaleza"] },
};

const WILD_TRAVEL_ACTIONS: ActionDef[] = Object.entries(WILD_TRAVEL_FLAVOR).map(([locId, flavor]) => {
  const loc = LOCATIONS.find((l) => l.id === locId)!;
  return {
    id: `viajar_${locId}`,
    label: `Ir a ${loc.name}`,
    description: `Caminar hasta ${loc.name} (${loc.km} km, peligro ${loc.danger}/5).`,
    minMinutes: 20, maxMinutes: 45, // la duración real la pone el mapa (travelMinutes)
    restores: { ocio: 8, confort: 2, social: loc.danger <= 2 ? 6 : 0 },
    motivations: flavor.motivations,
    traitBoost: { curiosidad: 0.6, valentia: loc.danger >= 3 ? 0.5 : 0.2, ambicion: loc.km >= 10 ? 0.3 : 0 },
    traitInhibit: { cobardia: loc.danger >= 3 ? 0.6 : 0.2, pereza: loc.km >= 8 ? 0.4 : 0.1 },
    ethics: {},
    emotions: {},
    eventCharge: 0,
    tags: flavor.tags,
  } as ActionDef;
});

export const ALL_ACTIONS: ActionDef[] = [...ACTIONS, ...TRAVEL_ACTIONS, ...WILD_TRAVEL_ACTIONS];

// La exploración solo tiene lugar en zonas abiertas del mundo.
const EXPLORAR = ALL_ACTIONS.find((a) => a.id === "explorar")!;
EXPLORAR.locations = LOCATIONS.filter((l) => l.outdoor).map((l) => l.id);

export function isTravel(actionId: string): boolean {
  return actionId.startsWith("viajar_");
}

export function travelTarget(actionId: string): string {
  return actionId.replace("viajar_", "");
}

export function findAction(id: string): ActionDef {
  const a = ALL_ACTIONS.find((x) => x.id === id);
  if (!a) throw new Error(`Acción desconocida: ${id}`);
  return a;
}
