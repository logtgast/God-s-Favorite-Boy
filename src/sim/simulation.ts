// El corazón: WorldState + step (tick maestro) + catch-up por bloques de 4h
// (event-sourcing, spec §10) + susurros + viajes + exploración + upkeep diario.

import { Rng, clamp } from "../core/rng.ts";
import { Clock, MINUTES_PER_DAY, formatGameDate } from "../core/time.ts";
import { EventLog, randomPersonName, type GameEvent } from "../core/events.ts";
import { createHuman, ageOneDay, type HumanState } from "../human/human.ts";
import { tickNeeds, severeNeeds, needUrgency, averageNeed, type NeedKey } from "../human/needs.ts";
import { emotionTransitions, decayEmotions, addEmotion, evaluateBreakdown } from "../human/emotions.ts";
import { applyExperience, type TraitExperience } from "../human/personality.ts";
import { updateRelationship, randomInteraction, createRelation, relationWith, type Relations } from "../human/relationships.ts";
import { addCondition, naturalDeathCheck, mortalityModOf, tickConditions, type HealthCondition } from "../human/health.ts";
import { gainSkillXp, findProfession, PROFESSION_APTITUDE, type SkillKey } from "../human/skills.ts";
import { progressGoal } from "../human/goals.ts";
import { LOCATIONS, findLocation, travelMinutes, type Weather } from "../world/world.ts";
import { createEcon, driftPrices, earn, spend, type Econ } from "../world/economy.ts";
import { createAmbience, tickAmbience, type AmbientState } from "../world/ambience.ts";
import { ALL_ACTIONS, findAction, isTravel, travelTarget, type ActionDef } from "./actions.ts";
import { decideNextAction, actionDuration, scoreAction, type DecisionContext } from "./decision.ts";
import { classifyWhisper, processReaction, pickPrayer, type DialogueLine, type WhisperTone } from "./dialogue.ts";
import { DISCOVERIES } from "./discoveries.ts";

export interface PendingReaction {
  t: number;
  text: string;
  tone: WhisperTone;
  reception: number;
}

export interface WorldState {
  seed: number;
  clock: Clock;
  human: HumanState;
  relations: Relations;
  econ: Econ;
  ambience: AmbientState;
  log: EventLog;
  habitCounts: Record<string, number>;
  whisperBias: Record<string, number> | null;
  pendingReactions: PendingReaction[];
  dialogue: DialogueLine[];
  ordersHeard: number;
  comfortsHeard: number;
  mocksHeard: number;
  discoveriesSeen: string[];
  deityWhisperHistory: Array<{ t: number; text: string; reception: number }>;
  /** Minuto de juego del último tick de día (upkeep diario). */
  lastDailyTick: number;
  lastAmbienceHour: number;
  /** Inyectado para que los módulos de sim no importen world directamente. */
  findLocation: typeof findLocation;
  rng: Rng;
}

export interface WorldCreationOptions {
  seed: number;
  human?: {
    name?: string;
    attributes?: Record<string, number>;
  };
  bornAt?: number;
}

export function createWorld(opts: WorldCreationOptions): WorldState {
  const rng = new Rng(opts.seed);
  const human = createHuman(rng, {
    name: opts.human?.name,
    bornAt: opts.bornAt ?? 0,
    attributes: opts.human?.attributes,
  });
  const world: WorldState = {
    seed: opts.seed,
    clock: new Clock(),
    human,
    relations: {},
    econ: createEcon(rng),
    ambience: createAmbience(rng),
    log: new EventLog(),
    habitCounts: {},
    whisperBias: null,
    pendingReactions: [],
    dialogue: [],
    ordersHeard: 0,
    comfortsHeard: 0,
    mocksHeard: 0,
    discoveriesSeen: [],
    deityWhisperHistory: [],
    lastDailyTick: 0,
    lastAmbienceHour: -1,
    findLocation,
    rng,
  };
  world.log.push({
    t: 0, category: "world", type: "nacimiento",
    description: `${human.name} despierta en los cuartos de servicio con hambre y sin oficio. El mundo no espera a nadie.`,
    emotionalCharge: 0,
  });
  return world;
}

