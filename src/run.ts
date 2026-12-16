// CLI del motor: simulación por días o modo interactivo (deidad en la terminal).
// Uso:
//   node src/run.ts --days 30 --seed 42
//   node src/run.ts --interactive
//   node src/run.ts --catchup-minutes 5000   (simula el tiempo ausente)

import {
  createWorld, step, simulateDays, sendWhisper, catchUpMinutes,
  chronicle, summary, type WorldState,
} from "./sim/simulation.ts";
import { saveWorld, loadWorld } from "./persistence.ts";
import * as readline from "node:readline";
import { readFileSync, writeFileSync } from "node:fs";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

let world: WorldState;
const saveFile = arg("--save") ?? "save.json";

if (arg("--load")) {
  world = loadWorld(readFileSync(arg("--load")!, "utf8"));
  console.log(`Partida cargada (día ${world.clock.day}).`);
} else {
  world = createWorld({
    seed: Number(arg("--seed") ?? (Math.random() * 1e9) | 0),
    human: { name: arg("--name") ?? "Aldric" },
  });
}

const catchupMin = arg("--catchup-minutes");
if (catchupMin) {
  console.log(`Reconstruyendo ${catchupMin} minutos de juego ausentes…`);
  catchUpMinutes(world, Number(catchupMin));
}

const days = arg("--days");
if (days) {
  simulateDays(world, Number(days));
  console.log(chronicle(world, 30).join("\n"));
  console.log("\n" + JSON.stringify(summary(world), null, 1));
}

const whisper = arg("--whisper");
if (whisper) {
  sendWhisper(world, whisper);
  step(world, 40);
  for (const d of world.dialogue.slice(-2)) console.log(`${d.kind === "susurro" ? "tú" : world.human.name}: ${d.text}`);
}

if (arg("--interactive")) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("Órdenes: estado | cronica | dias N | salvar | salir. Cualquier otra línea es un susurro (máx 30).");
  const prompt = (): void => {
    rl.question("susurro> ", (line) => {
      const cmd = line.trim();
      if (!cmd || cmd === "salir") {
        writeFileSync(saveFile, saveWorld(world), "utf8");
        console.log(`Partida guardada en ${saveFile}. Adiós.`);
        rl.close();
        return;
      }
      if (cmd === "estado") console.log(JSON.stringify(summary(world), null, 1));
      else if (cmd === "cronica") console.log(chronicle(world, 25).join("\n"));
      else if (cmd.startsWith("dias ")) {
        simulateDays(world, Number(cmd.slice(5)) || 1);
        console.log(chronicle(world, 8).join("\n"));
      } else if (cmd === "salvar") {
        writeFileSync(saveFile, saveWorld(world), "utf8");
        console.log(`guardado en ${saveFile}`);
      } else {
        sendWhisper(world, cmd.slice(0, 30));
        step(world, 40);
        for (const d of world.dialogue.slice(-2)) console.log(`${d.kind === "susurro" ? "tú" : world.human.name}: ${d.text}`);
      }
      prompt();
    });
  };
  prompt();
} else if (!days && !whisper && !catchupMin) {
  console.log("Nada que hacer. Prueba --days 30, --interactive o --catchup-minutes 5000.");
}
