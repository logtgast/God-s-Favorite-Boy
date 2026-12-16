// Bucle principal de simulación. Determinista: misma semilla + mismas llamadas
// => misma crónica. El catch-up reconstruye cronológicamente (decisión #14).

import { Rng } from "../core/rng.ts";
import { Clock, MINUTES_PER_DAY, formatGameDate } from "../core/time.ts";
import { EventLog } from "../core/events.ts";
import type { GameEvent } from "../core/events.ts";
import { createHuman, refreshHuman, tickNeeds } from "../human/human.ts";
import type { HumanState, HumanCreationOptions } from "../human/human.ts";
import {
  decayEmotions, addEmotion, aggregateMood, evaluateBreakdown, breakdownThreshold, emotionImpulses,
} from "../human/emotions.ts";
import { averageNeed, clampNeed } from "../human/needs.ts";
import { EMOTION_KEYS } from "../human/emotions.ts";
import {
  annualDeathRisk, applyDailyHealth, dailyIllnessChance, addCondition, progressConditions,
} from "../human/health.ts";
import { gainSkillXp, addStudyHours, findProfession, PROFESSIONS, professionEligible } from "../human/skills.ts";
import { createPersonality } from "../human/personality.ts";
import type { Goal, Tag } from "../human/personality.ts";
import { bumpRelation, applyRelationEvent, normalizeRelation, createReputation, NPCS, findLocation } from "../world/world.ts";
import { createAmbience, tickAmbience, WEATHER_COMFORT_DRAIN } from "../world/ambience.ts";
import type { AmbientState } from "../world/ambience.ts";
import { travelMinutes } from "../world/world.ts";
import { processReaction, classifyWhisper } from "../human/dialogue.ts";
import type { DialogueLine, PendingReaction } from "../human/dialogue.ts";
import type { EmotionKey } from "../human/emotions.ts";
import type { Skills } from "../human/skills.ts";
import type { Relations, Reputation } from "../world/world.ts";
import { createEconomy, pay, earn } from "../world/economy.ts";
import type { EconomyState } from "../world/economy.ts";
import { findAction, isTravel, travelTarget } from "./actions.ts";
import type { ActionDef } from "./actions.ts";
import { decideNextAction, actionDuration, considerInterrupt } from "./decision.ts";
import type { DecisionContext } from "./decision.ts";

export interface WorldState {
  seed: number;
  rng: Rng;
  clock: Clock;
  human: HumanState;
  relations: Relations;
  reputation: Reputation;
  econ: EconomyState;
  log: EventLog;
  habitCounts: Record<string, number>;
  lastDailyTick: number;
  ambience: AmbientState;
  lastAmbienceHour: number;
  dialogue: DialogueLine[];
  pendingReactions: PendingReaction[];
  ordersHeard: number;
  comfortsHeard: number;
  mocksHeard: number;
  discoveriesSeen: string[]; // día del último mantenimiento diario
  /** Ambiente del mundo: vive solo con el paso del tiempo. */
  ambience: AmbientState;
  /** Hora de juego del último tick de ambiente. */
  lastAmbienceHour: number;
  /** Conversación deidad ⇄ humano (el método para caerle bien). */
  dialogue: DialogueLine[];
  /** Susurros que el humano aún está procesando. */
  pendingReactions: PendingReaction[];
  /** Contadores de trato recibido: moldean su creencia. */
  ordersHeard: number;
  comfortsHeard: number;
  mocksHeard: number;
  /** Descubrimientos ya vividos (la primera vez pesa más). */
  discoveriesSeen: string[];
  deityWhisperHistory: Array<{ t: number; text: string; reception: number }>;
  /** Sesgo de decisión del último susurro pendiente de consumir. */
  whisperBias: Record<string, number> | null;
}

export interface WorldCreationOptions {
  seed: number;
  human?: HumanCreationOptions & {
    personality?: {
      traits?: Partial<Parameters<typeof createPersonality>[0]>;
      motivations?: Partial<Parameters<typeof createPersonality>[1]>;
      values?: Partial<Parameters<typeof createPersonality>[2]>;
      likes?: Partial<Record<Tag, number>>;
      goals?: Goal[];
    };
  };
  bornAt?: number;
}

export function createWorld(opts: WorldCreationOptions): WorldState {
  const rng = new Rng(opts.seed);
  const humanOpts: HumanCreationOptions = {
    name: opts.human?.name ?? "Aldric",
    bornAt: opts.bornAt ?? 0,
    attributes: opts.human?.attributes,
    geneticLifespan: opts.human?.geneticLifespan,
  };
  const human = createHuman(humanOpts);
  const p = opts.human?.personality;
  if (p) {
    const base = createPersonality(p.traits ?? {}, p.motivations ?? {}, p.values ?? {});
    if (p.likes) base.likes = p.likes;
    if (p.goals) base.goals = p.goals;
    human.personality = base;
  } else {
    human.personality = createPersonality({}, {}, {});
  }

  const world: WorldState = {
    seed: opts.seed,
    rng,
    clock: new Clock(0),
    human,
    relations: {},
    reputation: createReputation(),
    econ: createEconomy(),
    log: new EventLog(),
    habitCounts: {},
    lastDailyTick: -1,
    ambience: createAmbience(),
    lastAmbienceHour: -1,
    dialogue: [],
    pendingReactions: [],
    ordersHeard: 0,
    comfortsHeard: 0,
    mocksHeard: 0,
    discoveriesSeen: [],
    deityWhisperHistory: [],
    whisperBias: null,
  };

  world.log.push({
    t: 0, category: "birth", type: "inicio",
    description: `El vínculo se ha anclado a ${human.name}, de 15 años, encontrado desmayado y reconocido por la casa Zeal.`,
    emotionalCharge: 0,
  });
  // Inicio confirmado: la familia lo recoge y le da unos días para arreglar su vida.
  world.human.locationId = "cuartos_servicio";
  world.human.locationSince = world.clock.t;
  world.human.homeLocationId = "cuartos_servicio";
  return world;
}