// ---------------- Susurros (canal divino) ----------------

const WHISPER_BIAS_MAP: Array<[string[], string]> = [
  [["trabaja", "trabajo", "oficio"], "trabajar"],
  [["estudia", "lee", "aprende"], "estudiar"],
  [["duerme", "descansa"], "dormir"],
  [["come"], "comer"],
  [["ora", "reza"], "rezar"],
  [["entrena", "lucha"], "entrenar_combate"],
  [["habla", "socializa"], "socializar"],
  [["explora", "sal", "camina"], "explorar"],
];

export function sendWhisper(w: WorldState, text: string): { accepted: boolean; reason?: string } {
  const h = w.human;
  if (!h.alive) return { accepted: false, reason: "el humano ha muerto" };
  if (text.length > h.deity.whisperCharLimit) {
    return { accepted: false, reason: `límite de ${h.deity.whisperCharLimit} caracteres` };
  }
  h.deity.pendingWhisper = { text, receivedAt: w.clock.t };

  const lower = text.toLowerCase();
  const bias: Record<string, number> = {};
  for (const [keys, actionId] of WHISPER_BIAS_MAP) {
    if (keys.some((k) => lower.includes(k))) bias[actionId] = 1;
  }
  w.whisperBias = Object.keys(bias).length > 0 ? bias : null;

  let reception = 0;
  if (Object.keys(bias).length > 0) reception += 4;
  if (lower.includes("por favor")) reception += 2;
  if (lower.includes("!")) reception -= 3;
  reception += Math.round(h.deity.trust / 40);
  h.deity.trust = clamp(h.deity.trust + reception * 0.4, -100, 100);
  h.deity.devotion = clamp(h.deity.devotion + reception * 0.3, 0, 100);

  w.log.push({
    t: w.clock.t, category: "deity", type: "susurro",
    description: `Una voz susurra en su mente: «${text}»`,
    emotionalCharge: reception > 0 ? 4 : -4,
  });
  w.deityWhisperHistory.push({ t: w.clock.t, text, reception });

  w.dialogue.push({ t: w.clock.t, who: "deidad", kind: "susurro", text });
  if (w.dialogue.length > 120) w.dialogue.shift();

  // Reacción con retraso realista (4-25 min de juego).
  w.pendingReactions.push({
    t: w.clock.t + Math.round(w.rng.range(4, 25)),
    text, tone: classifyWhisper(text), reception,
  });
  return { accepted: true };
}

// ---------------- Acciones: inicio y resolución ----------------

function log(w: WorldState, e: Omit<GameEvent, "t">): void {
  w.log.push({ t: w.clock.t, ...e });
}

export function startAction(w: WorldState, action: ActionDef): void {
  const h = w.human;
  let minutes = actionDuration(w.rng, action);
  if (isTravel(action.id)) {
    const target = travelTarget(action.id);
    minutes = Math.max(15, Math.round(travelMinutes(h.locationId, target, w.ambience.weather) * w.rng.range(0.85, 1.2)));
  }
  if (action.cost !== undefined && !(action.freeAt ?? []).includes(h.locationId)) {
    spend(h, action.cost);
  }
  h.currentAction = { id: action.id, label: action.label, startedAt: w.clock.t, endsAt: w.clock.t + minutes };
  h.locationSince = isTravel(action.id) ? h.locationSince : w.clock.t;
  w.habitCounts[action.id] = (w.habitCounts[action.id] ?? 0) + 1;
  w.whisperBias = null;
  h.deity.pendingWhisper = null;
  log(w, {
    category: "action", type: action.id,
    description: `${h.name} — ${action.label.toLowerCase()} en ${findLocation(h.locationId).name}.`,
    emotionalCharge: 0,
  });
}

