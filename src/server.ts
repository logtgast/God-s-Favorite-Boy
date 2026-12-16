// Servidor web del motor: sirve la interfaz y empuja el estado por SSE.
// El mundo avanza SOLO en segundo plano (tick cada segundo real); la interfaz
// solo lee. Cero dependencias: node:http, node:fs. Solo escucha en loopback.
// Uso: node src/server.ts [--port 6171] [--seed 42] [--speed 10] [--nueva]

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import {
  createWorld, step, chronicle, sendWhisper, saveWorld, loadWorld, catchUp, summary,
} from "./sim/simulation.ts";
import type { WorldState } from "./sim/simulation.ts";
import { findAction } from "./sim/actions.ts";
import { LOCATIONS, findLocation } from "./world/world.ts";
import { seasonOf } from "./world/ambience.ts";
import { formatGameDate } from "./core/time.ts";
import type { Goal } from "./human/personality.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAVE_PATH = process.env.GODVILLE_SAVE
  ?? path.join(os.homedir(), ".local/share/godville-engine/save.json");

function parseArgs(): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  const rest = process.argv.slice(2);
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

function persist(w: WorldState): void {
  fs.mkdirSync(path.dirname(SAVE_PATH), { recursive: true });
  const wrapper = { savedAtReal: Date.now(), snap: JSON.parse(saveWorld(w)) };
  fs.writeFileSync(SAVE_PATH, JSON.stringify(wrapper));
}

// ---------------- Estado del juego en vivo ----------------

const args = parseArgs();
let world: WorldState;
if (args.nueva && fs.existsSync(SAVE_PATH)) fs.rmSync(SAVE_PATH);
if (fs.existsSync(SAVE_PATH)) {
  const wrapper = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8")) as { savedAtReal: number; snap: unknown };
  world = loadWorld(JSON.stringify(wrapper.snap));
  const elapsed = Date.now() - wrapper.savedAtReal;
  if (elapsed > 60_000) catchUp(world, elapsed);
  console.log(`Partida cargada (${formatGameDate(world.clock.t)}).`);
} else {
  world = newWorld(Number(args.seed ?? 42));
  console.log(`Nuevo vínculo anclado (semilla ${args.seed ?? 42}).`);
}

// Velocidad: minutos de juego por segundo real.
// x1 canónico = 1.2 (20 min reales = 1 día de juego).
const SPEEDS = { pausa: 0, x1: 1.2, x10: 12, x60: 72 } as const;
let speed: number = SPEEDS.x10;
const requested = String(args.speed ?? "");
if (requested in SPEEDS) speed = SPEEDS[requested as keyof typeof SPEEDS];

let sseClients: http.ServerResponse[] = [];

function currentActionView(w: WorldState): Record<string, unknown> | null {
  const cur = w.human.currentAction;
  if (!cur) return null;
  const def = cur.id === "esperar" ? null : findAction(cur.id);
  return {
    id: cur.id,
    label: def?.label ?? "Esperar",
    progress: Math.max(0, Math.min(1, (w.clock.t - cur.startedAt) / (cur.endsAt - cur.startedAt))),
  };
}