// ---------------- Guardado / carga ----------------

export interface Snapshot {
  version: 1;
  seed: number;
  clockT: number;
  human: HumanState;
  relations: Relations;
  reputation: Reputation;
  econ: EconomyState;
  log: EventLog;
  habitCounts: Record<string, number>;
  lastDailyTick: number;
  ambience: AmbientState;
  lastAmbienceHour: number;
  dialogue: DialogueLine[];
  pendingReactions: PendingReaction[];
  ordersHeard: number;
  comfortsHeard: number;
  mocksHeard: number;
  discoveriesSeen: string[];
  deityWhisperHistory: WorldState["deityWhisperHistory"];
  whisperBias: Record<string, number> | null;
}

export function saveWorld(w: WorldState): string {
  const snap: Snapshot = {
    version: 1,
    seed: w.seed,
    clockT: w.clock.t,
    human: w.human,
    relations: w.relations,
    reputation: w.reputation,
    econ: w.econ,
    log: w.log,
    habitCounts: w.habitCounts,
    lastDailyTick: w.lastDailyTick,
    ambience: w.ambience,
    lastAmbienceHour: w.lastAmbienceHour,
    dialogue: w.dialogue,
    pendingReactions: w.pendingReactions,
    ordersHeard: w.ordersHeard,
    comfortsHeard: w.comfortsHeard,
    mocksHeard: w.mocksHeard,
    discoveriesSeen: w.discoveriesSeen,
    deityWhisperHistory: w.deityWhisperHistory,
    whisperBias: w.whisperBias,
  };
  return JSON.stringify(snap);
}

export function loadWorld(json: string): WorldState {
  const snap = JSON.parse(json) as Snapshot;
  if (snap.version !== 1) throw new Error(`Versión de guardado incompatible: ${snap.version}`);
  const log = Object.assign(new EventLog(), snap.log);
  // Normaliza estructuras añadidas después del primer snapshot.
  log.semantic ??= { professions: {}, technologies: {}, loci: {} };
  log.keyEpisodes ??= { promesa: [], traicion: [], descubrimiento: [] };
  log.dailySummaries ??= [];
  const relations: Relations = {};
  for (const [id, r] of Object.entries(snap.relations ?? {})) {
    relations[id] = normalizeRelation(r as Parameters<typeof normalizeRelation>[0]);
  }
  const human = snap.human;
  human.stress ??= 0;
  human.locationSince ??= 0;
  human.lastWildVisit ??= 0;
  return {
    seed: snap.seed,
    clock: new Clock(snap.clockT),
    human,
    relations,
    reputation: snap.reputation,
    econ: snap.econ,
    log,
    habitCounts: snap.habitCounts,
    lastDailyTick: snap.lastDailyTick,
    ambience: snap.ambience ?? createAmbience(),
    lastAmbienceHour: snap.lastAmbienceHour ?? -1,
    dialogue: snap.dialogue ?? [],
    pendingReactions: snap.pendingReactions ?? [],
    ordersHeard: snap.ordersHeard ?? 0,
    comfortsHeard: snap.comfortsHeard ?? 0,
    mocksHeard: snap.mocksHeard ?? 0,
    discoveriesSeen: snap.discoveriesSeen ?? [],
    deityWhisperHistory: snap.deityWhisperHistory,
    whisperBias: snap.whisperBias ?? null,
    // La RNG se re-siembra con el reloj: el pasado ya está registrado en el log
    // y el futuro continúa de forma determinista a partir del instante guardado.
    rng: new Rng((snap.seed ^ Math.floor(snap.clockT)) >>> 0),
  };
}

// ---------------- Susurros (stub del vínculo divino) ----------------

/**
 * Canal de susurros: límite de 30 caracteres (decisión confirmada).
 * La interpretación por IA llegará después; por ahora, recepción mecánica:
 * palabras clave inclinan la siguiente decisión y mueven confianza/devoción.
 */
export function sendWhisper(w: WorldState, text: string): { accepted: boolean; reason?: string } {
  const h = w.human;
  if (!h.alive) return { accepted: false, reason: "el humano ha muerto" };
  if (text.length > h.deity.whisperCharLimit) {
    return { accepted: false, reason: `límite de ${h.deity.whisperCharLimit} caracteres` };
  }
  h.deity.pendingWhisper = { text, receivedAt: w.clock.t };

  // Recepción mecánica provisional: el humano interpreta según su estado.
  const lower = text.toLowerCase();
  const bias: Record<string, number> = {};
  const keywordMap: Array<[string[], string]> = [
    [["trabaja", "trabajo", "oficio"], "trabajar"],
    [["estudia", "lee", "aprende"], "estudiar"],
    [["duerme", "descansa"], "dormir"],
    [["come"], "comer"],
    [["ora", "reza"], "rezar"],
    [["entrena", "lucha"], "entrenar_combate"],
    [["habla", "socializa"], "socializar"],
  ];
  for (const [keys, actionId] of keywordMap) {
    if (keys.some((k) => lower.includes(k))) bias[actionId] = 1;
  }
  const hasBias = Object.keys(bias).length > 0;
  w.whisperBias = hasBias ? bias : null;

  let reception = 0;
  if (hasBias) reception += 4;
  if (lower.includes("por favor")) reception += 2;
  if (lower.includes("!" ) || lower === lower.toUpperCase() && /[A-Z]/.test(text)) reception -= 3;
  reception += Math.round(h.deity.trust / 40);
  h.deity.trust += reception * 0.4;
  h.deity.devotion = Math.max(0, Math.min(100, h.deity.devotion + reception * 0.3));

  w.log.push({
    t: w.clock.t, category: "deity", type: "susurro",
    description: `Una voz susurra en su mente: «${text}»`,
    emotionalCharge: reception > 0 ? 4 : -4,
    data: { reception, bias },
  });
  w.deityWhisperHistory.push({ t: w.clock.t, text, reception });

  // El humano reacciona con retraso realista: la conversación es el camino
  // para caerle bien (ver src/human/dialogue.ts).
  w.pendingReactions.push({
    t: w.clock.t + Math.round(w.rng.range(4, 25)),
    text, tone: classifyWhisper(text), reception,
  });
  return { accepted: true };
}