function resolveTravelEvents(w: WorldState, dest: ReturnType<typeof findLocation>): void {
  const h = w.human;
  if (w.rng.chance(dest.danger * 0.012)) {
    const stolen = h.money * w.rng.range(0.2, 0.5);
    h.money = Math.round((h.money - stolen) * 100) / 100;
    log(w, {
      category: "world", type: "asalto",
      description: `Un desconocido le exige la bolsa en pleno camino hacia ${dest.name}. Pierde ${stolen.toFixed(1)} monedas y algo de fe en la gente.`,
      emotionalCharge: -9, people: [],
    });
    addEmotion(h.emotions, "miedo", 10);
    addEmotion(h.emotions, "ira", 6);
    applyExperience(h.personality.traits, { kind: "traicion", intensidad: 1 } as TraitExperience);
  }
  if (w.rng.chance(0.08)) {
    log(w, {
      category: "world", type: "paisaje",
      description: `De camino a ${dest.name}, el paisaje se abre y por un momento el viaje vale la pena.`,
      emotionalCharge: 5,
    });
    addEmotion(h.emotions, "felicidad", 5);
  }
  if (w.rng.chance(0.1)) {
    const npc = randomPersonName(w.rng);
    const rel = relationWith(w.relations, npc, w.clock.t);
    const kind = randomInteraction(w.rng, rel, w.clock.t);
    log(w, {
      category: "social", type: "viajero",
      description: `Comparte un tramo del camino con ${npc}. Cambian noticias. (${kind})`,
      emotionalCharge: 3, people: [npc],
    });
    w.log.learnSemantic("people", npc, `conocido en la ruta hacia ${dest.name}`);
  }
  if (w.ambience.weather === "tormenta" && w.rng.chance(0.25)) {
    h.needs.confort = clamp(h.needs.confort - 15, 0, 100);
    h.needs.higiene = clamp(h.needs.higiene - 10, 0, 100);
    log(w, { category: "world", type: "tormenta_camina", description: `La tormenta lo cala hasta los huesos camino de ${dest.name}.`, emotionalCharge: -4 });
  }
  if (dest.danger >= 3 && w.rng.chance(dest.danger * 0.008)) {
    addCondition(h.health.condiciones, { id: "torcedura", description: "Tobillo torcido por una mala pisada en el camino.", mortalityMod: 1.1, hoursLeft: 72 });
    log(w, { category: "health", type: "accidente", description: `Una mala pisada y el tobillo se dobla donde no debe. Caminar duele.`, emotionalCharge: -6 });
  }
}

function resolveExploration(w: WorldState): void {
  const h = w.human;
  const loc = findLocation(h.locationId);
  const successP = 0.3 + h.personality.traits.curiosidad / 300 + h.effective.percepcion / 400;
  if (!w.rng.chance(successP)) {
    addEmotion(h.emotions, "aburrimiento", 6);
    log(w, {
      category: "world", type: "exploracion_vacia",
      description: `Explora los alrededores de ${loc.name} sin encontrar nada digno de recordar.`,
      emotionalCharge: -2,
    });
    return;
  }
  const pool = DISCOVERIES.filter((d) => !d.onlyAt || d.onlyAt.includes(loc.id));
  const disc = pool[Math.floor(w.rng.next() * pool.length)] ?? DISCOVERIES[0];
  const firstTime = !w.discoveriesSeen.includes(disc.id);
  if (firstTime) w.discoveriesSeen.push(disc.id);

  if (disc.money) earn(h, disc.money * (firstTime ? 1.5 : 1));
  if (disc.emotions) {
    for (const [k, v] of Object.entries(disc.emotions)) addEmotion(h.emotions, k as never, v);
  }
  if (disc.presenciaDivina) w.ambience.presenciaDivina = clamp(w.ambience.presenciaDivina + disc.presenciaDivina, 0, 100);
  if (disc.skillXp) {
    gainSkillXp(h.skills, disc.skillXp.key as SkillKey, disc.skillXp.xp, {
      aptitude: h.effective.inteligencia, age: h.ageYears, capacidadAprendizaje: h.derived.capacidadAprendizaje,
    });
  }
  applyExperience(h.personality.traits, { kind: "descubrimiento", intensidad: 1 });
  progressGoal(h.goals, "recompensa", 8);
  log(w, {
    category: "world", type: `descubrimiento_${disc.id}`,
    description: (firstTime ? "PRIMERA VEZ — " : "") + disc.description,
    emotionalCharge: disc.charge * (firstTime ? 1.4 : 0.6),
    keyKind: "descubrimiento",
  });
}