function stateView(w: WorldState): Record<string, unknown> {
  const h = w.human;
  const a = w.ambience;
  return {
    fecha: formatGameDate(w.clock.t),
    day: w.clock.day,
    hour: w.clock.hourOfDay,
    minute: w.clock.minuteOfDay,
    alive: h.alive,
    humano: {
      nombre: h.name,
      edad: h.ageYears.toFixed(1),
      localizacion: findLocation(h.locationId).name,
      accion: currentActionView(w),
      necesidades: h.needs,
      salud: h.health.salud,
      estres: h.stress,
      dinero: h.money,
      deuda: h.debt,
      profesion: h.professionId,
      emociones: Object.fromEntries(
        Object.entries(h.emotions).filter(([, v]) => Math.abs(v as number) >= 1),
      ),
      condiciones: h.health.conditions.map((c) => c.description),
      skills: Object.fromEntries(Object.entries(h.skills).filter(([, s]) => s.level > 0).map(([k, s]) => [k, s.level])),
    },
    deidad: {
      confianza: h.deity.trust,
      devocion: h.deity.devotion,
      creencia: h.deity.perceivedIntent,
      susurros: w.deityWhisperHistory.length,
      limite: h.deity.whisperCharLimit,
    },
    mundo: {
      clima: a.weather,
      estacion: seasonOf(w.clock.day),
      animo_castillo: a.animoCastillo,
      rumor_mercado: a.rumorMercado,
      tension_callejera: a.tensionCallejera,
      presencia_divina: a.presenciaDivina,
      precio_pan: w.econ.prices.comida,
    },
    cronica: chronicle(w, 14),
    resumen: summary(w),
    dialogo: w.dialogue.slice(-30).map((d) => ({
      t: d.t,
      who: d.who,
      kind: d.kind,
      text: d.text,
      fecha: formatGameDate(d.t),
    })),
    mapa: {
      actual: h.locationId,
      zonas: LOCATIONS.map((l) => ({
        id: l.id,
        nombre: l.name,
        km: l.km,
        peligro: l.danger,
        abierta: l.outdoor === true,
        descripcion: l.description,
      })),
    },
  };
}

function broadcast(w: WorldState): void {
  const payload = `data: ${JSON.stringify(stateView(w))}\n\n`;
  sseClients = sseClients.filter((res) => {
    try { res.write(payload); return true; } catch { return false; }
  });
}

// ---------------- Tick: el mundo avanza solo ----------------

setInterval(() => {
  if (speed <= 0 || !world.human.alive) return;
  step(world, Math.max(1, Math.round(speed)));
  broadcast(world);
}, 1000);

setInterval(() => persist(world), 60_000);
process.on("SIGINT", () => { persist(world); console.log("\nGuardado. El mundo esperará tu regreso."); process.exit(0); });

// ---------------- HTTP ----------------

const WEB_DIR = path.join(__dirname, "..", "web");
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
};

function json(res: http.ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c: Buffer) => { data += c; if (data.length > 10_000) req.destroy(); });
    req.on("end", () => resolve(data));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://loopback");

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    const html = fs.readFileSync(path.join(WEB_DIR, "index.html"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  if (req.method === "GET" && url.pathname.startsWith("/assets/")) {
    const file = path.join(WEB_DIR, url.pathname.slice("/assets/".length));
    if (fs.existsSync(file)) {
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" });
      res.end(fs.readFileSync(file));
    } else {
      res.writeHead(404); res.end();
    }
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/state") {
    json(res, 200, stateView(world));
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/stream") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(`data: ${JSON.stringify(stateView(world))}\n\n`);
    sseClients.push(res);
    req.on("close", () => { sseClients = sseClients.filter((r) => r !== res); });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/whisper") {
    const body = JSON.parse(await readBody(req) || "{}") as { text?: string };
    const r = sendWhisper(world, String(body.text ?? ""));
    broadcast(world);
    json(res, 200, r);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/speed") {
    const body = JSON.parse(await readBody(req) || "{}") as { speed?: string };
    if (body.speed && body.speed in SPEEDS) speed = SPEEDS[body.speed as keyof typeof SPEEDS];
    json(res, 200, { speed });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/skip") {
    const body = JSON.parse(await readBody(req) || "{}") as { minutes?: number };
    const mins = Math.max(1, Math.min(1440 * 7, Number(body.minutes ?? 60)));
    step(world, mins);
    persist(world);
    broadcast(world);
    json(res, 200, { skipped: mins });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/save") {
    persist(world);
    json(res, 200, { saved: true, path: SAVE_PATH });
    return;
  }
  res.writeHead(404); res.end();
});

const port = Number(args.port ?? 6171);
server.listen(port, "127.0.0.1", () => {
  console.log(`El mundo está vivo en http://127.0.0.1:${port}  (guardado en ${SAVE_PATH})`);
  console.log(`Velocidad: x10 (12 min de juego por segundo real). Susurros de ${world.human.deity.whisperCharLimit} caracteres.`);
});
