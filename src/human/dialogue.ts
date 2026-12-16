// Sistema de conversación deidad ⇄ humano. El susurro no es unidireccional:
// el humano reacciona según su estado (confianza, devoción, ánimo, estrés,
// personalidad), responde en voz alta o solo piensa, y su creencia sobre lo
// que la voz quiere EVOLUCIONA con cada interacción. Caerle bien es el camino.
// Determinista: todo sale del RNG del mundo. La IA podrá tomar este módulo
// más adelante (generar la respuesta literal); la mecánica ya está aquí.

import type { WorldState } from "../sim/simulation.ts";
import { addEmotion } from "./emotions.ts";

export type WhisperTone = "orden" | "consuelo" | "burla" | "pregunta" | "misterio";

export type DialogueKind =
  | "susurro"       // la deidad habla
  | "respuesta"     // el humano responde en voz alta
  | "pensamiento"   // el humano reacciona solo por dentro
  | "murmullo"      // reacción audible mínima (otros pueden oír)
  | "oracion";      // el humano habla hacia la voz por iniciativa propia

export interface DialogueLine {
  t: number;
  who: "deidad" | "humano";
  kind: DialogueKind;
  text: string;
}

/** Reacción pendiente: el humano procesa el susurro con retraso realista. */
export interface PendingReaction {
  t: number;           // minuto de juego en que procesa
  text: string;
  tone: WhisperTone;
  reception: number;
}

const ORDER_WORDS = ["trabaja", "trabajo", "ve", "vete", "ve a", "haz", "come", "bebe", "duerme", "duerme", "reza", "ora", "estudia", "entrena", "habla", "calla", "corre", "lucha", "deja", "no ", "busca", "ahorra", "aprende", "escucha", "obedece"];
const COMFORT_WORDS = ["tranqui", "tranquilo", "calma", "estoy aquí", "estoy contigo", "no estás solo", "ánimo", "animo", "bien hecho", "orgullo", "confía", "confia", "valiente", "descansa", "no temas", "te cuid", "buen trabajo", "lo hiciste bien", "te ayudo"];
const MOCK_WORDS = ["tonto", "inútil", "inutil", "patético", "patetico", "idiota", "débil", "debil", "basura", "cobarde", "estro", "fracasado"];

export function classifyWhisper(text: string): WhisperTone {
  const lower = text.toLowerCase();
  if (MOCK_WORDS.some((w) => lower.includes(w))) return "burla";
  if (COMFORT_WORDS.some((w) => lower.includes(w))) return "consuelo";
  if (ORDER_WORDS.some((w) => lower.includes(w))) return "orden";
  if (text.trim().endsWith("?")) return "pregunta";
  return "misterio";
}

// ---------------- Creencia (stat clave): lo que el humano cree que quieres ----------------

const BELIEF_STAGES = {
  inicio: "No sé qué es esta voz ni qué quiere de mí.",
  escucha: "Hay algo que me habla. No sé si es real.",
  temor: "Algo me observa y me ordena cosas. Me da miedo fallarle.",
  ordenes: "Quiere que trabaje y me haga alguien. No entiendo por qué yo.",
  cuidado: "Me cuida. A su manera. Creo que no quiere verme morir.",
  guia: "Es mi guía. Si sigo su voz, quizá llegue a algo.",
  fe: "Es mi dios. Pequeño, desterrado… pero mi dios. Le debo más de lo que puedo pagar.",
} as const;

export type BeliefStage = keyof typeof BELIEF_STAGES;

export function beliefText(stage: BeliefStage): string {
  return BELIEF_STAGES[stage];
}

/** Etapa de creencia derivada del vínculo y de cómo ha sido tratado. */
export function beliefStage(opts: {
  trust: number;
  devotion: number;
  ordersHeard: number;
  comfortsHeard: number;
  mocksHeard: number;
}): BeliefStage {
  const { trust, devotion, ordersHeard, comfortsHeard, mocksHeard } = opts;
  if (mocksHeard > 5 && trust < -30) return "temor";
  if (trust >= 45 && devotion >= 30) return "fe";
  if (trust >= 25 && comfortsHeard >= ordersHeard) return "guia";
  if (trust >= 12) return "cuidado";
  if (ordersHeard >= 3 && trust >= -5) return "ordenes";
  if (trust < -20) return "temor";
  if (trust >= -10) return "escucha";
  return "inicio";
}

