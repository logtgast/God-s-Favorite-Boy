// Sesión interactiva de la deidad: consola para observar al humano, hacer
// avanzar el tiempo, susurrarle y leer la crónica. Sin dependencias: solo
// módulos integrados de Node (readline, fs, path, os).
// Uso: node src/interactive.ts [--seed N] [--nueva]

import { createInterface } from "node:readline/promises";
import { stdin, stdout, env, exit, argv } from "node:process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  createWorld, step, catchUp, chronicle, summary, sendWhisper, saveWorld, loadWorld,
} from "./sim/simulation.ts";
import type { WorldState } from "./sim/simulation.ts";
import { findLocation } from "./world/world.ts";
import { formatGameDate } from "./core/time.ts";
import type { Goal } from "./human/personality.ts";

const SAVE_PATH = env.GODVILLE_SAVE
  ?? path.join(os.homedir(), ".local/share/godville-engine/save.json");

interface SaveWrapper { savedAtReal: number; snap: unknown }

function parseArgs(): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith("--")) {
      const key = rest[i].slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) { args[key] = next; i++; }
      else args[key] = true;
    }
  }
  return args;
}

const GOALS: Goal[] = [
  { id: "g1", kind: "formacion", description: "Aprender un oficio decente en el castillo", priority: 70, progress: 0, horizon: "corto" },
  { id: "g2", kind: "riqueza", description: "Ahorrar para dejar los cuartos de servicio", priority: 45, progress: 0, horizon: "mediano" },
  { id: "g3", kind: "vida_tranquila", description: "Algún día vivir sin deberle nada a nadie", priority: 30, progress: 0, horizon: "largo" },
];

function newWorld(seed: number): WorldState {
  return createWorld({
    seed,
    human: {
      name: "Aldric Zeal",
      attributes: {
        wit: 60, inteligencia: 58, percepcion: 55, compostura: 45,
        voluntad: 50, carisma: 52, fuerza: 42, agilidad: 54,
      },
      geneticLifespan: 67,
      personality: {
        traits: {
          curiosidad: 72, diligencia: 58, sociabilidad: 60, ambicion: 55,
          impulsividad: 48, desconfianza: 40, paciencia: 44, empatia: 58,
          templanza: 42, optimismo: 55, terquedad: 50, valentia: 52,
        },
        motivations: {
          conocimiento: 75, financiero: 60, aprobacion: 55, seguridad: 50,
          orgullo: 48, aventura: 40, atencion_social: 52, libertad: 45,
        },
        values: { conocimiento: 70, familia: 60, riqueza: 55, honestidad: 60, religion: 35 },
        likes: { lectura: 40, conversacion: 30, comida_buena: 25, juegos_de_mesa: 20, espiritus: 35 },
        goals: GOALS,
      },
    },
  });
}

function loadSave(): { world: WorldState; resumed: boolean } | null {
  if (!fs.existsSync(SAVE_PATH)) return null;
  const wrapper = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8")) as SaveWrapper;
  const world = loadWorld(JSON.stringify(wrapper.snap));
  const elapsed = Date.now() - wrapper.savedAtReal;
  if (elapsed > 60_000) {
    catchUp(world, elapsed);
    const mins = Math.round((elapsed / (20 * 60_000)) * 1440);
    console.log(`\nMientras estabas ausente (${Math.round(elapsed / 60000)} min reales) pasaron ${mins} min de juego. El mundo no se detuvo.`);
  }
  return { world, resumed: true };
}

function persist(w: WorldState): void {
  fs.mkdirSync(path.dirname(SAVE_PATH), { recursive: true });
  const wrapper: SaveWrapper = { savedAtReal: Date.now(), snap: JSON.parse(saveWorld(w)) };
  fs.writeFileSync(SAVE_PATH, JSON.stringify(wrapper));
}

function bar(value: number, width = 10): string {
  const filled = Math.round((Math.max(0, Math.min(100, value)) / 100) * width);
  return "█".repeat(filled) + "░".repeat(width - filled);
}

function panel(w: WorldState): void {
  const h = w.human;
  const loc = findLocation(h.locationId);
  console.log(`\n╔════ ${h.name} · ${formatGameDate(w.clock.t)} ════`);
  console.log(`║ ${loc.name} · ${h.ageYears} años · ${h.professionId ?? "sin oficio"} · ${h.money.toFixed(1)} monedas (deuda ${h.debt.toFixed(1)})`);
  console.log(`║ Salud ${bar(h.health.salud)} ${h.health.salud.toFixed(0)}`);
  console.log(`║ Estrés ${bar(h.stress)} ${h.stress.toFixed(0)}`);
  const needs = Object.entries(h.needs) as Array<[string, number]>;
  for (const [k, v] of needs) {
    console.log(`║ ${(k + " ".repeat(8)).slice(0, 8)} ${bar(v)} ${v.toFixed(0)}`);
  }
  const bond = h.deity;
  console.log(`║ Vínculo — confianza ${bond.trust.toFixed(0)} · devoción ${bond.devotion.toFixed(0)} · susurros: ${w.deityWhisperHistory.length}`);
  console.log(`║ Creencia: "${bond.perceivedIntent}"`);
  const active = (Object.entries(h.emotions) as Array<[string, number]>).filter(([, v]) => Math.abs(v) >= 1);
  if (active.length > 0) {
    console.log(`║ Emociones: ${active.map(([k, v]) => `${k} ${v.toFixed(0)}`).join(", ")}`);
  }
  const learned = Object.entries(h.skills).filter(([, s]) => s.level > 0);
  if (learned.length > 0) {
    console.log(`║ Habilidades: ${learned.map(([k, s]) => `${k} N${s.level}${s.studied ? "*" : ""}`).join(", ")}`);
  }
  const conditions = h.health.conditions.map((c) => c.description);
  if (conditions.length > 0) console.log(`║ Condiciones: ${conditions.join(", ")}`);
  if (!h.alive) console.log("║ ☠ EL HUMANO HA MUERTO — el vínculo se rompe (salvo habilidades futuras).");
  console.log("╚" + "═".repeat(40));
}

