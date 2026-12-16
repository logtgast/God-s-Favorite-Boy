// Reloj del mundo: 20 minutos REALES = 1 día de juego (escala canónica).
// El tiempo interno es "minuto de juego" (0..∞); el día son 1440 minutos.

export const MINUTES_PER_DAY = 1440;
export const REAL_MINUTES_PER_GAME_DAY = 20;

export class Clock {
  /** Minuto de juego absoluto. */
  t = 0;

  advance(minutes: number): void {
    this.t += Math.max(0, Math.round(minutes));
  }

  get day(): number {
    return Math.floor(this.t / MINUTES_PER_DAY);
  }

  get hourOfDay(): number {
    return Math.floor((this.t % MINUTES_PER_DAY) / 60);
  }

  get minuteOfDay(): number {
    return this.t % 60;
  }

  /** Minutos de juego que corresponden a un lapso real en ms. */
  static gameMinutesForRealMs(realMs: number): number {
    return Math.floor((realMs / 60_000 / REAL_MINUTES_PER_GAME_DAY) * MINUTES_PER_DAY);
  }

  static isNight(hourOfDay: number): boolean {
    return hourOfDay < 6 || hourOfDay >= 22;
  }
}

const MONTHS = ["primavera temprana", "primavera", "finales de primavera", "verano temprano", "pleno verano", "finales del verano", "otoño temprano", "otoño", "finales del otoño", "invierno temprano", "pleno invierno", "finales del invierno"];

export function formatGameDate(t: number): string {
  const day = Math.floor(t / MINUTES_PER_DAY);
  const hour = Math.floor((t % MINUTES_PER_DAY) / 60);
  const minute = t % 60;
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return `Día ${day + 1}, ${hh}:${mm}`;
}

export function seasonOf(day: number): string {
  return MONTHS[Math.floor(day / 30) % 12];
}