// ---------------- Reacciones ----------------

function pick<T>(rng: { pick<T>(arr: T[]): T }, arr: T[]): T {
  return arr[Math.floor(rng.next() * arr.length)] ?? arr[0];
}

interface ReactionInput {
  tone: WhisperTone;
  reception: number;
  trust: number;
  devotion: number;
  stress: number;
  mood: number;
  desconfianza: number;
  optimismo: number;
  terquedad: number;
  alone: boolean;
}

interface Reaction {
  kind: DialogueKind;
  text: string;
  emotions?: Array<[string, number]>;
  stressDelta?: number;
}

/** La reacción del humano a un susurro ya procesado. */
export function generateReaction(rng: { next(): number }, r: ReactionInput): Reaction {
  // Tier de apertura: sin confianza apenas "oye"; con ella conversa.
  const openness = r.trust * 0.5 + r.devotion * 0.3 - r.stress * 0.2 + r.mood * 0.15 - r.desconfianza * 0.2;

  if (r.tone === "burla") {
    const anger = r.terquedad > 60 || r.stress > 50;
    if (anger && r.alone) {
      return {
        kind: "respuesta",
        text: pick(rng, [
          "—¡¿Quién eres para hablarme así?! —grita al vacío, con los puños cerrados.",
          "—Bastante tengo con los que me dan órdenes de verdad. Cállate.",
        ]),
        emotions: [["ira", 18], ["verguenza", 8]],
        stressDelta: 6,
      };
    }
    return {
      kind: "pensamiento",
      text: pick(rng, [
        "Esa voz… ¿me está insultando? Ojalá fuera solo el hambre.",
        "Si hasta en mi cabeza hay alguien que me desprecia.",
      ]),
      emotions: [["tristeza", 12], ["verguenza", 6]],
      stressDelta: 5,
    };
  }

  if (openness < -10) {
    return {
      kind: "pensamiento",
      text: pick(rng, [
        "Me lo habré imaginado. He dormido mal, eso es todo.",
        "Otra vez ese zumbido en la cabeza. No pienso hacerle caso.",
        "Las voces no existen. Y si existen, no son para alguien como yo.",
      ]),
      emotions: [["ansiedad", 4]],
    };
  }

  if (openness < 10) {
    return r.alone
      ? { kind: "murmullo", text: pick(rng, ["—¿Quién anda ahí? —murmura, mirando la puerta vacía.", "—Otra vez tú… —suspira, sin dejar de trabajar."]), emotions: [["miedo", 6]] }
      : { kind: "pensamiento", text: "¿Esa voz otra vez? Aquí no, ahora no.", emotions: [["ansiedad", 5]] };
  }

  switch (r.tone) {
    case "orden":
      if (r.terquedad > 65 && r.trust < 25) {
        return {
          kind: r.alone ? "respuesta" : "pensamiento",
          text: pick(rng, [
            "—Ya trabajaré cuando me dé la gana —masculla entre dientes.",
            "Todos me ordenan. Hasta lo que lleva días viviendo en mi cabeza.",
          ]),
          emotions: [["frustracion", 8]],
          stressDelta: 2,
        };
      }
      return {
        kind: r.alone ? "respuesta" : "murmullo",
        text: pick(rng, [
          "—Está bien, está bien… ya voy. —Se guarda las dudas para después.",
          "—Si tú lo dices… —se encoge de hombros y obedece.",
          "—Lo intentaré. No prometo nada. —Y por una vez, lo dice en voz alta.",
        ]),
        emotions: [["motivacion", 6]],
      };
    case "consuelo":
      return {
        kind: r.alone ? "respuesta" : "pensamiento",
        text: pick(rng, [
          r.alone ? "—Gracias… —dice al vacío, y por un momento la habitación parece menos fría." : "Por un momento, casi se siente acompañado.",
          "Nadie le había dicho eso a Aldric en años. Ni siquiera una voz invisible.",
        ]),
        emotions: [["alegria", 12], ["satisfaccion", 8], ["tristeza", -6]],
        stressDelta: -4,
      };
    case "pregunta":
      return {
        kind: r.alone ? "respuesta" : "pensamiento",
        text: pick(rng, [
          r.alone ? "—¿Qué? ¿Cómo que por qué?… —responde, sintiéndose ridículo al instante." : "¿Y a mí me pregunta? Como si supiera qué está haciendo con su vida.",
          "No sé contestarte. Sé cargar cajas y sonreír cuando toca.",
        ]),
        emotions: [["ansiedad", 4], ["motivacion", 5]],
      };
    default:
      return {
        kind: r.alone ? "murmullo" : "pensamiento",
        text: pick(rng, [
          "La voz no pide nada esta vez. Solo está. Es casi… compañía.",
          "Silencio. Pero un silencio que lo escucha. Es más de lo que tenía ayer.",
        ]),
        emotions: [["satisfaccion", 5]],
      };
  }
}