function resolveSocializing(w: WorldState): void {
  const h = w.human;
  const npc = randomPersonName(w.rng);
  const rel = relationWith(w.relations, npc, w.clock.t);
  const kind = randomInteraction(w.rng, rel, w.clock.t);
  const description: Record<string, string> = {
    broma: `Comparte una broma con ${npc}; ríe más de lo que quería.`,
    generosidad: `${npc} le da un trozo de pan sin que lo pida. Lo recuerda.`,
    insulto: `${npc} le suelta un improperio sin motivo aparente.`,
    ayuda: `Ayuda a ${npc} con una carga pesada; recibe un asentimiento seco.`,
    regalo: `${npc} le regala una chapa de latón sin valor. La guarda igual.`,
    pelea: `Se las ha visto con ${npc} a las claras. Se van separando miradas.`,
    fidelidad: `${npc} defiende su nombre delante de otros. Nadie lo esperaba.`,
  };
  log(w, {
    category: "social", type: kind,
    description: description[kind] ?? `Conversación breve con ${npc}.`,
    emotionalCharge: kind === "insulto" || kind === "pelea" ? -5 : 4,
    people: [npc],
  });
  w.log.learnSemantic("people", npc, `conocido en ${findLocation(h.locationId).name}`);
  applyExperience(h.personality.traits, { kind: kind === "generosidad" ? "generosidad" : "exito", intensidad: 0.5 });
}