// ---------------- Resolución de acciones ----------------

function log(w: WorldState, e: Omit<GameEvent, "t">): void {
  w.log.push({ t: w.clock.t, ...e });
}

function resolveProfessionSkill(w: WorldState, action: ActionDef, hours: number): void {
  const h = w.human;
  if (action.id !== "trabajar" || !h.professionId) return;
  const prof = findProfession(h.professionId);
  if (!prof) return;
  const result = gainSkillXp(h.skills, prof.skillGain.key, prof.skillGain.xpPerHour * hours, {
    aptitude: (h.baseAttributes as unknown as Record<string, number>)[ {
      combate: "fuerza", comercio: "wit", herreria: "fuerza", medicina: "inteligencia",
      cocina: "destreza", agricultura: "vigor", diplomacia: "carisma", subterfugio: "agilidad",
      magia_convencional: "voluntad", doma_espiritus: "percepcion", erudicion: "inteligencia",
      monta: "agilidad", navegacion: "percepcion", musica: "destreza",
    }[prof.skillGain.key] ?? "wit" ] ?? 50,
    age: h.ageYears,
    capacidadAprendizaje: h.derived.capacidadAprendizaje,
  });
  if (result.leveledUp) {
    log(w, {
      category: "skill", type: "skill_up",
      description: `${h.name} ha alcanzado nivel ${result.newLevel} en ${prof.skillGain.key}.`,
      emotionalCharge: 8,
    });
  }
  // La experiencia laboral abre ascensos: eligió su oficio él solo cuando puede.
  maybeCareerMove(w);
}

function maybeCareerMove(w: WorldState): void {
  const h = w.human;
  const attrs = h.baseAttributes as unknown as Record<string, number>;
  for (const prof of PROFESSIONS) {
    if (prof.id === h.professionId) continue;
    if (!professionEligible(prof, h.skills, attrs)) continue;
    const current = findProfession(h.professionId);
    const currentWage = current?.wagePerHour ?? 0;
    const ambition = h.personality.traits.ambicion / 100;
    const wants = prof.wagePerHour > currentWage * (1 + 0.15) || (prof.prestige > (current?.prestige ?? -99) + 15 && w.rng.chance(0.3 + ambition * 0.5));
    if (wants && w.rng.chance(0.10 + ambition * 0.10)) {
      h.professionId = prof.id;
      log(w, {
        category: "economic", type: "cambio_profesion",
        description: `${h.name} ha conseguido el puesto de ${prof.title}.`,
        emotionalCharge: 10,
      });
      break;
    }
  }
}

function applySocial(w: WorldState, action: ActionDef, minutes: number): void {
  if (!action.social) return;
  const h = w.human;
  const hours = minutes / 60;
  const frac = Math.min(1, hours * 2);
  for (const npcId of action.social.npcIds) {
    bumpRelation(w.relations, npcId, {
      confianza: action.social.effects.confianza * frac,
      afecto: action.social.effects.afecto * frac,
      resentimiento: action.social.effects.resentimiento * frac,
    });
  }
  void h;
}

function socialTargetsAt(locationId: string): string[] {
  return NPCS.filter((n) => n.homeLocationId === locationId).map((n) => n.id);
}