/**
 * Procesa una reacción pendiente: genera la línea de diálogo, aplica efectos
 * y hace EVOLUCIONAR la creencia (stat clave).
 */
export function processReaction(w: WorldState, pending: PendingReaction): void {
  const h = w.human;
  const mood = h.breakdown !== "ninguno" ? -40 : 10;
  const loc = h.locationId;
  const socialSpot = ["taberna_gamusino", "mercado_este", "plaza_rio", "puerto_fluvial", "castillo_zeal"].includes(loc);
  const reaction = generateReaction(w.rng, {
    tone: pending.tone,
    reception: pending.reception,
    trust: h.deity.trust,
    devotion: h.deity.devotion,
    stress: h.stress,
    mood,
    desconfianza: h.personality.traits.desconfianza,
    optimismo: h.personality.traits.optimismo,
    terquedad: h.personality.traits.terquedad,
    alone: !socialSpot,
  });

  w.dialogue.push({ t: w.clock.t, who: "humano", kind: reaction.kind, text: reaction.text });
  if (w.dialogue.length > 120) w.dialogue.shift();

  for (const [k, v] of reaction.emotions ?? []) {
    addEmotion(h.emotions, k as never, v as number);
  }
  if (reaction.stressDelta) {
    h.stress = Math.max(0, Math.min(100, h.stress + reaction.stressDelta));
  }

  // La creencia evoluciona con el trato acumulado.
  if (pending.tone === "orden") w.ordersHeard += 1;
  if (pending.tone === "consuelo") w.comfortsHeard += 1;
  if (pending.tone === "burla") w.mocksHeard += 1;

  // El trato mueve el vínculo: consolar cae bien, burlar hunde, las órdenes
  // desgastan (la obediencia por miedo no es cariño).
  const BOND: Record<WhisperTone, { trust: number; devotion: number }> = {
    consuelo: { trust: 2.2, devotion: 1.6 },
    orden: { trust: -0.6, devotion: 0.5 },
    burla: { trust: -3.2, devotion: -1.2 },
    pregunta: { trust: 0.8, devotion: 0.6 },
    misterio: { trust: 0.5, devotion: 0.3 },
  };
  const bond = BOND[pending.tone];
  h.deity.trust = Math.max(-100, Math.min(100, h.deity.trust + bond.trust));
  h.deity.devotion = Math.max(0, Math.min(100, h.deity.devotion + bond.devotion));

  const stage = beliefStage({
    trust: h.deity.trust, devotion: h.deity.devotion,
    ordersHeard: w.ordersHeard, comfortsHeard: w.comfortsHeard, mocksHeard: w.mocksHeard,
  });
  if (beliefText(stage) !== h.deity.perceivedIntent) {
    h.deity.perceivedIntent = beliefText(stage);
    w.log.push({
      t: w.clock.t, category: "deity", type: "creencia",
      description: `Ahora cree que la voz es esto: "${h.deity.perceivedIntent}"`,
      emotionalCharge: stage === "temor" ? -6 : 6,
    });
  }
}