function resolveProfessionSkill(w: WorldState, action: ActionDef, hours: number): void {
  const h = w.human;
  if (action.id !== "trabajar" || hours <= 0) return;
  if (!h.professionId) {
    // Sin oficio: entra al primero que acepte gente sin cartas.
    h.professionId = "mozo";
    log(w, {
      category: "goal", type: "primer_oficio",
      description: `Consigue su primer puesto: mozo de carga. Nadie aplaude, pero pagan.`,
      emotionalCharge: 5, keyKind: "logro",
    });
    progressGoal(h.goals, "carrera", 15);
  }
  const prof = findProfession(h.professionId);
  if (!prof) return;
  const result = gainSkillXp(h.skills, prof.skillGain.key, prof.skillGain.xpPerHour * hours, {
    aptitude: h.effective[PROFESSION_APTITUDE[prof.skillGain.key] as keyof typeof h.effective] ?? 50,
    age: h.ageYears,
    capacidadAprendizaje: h.derived.capacidadAprendizaje,
  });
  if (result.leveledUp) {
    log(w, {
      category: "skill", type: "subida",
      description: `Su oficio le está enseñando algo: nivel ${result.newLevel} en ${prof.skillGain.key}.`,
      emotionalCharge: 5,
    });
    progressGoal(h.goals, "carrera", 5);
  }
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
  const wasEmergency = cur.startedAt > 0 && h.resumeAction !== null && cur.id !== h.resumeAction.id;
  void wasEmergency;

  // Emergencia atendida: retomar lo que se dejó a medias (turno, estudio...).
  if (h.resumeAction && cur.id !== h.resumeAction.id && w.clock.t < h.resumeAction.endsAt + 60) {
    const resume = h.resumeAction;
    h.resumeAction = null;
    h.currentAction = { ...resume, startedAt: w.clock.t };
    return;
  }
  h.resumeAction = null;
  const hours = (cur.endsAt - cur.startedAt) / 60;

  if (isTravel(action.id)) {
    h.locationId = travelTarget(action.id);
    h.locationSince = w.clock.t;
    const dest = findLocation(h.locationId);
    if (dest.km >= 3 && dest.services.includes("naturaleza")) h.lastWildVisit = w.clock.t;
    resolveTravelEvents(w, dest);
  }
  if (action.id === "explorar") {
    resolveExploration(w);
    h.exploredAt[h.locationId] = w.clock.t;
  }
  if (action.id === "socializar") resolveSocializing(w);
  if (action.id === "rezar" && w.rng.chance(0.5)) {
    const prayer = pickPrayer(w.rng, h.deity.trust, h.stress);
    w.dialogue.push({ t: w.clock.t, who: "humano", kind: "oracion", text: prayer });
    if (w.rng.chance(0.4)) h.deity.devotion = clamp(h.deity.devotion + 1.5, 0, 100);
  }
  if (action.id === "apostar") {
    const bet = Math.min(h.money, 1.5);
    if (w.rng.chance(0.42)) {
      earn(h, bet * 2);
      addEmotion(h.emotions, "felicidad", 6);
      log(w, { category: "econ", type: "apuesta_ganada", description: `Los dados le sonríen: gana ${ (bet * 2).toFixed(1) } monedas.`, emotionalCharge: 5 });
    } else {
      spend(h, bet);
      addEmotion(h.emotions, "frustracion", 5);
      log(w, { category: "econ", type: "apuesta_perdida", description: `Los dados se burlan: pierde ${bet.toFixed(1)} monedas.`, emotionalCharge: -4 });
    }
  }
  if (action.id === "beber" && w.rng.chance(0.3)) {
    addCondition(h.health.condiciones, { id: "resaca", description: "Resaca: el mundo suena demasiado alto.", mortalityMod: 1.02, hoursLeft: 12 });
    log(w, { category: "health", type: "resaca", description: "Bebió de más otra vez.", emotionalCharge: -3 });
  }

  resolveProfessionSkill(w, action, hours);
  // Salario.
  settleWage(w, action, hours);
  h.currentAction = null;
}

/** Salario prorrateado por las horas trabajadas (se pague o se interrumpa). */
function settleWage(w: WorldState, action: ActionDef, hours: number): void {
  const h = w.human;
  if (!action.wagePerHour || !h.professionId || hours <= 0) return;
  const prof = findProfession(h.professionId);
  const wage = (prof?.wagePerHour ?? 0.5) * hours;
  earn(h, wage);
  progressGoal(h.goals, "finanzas", 3);
}

// ---------------- Upkeep diario ----------------

