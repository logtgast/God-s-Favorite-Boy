// Relaciones multidimensionales (spec §7): 10 ejes independientes que pueden
// coexistir en contradicción (amar y odiar a la vez), con reglas de evolución.

import { clamp, clampHate } from "../core/rng.ts";
import type { Rng } from "../core/rng.ts";

export interface RelationVector {
  amistad: number;      // -100..100
  afecto: number;       // -100..100
  atraccion: number;    // -100..100
  confianza: number;    // -100..100
  respeto: number;      // -100..100
  admiracion: number;   // -100..100
  rivalidad: number;    // -100..100
  resentimiento: number;// -100..100
  miedo: number;        // -100..100
  odio: number;         // 0..100
}

export interface Relation extends RelationVector {
  ultimaInteraccion: number;
  memoriasClave: string[];
  sentimientosContrapuestos: boolean;
}

export function createRelation(v: Partial<RelationVector> = {}): Relation {
  return {
    amistad: v.amistad ?? 0,
    afecto: v.afecto ?? 0,
    atraccion: v.atraccion ?? 0,
    confianza: v.confianza ?? 0,
    respeto: v.respeto ?? 0,
    admiracion: v.admiracion ?? 0,
    rivalidad: v.rivalidad ?? 0,
    resentimiento: v.resentimiento ?? 0,
    miedo: v.miedo ?? 0,
    odio: clampHate(v.odio ?? 0),
    ultimaInteraccion: 0,
    memoriasClave: [],
    sentimientosContrapuestos: false,
  };
}

export type Relations = Record<string, Relation>;

export function relationWith(relations: Relations, npcId: string, clockT = 0): Relation {
  if (!relations[npcId]) {
    relations[npcId] = createRelation();
    relations[npcId].ultimaInteraccion = clockT;
  }
  return relations[npcId];
}

export type RelationEventKind =
  | "fidelidad" | "traicion" | "generosidad" | "insulto"
  | "ayuda" | "broma" | "pelea" | "regalo" | "valentia" | "cobardia";

/** Reglas de evolución (spec §7.2): cada evento mueve ejes concretos. */
export function updateRelationship(rel: Relation, evento: RelationEventKind, intensidad: number, clockT: number): void {
  const i = clamp(intensidad, 1, 10);
  rel.ultimaInteraccion = clockT;
  switch (evento) {
    case "fidelidad":
      rel.confianza = clamp(rel.confianza + i * 2, -100, 100);
      rel.amistad = clamp(rel.amistad + i, -100, 100);
      break;
    case "traicion":
      rel.confianza = clamp(rel.confianza - i * 3, -100, 100);
      rel.resentimiento = clamp(rel.resentimiento + i * 2, -100, 100);
      rel.odio = clampHate(rel.odio + i);
      rel.memoriasClave.push(`Traición (${clockT})`);
      break;
    case "generosidad":
      rel.afecto = clamp(rel.afecto + i, -100, 100);
      rel.amistad = clamp(rel.amistad + i * 0.5, -100, 100);
      break;
    case "insulto":
      rel.respeto = clamp(rel.respeto - i, -100, 100);
      rel.resentimiento = clamp(rel.resentimiento + i, -100, 100);
      rel.odio = clampHate(rel.odio + i * 0.5);
      break;
    case "ayuda":
      rel.confianza = clamp(rel.confianza + i * 1.5, -100, 100);
      rel.respeto = clamp(rel.respeto + i * 0.5, -100, 100);
      break;
    case "broma":
      rel.afecto = clamp(rel.afecto + i * 0.5, -100, 100);
      rel.rivalidad = clamp(rel.rivalidad + i * 0.3, -100, 100);
      break;
    case "pelea":
      rel.miedo = clamp(rel.miedo + i * 0.5, -100, 100);
      rel.odio = clampHate(rel.odio + i * 0.7);
      rel.rivalidad = clamp(rel.rivalidad + i, -100, 100);
      break;
    case "regalo":
      rel.afecto = clamp(rel.afecto + i * 1.2, -100, 100);
      rel.admiracion = clamp(rel.admiracion + i * 0.5, -100, 100);
      break;
    case "valentia":
      rel.respeto = clamp(rel.respeto + i, -100, 100);
      rel.admiracion = clamp(rel.admiracion + i * 0.7, -100, 100);
      break;
    case "cobardia":
      rel.respeto = clamp(rel.respeto - i * 0.8, -100, 100);
      break;
  }
  // Regla de coexistencia (spec): amistad y odio pueden convivir.
  rel.sentimientosContrapuestos = rel.amistad > 50 && rel.odio > 50;
}

/** Interacción social espontánea entre dos personajes (jugabilidad emergente). */
export function randomInteraction(rng: Rng, rel: Relation, clockT: number): RelationEventKind {
  void rel;
  const pool: RelationEventKind[] = ["broma", "generosidad", "insulto", "ayuda", "broma", "regalo", "pelea", "fidelidad"];
  const kind = rng.pick(pool);
  updateRelationship(rel, kind, rng.range(2, 6), clockT);
  return kind;
}
