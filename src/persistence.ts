// Persistencia (fase previa a SQLite): snapshot JSON completo del mundo.
// Event-sourcing ligero: el EventLog viaja íntegro (crónica + memorias +
// resúmenes diarios), y el estado del Rng permite continuar la simulación
// determinista exactamente donde se dejó.

import { Rng } from "./core/rng.ts";
import { EventLog, type GameEvent, type EpisodicMemory, type SemanticMemory, type DailySummary, type KeyEpisodeKind } from "./core/events.ts";
import type { WorldState, PendingReaction, DialogueLine } from "./sim/simulation.ts";
import type { Econ } from "./world/economy.ts";
import type { AmbientState } from "./world/ambience.ts";
import { Clock } from "./core/time.ts";
import { findLocation } from "./world/world.ts";
import type { HumanState } from "./human/human.ts";
import type { Relations } from "./human/relationships.ts";

interface SaveShape {
  version: 1;
  seed: number;
  rngState: number;
  clock: Clock;
  human: HumanState;
  relations: Relations;
  econ: Econ;
  ambience: AmbientState;
  log: {
    events: GameEvent[];
    memories: EpisodicMemory[];
    semantic: SemanticMemory;
    keyEpisodes: Record<KeyEpisodeKind, EpisodicMemory[]>;
    dailySummaries: DailySummary[];
  };
  habitCounts: Record<string, number>;
  whisperBias: Record<string, number> | null;
  pendingReactions: PendingReaction[];
  dialogue: DialogueLine[];
  ordersHeard: number;
  comfortsHeard: number;
  mocksHeard: number;
  discoveriesSeen: string[];
  deityWhisperHistory: WorldState["deityWhisperHistory"];
  lastDailyTick: number;
  lastAmbienceHour: number;
}

export function saveWorld(w: WorldState): string {
  const shape: SaveShape = {
    version: 1,
    seed: w.seed,
    rngState: w.rng.getState(),
    clock: w.clock,
    human: w.human,
    relations: w.relations,
    econ: w.econ,
    ambience: w.ambience,
    log: {
      events: w.log.events,
      memories: w.log.memories,
      semantic: w.log.semantic,
      keyEpisodes: w.log.keyEpisodes,
      dailySummaries: w.log.dailySummaries,
    },
    habitCounts: w.habitCounts,
    whisperBias: w.whisperBias,
    pendingReactions: w.pendingReactions,
    dialogue: w.dialogue,
    ordersHeard: w.ordersHeard,
    comfortsHeard: w.comfortsHeard,
    mocksHeard: w.mocksHeard,
    discoveriesSeen: w.discoveriesSeen,
    deityWhisperHistory: w.deityWhisperHistory,
    lastDailyTick: w.lastDailyTick,
    lastAmbienceHour: w.lastAmbienceHour,
  };
  return JSON.stringify(shape);
}

export function loadWorld(json: string): WorldState {
  const s = JSON.parse(json) as SaveShape;
  if (s.version !== 1) throw new Error(`Versión de guardado desconocida: ${s.version}`);
  const log = new EventLog();
  log.events = s.log.events ?? [];
  log.memories = s.log.memories ?? [];
  log.semantic = s.log.semantic ?? { professions: {}, technologies: {}, loci: {}, people: {} };
  log.keyEpisodes = s.log.keyEpisodes ?? { promesa: [], traicion: [], descubrimiento: [], logro: [] };
  log.dailySummaries = s.log.dailySummaries ?? [];

  const human = s.human;
  // Normalización de campos añadidos después de guardados antiguos.
  if (!human.exploredAt) human.exploredAt = {};
  if (human.whisperCharLimit === undefined) human.whisperCharLimit = 30;

  const w: WorldState = {
    seed: s.seed,
    clock: Object.assign(new Clock(), s.clock),
    human,
    relations: s.relations ?? {},
    econ: s.econ,
    ambience: s.ambience,
    log,
    habitCounts: s.habitCounts ?? {},
    whisperBias: s.whisperBias ?? null,
    pendingReactions: s.pendingReactions ?? [],
    dialogue: s.dialogue ?? [],
    ordersHeard: s.ordersHeard ?? 0,
    comfortsHeard: s.comfortsHeard ?? 0,
    mocksHeard: s.mocksHeard ?? 0,
    discoveriesSeen: s.discoveriesSeen ?? [],
    deityWhisperHistory: s.deityWhisperHistory ?? [],
    lastDailyTick: s.lastDailyTick ?? 0,
    lastAmbienceHour: s.lastAmbienceHour ?? 0,
    findLocation,
    rng: new Rng(1),
  };
  w.rng.setState(s.rngState);
  return w;
}