function startAction(w: WorldState, action: ActionDef): void {
  const h = w.human;
  let minutes = actionDuration(w.rng, action);
  // El viaje dura lo que dice el mapa (km) y lo castiga el clima.
  if (isTravel(action.id)) {
    const target = travelTarget(action.id);
    minutes = Math.max(15, Math.round(travelMinutes(h.locationId, target, w.ambience.weather) * w.rng.range(0.85, 1.2)));
  }

  const isFree = action.cost && (action.freeAt ?? []).includes(h.locationId);
  const canAfford = action.cost && h.money >= action.cost;
  if (action.cost && !isFree && !canAfford && action.noCredit) {
    return; // lujo sin contante: no ocurre
  }
  if (action.cost && !isFree) {
    if (!pay(w.econ, h, w.clock.t, action.label, action.cost)) {
      log(w, { category: "economic", type: "sin_dinero", description: `${h.name} no pudo pagar ${action.label}.` });
      return;
    }
  }

  // Trabajo sin profesión: tomar el primer puesto elegible disponible.
  if (action.id === "trabajar" && !h.professionId) {
    const attrs = h.baseAttributes as unknown as Record<string, number>;
    const eligible = PROFESSIONS.filter((p) => !p.requiredSkill || professionEligible(p, h.skills, attrs));
    const entry = eligible.sort((a, b) => a.wagePerHour - b.wagePerHour)[0];
    if (entry) {
      h.professionId = entry.id;
      w.log.learnSemantic("professions", entry.id, entry.title);
      log(w, {
        category: "economic", type: "primer_empleo",
        description: `${h.name} ha empezado como ${entry.title}.`,
        emotionalCharge: 6,
      });
      log(w, {
        category: "goal", type: "promesa",
        description: `${h.name} jura en voz alta que no se quedará atascado en este puesto para siempre.`,
        emotionalCharge: 8,
        keyKind: "promesa",
      });
    } else {
      return; // no puede trabajar aún
    }
  }

  h.currentAction = { id: action.id, startedAt: w.clock.t, endsAt: w.clock.t + minutes };
  w.habitCounts[action.id] = (w.habitCounts[action.id] ?? 0) + 1;

  if (action.emotions) {
    const frac = Math.min(1, (minutes / 60) / 2);
    for (const [k, v] of Object.entries(action.emotions)) {
      addEmotion(h.emotions, k as keyof typeof h.emotions, (v ?? 0) * frac);
    }
  }

  // Social: inventa compañía en sitios sociales.
  if (action.id === "socializar" || action.id === "beber" || action.id === "apostar") {
    const targets = socialTargetsAt(h.locationId);
    if (targets.length > 0) {
      const npcId = w.rng.pick(targets);
      const positive = action.id !== "apostar" || w.rng.chance(0.5);
      bumpRelation(w.relations, npcId, {
        confianza: positive ? 1.5 : -0.5,
        afecto: positive ? 1.2 : -0.8,
        resentimiento: positive ? -0.5 : 2,
      });
      // Evento de relación canónico: encuentro agradable o desairo.
      applyRelationEvent(w.relations, npcId, positive ? "generosidad" : "insulto", 2);
      if (Math.abs((positive ? 1.5 : -1.5)) > 0) {
        // Solo registra memorias sociales con carga de vez en cuando.
        if (w.rng.chance(0.15)) {
          log(w, {
            category: "social", type: "encuentro",
            description: positive
              ? `${h.name} ha pasado un buen rato con ${NPCS.find((n) => n.id === npcId)?.name}.`
              : `${h.name} ha discutido con ${NPCS.find((n) => n.id === npcId)?.name}.`,
            emotionalCharge: positive ? 12 : -12,
            keyKind: positive ? undefined : "traicion",
            data: { npcId },
          });
        }
      }
    }
  }

  log(w, {
    category: "action", type: action.id,
    description: `${h.name} — ${action.label.toLowerCase()} en ${findLocation(h.locationId).name}.`,
    emotionalCharge: action.eventCharge ?? 0,
  });
}

function finishAction(w: WorldState): void {
  const h = w.human;
  const cur = h.currentAction;
  if (!cur) return;
  if (cur.id === "esperar") {
    h.currentAction = null;
    return;
  }
  const action = findAction(cur.id);

  // Desplazamiento: la localización cambia al llegar. El camino es parte del
  // mundo abierto: eventos por peligro de ruta, clima y suerte.
  if (isTravel(action.id)) {
    h.locationId = travelTarget(action.id);
    h.locationSince = w.clock.t;
    const dest = findLocation(h.locationId);
    if (dest.km >= 3) h.lastWildVisit = w.clock.t;
    resolveTravelEvents(w, dest);
  }

  // Exploración: el don nadie va a mirar qué hay fuera. Descubrimientos que
  // entran en el marco memorial (episodios clave).
  if (action.id === "explorar") {
    resolveExploration(w);
  }

  // Oración: a veces el humano toma la iniciativa y habla HACIA la voz.
  if (action.id === "rezar" && w.rng.chance(0.5)) {
    const line = pickPrayer(w);
    if (line) {
      w.dialogue.push({ t: w.clock.t, who: "humano", kind: "oracion", text: line });
      if (w.dialogue.length > 120) w.dialogue.shift();
      if (w.rng.chance(0.4)) h.deity.devotion = Math.min(100, h.deity.devotion + 1.5);
    }
  }

  // Efectos de fin de acción.
  if (action.id === "beber" && w.rng.chance(0.2)) {
    addCondition(h.health, {
      id: "resaca", kind: "enfermedad", severity: 12, progressionPerHour: -1.2,
      description: "Resaca", needPenalty: 0.1,
    });
    log(w, { category: "health", type: "resaca", description: `${h.name} amaneció con una resaca terrible.`, emotionalCharge: -8 });
  }
  if (action.id === "apostar") {
    const temperanza = h.personality.traits.templanza / 100;
    const win = w.rng.chance(0.42 + temperanza * 0.05);
    const stake = Math.min(h.money, 3 + w.rng.range(0, 4));
    if (win) {
      earn(w.econ, h, w.clock.t, "ganancia de apuestas", stake * 1.8);
      addEmotion(h.emotions, "motivacion", 10);
      log(w, { category: "economic", type: "apuesta_ganada", description: `${h.name} ganó ${stake.toFixed(1)} monedas a los dados.`, emotionalCharge: 10 });
    } else {
      pay(w.econ, h, w.clock.t, "pérdida de apuestas", stake);
      addEmotion(h.emotions, "frustracion", 8);
      log(w, { category: "economic", type: "apuesta_perdida", description: `${h.name} perdió ${stake.toFixed(1)} monedas a los dados.`, emotionalCharge: -6 });
    }
    // La adicción a las apuestas crece con el uso (decisión #32).
    updateAddiction(w, "apuestas", action.id === "apostar" ? 1.2 : 0);
  }
  if (action.tags?.includes("alcohol")) {
    updateAddiction(w, "alcohol", 0.8);
  }

  resolveProfessionSkill(w, action, (cur.endsAt - cur.startedAt) / 60);

  // Salario del trabajo.
  if (action.id === "trabajar" && h.professionId) {
    const prof = findProfession(h.professionId);
    if (prof) {
      const hours = (cur.endsAt - cur.startedAt) / 60;
      const wage = prof.wagePerHour * hours;
      earn(w.econ, w.human, w.clock.t, `salario (${prof.title})`, wage);
    }
  }

  // Estudio formaliza skills.
  if (action.id === "estudiar") {
    const curiosity = h.personality.traits.curiosidad / 100;
    const target = pickStudySkill(w);
    addStudyHours(h.skills, target, (cur.endsAt - cur.startedAt) / 60 * (0.5 + curiosity));
    if (h.skills[target].studied && !h.announcedStudies.includes(target)) {
      h.announcedStudies.push(target);
      w.log.learnSemantic("technologies", target, `estudio formal completado (nivel ${h.skills[target].level})`);
      log(w, {
        category: "skill", type: "estudio_completo",
        description: `${h.name} ha completado el estudio formal de ${target}.`,
        emotionalCharge: 12,
        keyKind: "descubrimiento",
      });
    }
  }

  h.currentAction = null;
}

