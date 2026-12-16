// Marco memorial: TODO lo que el humano vive queda registrado con timestamp
// preciso y se consolida en memoria episódica, semántica y episodios clave.
// getRelevantContext es el puerto exacto de la IA local (budget de caracteres).

import type { Rng } from "./rng.ts";

export type EventCategory = "action" | "world" | "social" | "deity" | "health" | "death" | "skill" | "goal" | "econ";
export type KeyEpisodeKind = "promesa" | "traicion" | "descubrimiento" | "logro";

export interface GameEvent {
  t: number;
  category: EventCategory;
  type: string;
  description: string;
  /** -25..25 — impacto emocional; ≥8 entra a memoria episódica. */
  emotionalCharge?: number;
  /** Si viene, el evento se archiva además como episodio clave (nunca se poda). */
  keyKind?: KeyEpisodeKind;
  /** NPCs involucrados (para memoria episódica y contexto de relación). */
  people?: string[];
  data?: Record<string, string | number | boolean | null>;
}

export interface EpisodicMemory {
  t: number;
  description: string;
  /** 0..1 — relevancia; ordena el contexto y la poda. */
  relevance: number;
  people: string[];
  charge: number;
}

export interface SemanticMemory {
  professions: Record<string, string>;
  technologies: Record<string, string>;
  loci: Record<string, string>;
  people: Record<string, string>;
}

export interface DailySummary {
  day: number;
  text: string;
}

export type QueryType = "general" | "relacion" | "profesion" | "deidad" | "mundo";

export const MAX_CONTEXT_CHARS = 12000;

export class EventLog {
  events: GameEvent[] = [];
  memories: EpisodicMemory[] = [];
  semantic: SemanticMemory = { professions: {}, technologies: {}, loci: {}, people: {} };
  keyEpisodes: Record<KeyEpisodeKind, EpisodicMemory[]> = {
    promesa: [], traicion: [], descubrimiento: [], logro: [],
  };
  dailySummaries: DailySummary[] = [];

  push(e: GameEvent): void {
    this.events.push(e);
  }

  since(t: number): GameEvent[] {
    return this.events.filter((e) => e.t >= t);
  }

  learnSemantic(kind: keyof SemanticMemory, key: string, value: string): void {
    this.semantic[kind][key] = value;
  }

  /**
   * Consolidación diaria: eventos con carga emocional fuerte se vuelven
   * memorias episódicas con relevancia; los episodios clave se archivan
   * aparte y nunca se podan; el día se resume.
   */
  consolidateMemories(currentT: number, day: number): void {
    const pending = this.events.filter((e) =>
      e.emotionalCharge !== undefined
      && Math.abs(e.emotionalCharge) >= 8
      && !this.memories.some((m) => m.t === e.t && m.description === e.description),
    );
    for (const e of pending) {
      const memory: EpisodicMemory = {
        t: e.t,
        description: e.description,
        relevance: Math.min(1, Math.abs(e.emotionalCharge) / 25),
        people: e.people ?? [],
        charge: e.emotionalCharge,
      };
      this.memories.push(memory);
      if (e.keyKind) this.keyEpisodes[e.keyKind].push(memory);
    }
    if (!this.dailySummaries.some((d) => d.day === day)) {
      const dayEvents = this.events.filter((e) => e.t >= day * 1440 && e.t < (day + 1) * 1440);
      if (dayEvents.length > 0) {
        this.dailySummaries.push({ day, text: summarizeDay(dayEvents) });
      }
    }
    void currentT;
  }

  /**
   * Contexto para la IA: prioriza episódicas por tipo de consulta, añade
   * resúmenes recientes y hechos importantes; recorta al budget de chars.
   */
  getRelevantContext(queryType: QueryType, clockT: number, charsLimit = MAX_CONTEXT_CHARS): string {
    const parts: string[] = [];

    if (queryType === "profesion") {
      parts.push("Oficios conocidos: " + JSON.stringify(this.semantic.professions));
    } else if (queryType === "relacion") {
      parts.push("Gente conocida: " + JSON.stringify(this.semantic.people));
    } else if (queryType === "deidad") {
      const deityEvents = this.events.filter((e) => e.category === "deity").slice(-12);
      parts.push(deityEvents.map((e) => e.description).join(" | "));
    }

    const relevant = rankMemories(this, queryType, clockT).slice(0, 5);
    for (const m of relevant) {
      parts.push(m.description);
    }

    const recent = this.events.slice(-10).map((e) => e.description);
    parts.push(...recent);

    const keys = [...this.keyEpisodes.promesa.slice(-2), ...this.keyEpisodes.traicion.slice(-2)];
    for (const k of keys) parts.push("(importante) " + k.description);

    let out = "";
    for (const p of parts) {
      if (out.length + p.length > charsLimit) break;
      out += (out ? "\n" : "") + p;
    }
    return out;
  }
}

function rankMemories(log: EventLog, queryType: QueryType, clockT: number): EpisodicMemory[] {
  const recency = (m: EpisodicMemory) => 1 - Math.min(1, (clockT - m.t) / (1440 * 60));
  return [...log.memories]
    .map((m) => {
      let score = m.relevance * 0.6 + recency(m) * 0.4;
      if (queryType === "relacion" && m.people.length > 0) score += 0.3;
      if (queryType === "deidad" && /voz|deidad|dios|susurr/i.test(m.description)) score += 0.3;
      return { m, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.m);
}

export function summarizeDay(events: GameEvent[]): string {
  const strong = events.filter((e) => Math.abs(e.emotionalCharge ?? 0) >= 4).slice(0, 3);
  if (strong.length === 0) return events.length > 0 ? events[events.length - 1].description : "Un día sin nada digno de nota.";
  return strong.map((e) => e.description).join(" ");
}

export function randomPersonName(rng: Rng): string {
  const first = ["Marta", "Bruno", "Elia", "Tomás", "Vera", "Oleg", "Nina", "Ciro", "Alba", "Fedor", "Lina", "Gaspar"];
  const last = ["del Río", "Cendra", "Vela", "Duarte", "Salas", "Miró", "Ferrer", "Bastida"];
  return `${rng.pick(first)} ${rng.pick(last)}`;
}
