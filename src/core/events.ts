// Registro canónico de acontecimientos + memorias episódicas con carga emocional.
// El EventLog es la fuente de verdad de la partida (decisión de diseño): la
// recuperación tras ausencia reconstruye cronológicamente a partir de aquí.
// La estructura episódica ya está pensada para la IA de memoria futura.

export type EventCategory =
  | "birth"
  | "need"
  | "action"
  | "social"
  | "economic"
  | "health"
  | "skill"
  | "goal"
  | "deity"
  | "world"
  | "death";

export interface GameEvent {
  /** Minuto de juego absoluto. */
  t: number;
  category: EventCategory;
  /** Clave estable para deduplicación/estadística. */
  type: string;
  description: string;
  /** Carga emocional -100..100 (negativa = trauma). 0 = neutro. */
  emotionalCharge?: number;
  /** Si aplica, episodeo clave al que pertenece (para el marco memorial). */
  keyKind?: "promesa" | "traicion" | "descubrimiento";
  data?: Record<string, unknown>;
}

/** Recuerdo consolidado: resumen que conserva carga emocional y frases clave. */
export interface EpisodicMemory {
  t: number;
  summary: string;
  emotionalCharge: number;
  /** Eventos de origen (índices en el log) para trazabilidad. */
  sourceEventTypes: string[];
  /** Verbatim: frases importantes que no deben perderse jamás. */
  verbatim?: string[];
}

/** Conocimiento consolidado (memoria semántica, no episódica). */
export interface SemanticMemory {
  professions: Record<string, string>;
  technologies: Record<string, string>;
  loci: Record<string, string>;
}

export type KeyEpisodeKind = "promesa" | "traicion" | "descubrimiento";

/** Resumen mecánico de un día de juego (la IA lo sustituirá después). */
export interface DailySummary {
  day: number;
  t: number;
  summary: string;
}

/** Presupuesto de caracteres para el contexto activo de la IA futura. */
export const MAX_CONTEXT_CHARS = 12000;

export class EventLog {
  events: GameEvent[] = [];
  memories: EpisodicMemory[] = [];
  semantic: SemanticMemory = { professions: {}, technologies: {}, loci: {} };
  keyEpisodes: Record<KeyEpisodeKind, EpisodicMemory[]> = {
    promesa: [], traicion: [], descubrimiento: [],
  };
  dailySummaries: DailySummary[] = [];

  push(e: GameEvent): void {
    this.events.push(e);
  }

  since(t: number): GameEvent[] {
    return this.events.filter((e) => e.t >= t);
  }

  last(): GameEvent | undefined {
    return this.events[this.events.length - 1];
  }

  /** Registra conocimiento semántico (hechos estables, no episodios). */
  learnSemantic(kind: keyof SemanticMemory, key: string, value: string): void {
    this.semantic[kind][key] = value;
  }

  /**
   * Consolidación de recuerdos (fase 1, mecánica pura):
   * agrupa eventos con carga emocional fuerte en memorias episódicas,
   * enruta los episodios clave a su colección y resume el día.
   * La IA sustituirá el resumen por generaciones semánticas más adelante.
   */
  consolidateMemories(currentT: number): void {
    const pending = this.events.filter((e) => {
      if (e.emotionalCharge === undefined) return false;
      if (Math.abs(e.emotionalCharge) < 8) return false;
      return currentT - e.t <= 1440 * 7; // última semana de juego
    });
    for (const e of pending) {
      const exists = this.memories.some(
        (m) => m.t === e.t && m.summary === e.description,
      );
      if (!exists) {
        const memory: EpisodicMemory = {
          t: e.t,
          summary: e.description,
          emotionalCharge: e.emotionalCharge,
          sourceEventTypes: [e.type],
        };
        this.memories.push(memory);
        if (e.keyKind) {
          const bucket = this.keyEpisodes[e.keyKind];
          if (!bucket.some((m) => m.t === e.t && m.summary === e.description)) {
            bucket.push(memory);
          }
        }
      }
    }
    // Decay natural: memorias antiguas se atenúan pero nunca desaparecen.
    for (const m of this.memories) {
      const ageDays = (currentT - m.t) / 1440;
      if (ageDays > 30) {
        m.emotionalCharge *= 0.95;
      }
    }
    this.summarizeDay(currentT);
  }

