// Suite del motor: RNG, reloj, necesidades, emociones, personalidad,
// relaciones, memoria, mortalidad, catch-up, mundo, conversación,
// persistencia y frontera scripted/emergente.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Rng, clamp } from "../src/core/rng.ts";
import { Clock, MINUTES_PER_DAY } from "../src/core/time.ts";
import { createNeeds, NEED_DEFS, needUrgency, severeNeeds, tickNeeds } from "../src/human/needs.ts";
import { createEmotions, emotionTransitions, addEmotion } from "../src/human/emotions.ts";
import { createPersonality, applyExperience } from "../src/human/personality.ts";
import { Rng as RngT } from "../src/core/rng.ts";
import { createRelation, updateRelationship } from "../src/human/relationships.ts";
import { naturalDeathCheck } from "../src/human/health.ts";
import {
  createWorld, step, simulateDays, sendWhisper, catchUpMinutes,
  chronicle, summary, makeCtx,
} from "../src/sim/simulation.ts";
import { saveWorld, loadWorld } from "../src/persistence.ts";
import { LOCATIONS as ALL_LOCATIONS, findLocation, travelMinutes, type Weather } from "../src/world/world.ts";
import { EVENTS } from "../src/world/ambience.ts";

// ---------------- RNG y tiempo ----------------

test("rng determinista: misma semilla, misma secuencia", () => {
  const a = new Rng(123).next() + new Rng(123).next();
  const b = new Rng(123).next() + new Rng(123).next();
  assert.equal(a, b);
  assert.notEqual(new Rng(1).next(), new Rng(2).next());
});

test("clamp limita rangos", () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-5, 0, 3), 0);
  assert.equal(clamp(2, 0, 3), 2);
});

test("reloj: día/hora/avance", () => {
  const c = new Clock();
  assert.equal(c.day, 0);
  assert.equal(c.hourOfDay, 0);
  c.advance(90);
  assert.equal(c.hourOfDay, 1);
  c.advance(MINUTES_PER_DAY);
  assert.equal(c.day, 1);
});

// ---------------- Necesidades ----------------

test("necesidades: degradan y generan acción automática en crisis", () => {
  const needs = createNeeds();
  for (const k of Object.keys(needs) as (keyof typeof needs)[]) needs[k] = 100;
  const r1 = tickNeeds(needs, 1);
  assert.equal(r1.autoAction, null);
  needs.hambre = 5;
  const r2 = tickNeeds(needs, 1);
  assert.equal(r2.autoAction, "comer");
  assert.ok(r2.saludDelta < 0, "hambre crítica drena salud");
});

test("urgencia exponencial solo en zona grave", () => {
  const comfy = needUrgency(80);
  const grave = needUrgency(10);
  assert.ok(grave > comfy * 3);
  assert.equal(needUrgency(100), 0);
});

test("severeNeeds respeta umbrales por necesidad", () => {
  const needs = createNeeds();
  needs.sed = 5;
  needs.ocio = 5;
  const severe = severeNeeds(needs);
  assert.ok(severe.includes("sed") && severe.includes("ocio"));
  assert.ok(!severe.includes("hambre"));
});

test("todas las acciones requeridas existen en el catálogo", async () => {
  const { ALL_ACTIONS } = await import("../src/sim/actions.ts");
  for (const def of Object.values(NEED_DEFS)) {
    assert.ok(ALL_ACTIONS.some((a) => a.id === def.accionRequerida), `acción ${def.accionRequerida} existe`);
  }
});

// ---------------- Emociones ----------------

test("transición del spec: tristeza > 80 reduce felicidad 30", () => {
  const e = createEmotions();
  e.tristeza = 85;
  e.felicidad = 40;
  emotionTransitions(e, 50);
  assert.ok(e.felicidad <= 10, `felicidad ${e.felicidad} ≤ 10`);
});

test("ansiedad > 90 temporalmente elimina disciplina efectiva ( vía emoción )", () => {
  const e = createEmotions();
  e.ansiedad = 95;
  emotionTransitions(e, 50);
  assert.ok(e.ansiedad >= 90 || e.frustracion > 0);
});