function dailyUpkeep(w: WorldState): void {
  const h = w.human;
  const day = w.clock.day;
  if (w.lastDailyTick >= day) return;
  w.lastDailyTick = day;

  ageOneDay(h, w.clock.t);
  w.log.consolidateMemories(w.clock.t, day - 1 < 0 ? 0 : day - 1);
  driftPrices(w.econ, w.rng);
  tickConditions(h.health.condiciones, 24);

  // Adicciones: el antojo crece con las horas.
  for (const a of h.personality.addictions) a.horasSinConsumir += 24;

  // Transición de breakdown.
  const breakdown = evaluateBreakdown(h.emotions, h.needs.saludMental, h.effective.compostura, h.effective.voluntad);
  if (breakdown && !h.breakdown || breakdown && w.clock.t > h.breakdownUntil) {
    h.breakdown = breakdown;
    h.breakdownUntil = w.clock.t + 480;
    log(w, {
      category: "health", type: "colapso",
      description: { iracundo: "Estalla por lo que sea: grita, tira algo, se arrepiente a medias.", apatico: "Se queda mirando la pared. El cuerpo sigue; el resto no.", ansioso: "No para de mover las manos. Respira. Vuelve a no respirar." }[breakdown] ?? "Colapso.",
      emotionalCharge: -10,
    });
  } else if (!breakdown && w.clock.t > h.breakdownUntil) {
    h.breakdown = "ninguno";
  }

  // Chequeo de mortalidad natural desde los 55 (spec §9.2).
  const mod = mortalityModOf(h.health.condiciones);
  if (naturalDeathCheck(h.ageYears, h.effective.constitucion, w.rng, mod)) {
    h.alive = false;
    h.deathCause = "fallo orgánico a los " + Math.floor(h.ageYears) + " años";
    log(w, {
      t: w.clock.t, category: "death", type: "muerte_natural",
      description: `${h.name} muere de viejo en su camastro, sin nadie que le cierre los ojos. Sin poderes de resurrección, la partida termina.`,
      emotionalCharge: -25,
    });
    h.currentAction = null;
    return;
  }

  // Hambre extrema mata con el tiempo.
  if (h.needs.hambre <= 0 && h.needs.salud <= 0) {
    h.alive = false;
    h.deathCause = "inanición";
    log(w, { t: w.clock.t, category: "death", type: "muerte_inanicion", description: `El cuerpo de ${h.name} simplemente se apaga. Murió de hambre.`, emotionalCharge: -25 });
  }
}

// ---------------- El tick maestro ----------------

export function step(w: WorldState, minutes: number): void {
  const h = w.human;
  if (!h.alive) return;
  let remaining = Math.max(0, Math.round(minutes));

  while (remaining > 0) {
    dailyUpkeep(w);
    if (!h.alive) return;

    const slice = Math.min(60, remaining);

    // 1) Necesidades con drenajes extra de la acción en curso.
    const drainMult: Partial<Record<NeedKey, number>> = {};
    if (h.currentAction) {
      const act = findAction(h.currentAction.id);
      for (const [k, v] of Object.entries(act.drains ?? {})) {
        drainMult[k as NeedKey] = 1 + (v ?? 0);
      }
    }
    const needResult = tickNeeds(h.needs, slice / 60, drainMult);
    h.stress = clamp(h.stress + needResult.stressDelta * (slice / 60), 0, 100);

    // 2) Restauración por hora de la acción en curso (salud incluida).
    if (h.currentAction) {
      const act = findAction(h.currentAction.id);
      const hours = slice / 60;
      for (const [k, v] of Object.entries(act.restores)) {
        const key = k as NeedKey;
        h.needs[key] = clamp(h.needs[key] + (v ?? 0) * hours, 0, 100);
      }
    }

    // 3) Emociones: decay + transiciones del spec.
    decayEmotions(h.emotions, slice / 60);
    emotionTransitions(h.emotions, h.effective.percepcion);

    // 4) Avance del reloj.
    const prevT = w.clock.t;
    w.clock.advance(slice);
    remaining -= slice;

    // 5) Reacciones pendientes de la conversación (tras avanzar el reloj).
    if (w.pendingReactions.length > 0) {
      w.pendingReactions.sort((a, b) => a.t - b.t);
      while (w.pendingReactions.length > 0 && w.pendingReactions[0].t <= w.clock.t) {
        const pending = w.pendingReactions.shift()!;
        processReaction(w, pending);
        if (!h.alive) return;
      }
    }

    // 6) Ambiente: un tick por cada hora cruzada. El mundo vive solo.
    const hoursCrossed = Math.floor(w.clock.t / 60) - Math.floor(prevT / 60);
    for (let i = 0; i < hoursCrossed; i++) {
      tickAmbience({
        ambience: w.ambience, rng: w.rng,
        human: { locationId: h.locationId, emotions: h.emotions as unknown as Record<string, number>, stress: h.stress },
        clock: { t: w.clock.t, day: w.clock.day, hourOfDay: w.clock.hourOfDay },
        log: w.log,
      });
    }

    // 7) Acción en curso: ¿termina? ¿se interrumpe?
    if (h.currentAction) {
      if (w.clock.t >= h.currentAction.endsAt) {
        finishAction(w);
        continue;
      }
      // Regla de compromiso: solo interrumpe si algo supera en +25. Las
      // emergencias (score 9999) interrumpen siempre pero se recuerdan para
      // retomar la acción en cuanto el cuerpo esté atendido.
      if (h.currentAction.id !== "esperar" && w.clock.t - h.currentAction.startedAt >= 10) {
        const ctx = makeCtx(w);
        const currentDef = findAction(h.currentAction.id);
        const better = decideNextAction(ctx);
        if (better && better.action.id !== h.currentAction.id && better.score > currentScore(w, currentDef) + 25) {
          const isEmergency = better.score >= 9999;
          // Una emergencia no es interrumpida por otra salvo que sea biológica
          // (hambre/sed/sueño/salud) y la actual no lo sea: el cuerpo manda.
          const currentIsEmergency = currentScore(w, currentDef) >= 9999;
          const BIO = new Set(["comer", "beber_agua", "dormir"]);
          if (isEmergency && currentIsEmergency && !(BIO.has(better.action.id) && !BIO.has(currentDef.id))) {
            continue;
          }
          if (!isEmergency || better.action.id !== h.resumeAction?.id) {
            log(w, {
              category: "action", type: "interrupcion",
              description: `${h.name} abandona lo que hacía: ${better.action.label.toLowerCase()} llama con fuerza.`,
              emotionalCharge: -2,
            });
          }
          // Lo vivido cuenta: salario y oficio se liquidan por las horas hechas.
          const partialHours = (w.clock.t - h.currentAction.startedAt) / 60;
          if (partialHours > 0 && currentDef.id === "trabajar") {
            resolveProfessionSkill(w, currentDef, partialHours);
            settleWage(w, currentDef, partialHours);
          }
          h.resumeAction = isEmergency && !isTravel(better.action.id) ? h.currentAction : null;
          h.currentAction = null;
          startAction(w, better.action);
        }
      }
      continue;
    }

    // 8) Decidir nueva acción (Utility AI).
    const ctx = makeCtx(w);
    const choice = decideNextAction(ctx);
    if (choice) {
      startAction(w, choice.action);
    } else {
      h.currentAction = { id: "esperar", label: "Dejarse estar", startedAt: w.clock.t, endsAt: w.clock.t + 30 };
    }
  }
}