  /** Resumen mecánico del día que termina: picos emocionales + balance. */
  private summarizeDay(currentT: number): void {
    // El día a resumir es el del último evento registrado (la consolidación
    // puede correr a mitad del día siguiente).
    const lastEvent = this.events[this.events.length - 1];
    if (!lastEvent) return;
    const day = Math.floor(lastEvent.t / 1440);
    if (this.dailySummaries.some((d) => d.day === day)) return;
    const dayEvents = this.events.filter((e) => Math.floor(e.t / 1440) === day);
    if (dayEvents.length === 0) return;
    const notable = [...dayEvents]
      .filter((e) => e.emotionalCharge !== undefined)
      .sort((a, b) => Math.abs(b.emotionalCharge ?? 0) - Math.abs(a.emotionalCharge ?? 0))
      .slice(0, 3)
      .map((e) => e.description);
    const byType = new Map<string, number>();
    for (const e of dayEvents) byType.set(e.type, (byType.get(e.type) ?? 0) + 1);
    const tally = [...byType.entries()].filter(([, n]) => n > 1)
      .map(([k, n]) => `${k}×${n}`).join(", ");
    const summary = notable.join(" · ") + (tally ? ` (${tally})` : "");
    this.dailySummaries.push({ day, t: currentT, summary });
    if (this.dailySummaries.length > 60) this.dailySummaries.shift();
  }

  /** Recuerdos más relevantes para el momento actual (para futuro contexto de IA). */
  salientMemories(currentT: number, limit = 10): EpisodicMemory[] {
    return [...this.memories]
      .map((m) => ({
        m,
        salience:
          Math.abs(m.emotionalCharge) /
          (1 + (currentT - m.t) / (1440 * 30)),
      }))
      .sort((a, b) => b.salience - a.salience)
      .slice(0, limit)
      .map((x) => x.m);
  }

  /**
   * Contexto relevante para la IA futura, priorizado por tipo de consulta y
   * truncado al presupuesto de caracteres. Determinista, sin dependencias.
   */
  getRelevantContext(
    currentT: number,
    queryType: "general" | "relacion" | "profesion" | "deidad" = "general",
    charsLimit: number = MAX_CONTEXT_CHARS,
  ): string {
    const parts: string[] = [];

    // 1. Episodios clave: promesas, traiciones y descubrimientos nunca se recortan primero.
    for (const kind of Object.keys(this.keyEpisodes) as KeyEpisodeKind[]) {
      for (const m of this.keyEpisodes[kind].slice(-5)) {
        parts.push(`[${kind}] ${m.summary}`);
      }
    }

    // 2. Memorias salientes según la consulta.
    const salient = this.salientMemories(currentT, queryType === "relacion" ? 15 : 10);
    for (const m of salient) {
      parts.push(`(día ${Math.floor(m.t / 1440)}) ${m.summary}`);
    }

    // 3. Hechos semánticos.
    const sem = this.semantic;
    const facts = [
      ...Object.entries(sem.professions).map(([k, v]) => `oficio: ${k} — ${v}`),
      ...Object.entries(sem.technologies).map(([k, v]) => `sabe: ${k} — ${v}`),
      ...Object.entries(sem.loci).map(([k, v]) => `lugar: ${k} — ${v}`),
    ];
    parts.push(...facts);

    // 4. Eventos recientes (los primeros recortados si sobra poco espacio).
    const recent = this.events.slice(-10);
    for (const e of recent) {
      parts.push(`${formatT(e.t)} ${e.description}`);
    }

    // 5. Resúmenes diarios recientes.
    for (const d of this.dailySummaries.slice(-7)) {
      parts.push(`resumen día ${d.day}: ${d.summary}`);
    }

    let out = "";
    for (const p of parts) {
      if (out.length + p.length + 1 > charsLimit) break;
      out += (out ? "\n" : "") + p;
    }
    return out;
  }
}

function formatT(t: number): string {
  const day = Math.floor(t / 1440) + 1;
  const minutesOfDay = t % 1440;
  const hh = String(Math.floor(minutesOfDay / 60)).padStart(2, "0");
  const mm = String(minutesOfDay % 60).padStart(2, "0");
  return `día ${day} ${hh}:${mm} —`;
}