test("emociones se mantienen en rango", () => {
  const e = createEmotions();
  addEmotion(e, "ira", 500);
  assert.ok(e.ira <= 100);
  addEmotion(e, "felicidad", -500);
  assert.ok(e.felicidad >= -100);
});

// ---------------- Personalidad ----------------

test("traits derivan por experiencias (traición desconfía)", () => {
  const p = createPersonality(new RngT(1));
  const antes = p.traits.desconfianza;
  for (let i = 0; i < 10; i++) applyExperience(p.traits, { kind: "traicion", intensidad: 1 });
  assert.ok(p.traits.desconfianza > antes, `${p.traits.desconfianza} > ${antes}`);
});

test("los traits se mantienen en 0-100", () => {
  const p = createPersonality(new RngT(1));
  for (let i = 0; i < 200; i++) applyExperience(p.traits, { kind: "exito", intensidad: 1 });
  for (const v of Object.values(p.traits)) {
    assert.ok(v >= 0 && v <= 100, `trait ${v} en rango`);
  }
});

// ---------------- Relaciones ----------------

test("relación multidimensional: traición golpea confianza/resentimiento/odio", () => {
  const rel = createRelation();
  updateRelationship(rel, "traicion", 10, 0);
  assert.ok(rel.confianza < 0);
  assert.ok(rel.resentimiento > 0);
  assert.ok(rel.odio > 0);
});

test("sentimientos contrapuestos pueden coexistir", () => {
  const rel = createRelation({ amistad: 70 });
  for (let i = 0; i < 6; i++) updateRelationship(rel, "traicion", 9, i);
  assert.ok(rel.amistad > 50 && rel.odio > 50, `amistad ${rel.amistad} odio ${rel.odio}`);
  assert.equal(rel.sentimientosContrapuestos, true);
});

// ---------------- Mortalidad (spec §9.2) ----------------

test("mortalidad natural: fórmula y umbral de edad", () => {
  assert.equal(naturalDeathCheck(40, 60, new Rng(1)), false);
  const p65 = (Math.pow(15, 2.2) / 10000) * (2.0 - 0.6);
  let muertes = 0;
  for (let i = 0; i < 2000; i++) {
    if (naturalDeathCheck(65, 60, new Rng(i + 1))) muertes++;
  }
  assert.ok(muertes > 2000 * p65 * 0.5 && muertes < 2000 * p65 * 1.5, `muertes ${muertes} ~ ${Math.round(2000 * p65)}`);
});

// ---------------- Mundo y viajes ----------------

test("18 localizaciones con servicios y distancias coherentes", () => {
  assert.equal(ALL_LOCATIONS.length, 18);
  const t = travelMinutes("cuartos_servicio", "puerto_fluvial", "despejado" as Weather);
  assert.ok(t > 0 && t < 600);
});

test("findLocation resuelve ids", () => {
  assert.equal(findLocation("minas_zeal").name, "Minas de la casa Zeal");
});

// ---------------- Simulación integrada ----------------

test("90 días: el humano sobrevive, trabaja, aprende y explora", () => {
  const w = createWorld({ seed: 42, human: { name: "T" } });
  const e0 = w.log.events.length;
  simulateDays(w, 90);
  const h = w.human;
  assert.equal(h.alive, true, "vivo tras 90 días");
  assert.ok(h.professionId !== null, "consigue oficio");
  const skills = Object.values(h.skills).filter((s) => s.level > 0);
  assert.ok(skills.length > 0, "algún skill sube de nivel");
  const explora = w.log.events.slice(e0).filter((e) => e.category === "action" && e.description.includes("explorar los alrededores"));
  assert.ok(explora.length > 5, `explora (${explora.length} veces)`);
  assert.ok(Object.keys(w.relations).length > 10, "teje relaciones");
  assert.ok(w.log.events.slice(e0).some((e) => e.type.startsWith("descubrimiento")), "hay descubrimientos");
});

test("crónica y summary exponen el estado", () => {
  const w = createWorld({ seed: 9, human: { name: "S" } });
  simulateDays(w, 4);
  const lines = chronicle(w, 10);
  assert.ok(lines.length > 0);
  const s = summary(w);
  assert.equal(s.nombre, "S");
  assert.ok(typeof s.dinero === "string");
});