function currentScore(w: WorldState, action: ActionDef): number {
  return scoreAction(makeCtx(w), action).score;
}

export function makeCtx(w: WorldState): DecisionContext {
  return {
    human: w.human,
    clock: w.clock,
    weather: w.ambience.weather,
    econ: w.econ,
    habitCounts: w.habitCounts,
    whisperBias: w.whisperBias,
    rng: w.rng,
  };
}

// ---------------- Catch-up por bloques de 4h (spec §10) ----------------

/**
 * Simulación offline: reconstruye cronológicamente el tiempo ausente en
 * bloques de 4 horas. Noche (00-08): duerme. Día (08-18): rutinas del
 * Utility AI. Tarde/noche (18-24): socialización y ocio. Cada bloque tira
 * dados de incidentes y actualiza estado; todo queda en la crónica.
 */
export function catchUp(w: WorldState, realMs: number): void {
  const gameMinutes = Clock.gameMinutesForRealMs(realMs);
  catchUpMinutes(w, gameMinutes);
}

export function catchUpMinutes(w: WorldState, gameMinutes: number): void {
  let remaining = Math.max(0, Math.round(gameMinutes));
  while (remaining > 0 && w.human.alive) {
    const hour = w.clock.hourOfDay;
    const isNight = hour >= 0 && hour < 8;
    const isEvening = hour >= 18 && hour < 24;
    const block = Math.min(240, remaining);

    // Noche sin emergencias: sueño directo (macro-bloque, spec §10).
    const severe = severeNeeds(w.human.needs);
    const hasCritical = severe.some((k) => k !== "sueno");
    if (isNight && !hasCritical && w.human.currentAction?.id !== "dormir") {
      w.human.currentAction = { id: "dormir", label: "Dormir", startedAt: w.clock.t, endsAt: w.clock.t + block };
    }
    step(w, block);
    remaining -= block;

    // Dados de incidentes por bloque (spec §10.3).
    if (w.human.alive) rollBlockIncidents(w, isEvening);
  }
}

