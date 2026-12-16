// Tests de las mecánicas de la especificación extendida: derivados, traits,
// transiciones emocionales, estrés, emergencias, relaciones de 10 ejes,
// marco memorial, mortalidad natural, horizontes de meta e interrupción.

import { test } from "node:test";
import assert from "node:assert/strict";
import { computeDerived } from "../src/human/attributes.ts";
import type { BaseAttributes } from "../src/human/attributes.ts";
import { createPersonality } from "../src/human/personality.ts";
import { createEmotions, addEmotion, emotionImpulses } from "../src/human/emotions.ts";
import { createNeeds, severeNeeds, requiredEmergencyAction } from "../src/human/needs.ts";
import { createRelation, applyRelationEvent } from "../src/world/world.ts";
import { EventLog, MAX_CONTEXT_CHARS } from "../src/core/events.ts";
import { annualDeathRisk, createHealth } from "../src/human/health.ts";
import { createWorld, step, summary } from "../src/sim/simulation.ts";
import { scoreAction, considerInterrupt } from "../src/sim/decision.ts";
import type { DecisionContext } from "../src/sim/decision.ts";
import { ALL_ACTIONS } from "../src/sim/actions.ts";
import { Rng } from "../src/core/rng.ts";
import { Clock } from "../src/core/time.ts";

const BASE: BaseAttributes = {
  fuerza: 45, vigor: 50, agilidad: 60, destreza: 55, constitucion: 50,
  wit: 60, compostura: 48, memoria: 50, concentracion: 46, inteligencia: 50,
  percepcion: 30, voluntad: 47, disciplina: 44,
  carisma: 50, encanto: 49, sociabilidad: 52,
  libido: 55,
};

test("Derivados nuevos: velocidad de acción y fortuna con inversa de percepción", () => {
  const d = computeDerived(BASE, 25);
  assert.equal(d.velocidadAccion, (60 + 55 + 25) / 3);
  assert.ok(d.fortuna > 50, `percepción baja => más fortuna: ${d.fortuna}`);
  const d2 = computeDerived({ ...BASE, percepcion: 90 }, 25);
  assert.ok(d2.fortuna < d.fortuna);
});

test("Traits y valores nuevos existen con default 50", () => {
  const p = createPersonality({}, {}, {});
  for (const k of ["pereza", "cobardia", "altruismo", "egoismo", "arrogancia"] as const) {
    assert.equal(p.traits[k], 50);
  }
  for (const k of ["moralidad", "justicia"] as const) {
    assert.equal(p.values[k], 50);
  }
});

test("Transiciones emocionales: tristeza drena alegría, ansiedad castiga disciplina, ira impulsa", () => {
  const e = createEmotions();
  addEmotion(e, "tristeza", 85);
  addEmotion(e, "ansiedad", 95);
  addEmotion(e, "ira", 75);
  const imp = emotionImpulses(e, 40);
  assert.equal(imp.alegriaDrainPerHour, 2);
  assert.equal(imp.disciplinaPenalty, 25);
  assert.equal(imp.impulsive, true);
  const calm = emotionImpulses(createEmotions(), 60);
  assert.equal(calm.alegriaDrainPerHour, 0);
  assert.equal(calm.disciplinaPenalty, 0);
  assert.equal(calm.impulsive, false);
});

test("Estrés: necesidades críticas lo acumulan; cubiertas lo disipan", () => {
  const w = createWorld({ seed: 5 });
  w.human.needs.hambre = 5;
  w.human.needs.energia = 5;
  w.human.stress = 0;
  step(w, 60);
  assert.ok(w.human.stress > 0, `estrés tras hambre crítica: ${w.human.stress}`);
  assert.ok(w.human.health.salud < 90, "la salud también sufre");
  const w2 = createWorld({ seed: 5 });
  w2.human.stress = 80;
  w2.human.needs.hambre = 90;
  w2.human.needs.energia = 90;
  step(w2, 60);
  assert.ok(w2.human.stress < 80, `estrés debe bajar: ${w2.human.stress}`);
});

test("Emergencias: necesidades severas exigen su acción y aparecen en el mapa", () => {
  const needs = createNeeds();
  assert.deepEqual(severeNeeds(needs), []);
  needs.sed = 5;
  needs.higiene = 10;
  const severe = severeNeeds(needs);
  assert.ok(severe.includes("sed") && severe.includes("higiene"));
  const action = requiredEmergencyAction(needs);
  assert.ok(action === "beber_agua" || action === "higiene");
});

test("Relaciones: la traición hunde confianza, cria odio y puede convivir con amistad", () => {
  const rels = { npc_x: createRelation({ amistad: 70 }) };
  applyRelationEvent(rels, "npc_x", "traicion", 5);
  const r = rels["npc_x"];
  assert.equal(r.confianza, -15);
  assert.equal(r.odio, 5);
  assert.ok(r.resentimiento > 0);
  applyRelationEvent(rels, "npc_x", "traicion", 8);
  assert.equal(rels["npc_x"].odio, 13);
  // Sentimientos contrapuestos: mucha amistad y mucho odio a la vez.
  rels["npc_x"].odio = 60;
  applyRelationEvent(rels, "npc_x", "fidelidad", 1);
  assert.equal(rels["npc_x"].sentimientosContrapuestos, true);
});

