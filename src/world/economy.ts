// Economía personal: dinero, deuda, precios y transacciones. Base mínima;
// negocios/propiedades llegarán en fases posteriores.

export interface EconomyState {
  /** Precios base en monedas de cobre. */
  prices: {
    comida: number;
    comida_buena: number;
    bebida: number;
    cuarto_taberna: number;
    libro: number;
    herramienta: number;
  };
  transactions: Array<{ t: number; concept: string; amount: number }>;
}

export function createEconomy(): EconomyState {
  return {
    prices: {
      comida: 1.2,
      comida_buena: 3.5,
      bebida: 1.5,
      cuarto_taberna: 6,
      libro: 14,
      herramienta: 22,
    },
    transactions: [],
  };
}

export function pay(econ: EconomyState, human: { money: number; debt: number }, t: number, concept: string, amount: number): boolean {
  if (human.money < amount) {
    // Crédito de emergencia con la casa/tabernero (límite de fiado).
    if (human.debt > 50) return false;
    const credit = Math.min(amount - human.money, 30);
    if (credit <= 0) return false;
    human.money += credit;
    human.debt += credit * 1.2;
  }
  human.money -= amount;
  econ.transactions.push({ t, concept, amount: -amount });
  return true;
}

export function earn(econ: EconomyState, human: { money: number }, t: number, concept: string, amount: number): void {
  human.money += amount;
  econ.transactions.push({ t, concept, amount });
}

export function dailyExpenses(econ: EconomyState, human: { money: number }, t: number): number {
  // Gasto pasivo mínimo: manutención cuando come fuera y huidas de imprevistos.
  const cost = 0.8;
  human.money = Math.max(0, human.money - cost);
  econ.transactions.push({ t, concept: "manutención pasiva", amount: -cost });
  return cost;
}