// ---------------- Mundo abierto: viajes, peligros y descubrimientos ----------------

function resolveTravelEvents(w: WorldState, dest: ReturnType<typeof findLocation>): void {
  const h = w.human;
  const roll = (p: number) => w.rng.chance(p);

  // Bandidos y fieras: escalan con el peligro de la ruta.
  if (dest.danger > 0 && roll(dest.danger * 0.012)) {
    const stolen = h.money * w.rng.range(0.2, 0.5);
    h.money -= stolen;
    addEmotion(h.emotions, "miedo", 14);
    addEmotion(h.emotions, "ira", 8);
    h.stress = Math.min(100, h.stress + 6);
    log(w, {
      category: "world", type: "asalto_camino",
      description: `En el camino hacia ${dest.name} lo asaltaron; perdió ${stolen.toFixed(1)} monedas y parte de su orgullo.`,
      emotionalCharge: -12,
    });
  } else if (roll(0.08)) {
    addEmotion(h.emotions, "alegria", 8);
    log(w, {
      category: "world", type: "paisaje",
      description: `De camino a ${dest.name}, el paisaje le corta el aliento un momento. El mundo es más grande que la casa Zeal.`,
      emotionalCharge: 8,
    });
  } else if (roll(0.10)) {
    addEmotion(h.emotions, "satisfaccion", 4);
    w.ambience.rumorMercado = Math.min(100, w.ambience.rumorMercado + 4);
    log(w, {
      category: "social", type: "viajero",
      description: `Comparte un tramo del camino con un viajero que va a ${dest.name}. Cambian noticias.`,
      emotionalCharge: 5,
    });
  } else if (dest.danger > 1 && roll(dest.danger * 0.008)) {
    addCondition(h.health, {
      id: `torcedura_${w.clock.day}`, kind: "lesion", severity: 15,
      progressionPerHour: -0.6, description: "Tobillo torcido en el camino", needPenalty: 0.05,
    });
    log(w, {
      category: "health", type: "accidente_camino",
      description: `Un mal paso camino a ${dest.name}: el tobillo se dobla donde no debe.`,
      emotionalCharge: -9,
    });
  } else if (w.ambience.weather === "tormenta" && roll(0.2)) {
    h.needs.confort = Math.max(0, h.needs.confort - 15);
    h.needs.higiene = Math.max(0, h.needs.higiene - 10);
    log(w, {
      category: "world", type: "camino_bajo_lluvia",
      description: `Llega calado hasta los huesos a ${dest.name}. La tormenta no perdona a nadie.`,
      emotionalCharge: -4,
    });
  }
}

interface DiscoveryDef {
  id: string;
  description: string;
  charge: number;
  money?: number;
  emotions?: Partial<Record<EmotionKey, number>>;
  presenciaDivina?: number;
  skillXp?: { key: keyof Skills; xp: number };
  /** Solo puede aparecer en estas localizaciones (vacío = cualquiera al aire libre). */
  onlyAt?: string[];
}

const DISCOVERIES: DiscoveryDef[] = [
  { id: "monedas_antiguas", description: "Encuentra un puñado de monedas antiguas medio enterradas. Nadie las reclamará.", charge: 10, money: 4 },
  { id: "vista_del_valle", description: "Desde una loma, el valle entero se abre ante él. Por un momento, ser don nadie pesa menos.", charge: 12, emotions: { alegria: 12, motivacion: 6 } },
  { id: "hierbas_utiles", description: "Reconoce unas hierbas que la gente del mercado paga bien.", charge: 8, skillXp: { key: "medicina", xp: 12 } },
  { id: "espíritus_inquietos", description: "Los espíritus de este lugar giran alrededor suyo, murmurando. No le hacen nada. Todavía.", charge: 9, emotions: { miedo: 8, motivacion: 6 }, presenciaDivina: 10 },
  { id: "ruina_menor", description: "Piedras talladas donde no deberían estar. Alguien estuvo aquí antes que la casa Zeal. Antes que todo.", charge: 14, emotions: { motivacion: 8 } },
  { id: "claro_secreto", description: "Un claro escondido, silencioso, suyo. Nadie más sabe de este sitio.", charge: 11, emotions: { satisfaccion: 10, confort: 0 } },
  { id: "veta_olvidada", description: "Una veta de mineral que los capataces pasaron por alto. La marca de memoria.", charge: 12, money: 8 },
  { id: "historia_marinera", description: "Un pescador borracho le cuenta del río abajo, más allá del mapa que ha visto.", charge: 9, emotions: { motivacion: 7, aburrimiento: -8 } },
  { id: "nido_pajaros", description: "Un nido de pájaros cantores, dos huevos intactos. Los deja donde están.", charge: 7, emotions: { alegria: 6 } },
];