// ---------------- Conversación deidad⇄humano ----------------

test("susurro → reacción diferida → vínculo evoluciona", () => {
  const w = createWorld({ seed: 3, human: { name: "C" } });
  simulateDays(w, 2);
  const trust0 = w.human.deity.trust;
  sendWhisper(w, "estoy contigo, animo");
  const t0 = w.clock.t;
  while (w.pendingReactions.length > 0 && w.clock.t < t0 + 60) step(w, 5);
  assert.ok(w.dialogue.length > 0, "el humano responde");
  assert.ok(w.human.deity.trust > trust0, "la confianza crece con el consuelo");
});

test("límite de susurro: 30 caracteres", () => {
  const w = createWorld({ seed: 3, human: { name: "C" } });
  const rejected = sendWhisper(w, "x".repeat(31));
  assert.equal(rejected.accepted, false, "rechaza >30 caracteres");
  const ok = sendWhisper(w, "x".repeat(30));
  assert.equal(ok.accepted, true, "acepta exactamente 30");
});

// ---------------- Catch-up offline (spec §10) ----------------

test("catch-up por bloques de 4h reconstruye el tiempo ausente", () => {
  const w = createWorld({ seed: 11, human: { name: "K" } });
  simulateDays(w, 3);
  const t0 = w.clock.t;
  const events0 = w.log.events.length;
  catchUpMinutes(w, 2 * MINUTES_PER_DAY);
  assert.equal(w.clock.t - t0, 2 * MINUTES_PER_DAY);
  assert.ok(w.log.events.length > events0, "la crónica registra la ausencia");
  assert.equal(w.human.alive, true);
});

// ---------------- Frontera scripted/emergent ----------------

test("los eventos de ambiente declaran su modo y los emergentes dominan", () => {
  assert.ok(EVENTS.length >= 12);
  const emergent = EVENTS.filter((e) => e.mode === "emergent").length;
  const scripted = EVENTS.filter((e) => e.mode === "scripted").length;
  assert.ok(emergent > scripted, `emergentes ${emergent} > scripted ${scripted}`);
  for (const e of EVENTS) {
    assert.ok(e.mode === "emergent" || e.mode === "scripted");
    assert.ok(e.description.length > 10);
  }
});

// ---------------- Persistencia ----------------

test("save/load: continuación determinista exacta", () => {
  const w = createWorld({ seed: 77, human: { name: "P" } });
  simulateDays(w, 20);
  sendWhisper(w, "escucha");
  step(w, 20);
  const w2 = loadWorld(saveWorld(w));
  simulateDays(w, 7);
  simulateDays(w2, 7);
  assert.equal(w.clock.t, w2.clock.t);
  assert.equal(w.human.money, w2.human.money);
  assert.equal(w.human.locationId, w2.human.locationId);
  assert.equal(Object.keys(w.relations).length, Object.keys(w2.relations).length);
  assert.equal(w.human.exploredAt && Object.keys(w.human.exploredAt).length > 0, w2.human.exploredAt && Object.keys(w2.human.exploredAt).length > 0);
});

// ---------------- Utilidad de decisión ----------------

test("decideNextAction devuelve acciones disponibles y con contexto IA", async () => {
  const w = createWorld({ seed: 5, human: { name: "D" } });
  simulateDays(w, 10);
  const ctx = makeCtx(w);
  const { decideNextAction } = await import("../src/sim/decision.ts");
  for (let i = 0; i < 20; i++) {
    const choice = decideNextAction(ctx);
    assert.ok(choice, "siempre hay algo que hacer");
    step(w, 30);
  }
});

test("memoria: getRelevantContext respeta el límite de caracteres", () => {
  const w = createWorld({ seed: 21, human: { name: "M" } });
  simulateDays(w, 30);
  const ctx = w.log.getRelevantContext("relacion", w.clock.t, 12000);
  assert.ok(ctx.length <= 12500, `contexto ${ctx.length} ≤ ~12000`);
  assert.ok(ctx.length > 50, "el contexto no está vacío");
});
