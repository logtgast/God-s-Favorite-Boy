// Habilidades con progresión por uso (Godville/CK3) y oficios que las piden.

import { clamp } from "../core/rng.ts";
import type { Rng } from "../core/rng.ts";

export type SkillKey =
  | "combate" | "comercio" | "herreria" | "cocina" | "erudicion"
  | "subterfugio" | "medicina" | "musica" | "agricultura" | "navegacion";

export const SKILL_KEYS: SkillKey[] = [
  "combate", "comercio", "herreria", "cocina", "erudicion",
  "subterfugio", "medicina", "musica", "agricultura", "navegacion",
];

export interface Skill {
  level: number;
  xp: number;
  /** XP necesaria para el siguiente nivel: crece con el nivel. */
  xpToNext: number;
}

export type SkillsT = Record<SkillKey, Skill>;

export function createSkills(): SkillsT {
  const skills = {} as SkillsT;
  for (const key of SKILL_KEYS) {
    skills[key] = { level: 0, xp: 0, xpToNext: 100 };
  }
  return skills;
}

export interface SkillGainResult {
  leveledUp: boolean;
  newLevel: number;
}

/** Progresión por uso: la XP sube con aptitud, edad y capacidad de aprendizaje. */
export function gainSkillXp(
  skills: SkillsT,
  key: SkillKey,
  xp: number,
  opts: { aptitude: number; age: number; capacidadAprendizaje: number },
): SkillGainResult {
  const skill = skills[key];
  const ageMult = opts.age < 25 ? 1.15 : opts.age < 50 ? 1 : opts.age < 70 ? 0.8 : 0.6;
  const aptMult = 0.5 + opts.aptitude / 100;
  skill.xp += xp * aptMult * ageMult * (0.5 + opts.capacidadAprendizaje / 200);
  let leveledUp = false;
  while (skill.xp >= skill.xpToNext && skill.level < 100) {
    skill.xp -= skill.xpToNext;
    skill.level += 1;
    skill.xpToNext = Math.round(100 * Math.pow(1.18, skill.level));
    leveledUp = true;
  }
  return { leveledUp, newLevel: skill.level };
}

export interface Profession {
  id: string;
  title: string;
  skillGain: { key: SkillKey; xpPerHour: number };
  wagePerHour: number;
  requiredSkill?: { key: SkillKey; level: number };
  entryActionId: string;
}

export const PROFESSIONS: Profession[] = [
  { id: "mozo", title: "Mozo de carga", skillGain: { key: "comercio", xpPerHour: 2 }, wagePerHour: 1.1, entryActionId: "trabajar" },
  { id: "pinche", title: "Pinche de cocina", skillGain: { key: "cocina", xpPerHour: 2.5 }, wagePerHour: 1.2, entryActionId: "trabajar" },
  { id: "aprendiz_herrero", title: "Aprendiz de herrero", skillGain: { key: "herreria", xpPerHour: 3 }, wagePerHour: 1.4, requiredSkill: { key: "combate", level: 2 }, entryActionId: "trabajar" },
  { id: "escribano", title: "Escribano menor", skillGain: { key: "erudicion", xpPerHour: 3 }, wagePerHour: 1.7, requiredSkill: { key: "erudicion", level: 4 }, entryActionId: "trabajar" },
  { id: "guardia", title: "Guardia urbano", skillGain: { key: "combate", xpPerHour: 3 }, wagePerHour: 1.5, requiredSkill: { key: "combate", level: 4 }, entryActionId: "trabajar" },
  { id: "curandero", title: "Curandero", skillGain: { key: "medicina", xpPerHour: 3.2 }, wagePerHour: 1.8, requiredSkill: { key: "medicina", level: 5 }, entryActionId: "trabajar" },
  { id: "musico", title: "Músico de taberna", skillGain: { key: "musica", xpPerHour: 3 }, wagePerHour: 1.3, requiredSkill: { key: "musica", level: 3 }, entryActionId: "trabajar" },
];

export function professionEligible(prof: Profession, skills: SkillsT): boolean {
  if (!prof.requiredSkill) return true;
  return skills[prof.requiredSkill.key].level >= prof.requiredSkill.level;
}

export function findProfession(id: string | null): Profession | undefined {
  return PROFESSIONS.find((p) => p.id === id);
}

/** La aptitud del oficio mapea al atributo que lo sostiene. */
export const PROFESSION_APTITUDE: Record<SkillKey, string> = {
  combate: "fuerza", comercio: "wit", herreria: "fuerza", cocina: "destreza",
  erudicion: "inteligencia", subterfugio: "agilidad", medicina: "inteligencia",
  musica: "destreza", agricultura: "vigor", navegacion: "percepcion",
};

export function startingMoney(rng: Rng): number {
  return Math.round(clamp(rng.range(2, 9), 1, 12));
}
