// Habilidades/proficiencias. Regla confirmada #21: el estudio desbloquea la
// subida de nivel; sin estudio el ritmo de XP cae hasta -200% (x1/3 aquí);
// el entrenamiento y el uso aportan XP; el humano decide qué hacer con ellas.
// Estilo Victoria 3: requisitos previos para niveles superiores y profesiones.

export type SkillKey =
  | "combate" | "comercio" | "herreria" | "medicina" | "cocina"
  | "agricultura" | "diplomacia" | "subterfugio" | "magia_convencional"
  | "doma_espiritus" | "erudicion" | "monta" | "navegacion" | "musica";

export const SKILL_KEYS: SkillKey[] = [
  "combate", "comercio", "herreria", "medicina", "cocina", "agricultura",
  "diplomacia", "subterfugio", "magia_convencional", "doma_espiritus",
  "erudicion", "monta", "navegacion", "musica",
];

/** Atributo que gobierna la aptitud natural de cada skill. */
export const SKILL_APTITUDE: Record<SkillKey, string> = {
  combate: "fuerza",
  comercio: "wit",
  herreria: "fuerza",
  medicina: "inteligencia",
  cocina: "destreza",
  agricultura: "vigor",
  diplomacia: "carisma",
  subterfugio: "agilidad",
  magia_convencional: "voluntad",
  doma_espiritus: "percepcion",
  erudicion: "inteligencia",
  monta: "agilidad",
  navegacion: "percepcion",
  musica: "destreza",
};

export interface Skill {
  xp: number;
  level: number; // 0..10
  /** Ha estudiado formalmente esta disciplina (academia/profesor). */
  studied: boolean;
  /** Horas de estudio acumuladas en el nivel actual. */
  studyHoursAtLevel: number;
}

export type Skills = Record<SkillKey, Skill>;

export const XP_PER_LEVEL = 100;
export const STUDY_HOURS_REQUIRED = 40;

export function createSkills(): Skills {
  const s = {} as Skills;
  for (const k of SKILL_KEYS) {
    s[k] = { xp: 0, level: 0, studied: false, studyHoursAtLevel: 0 };
  }
  return s;
}

/** x1 sin estudio sería lo normal; la regla de diseño: sin estudio x1/3 (-200% de velocidad relativa). */
export const STUDY_XP_MULTIPLIER = { studied: 1.0, unstudied: 1 / 3 } as const;

export interface SkillGainContext {
  aptitude: number; // 1..100
  age: number;
  capacidadAprendizaje: number; // derivado
}

export function gainSkillXp(
  skills: Skills,
  key: SkillKey,
  baseXp: number,
  ctx: SkillGainContext,
): { leveledUp: boolean; newLevel: number } {
  const skill = skills[key];
  const aptFactor = 0.5 + (ctx.aptitude / 100) * 1.0;
  const learnFactor = 0.6 + (ctx.capacidadAprendizaje / 100) * 0.8;
  const ageFactor = ctx.age <= 30 ? 1.0 : ctx.age <= 45 ? 0.85 : 0.65;
  const studyFactor = skill.studied
    ? STUDY_XP_MULTIPLIER.studied
    : STUDY_XP_MULTIPLIER.unstudied;

  const xp = baseXp * aptFactor * learnFactor * ageFactor * studyFactor;
  skill.xp += xp;

  let leveledUp = false;
  while (skill.xp >= XP_PER_LEVEL && skill.level < 10) {
    // Gate de estudio: para superar el nivel 3 se exige estudio formal.
    if (skill.level >= 3 && !skill.studied) break;
    skill.xp -= XP_PER_LEVEL;
    skill.level += 1;
    skill.studyHoursAtLevel = 0;
    leveledUp = true;
  }
  if (skill.level >= 10) skill.xp = Math.min(skill.xp, XP_PER_LEVEL);
  return { leveledUp, newLevel: skill.level };
}

export function addStudyHours(skills: Skills, key: SkillKey, hours: number): void {
  const skill = skills[key];
  skill.studyHoursAtLevel += hours;
  // Estudiar también da algo de XP directo.
  skill.xp += hours * 1.5;
  if (skill.studyHoursAtLevel >= STUDY_HOURS_REQUIRED) {
    skill.studied = true;
  }
}

export interface ProfessionDef {
  id: string;
  title: string;
  /** Nivel mínimo de skill. */
  requiredSkill?: { key: SkillKey; level: number };
  requiredAttributes?: Partial<Record<string, number>>;
  /** Salario base por hora de juego. */
  wagePerHour: number;
  skillGain: { key: SkillKey; xpPerHour: number };
  /** Etiqueta de estatus para reputación futura. */
  prestige: number; // -100..100
}

// Catálogo inicial de profesiones (ampliable declarativamente).
export const PROFESSIONS: ProfessionDef[] = [
  {
    id: "mozo_castillo", title: "Mozo del castillo", wagePerHour: 0.35,
    skillGain: { key: "erudicion", xpPerHour: 0.4 }, prestige: -10,
  },
  {
    id: "apaniguado", title: "Apaniguado de mercado", wagePerHour: 0.5,
    skillGain: { key: "comercio", xpPerHour: 0.8 }, prestige: -5,
  },
  {
    id: "escribano_aprendiz", title: "Escribano aprendiz",
    requiredSkill: { key: "erudicion", level: 2 },
    wagePerHour: 0.9,
    skillGain: { key: "erudicion", xpPerHour: 1.2 }, prestige: 20,
  },
  {
    id: "guardia", title: "Guardia a sueldo",
    requiredSkill: { key: "combate", level: 2 },
    requiredAttributes: { fuerza: 40 },
    wagePerHour: 1.1,
    skillGain: { key: "combate", xpPerHour: 1.4 }, prestige: 10,
  },
  {
    id: "aprendiz_herrero", title: "Aprendiz de herrero",
    requiredSkill: { key: "herreria", level: 1 },
    wagePerHour: 0.8,
    skillGain: { key: "herreria", xpPerHour: 1.3 }, prestige: 5,
  },
  {
    id: "doma_aprendiz", title: "Aprendiz de domaespíritus (casa Zeal)",
    requiredSkill: { key: "doma_espiritus", level: 1 },
    requiredAttributes: { percepcion: 45 },
    wagePerHour: 1.6,
    skillGain: { key: "doma_espiritus", xpPerHour: 1.8 }, prestige: 35,
  },
];

export function findProfession(id: string | null): ProfessionDef | undefined {
  if (!id) return undefined;
  return PROFESSIONS.find((p) => p.id === id);
}

export function professionEligible(
  p: ProfessionDef,
  skills: Skills,
  attrs: Record<string, number>,
): boolean {
  if (p.requiredSkill && skills[p.requiredSkill.key].level < p.requiredSkill.level) return false;
  if (p.requiredAttributes) {
    for (const [k, v] of Object.entries(p.requiredAttributes)) {
      if ((attrs[k] ?? 0) < v) return false;
    }
  }
  return true;
}
