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

export class EventLog {
  events: GameEvent[] = [];
  memories: EpisodicMemory[] = [];

  push(e: GameEvent): void {
    this.events.push(e);
  }

  since(t: number): GameEvent[] {
    return this.events.filter((e) => e.t >= t);
  }

  last(): GameEvent | undefined {
    return this.events[this.events.length - 1];
  }

  /**
   * Consolidación de recuerdos (fase 1, mecánica pura):
   * agrupa eventos con carga emocional fuerte en memorias episódicas.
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
        this.memories.push({
          t: e.t,
          summary: e.description,
          emotionalCharge: e.emotionalCharge,
          sourceEventTypes: [e.type],
        });
      }
    }
    // Decay natural: memorias antiguas se atenúan pero nunca desaparecen.
    for (const m of this.memories) {
      const ageDays = (currentT - m.t) / 1440;
      if (ageDays > 30) {
        m.emotionalCharge *= 0.95;
      }
    }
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
}
