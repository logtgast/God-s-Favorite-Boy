// Tests del sistema de ambiente: el mundo cambia con el tiempo sin que nadie
// actúe, los eventos suben/bajan indicadores y alcanzan al humano.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAmbience, tickAmbience, seasonOf, WEATHER_COMFORT_DRAIN } from "../src/world/ambience.ts";
import type { AmbientState } from "../src/world/ambience.ts";
import { createWorld, simulateDays, saveWorld, loadWorld } from "../src/sim/simulation.ts";

function fakeRngAlways() {
  return {
    next: () => 0,
    chance: () => true,
    range: (lo: number, _hi: number) => lo,
    pick: <T,>(arr: T[]): T => arr[0],
    gauss: (_m: number, _s: number) => 0,
    int: (lo: number, _hi: number) => lo,
  };
}

test("Estaciones: ciclo de 4 por año", () => {
  assert.equal(seasonOf(0), "primavera");
  assert.equal(seasonOf(100), "verano");
  assert.equal(seasonOf(200), "otono");
  assert.equal(seasonOf(300), "invierno");
  assert.equal(seasonOf(365), "primavera");
});

test("El clima drena el confort: tormenta más que despejado", () => {
  assert.ok(WEATHER_COMFORT_DRAIN.tormenta > WEATHER_COMFORT_DRAIN.lluvia);
  assert.ok(WEATHER_COMFORT_DRAIN.lluvia > WEATHER_COMFORT_DRAIN.despejado);
});

test("tickAmbience: los eventos disparan y alcanzan al humano (rng ama el caos)", () => {
  const amb: AmbientState = createAmbience();
  const emotions: Record<string, number> = { miedo: 0, ansiedad: 0, alegria: 0, tristeza: 0 };
  const host = {
    ambience: amb,
    rng: fakeRngAlways(),
    human: { locationId: "mercado_este", emotions, stress: 0 },
    econ: { prices: { comida: 1.2, bebida: 1.5 } },
    clock: { t: 10 * 60, day: 5, hourOfDay: 10 },
    log: { push: (_e: unknown) => {} },
  } as unknown as Parameters<typeof tickAmbience>[0];

  const r = tickAmbience(host);
  // Con chance() siempre true, todos los eventos cuya probabilidad evalúe a
  // >0 a las 10h ocurren; al menos varios de ellos.
  assert.ok(r.events.length >= 4, `eventos: ${r.events.length}`);
  assert.ok(amb.rumorMercado > 0, "los rumores suben");
  assert.ok(amb.tensionCallejera > 0, "la tensión sube");
  assert.ok(amb.presenciaDivina > 0, "la presencia divina sube");
  // El humano está en el mercado: los eventos locales le afectan.
  assert.ok(r.humanAffected);
  assert.ok(emotions.miedo > 0 || emotions.alegria > 0, "emociones movidas por el mundo");
  assert.ok(host.human.stress > 0, "el mundo estresa sin que nadie haga nada");
});

test("Ambiente determinista: misma semilla => mismo mundo y misma crónica", () => {
  const run = () => {
    const w = createWorld({ seed: 77 });
    simulateDays(w, 30);
    return {
      worldEvents: w.log.events.filter((e) => e.category === "world").map((e) => `${e.t}|${e.type}`).join(";"),
      animo: w.ambience.animoCastillo.toFixed(2),
      clima: w.ambience.weather,
      precio: w.econ.prices.comida.toFixed(3),
    };
  };
  assert.deepEqual(run(), run());
});

test("El mundo vive solo: 60 días sin interacción generan eventos de mundo", () => {
  const w = createWorld({ seed: 42 });
  const t0 = w.clock.t;
  simulateDays(w, 60);
  const worldEvents = w.log.events.filter((e) => e.category === "world");
  assert.ok(worldEvents.length >= 2, `eventos de mundo en 60 días: ${worldEvents.length}`);
  assert.ok(w.clock.t > t0);
  // Los indicadores derivaron de sus valores iniciales.
  const drifted = w.ambience.rumorMercado !== 5 || w.ambience.tensionCallejera !== 5
    || w.ambience.animoCastillo !== 10 || w.ambience.weather !== "despejado";
  assert.ok(drifted, "los indicadores del mundo derivan con el tiempo");
});

test("El ambiente sobrevive al save/load", () => {
  const w = createWorld({ seed: 9 });
  simulateDays(w, 15);
  const snap = JSON.parse(saveWorld(w));
  const w2 = loadWorld(JSON.stringify(snap));
  assert.equal(w2.ambience.weather, w.ambience.weather);
  assert.equal(w2.ambience.animoCastillo.toFixed(2), w.ambience.animoCastillo.toFixed(2));
  // Y un guardado antiguo sin ambiente se normaliza.
  delete snap.ambience;
  const w3 = loadWorld(JSON.stringify(snap));
  assert.equal(w3.ambience.weather, "despejado");
});
