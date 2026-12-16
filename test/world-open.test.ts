// Tests del mundo abierto y la conversación deidad ⇄ humano.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, simulateDays, step, saveWorld, loadWorld, sendWhisper } from "../src/sim/simulation.ts";
import { ALL_ACTIONS } from "../src/sim/actions.ts";
import { LOCATIONS, travelMinutes, findLocation } from "../src/world/world.ts";
import { EVENTS } from "../src/world/ambience.ts";
import { classifyWhisper, beliefStage, beliefText } from "../src/human/dialogue.ts";

test("Clasificación de tonos de susurro", () => {
  assert.equal(classifyWhisper("trabaja duro hoy"), "orden");
  assert.equal(classifyWhisper("no estás solo"), "consuelo");
  assert.equal(classifyWhisper("patético, basura"), "burla");
  assert.equal(classifyWhisper("¿me oyes?"), "pregunta");
  assert.equal(classifyWhisper("..."), "misterio");
});

test("Catálogo de eventos: los emergentes están marcados para la IA futura", () => {
  assert.ok(EVENTS.length >= 14);
  const emergent = EVENTS.filter((e) => e.mode === "emergent");
  const scripted = EVENTS.filter((e) => e.mode === "scripted");
  assert.ok(emergent.length >= 8, "los sociales/espirituales deben ser emergentes");
  assert.ok(scripted.length >= 6, "clima/economía/casa son scripted");
  for (const e of EVENTS) assert.ok(["scripted", "emergent"].includes(e.mode));
});

test("Mapa: el mundo abierto existe y el centro urbano está en km 0", () => {
  assert.ok(LOCATIONS.length >= 18);
  const centro = findLocation("cuartos_servicio");
  assert.equal(centro.km, 0);
  const lejanas = LOCATIONS.filter((l) => l.km >= 10);
  assert.ok(lejanas.length >= 4, "debe haber zonas lejanas para explorar");
  const peligrosas = LOCATIONS.filter((l) => l.danger >= 4);
  assert.ok(peligrosas.length >= 3);
});

test("Duración de viaje: crece con la distancia y empeora con el clima", () => {
  const corto = travelMinutes("cuartos_servicio", "camino_real", "despejado");
  const largo = travelMinutes("cuartos_servicio", "puerto_fluvial", "despejado");
  assert.ok(largo > corto * 3, "18 km debe costar mucho más que 3 km");
  const lluvia = travelMinutes("cuartos_servicio", "camino_real", "lluvia");
  const tormenta = travelMinutes("cuartos_servicio", "camino_real", "tormenta");
  assert.ok(lluvia > corto);
  assert.ok(tormenta > lluvia);
});

test("Acciones: viajes a cada zona del mapa y exploración en zonas abiertas", () => {
  const travelIds = ALL_ACTIONS.filter((a) => a.id.startsWith("viajar_")).map((a) => a.id);
  assert.equal(travelIds.length, LOCATIONS.length, "cada zona debe ser alcanzable");
  const explorar = ALL_ACTIONS.find((a) => a.id === "explorar")!;
  assert.ok(explorar.locations.length >= 8);
  for (const locId of explorar.locations) assert.equal(findLocation(locId).outdoor, true);
});

test("Susurro → reacción retrasada → línea de diálogo y creencia evolutiva", () => {
  const w = createWorld({ seed: 11, human: { name: "T" } });
  assert.equal(w.dialogue.length, 0);
  const r = sendWhisper(w, "estoy contigo, no temas");
  assert.equal(r.accepted, true);
  assert.equal(w.dialogue.length, 0, "la reacción no es instantánea");
  assert.equal(w.pendingReactions.length, 1);

  step(w, 30);
  assert.ok(w.dialogue.length >= 1, "el humano procesa el susurro con retraso");
  const line = w.dialogue[w.dialogue.length - 1];
  assert.equal(line.who, "humano");
  assert.ok(line.text.length > 0);
  assert.ok(w.ordersHeard + w.comfortsHeard + w.mocksHeard >= 1);
});

test("Consuelos repetidos elevan la confianza y la etapa de creencia", () => {
  const w = createWorld({ seed: 21, human: { name: "T" } });
  const trust0 = w.human.deity.trust;
  for (let i = 0; i < 6; i++) {
    sendWhisper(w, "estoy aquí, descansa");
    step(w, 40);
  }
  assert.ok(w.human.deity.trust > trust0, "consolar debe caer bien");
  const stage = beliefStage({
    trust: w.human.deity.trust,
    devotion: w.human.deity.devotion,
    ordersHeard: w.ordersHeard,
    comfortsHeard: w.comfortsHeard,
    mocksHeard: w.mocksHeard,
  });
  const order = ["inicio", "escucha", "temor", "ordenes", "cuidado", "guia", "fe"];
  assert.ok(order.indexOf(stage) >= order.indexOf("cuidado"),
    `tras 6 consuelos esperaba cuidado o mejor, hubo ${stage}`);
  assert.ok(beliefText(stage).length > 0);
});

test("Burlas repetidas hunden la confianza y llevan a temor", () => {
  const w = createWorld({ seed: 33, human: { name: "T" } });
  for (let i = 0; i < 7; i++) {
    sendWhisper(w, "inútil, nadie te quiere");
    step(w, 40);
  }
  assert.ok(w.human.deity.trust < 0, "burlar debe caer mal");
  const stage = beliefStage({
    trust: w.human.deity.trust,
    devotion: w.human.deity.devotion,
    ordersHeard: w.ordersHeard,
    comfortsHeard: w.comfortsHeard,
    mocksHeard: w.mocksHeard,
  });
  assert.equal(stage, "temor");
});

test("Save/load conserva la conversación y las reacciones pendientes", () => {
  const w = createWorld({ seed: 44, human: { name: "T" } });
  sendWhisper(w, "¿me escuchas?");
  step(w, 30);
  const snap = saveWorld(w);
  const w2 = loadWorld(snap);
  assert.equal(w2.dialogue.length, w.dialogue.length);
  assert.equal(w2.pendingReactions.length, w.pendingReactions.length);
  if (w.dialogue.length > 0) {
    assert.equal(w2.dialogue[0].text, w.dialogue[0].text);
    assert.equal(w2.dialogue[0].kind, w.dialogue[0].kind);
  }
});

test("Determinismo: misma semilla y mismos susurros → misma conversación", () => {
  const run = () => {
    const w = createWorld({ seed: 55, human: { name: "T" } });
    for (const msg of ["trabaja", "no estás solo", "¿quién eres?"]) {
      sendWhisper(w, msg);
      step(w, 45);
    }
    return w.dialogue.map((d) => `${d.who}/${d.kind}/${d.text}`).join("|");
  };
  assert.equal(run(), run());
});

test("Vida larga: el humano sale del centro y pisa zonas del mundo abierto", () => {
  const w = createWorld({ seed: 42, human: { name: "A" } });
  simulateDays(w, 40);
  const cronicas = w.log.events.map((e) => e.description).join("\n");
  const salio = LOCATIONS.filter((l) => l.km > 0).some((l) => cronicas.includes(l.name));
  assert.ok(salio || w.human.locationId !== "cuartos_servicio",
    "en 40 días un humano con curiosidad debe moverse por el mundo");
});