test("Fidelidad y heroismo suben sus ejes; el odio nunca es negativo", () => {
  const rels = {};
  applyRelationEvent(rels as never, "npc_y", "heroismo", 3);
  const r = (rels as Record<string, ReturnType<typeof createRelation>>)["npc_y"];
  assert.equal(r.admiracion, 6);
  assert.equal(r.respeto, 3);
  const rels2 = { npc_z: createRelation({ odio: 2 }) };
  applyRelationEvent(rels2, "npc_z", "fidelidad", 4);
  assert.equal(rels2["npc_z"].odio, 2);
});

test("Marco memorial: episodios clave, semántica y contexto limitado a 12000 chars", () => {
  const log = new EventLog();
  log.push({
    t: 100, category: "goal", type: "promesa",
    description: "Prometió volver por su hermana.", emotionalCharge: 20, keyKind: "promesa",
  });
  log.push({
    t: 200, category: "social", type: "encuentro",
    description: "Discutió con Bren.", emotionalCharge: -15, keyKind: "traicion",
  });
  log.learnSemantic("professions", "apaniguado", "Apaniguado de mercado");
  log.consolidateMemories(1500);
  assert.equal(log.keyEpisodes.promesa.length, 1);
  assert.equal(log.keyEpisodes.traicion.length, 1);
  assert.equal(log.dailySummaries.length, 1);
  const ctx = log.getRelevantContext(1500, "general");
  assert.ok(ctx.length <= MAX_CONTEXT_CHARS);
  assert.ok(ctx.includes("Prometió volver"), "los episodios clave van primero");
  assert.ok(ctx.includes("apaniguado"), "la memoria semántica entra en el contexto");
});

test("Mortalidad natural: desde los 55 la fórmula del diseño manda", () => {
  const healthy = createHealth(80);
  const r40 = annualDeathRisk(healthy, 40, 50);
  const r60 = annualDeathRisk(healthy, 60, 50);
  const r80 = annualDeathRisk(healthy, 80, 50);
  assert.ok(r40 < 0.01, `a los 40 el riesgo es bajo: ${r40}`);
  assert.ok(r60 > r40);
  assert.ok(r80 > r60);
  // P(60, CON 50) = 10^2.2/10000 × 1.5 ≈ 0.0238
  assert.ok(Math.abs(r60 - 0.0238) < 0.002);
  const sick = createHealth(80);
  sick.salud = 30;
  assert.ok(annualDeathRisk(sick, 60, 50) > r60 * 1.4, "la enfermedad agrava");
});

test("Horizonte de metas: inmediata pesa más que largo en la decisión", () => {
  const build = (horizon: "inmediata" | "largo") => {
    const w = createWorld({ seed: 11 });
    w.human.personality.goals = [{
      id: "g", kind: "riqueza", description: "x", priority: 80, progress: 0, horizon,
    }];
    const ctx: DecisionContext = {
      human: w.human, clock: w.clock, relations: w.relations, econ: w.econ,
      habitCounts: {}, whisperBias: null, rng: new Rng(1),
    };
    const action = ALL_ACTIONS.find((a) => a.id === "trabajar")!;
    return scoreAction(ctx, action).breakdown.objetivos;
  };
  assert.ok(build("inmediata") > build("largo"));
});

test("Regla de compromiso: emergencia interrumpe incluso acciones no interrumpibles", () => {
  const w = createWorld({ seed: 3 });
  w.human.needs.sed = 3;
  w.clock.t = 12 * 60; // mediodía: beber_agua está disponible
  const ctx: DecisionContext = {
    human: w.human, clock: w.clock, relations: w.relations, econ: w.econ,
    habitCounts: {}, whisperBias: null, rng: new Rng(1),
  };
  const interrupt = considerInterrupt(ctx, "dormir");
  assert.ok(interrupt, "la sed crítica interrumpe el sueño");
  assert.equal(interrupt!.action.id, "beber_agua");
});

test("La pereza reduce el atractivo del esfuerzo sostenido", () => {
  const build = (pereza: number) => {
    const w = createWorld({ seed: 7 });
    w.human.personality.traits.pereza = pereza;
    const ctx: DecisionContext = {
      human: w.human, clock: w.clock, relations: w.relations, econ: w.econ,
      habitCounts: {}, whisperBias: null, rng: new Rng(1),
    };
    const action = ALL_ACTIONS.find((a) => a.id === "estudiar")!;
    return scoreAction(ctx, action).breakdown.traits;
  };
  assert.ok(build(90) < build(10));
});

test("Summary expone estrés, episodios clave y relaciones contrapuestas", () => {
  const w = createWorld({ seed: 2 });
  const s = summary(w) as Record<string, unknown>;
  assert.ok("estres" in s);
  assert.ok("episodios_clave" in s);
  assert.ok("relaciones_contrapuestas" in s);
});