function rollBlockIncidents(w: WorldState, evening: boolean): void {
  const h = w.human;
  if (w.rng.chance(0.03)) {
    addCondition(h.health.condiciones, { id: "fiebre", description: "Fiebre y escalofríos: algo malo ronda el cuerpo.", mortalityMod: 1.25, hoursLeft: 48 });
    log(w, { category: "health", type: "enfermedad", description: "Amaneció con fiebre. El cuerpo pesa el doble.", emotionalCharge: -8 });
  }
  if (evening && h.personality.addictions.some((a) => a.tag === "apuestas") && h.money > 2 && w.rng.chance(0.15)) {
    const loss = h.money * 0.3;
    spend(h, loss);
    log(w, { category: "econ", type: "apuesta_fuera_de_control", description: `Una mano más, otra, otra… perdió ${loss.toFixed(1)} monedas sin darse cuenta.`, emotionalCharge: -7 });
  }
  if (w.rng.chance(0.05)) {
    const npc = randomPersonName(w.rng);
    const rel = relationWith(w.relations, npc, w.clock.t);
    updateRelationship(rel, w.rng.chance(0.6) ? "broma" : "insulto", w.rng.range(2, 5), w.clock.t);
    log(w, { category: "social", type: "encuentro_casual", description: `Un cruce con ${npc} que se queda en algo entre saludo y roce.`, emotionalCharge: 1, people: [npc] });
  }
}

// ---------------- Vistas ----------------

export function chronicle(w: WorldState, limit = 40): string[] {
  return w.log.events.slice(-limit).map((e) => `${formatGameDate(e.t)} · [${e.category}] ${e.description}`);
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
    necesidades: { ...h.needs },
    emociones: Object.fromEntries(Object.entries(h.emotions).filter(([, v]) => Math.abs(v as number) >= 1)),
    traits: { ...h.personality.traits },
    deidad: {
      trust: h.deity.trust,
      devotion: h.deity.devotion,
      perceivedIntent: h.deity.perceivedIntent,
    },
    map: LOCATIONS.map((l) => ({
      id: l.id, name: l.name, km: l.km, description: l.description,
      here: l.id === h.locationId,
    })),
    skills: Object.fromEntries(SKILL_SUMMARY(w)),
    relaciones: Object.entries(w.relations).map(([id, r]) => ({
      id,
      amistad: Math.round(r.amistad),
      odio: Math.round(r.odio),
      contrapuestos: r.sentimientosContrapuestos,
    })),
    episodios_clave: {
      promesas: w.log.keyEpisodes.promesa.length,
      traiciones: w.log.keyEpisodes.traicion.length,
      descubrimientos: w.log.keyEpisodes.descubrimiento.length,
    },
    susurros: w.deityWhisperHistory.length,
    recuerdos: w.log.memories.length,
  };
}

function SKILL_SUMMARY(w: WorldState): Array<[string, number]> {
  return Object.entries(w.human.skills).filter(([, s]) => s.level > 0).map(([k, s]) => [k, s.level]);
}

export function simulateDays(w: WorldState, days: number): void {
  const target = w.clock.t + days * MINUTES_PER_DAY;
  while (w.human.alive && w.clock.t < target) {
    step(w, 60);
  }
}

export function simulateMinutes(w: WorldState, minutes: number): void {
  step(w, minutes);
}
