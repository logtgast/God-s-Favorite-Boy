// Reloj del mundo. Escala confirmada: 20 minutos reales = 1 día de juego.
// El reloj corre en MINUTOS DE JUEGO (unit = game-minute, 1440 por día).
// La simulación headless avanza en minutos de juego directamente; el catch-up
// convierte tiempo real ausente en minutos de juego con la misma escala.

export const MINUTES_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const MINUTES_PER_DAY = MINUTES_PER_HOUR * HOURS_PER_DAY; // 1440
export const REAL_MINUTES_PER_GAME_DAY = 20;
export const REAL_MS_PER_GAME_MINUTE = (REAL_MINUTES_PER_GAME_DAY * 60_000) / MINUTES_PER_DAY;

export interface ClockState {
  /** Minutos de juego totales transcurridos desde el inicio de la partida. */
  t: number;
}

export class Clock {
  /** Minutos de juego absolutos. */
  t: number;

  constructor(t = 0) {
    this.t = t;
  }

  get day(): number {
    return Math.floor(this.t / MINUTES_PER_DAY); // día 0 = primer día
  }

  get minuteOfDay(): number {
    return Math.floor(this.t % MINUTES_PER_DAY);
  }

  get hourOfDay(): number {
    return Math.floor(this.minuteOfDay / MINUTES_PER_HOUR);
  }

  get hourFraction(): number {
    return (this.t % MINUTES_PER_DAY) / MINUTES_PER_DAY;
  }

  advance(minutes: number): void {
    this.t += minutes;
  }

  /** Minutos de juego que equivalen a `realMs` de ausencia del proceso. */
  static gameMinutesForRealMs(realMs: number): number {
    return Math.floor(realMs / REAL_MS_PER_GAME_MINUTE);
  }

  /** Fracción 0..1 del día; 0 = medianoche. */
  static isNight(hourOfDay: number): boolean {
    return hourOfDay < 6 || hourOfDay >= 22;
  }

  toState(): ClockState {
    return { t: this.t };
  }

  static fromState(s: ClockState): Clock {
    return new Clock(s.t);
  }
}

export function formatGameDate(t: number): string {
  const c = new Clock(t);
  const hh = String(c.hourOfDay).padStart(2, "0");
  const mm = String(c.minuteOfDay % MINUTES_PER_HOUR).padStart(2, "0");
  return `Día ${c.day + 1} · ${hh}:${mm}`;
}