function resolveExploration(w: WorldState): void {
  const h = w.human;
  const loc = findLocation(h.locationId);
  const successP = 0.3 + (h.personality.traits.curiosidad / 300) + (h.baseAttributes.percepcion / 400);
  if (!w.rng.chance(successP)) {
    addEmotion(h.emotions, "aburrimiento", 6);
    log(w, {
      category: "action", type: "exploracion_vacia",
      description: `Explora los alrededores de ${loc.name} sin encontrar nada digno de recordar.`,
      emotionalCharge: -2,
    });
    return;
  }
  const pool = DISCOVERIES.filter((d) => !d.onlyAt || d.onlyAt.includes(loc.id));
  const disc = pool[Math.floor(w.rng.next() * pool.length)] ?? DISCOVERIES[0];
  const firstTime = !w.discoveriesSeen.includes(disc.id);
  if (firstTime) w.discoveriesSeen.push(disc.id);

  if (disc.money) earn(w.econ, h, w.clock.t, "hallazgo", disc.money * (firstTime ? 1.5 : 1));
  if (disc.emotions) {
    for (const [k, v] of Object.entries(disc.emotions)) {
      if (v) addEmotion(h.emotions, k as never, v as number);
    }
  }
  if (disc.presenciaDivina) w.ambience.presenciaDivina = Math.min(100, w.ambience.presenciaDivina + disc.presenciaDivina);
  if (disc.skillXp) gainSkillXp(h.skills, disc.skillXp.key as never, disc.skillXp.xp, {
    aptitude: h.baseAttributes.inteligencia, age: h.ageYears,
    capacidadAprendizaje: h.derived.capacidadAprendizaje,
  });
  log(w, {
    category: "world", type: `descubrimiento_${disc.id}`,
    description: (firstTime ? "PRIMERA VEZ — " : "") + disc.description,
    emotionalCharge: disc.charge * (firstTime ? 1.4 : 0.6),
    keyKind: "descubrimiento",
    data: { discoveryId: disc.id, locationId: loc.id },
  });
}

/** El humano habla hacia la voz por iniciativa propia (rezando). */
function pickPrayer(w: WorldState): string {
  const h = w.human;
  const belief = h.deity.perceivedIntent;
  const pools: Array<[boolean, string[]]> = [
    [h.deity.trust > 25, [
      "—Ahí, ¿verdad que sigues ahí? Hoy no fue un mal día. Te lo cuento igual.",
      "—No sé qué eres todavía. Pero eres lo único que pregunta por mí.",
    ]],
    [h.stress > 50, [
      "—Si eres real… esto es demasiado para mí solo. Dime qué quieres de mí.",
      "—Voz: no te pido milagros. Solo que deje de doler tanto.",
    ]],
    [h.deity.trust < -20, [
      "—No te escuché cuando lo pedí. No pienso rezarte más de la cuenta.",
      "—Si me usas para algo, dilo claro. Me cansan las medias palabras.",
    ]],
  ];
  for (const [cond, lines] of pools) {
    if (cond && lines.length > 0) return w.rng.pick(lines);
  }
  return pick(w.rng, [
    `—Dice mi cabeza que ${belief.toLowerCase()} Puede que mi cabeza mienta.`,
    "—Si me estás mirando… acuérdate de mí mañana también.",
  ]);
}

function pickStudySkill(w: WorldState): keyof typeof w.human.skills {
  const h = w.human;
  const curiosity = h.personality.traits.curiosidad / 100;
  const knowledge = h.personality.motivations.conocimiento / 100;
  // Elige por afinidad: curiosidad alta => erudición/magia; práctica => oficio actual.
  const pool: Array<keyof typeof w.human.skills> = h.professionId
    ? ["erudicion", "comercio", "doma_espiritus", "combate"]
    : ["erudicion", "comercio", "diplomacia"];
  let best: keyof typeof w.human.skills = pool[0];
  let bestScore = -Infinity;
  for (const key of pool) {
    const apt = SKILL_APTITUDE_SNAPSHOT(w, key);
    const score = apt * (0.5 + knowledge * 0.5) + (key === "erudicion" ? curiosity * 20 : 0) + w.rng.range(0, 8);
    if (score > bestScore) { bestScore = score; best = key; }
  }
  return best;
}

const SKILL_APTITUDE_SNAPSHOT = (w: WorldState, key: keyof typeof w.human.skills): number => {
  const map: Record<string, string> = {
    combate: "fuerza", comercio: "wit", herreria: "fuerza", medicina: "inteligencia",
    cocina: "destreza", agricultura: "vigor", diplomacia: "carisma", subterfugio: "agilidad",
    magia_convencional: "voluntad", doma_espiritus: "percepcion", erudicion: "inteligencia",
    monta: "agilidad", navegacion: "percepcion", musica: "destreza",
  };
  return (w.human.baseAttributes as unknown as Record<string, number>)[map[key] ?? "wit"] ?? 50;
};

function updateAddiction(w: WorldState, tag: Tag, delta: number): void {
  const h = w.human;
  let add = h.personality.addictions.find((a) => a.tag === tag);
  if (!add && delta > 0) {
    // Se vuelve adicción solo con predisposición (baja templanza) y uso repetido.
    const predisposition = (100 - h.personality.traits.templanza) / 100;
    const priorUse = (w.habitCounts["beber"] ?? 0) + (w.habitCounts["apostar"] ?? 0);
    if (priorUse >= 4 && w.rng.chance(0.1 + predisposition * 0.25)) {
      add = { tag, intensity: 8, hoursSinceIndulgence: 0 };
      h.personality.addictions.push(add);
      log(w, {
        category: "health", type: "adiccion",
        description: `${h.name} está desarrollando una dependencia: ${tag}.`,
        emotionalCharge: -10,
      });
    }
    return;
  }
  if (add) {
    add.intensity = Math.max(0, Math.min(100, add.intensity + delta));
    add.hoursSinceIndulgence = 0;
  }
}

// ---------------- Mantenimiento diario ----------------

