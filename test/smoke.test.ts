// Pruebas de humo del motor: invariantes que la base debe cumplir siempre.
// Ejecutar: node --test test/

import { test } from "node:test";
import assert from "node:assert/strict";
import { Rng } from "../src/core/rng.ts";
import { Clock, MINUTES_PER_DAY } from "../src/core/time.ts";
import { createWorld, simulateDays, step, saveWorld, loadWorld, sendWhisper, summary, catchUp } from "../src/sim/simulation.ts";
import { needUrgency, decayNeeds, createNeeds } from "../src/human/needs.ts";
import { aggregateMood, createEmotions, addEmotion, evaluateBreakdown, breakdownThreshold } from "../src/human/emotions.ts";
import { gainSkillXp, createSkills, addStudyHours } from "../src/human/skills.ts";
import { physicalPrimeFactor } from "../src/human/attributes.ts";
import { createHealth, annualDeathRisk } from "../src/human/health.ts";
import { decideNextAction } from "../src/sim/decision.ts";

test("RNG determinista: misma semilla, misma secuencia", () => {
  const a = new Rng(1234);
  const b = new Rng(1234);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
});

test("Reloj: escala 20 min reales = 1 día de juego", () => {
  assert.equal(Clock.gameMinutesForRealMs(20 * 60_000), 1440);
  assert.equal(Clock.gameMinutesForRealMs(10 * 60_000), 720);
  const c = new Clock(0);
  c.advance(1440 * 3 + 90);
  assert.equal(c.day, 3);
  assert.equal(c.hourOfDay, 1);
  assert.equal(c.minuteOfDay, 90);
});

test("Urgencia de necesidades: crece al decaer, se dispara en crisis", () => {
  assert.equal(needUrgency(100), 0);
  const half = needUrgency(50);
  const crisis = needUrgency(2);
  assert.ok(half > 0 && crisis > half * 3, `half=${half} crisis=${crisis}`);
});

test("Decay de necesidades respeta límites 0..100", () => {
  const n = createNeeds();
  decayNeeds(n, 48);
  for (const v of Object.values(n)) {
    assert.ok(v >= 0 && v <= 100, `valor fuera de rango: ${v}`);
  }
});

test("Decisión: el hambre crítica fuerza comer antes que socializar", () => {
  const w = createWorld({ seed: 7, human: { name: "T" } });
  w.human.locationId = "castillo_zeal";
  w.human.needs.hambre = 3;
  w.human.needs.social = 100;
  w.clock.t = 10 * 60;
  const ctx = {
    human: w.human, clock: w.clock, relations: w.relations, econ: w.econ,
    habitCounts: {}, whisperBias: null, rng: new Rng(1),
  };
  const choice = decideNextAction(ctx);
  assert.ok(["comer", "comer_bien"].includes(choice!.action.id), `eligió ${choice!.action.id}`);
});

test("Determinismo de la simulación: misma semilla => misma crónica", () => {
  const run = () => {
    const w = createWorld({ seed: 99, human: { name: "D" } });
    simulateDays(w, 10);
    return w.log.events.map((e) => `${e.t}|${e.type}`).join(";");
  };
  assert.equal(run(), run());
});

test("Save/load: el estado restaurado continúa sin perder eventos", () => {
  const w = createWorld({ seed: 5, human: { name: "S" } });
  simulateDays(w, 5);
  const eventsBefore = w.log.events.length;
  const snap = saveWorld(w);
  const w2 = loadWorld(snap);
  assert.equal(w2.clock.t, w.clock.t);
  assert.equal(w2.log.events.length, eventsBefore);
  assert.equal(w2.human.name, "S");
  const tBefore = w2.clock.t;
  step(w2, 120);
  assert.ok(w2.clock.t > tBefore);
  assert.ok(w2.log.events.length >= eventsBefore);
});

test("Catch-up: ausencia simulada avanza el reloj según la escala", () => {
  const w = createWorld({ seed: 3, human: { name: "C" } });
  const t0 = w.clock.t;
  // 20 min reales => 1440 min de juego => reloj avanza 1 día completo.
  catchUp(w, 20 * 60_000);
  const days = (w.clock.t - t0) / MINUTES_PER_DAY;
  assert.ok(days > 0.95 && days < 1.2, `días avanzados: ${days}`);
});

