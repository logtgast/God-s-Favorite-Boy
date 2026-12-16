// Economía personal: precios que derivan, ganar/gastar, deuda por crédito.

import { clamp } from "../core/rng.ts";
import type { Rng } from "../core/rng.ts";

export interface Econ {
  prices: {
    comida: number;
    agua: number;
    cerveza: number;
    alojamiento: number;
  };
}

export function createEcon(rng: Rng): Econ {
  return {
    prices: {
      comida: Math.round(rng.range(1.5, 3) * 100) / 100,
      agua: 0.1,
      cerveza: Math.round(rng.range(0.8, 1.6) * 100) / 100,
      alojamiento: Math.round(rng.range(2, 4) * 100) / 100,
    },
  };
}

/** Deriva diaria de precios: caravanas, cosechas, rumores. */
export function driftPrices(econ: Econ, rng: Rng): void {
  const drift = (v: number, pct: number, lo: number, hi: number) =>
    Math.round(clamp(v * rng.range(1 - pct, 1 + pct), lo, hi) * 100) / 100;
  econ.prices.comida = drift(econ.prices.comida, 0.12, 0.8, 6);
  econ.prices.cerveza = drift(econ.prices.cerveza, 0.08, 0.5, 3);
  econ.prices.alojamiento = drift(econ.prices.alojamiento, 0.06, 1, 8);
}

export function canAfford(money: number, debt: number, cost: number): boolean {
  if (money >= cost) return true;
  return cost <= money + 30 && debt < 50;
}

export function spend(h: { money: number; debt: number }, cost: number): void {
  if (h.money >= cost) {
    h.money = Math.round((h.money - cost) * 100) / 100;
  } else {
    const missing = cost - h.money;
    h.money = 0;
    h.debt = Math.round((h.debt + missing) * 100) / 100;
  }
}

export function earn(h: { money: number; debt: number }, amount: number): void {
  if (h.debt > 0) {
    const pay = Math.min(h.debt, amount);
    h.debt = Math.round((h.debt - pay) * 100) / 100;
    amount -= pay;
  }
  h.money = Math.round((h.money + amount) * 100) / 100;
}
