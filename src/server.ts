// Servidor local (loopback) con la interfaz web del motor. Sin dependencias:
// node:http + Server-Sent Events para el tick en vivo. 20 min reales = 1 día
// de juego (escala del spec).

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  createWorld, step, catchUp, sendWhisper, chronicle, summary, type WorldState,
} from "./sim/simulation.ts";
import { saveWorld, loadWorld } from "./persistence.ts";
import { formatGameDate } from "./core/time.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = 7275;
const SAVE_PATH = join(__dirname, "..", "save.json");
const TICK_MS = 830;

let world: WorldState;
try {
  const saved = await readFile(SAVE_PATH, "utf8");
  world = loadWorld(saved);
  console.log(`Partida cargada: ${world.human.name}, día ${world.clock.day}.`);
} catch {
  world = createWorld({ seed: (Math.random() * 1e9) | 0, human: { name: "Aldric" } });
  console.log(`Nueva partida: ${world.human.name}.`);
}

const sseClients = new Set<import("node:http").ServerResponse>();

function pushEvents(w: WorldState, sinceT: number): unknown[] {
  return w.log.events.filter((e) => e.t > sinceT);
}

function snapshot(w: WorldState) {
  return { summary: summary(w), date: formatGameDate(w.clock.t), alive: w.human.alive };
}

function broadcast(type: string, payload: unknown): void {
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) res.write(msg);
}

let lastEventT = world.clock.t;
let lastChronicleT = world.clock.t;

// Reloj de juego: cada tick avanza la simulación y difunde cambios.
setInterval(() => {
  if (sseClients.size === 0) return;
  if (!world.human.alive) return;
  const t0 = world.clock.t;
  try {
    step(world, 1); // 1 min de juego por tick ≈ 1 día cada 20 min reales (spec)
  } catch (err) {
    console.error("Error en el tick:", err);
    return;
  }
  const events = pushEvents(world, lastEventT);
  lastEventT = world.clock.t;
  if (events.length > 0) broadcast("events", events);
  const chron = world.log.events.filter((e) => e.t > lastChronicleT && e.t >= t0);
  if (chron.length > 0) {
    lastChronicleT = world.clock.t;
    broadcast("state", { ...snapshot(world), dialogue: world.dialogue.slice(-8) });
  }
}, TICK_MS);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (url.pathname === "/api/stream") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(`event: state\ndata: ${JSON.stringify({ ...snapshot(world), dialogue: world.dialogue.slice(-8) })}\n\n`);
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  if (url.pathname === "/api/whisper" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { text } = JSON.parse(body) as { text: string };
    const result = sendWhisper(world, String(text ?? "").slice(0, 60));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result));
    return;
  }

  if (url.pathname === "/api/skip" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { days } = JSON.parse(body) as { days?: number };
    // 20 min reales = 1 día de juego (spec): 1 día adelantado = 1.2M ms reales.
    catchUp(world, Math.min(days ?? 1, 30) * 20 * 60 * 1000);
    lastEventT = world.clock.t;
    broadcast("state", { ...snapshot(world), dialogue: world.dialogue.slice(-8) });
    broadcast("events", world.log.events.slice(-30));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (url.pathname === "/api/save" && req.method === "POST") {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(SAVE_PATH, saveWorld(world), "utf8");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, path: SAVE_PATH }));
    return;
  }

  if (url.pathname === "/api/chronicle") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(chronicle(world, 60)));
    return;
  }

  if (url.pathname === "/" || url.pathname === "/index.html") {
    const html = await readFile(join(__dirname, "..", "web", "index.html"), "utf8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }

  res.writeHead(404);
  res.end("not found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Motor del humano en http://127.0.0.1:${PORT}`);
});