test("Susurros: límite de 30 caracteres y registro en el historial", () => {
  const w = createWorld({ seed: 11, human: { name: "W" } });
  const ok = sendWhisper(w, "trabaja");
  assert.ok(ok.accepted);
  assert.equal(w.deityWhisperHistory.length, 1);
  const rejected = sendWhisper(w, "x".repeat(31));
  assert.ok(!rejected.accepted);
});

test("Skills: sin estudio el ritmo cae a 1/3 y el nivel 3+ exige estudio", () => {
  const s1 = createSkills();
  const s2 = createSkills();
  const ctx = { aptitude: 50, age: 20, capacidadAprendizaje: 50 };
  gainSkillXp(s1, "comercio", 30, ctx);
  s2.comercio.studied = true;
  gainSkillXp(s2, "comercio", 30, ctx);
  // Misma entrada: el estudiado acumula ~3x el XP del no estudiado.
  assert.ok(s2.comercio.xp > s1.comercio.xp * 2.5, `estudiado=${s2.comercio.xp} no=${s1.comercio.xp}`);
  // Grind sin estudio formal: nunca supera el nivel 3.
  for (let i = 0; i < 500; i++) gainSkillXp(s1, "combate", 30, ctx);
  assert.ok(s1.combate.level <= 3, `nivel sin estudio: ${s1.combate.level}`);
  // Con horas de estudio formales (>=40) se desbloquea el nivel 4+.
  addStudyHours(s2, "combate", 50);
  assert.equal(s2.combate.studied, true);
  for (let i = 0; i < 500; i++) gainSkillXp(s2, "combate", 30, ctx);
  assert.ok(s2.combate.level > 3, `nivel con estudio: ${s2.combate.level}`);
});

test("Curva de edad: prime físico a los 30, declive a los 70", () => {
  assert.ok(physicalPrimeFactor(30) > physicalPrimeFactor(15));
  assert.ok(physicalPrimeFactor(30) > physicalPrimeFactor(70));
  assert.ok(physicalPrimeFactor(70) < 0.6);
});

test("Colapso mental: ánimo bajo produce estado alterado", () => {
  const emotions = createEmotions();
  addEmotion(emotions, "tristeza", 80);
  addEmotion(emotions, "estres", 70);
  const mood = aggregateMood({
    emotions, averageNeed: 30, compostura: 40, voluntad: 40, salud: 60,
  });
  const state = evaluateBreakdown(mood, emotions, breakdownThreshold(50));
  assert.notEqual(state, "ninguno");
});

test("Simulación larga (90 días): el humano sobrevive, come, duerme y trabaja", () => {
  const w = createWorld({
    seed: 42,
    human: {
      name: "L", personality: {
        motivations: { financiero: 55, conocimiento: 60 },
        traits: { diligencia: 60, curiosidad: 65 },
      },
    },
  });
  simulateDays(w, 90);
  const s = summary(w) as Record<string, unknown>;
  assert.equal(w.human.alive, true);
  assert.ok(w.human.ageYears > 15);
  const counts = w.habitCounts;
  assert.ok((counts["comer"] ?? 0) + (counts["comer_bien"] ?? 0) > 30, "debe comer regularmente");
  assert.ok((counts["dormir"] ?? 0) > 30, "debe dormir regularmente");
  assert.ok((counts["trabajar"] ?? 0) > 3, `debe trabajar algo: ${counts["trabajar"]}`);
  assert.ok(w.human.professionId !== null, "debe conseguir un oficio");
  assert.ok(w.log.events.length > 300);
});

test("Ciclo de vida extremo: la genética corta la vida o el riesgo sube", () => {
  const w = createWorld({ seed: 21, human: { name: "V" } });
  w.human.health = createHealth(20);
  w.human.ageYears = 70;
  const risk = annualDeathRisk(w.human.health, 70, 50);
  assert.ok(risk > 0.05, `riesgo esperado alto: ${risk}`);
});