function parseTime(arg: string | undefined): number | null {
  if (!arg) return null;
  const m = /^(\d+(?:\.\d+)?)\s*(m|h|d)?$/i.exec(arg.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] ?? "m").toLowerCase();
  if (unit === "h") return Math.round(n * 60);
  if (unit === "d") return Math.round(n * 1440);
  return Math.round(n);
}

const HELP = `Comandos:
  estado                 Panel del humano (también: e)
  tiempo <N[m|h|d]>      Avanza el tiempo (ej.: tiempo 2h, tiempo 3d) (también: t)
  susurro <texto>        Susurro de la deidad, máx. 30 caracteres (s)
  hablar                 Últimas palabras entre la deidad y el humano
  cronica [N]            Últimos N eventos (25 por defecto) (c)
  salvar                 Guarda la partida
  ayuda                  Esta ayuda (h)
  salir                  Guarda y sale (q)`;

function die(w: WorldState): boolean {
  if (!w.human.alive) {
    console.log("\n☠ El humano ha muerto. Sin habilidades divinas, la deidad muere con él.");
    return true;
  }
  return false;
}

async function main(): Promise<void> {
  const args = parseArgs();
  let world: WorldState;

  if (args.nueva && fs.existsSync(SAVE_PATH)) {
    fs.rmSync(SAVE_PATH);
    console.log("Partida anterior borrada.");
  }
  const loaded = loadSave();
  if (loaded) {
    world = loaded.world;
    console.log("Partida cargada.");
  } else {
    const seed = Number(args.seed ?? 42);
    world = newWorld(seed);
    console.log(`Nuevo vínculo anclado (semilla ${seed}).`);
  }

  const rl = createInterface({ input: stdin, output: stdout, prompt: "deidad> " });
  rl.on("SIGINT", () => { persist(world); console.log("\nGuardado. El mundo esperará tu regreso."); exit(0); });

  console.log(HELP);
  panel(world);
  rl.prompt();

  // El iterador consume todas las líneas (question() en bucle las pierde con
  // stdin en pipe). Todo el procesamiento es síncrono: sin reentrancia.
  for await (const line of rl) {
    const input = line.trim();
    if (!input) { rl.prompt(); continue; }
    const [cmd, ...rest] = input.split(/\s+/);
    const arg = rest.join(" ");
    let quit = false;

    switch (cmd.toLowerCase()) {
      case "e": case "estado":
        panel(world);
        break;
      case "t": case "tiempo": {
        const mins = parseTime(arg);
        if (mins === null || mins <= 0) { console.log("Uso: tiempo <N[m|h|d]>  (ej.: tiempo 90m, tiempo 2h, tiempo 3d)"); break; }
        step(world, mins);
        console.log(`+${mins} min de juego → ${formatGameDate(world.clock.t)}`);
        if (die(world)) { persist(world); quit = true; break; }
        panel(world);
        break;
      }
      case "s": case "susurro": {
        if (!arg) { console.log(`Uso: susurro <texto> (máx. ${world.human.deity.whisperCharLimit} caracteres)`); break; }
        const r = sendWhisper(world, arg);
        if (r.accepted) {
          console.log(`Susurro recibido: "${arg}"`);
        } else {
          console.log(`El susurro no llegó: ${r.reason ?? "razón desconocida"}`);
        }
        break;
      }
      case "hablar": {
        const dlg = world.dialogue.slice(-12);
        if (dlg.length === 0) { console.log("Aún no hay palabras entre vosotros. Susurra algo primero."); break; }
        const WHO = { deidad: "deidad", humano: "humano" } as const;
        for (const d of dlg) {
          const who = WHO[d.who].padEnd(6);
          const mark = d.kind === "pensamiento" ? "~" : d.kind === "oracion" ? "*" : d.kind === "murmullo" ? "," : ">";
          console.log(`[${formatGameDate(d.t)}] ${who} ${mark} ${d.text}`);
        }
        break;
      }
      case "c": case "cronica": {
        const n = Math.max(1, Math.min(200, Number(arg) || 25));
        for (const l of chronicle(world, n)) console.log(l);
        break;
      }
      case "salvar":
        persist(world);
        console.log(`Guardado en ${SAVE_PATH}`);
        break;
      case "h": case "ayuda":
        console.log(HELP);
        break;
      case "q": case "salir":
        quit = true;
        break;
      default:
        console.log(`Comando desconocido: ${cmd}. Escribe "ayuda".`);
    }

    if (quit) break;
    rl.prompt();
  }

  persist(world);
  console.log("Guardado. El mundo esperará tu regreso.");
  rl.close();
}

main().catch((err: unknown) => {
  console.error("Error fatal:", err);
  exit(1);
});