function dailyUpkeep(w: WorldState): void {
  const h = w.human;
  const day = w.clock.day;
  if (day <= w.lastDailyTick) return;
  w.lastDailyTick = day;

  refreshHuman(h, w.clock.t);

  // Salud diaria.
  applyDailyHealth(h.health, { energia: h.needs.energia, hambre: h.needs.hambre, higiene: h.needs.higiene }, false);
  progressConditions(h.health, 24, h.currentAction?.id === "dormir");

  // Enfermedad.
  if (w.rng.chance(dailyIllnessChance(h.health, h.needs.higiene, h.ageYears))) {
    addCondition(h.health, {
      id: `enfermedad_${day}`, kind: "enfermedad",
      severity: w.rng.range(10, 30), progressionPerHour: w.rng.range(-0.8, 0.2),
      description: "Una fiebre pasajera", needPenalty: 0.15,
    });
    log(w, { category: "health", type: "enfermedad", description: `${h.name} ha caído enfermo.`, emotionalCharge: -14 });
  }

  // Interés de la deuda.
  if (h.debt > 0) h.debt *= 1.001;

  // Muerte: riesgo anual repartido por día (decisión #73). Desde los 55,
  // chequeo de mortalidad natural (fallo orgánico / paro cardíaco).
  const risk = annualDeathRisk(h.health, h.ageYears, h.baseAttributes.constitucion);
  if (w.rng.chance(risk / 365)) {
    h.alive = false;
    const natural = h.ageYears >= 55;
    log(w, {
      category: "death", type: natural ? "muerte_natural" : "muerte",
      description: natural
        ? `${h.name} ha muerto a los ${h.ageYears.toFixed(0)} años: un fallo orgánico en la noche. Sin Pergaminos de Resurrección o Transferencia de Alma, la deidad muere con él.`
        : `${h.name} ha muerto a los ${h.ageYears.toFixed(0)} años. Sin un medio de resurrección, también muere la deidad.`,
      emotionalCharge: -100,
    });
    return;
  }

  // Antojos de adicción crecen con la abstinencia.
  for (const a of h.personality.addictions) a.hoursSinceIndulgence += 24;

  // Consolidación de recuerdos (fase mecánica; IA después).
  w.log.consolidateMemories(w.clock.t);

  // Los susurros no respondidos se desvanecen.
  if (h.deity.pendingWhisper && w.clock.t - h.deity.pendingWhisper.receivedAt > MINUTES_PER_DAY * 3) {
    h.deity.pendingWhisper = null;
    h.deity.trust -= 1;
  }

  // Devoción decae sin culto activo.
  h.deity.devotion = Math.max(0, h.deity.devotion - 0.05);
}

// ---------------- Bucle principal ----------------

/** Avanza la simulación `minutes` de juego, decidiendo y resolviendo acciones. */
export function step(w: WorldState, minutes: number): void {
  const h = w.human;
  if (!h.alive) return;
  let remaining = minutes;

  while (remaining > 0) {
    dailyUpkeep(w);
    if (!h.alive) return;

    // Necesidades y emociones en sub-pasos de máximo 60 minutos.
    const slice = Math.min(60, remaining);
    // Decay con drenajes extra de la acción en curso (trabajo, deporte...).
    const drainMult: Partial<Record<keyof typeof h.needs, number>> = {};
    if (h.currentAction && h.currentAction.id !== "esperar") {
      const act = findAction(h.currentAction.id);
      for (const [k, v] of Object.entries(act.drains ?? {})) {
        drainMult[k as keyof typeof h.needs] = 1 + (v ?? 0);
      }
    }
    tickNeeds(h, slice / 60, drainMult);
    // Restauración por hora de la acción en curso (The Sims: motives suben al usarlos).
    if (h.currentAction && h.currentAction.id !== "esperar") {
      const act = findAction(h.currentAction.id);
      const hours = slice / 60;
      for (const [k, v] of Object.entries(act.restores)) {
        const key = k as keyof typeof h.needs;
        h.needs[key] = Math.max(0, Math.min(100, h.needs[key] + (v ?? 0) * hours));
      }
    }
    // El clima del mundo drena el confort del humano.
    if (h.currentAction && h.currentAction.id !== "esperar") {
      const weatherDrain = WEATHER_COMFORT_DRAIN[w.ambience.weather];
      if (weatherDrain > 1) drainMult.confort = (drainMult.confort ?? 1) * weatherDrain;
    }
    decayEmotions(h.emotions, slice / 60);
    for (const a of h.personality.addictions) a.hoursSinceIndulgence += slice / 60;

    // Estrés (CK3 stress engine) y transiciones emocionales.
    const hours = slice / 60;
    const criticalNeed = h.needs.hambre < 10 || h.needs.energia < 10;
    if (criticalNeed) {
      h.stress = Math.min(100, h.stress + 5 * hours);
      h.health.salud = Math.max(0, h.health.salud - 1 * hours);
    } else {
      const relief = (h.baseAttributes.compostura / 100) * 2 + (h.currentAction?.id === "dormir" ? 1.5 : 0);
      h.stress = Math.max(0, h.stress - relief * hours);
    }
    const impulses = emotionImpulses(h.emotions, h.baseAttributes.percepcion);
    if (impulses.alegriaDrainPerHour > 0) addEmotion(h.emotions, "alegria", -impulses.alegriaDrainPerHour * hours);
    if (impulses.desperate) h.stress = Math.min(100, h.stress + 2 * hours);

    const prevT = w.clock.t;
    w.clock.advance(slice);
    remaining -= slice;

    // Reacciones del humano a susurros pendientes (la conversación), vencidas
    // tras el avance del reloj para que las vencidas dentro del slice se
    // procesen en este mismo paso.
    if (w.pendingReactions.length > 0) {
      w.pendingReactions.sort((a, b) => a.t - b.t);
      while (w.pendingReactions.length > 0 && w.pendingReactions[0].t <= w.clock.t) {
        const pending = w.pendingReactions.shift()!;
        processReaction(w, pending);
        if (!h.alive) return;
      }
    }

    // Ambiente: un tick por cada hora simulada cruzada. El mundo vive solo.
    const hoursCrossed = Math.floor(w.clock.t / 60) - Math.floor(prevT / 60);
    for (let i = 0; i < hoursCrossed; i++) {
      tickAmbience(w as unknown as Parameters<typeof tickAmbience>[0]);
    }

    // Acción en curso: ¿termina dentro de este avance?
    if (h.currentAction) {
      if (w.clock.t >= h.currentAction.endsAt) {
        finishAction(w);
        continue;
      }
      // Regla de compromiso: abandona la acción solo si algo supera a la
      // actual en +25 (o emergencia de necesidad crítica).
      if (h.currentAction.id !== "esperar" && w.clock.t - h.currentAction.startedAt >= 10) {
        const better = considerInterrupt({
          human: h, clock: w.clock, relations: w.relations, econ: w.econ,
          habitCounts: w.habitCounts, whisperBias: w.whisperBias, rng: w.rng,
        }, h.currentAction.id);
        if (better) {
          log(w, {
            category: "action", type: "interrupcion",
            description: `${h.name} abandona lo que hacía: ${better.action.label.toLowerCase()} llama con fuerza.`,
            emotionalCharge: -2,
          });
          h.currentAction = null;
          startAction(w, better.action);
        }
      }
      continue;
    }

    // Evaluar colapso mental (el estrés acumulado acerca el umbral).
    const mood = aggregateMood({
      emotions: h.emotions, averageNeed: averageNeed(h.needs),
      compostura: h.baseAttributes.compostura, voluntad: h.baseAttributes.voluntad,
      salud: h.health.salud,
    });
    const threshold = breakdownThreshold(h.derived.resistenciaMental) - h.stress * 0.1;
    const newState = evaluateBreakdown(mood, h.emotions, threshold);
    if (newState !== "ninguno" && h.breakdown === "ninguno") {
      h.breakdown = newState;
      h.breakdownUntil = w.clock.t + 240;
      log(w, {
        category: "health", type: `colapso_${newState}`,
        description: `${h.name} está en un estado alterado (${newState}).`,
        emotionalCharge: -16,
      });
    } else if (h.breakdown !== "ninguno" && w.clock.t > h.breakdownUntil) {
      h.breakdown = "ninguno";
    }

    // Decidir nueva acción.
    const ctx: DecisionContext = {
      human: h,
      clock: w.clock,
      relations: w.relations,
      econ: w.econ,
      habitCounts: w.habitCounts,
      whisperBias: w.whisperBias,
      rng: w.rng,
    };
    const choice = decideNextAction(ctx);
    if (choice) {
      startAction(w, choice.action);
      // Consumir el susurro tras la primera decisión que lo recibe.
      w.whisperBias = null;
      h.deity.pendingWhisper = null;
    } else {
      // No hay nada disponible: espera pasiva de 30 minutos.
      h.currentAction = { id: "esperar", startedAt: w.clock.t, endsAt: w.clock.t + 30 };
    }
  }
}

