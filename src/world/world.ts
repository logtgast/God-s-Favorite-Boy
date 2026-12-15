// Mundo mínimo para la base: localizaciones con servicios y NPCs con
// relaciones multivector. Ampliable declarativamente (región Este/Occidente
// llegarán con el mapa completo; aquí solo el entorno inmediato del inicio).

export interface LocationDef {
  id: string;
  name: string;
  kind: "castillo" | "casa" | "mercado" | "taberna" | "academia" | "templo" | "taller" | "exterior";
  /** Servicios disponibles (habilitan acciones). */
  services: Array<"comida" | "bebida" | "compra" | "trabajo" | "estudio" | "social" | "entrenamiento" | "descanso" | "culto">;
  /** Modificador de confort -10..10. */
  comfort: number;
}

export const LOCATIONS: LocationDef[] = [
  { id: "castillo_zeal", name: "Castillo de la casa Zeal", kind: "castillo", services: ["comida", "trabajo", "estudio", "social", "descanso", "entrenamiento"], comfort: 4 },
  { id: "cuartos_servicio", name: "Cuartos de servicio", kind: "casa", services: ["descanso", "comida"], comfort: -2 },
  { id: "mercado_este", name: "Mercado del Este", kind: "mercado", services: ["compra", "comida", "social", "trabajo"], comfort: 0 },
  { id: "taberna_gamusino", name: "Taberna El Gamusino", kind: "taberna", services: ["bebida", "comida", "social"], comfort: 1 },
  { id: "academia_menor", name: "Academia menor", kind: "academia", services: ["estudio", "social"], comfort: 1 },
  { id: "santuario_mayor", name: "Santuario mayor", kind: "templo", services: ["culto", "social"], comfort: 2 },
  { id: "herreria_oeste", name: "Herrería del Oeste", kind: "taller", services: ["trabajo", "entrenamiento"], comfort: -1 },
  { id: "plaza_rio", name: "Plaza del río", kind: "exterior", services: ["social"], comfort: 2 },
];

export function findLocation(id: string): LocationDef {
  const loc = LOCATIONS.find((l) => l.id === id);
  if (!loc) throw new Error(`Localización desconocida: ${id}`);
  return loc;
}

// ---------------- NPCs y relaciones multivector ----------------

export interface NpcDef {
  id: string;
  name: string;
  /** Rol narrativo para eventos. */
  role: string;
  homeLocationId: string;
}

export const NPCS: NpcDef[] = [
  { id: "npc_mordwyn", name: "Mordwyn Zeal", role: "Tío mayordomo de la casa", homeLocationId: "castillo_zeal" },
  { id: "npc_ysolt", name: "Ysolt", role: "Intendenta de los cuartos de servicio", homeLocationId: "castillo_zeal" },
  { id: "npc_bren", name: "Bren el Gamusino", role: "Tabernero", homeLocationId: "taberna_gamusino" },
  { id: "npc_kessa", name: "Kessa", role: "Compañera de servicio", homeLocationId: "castillo_zeal" },
  { id: "npc_haldor", name: "Haldor", role: "Maestro herrero", homeLocationId: "herreria_oeste" },
  { id: "npc_aurelio", name: "Aurelio", role: "Lector de la academia", homeLocationId: "academia_menor" },
];

/**
 * Relación con 7 ejes independientes -100..100 (decisión #36/#37):
 * un personaje puede confiar en quien detesta, admirar a quien teme, etc.
 */
export interface RelationVector {
  confianza: number;
  afecto: number;
  respeto: number;
  deseo: number;
  admiracion: number;
  miedo: number;
  resentimiento: number;
}

export type Relations = Record<string, RelationVector>;

export function createRelation(v: Partial<RelationVector> = {}): RelationVector {
  return {
    confianza: v.confianza ?? 0,
    afecto: v.afecto ?? 0,
    respeto: v.respeto ?? 0,
    deseo: v.deseo ?? 0,
    admiracion: v.admiracion ?? 0,
    miedo: v.miedo ?? 0,
    resentimiento: v.resentimiento ?? 0,
  };
}

export function relationWith(relations: Relations, npcId: string): RelationVector {
  if (!relations[npcId]) relations[npcId] = createRelation();
  return relations[npcId];
}

const clamp = (v: number) => Math.max(-100, Math.min(100, v));

export function bumpRelation(
  relations: Relations,
  npcId: string,
  deltas: Partial<RelationVector>,
): void {
  const r = relationWith(relations, npcId);
  for (const [k, d] of Object.entries(deltas)) {
    const key = k as keyof RelationVector;
    r[key] = clamp(r[key] + (d ?? 0));
  }
}

/** Reputación general del humano por ámbito (memoria institucional #43). */
export interface Reputation {
  castillo_zeal: number;
  mercado_este: number;
  academia_menor: number;
  taberna_gamusino: number;
}
export function createReputation(): Reputation {
  return { castillo_zeal: 0, mercado_este: 0, academia_menor: 0, taberna_gamusino: 0 };
}
