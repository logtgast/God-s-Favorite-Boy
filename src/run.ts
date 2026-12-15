// Punto de entrada del prototipo: genera un humano de la casa Zeal con
// personalidad coherente, simula N días y muestra la crónica + resumen.
// Uso: node src/run.ts [--days 60] [--seed 42] [--whisper "trabaja"]
//      [--catchup-minutes 120]  (simula una ausencia real y su recuperación)

import { createWorld, simulateDays, step, chronicle, summary, sendWhisper, saveWorld, loadWorld, catchUp } from "./sim/simulation.ts";
import type { Goal } from "./human/personality.ts";

function parseArgs(): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const key = argv[i].slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

function main(): void {
  const args = parseArgs();
  const days = Number(args.days ?? 60);
  const seed = Number(args.seed ?? 42);

  const goals: Goal[] = [
    { id: "g1", kind: "formacion", description: "Aprender un oficio decente en el castillo", priority: 70, progress: 0, horizon: "corto" },
    { id: "g2", kind: "riqueza", description: "Ahorrar para dejar los cuartos de servicio", priority: 45, progress: 0, horizon: "mediano" },
    { id: "g3", kind: "vida_tranquila", description: "Algún día vivir sin deberle nada a nadie", priority: 30, progress: 0, horizon: "largo" },
  ];

  const world = createWorld({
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
        goals,
      },
    },
  });

  console.log(`=== Motor del Humano — prototipo (semilla ${seed}, ${days} días) ===\n`);

  if (args.whisper) {
    const result = sendWhisper(world, String(args.whisper));
    console.log(`Susurro «${String(args.whisper)}» (${String(args.whisper).length} car.): ${result.accepted ? "aceptado" : "rechazado — " + result.reason}`);
  }

  // Primera semana en directo.
  simulateDays(world, Math.min(7, days));

  // Save/load: la partida persiste entre sesiones.
  const snapshot = saveWorld(world);

  // Catch-up: simula una ausencia del proceso (días restantes en tiempo real).
  if (args["catchup-minutes"]) {
    const restored = loadWorld(snapshot);
    const realMs = Number(args["catchup-minutes"]) * 60_000;
    catchUp(restored, realMs);
    console.log(`\n--- Recuperación tras ausencia (${args["catchup-minutes"]} min reales) ---`);
    for (const line of chronicle(restored, 15)) console.log(line);
  }

  // Resto de días desde el guardado.
  const world2 = loadWorld(snapshot);
  simulateDays(world2, Math.max(0, days - 7));

  console.log(`\n--- Crónica (últimos 30 acontecimientos, día ${world2.clock.day + 1}) ---`);
  for (const line of chronicle(world2, 30)) console.log(line);

  console.log("\n--- Estado final ---");
  console.log(JSON.stringify(summary(world2), null, 2));

  //-stepSmoke: comprobar que step() suelto también funciona (interacción por ticks).
  step(world2, 60);
  console.log("\nTick manual de 60 min ejecutado correctamente.");
}

main();