/** Conveniencia: simular N días completos. */
export function simulateDays(w: WorldState, days: number): void {
  const target = w.clock.t + days * MINUTES_PER_DAY;
  while (w.human.alive && w.clock.t < target) {
    step(w, 60);
  }
}

/** Simulación por tiempo real ausente (catch-up, decisión #14):
 *  20 min reales = 1 día de juego => los minutos ausentes se convierten a
 *  minutos de juego y se procesan cronológicamente, igual que en directo. */
export function catchUp(w: WorldState, realMs: number): void {
  const REAL_MINUTES_PER_GAME_DAY = 20;
  const msPerGameMinute = (REAL_MINUTES_PER_GAME_DAY * 60_000) / 1440;
  const gameMinutes = Math.floor(realMs / msPerGameMinute);
  step(w, gameMinutes);
}

export function chronicle(w: WorldState, limit = 40): string[] {  return w.log.events.slice(-limit).map((e) => `${formatGameDate(e.t)} · [${e.category}] ${e.description}`);
}

export function summary(w: WorldState): Record<string, unknown> {
  const h = w.human;
  return {
    nombre: h.name,
    edad: h.ageYears.toFixed(1),
    vivo: h.alive,
    dinero: h.money.toFixed(2),
    deuda: h.debt.toFixed(2),
    profesion: findProfession(h.professionId)?.title ?? "ninguna",
    localizacion: findLocation(h.locationId).name,
    salud: h.health.salud.toFixed(0),
    estres: h.stress.toFixed(0),
    condiciones: h.health.conditions.map((c) => `${c.description} (${c.severity.toFixed(0)})`),
    necesidades: { ...h.needs },
    emociones: Object.fromEntries(EMOTION_KEYS.filter((k) => Math.abs(h.emotions[k]) > 5).map((k) => [k, h.emotions[k].toFixed(0)])),
    skills: Object.fromEntries(Object.entries(h.skills).filter(([, s]) => s.level > 0 || s.studied).map(([k, s]) => [k, `nv${s.level}${s.studied ? " (estudiado)" : ""}`])),
    adicciones: h.personality.addictions.map((a) => `${a.tag} (${a.intensity.toFixed(0)})`),
    metas: h.personality.goals.map((g) => `${g.kind} (prio ${g.priority}, ${g.horizon ?? "corto"})`),
    relaciones_contrapuestas: Object.entries(w.relations).filter(([, r]) => r.sentimientosContrapuestos).map(([id]) => id),
    episodios_clave: {
      promesas: w.log.keyEpisodes.promesa.length,
      traiciones: w.log.keyEpisodes.traicion.length,
      descubrimientos: w.log.keyEpisodes.descubrimiento.length,
    },
    susurros: w.deityWhisperHistory.length,
    eventos_totales: w.log.events.length,
    recuerdos: w.log.memories.length,
  };
}
