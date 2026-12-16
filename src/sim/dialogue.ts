// Conversación deidad ⇄ humano (spec: el método para caerle bien).
// El humano reacciona CON RETRASO, según su estado y su historia con la voz.

import { clamp } from "../core/rng.ts";
import type { Rng } from "../core/rng.ts";
import { addEmotion } from "../human/emotions.ts";
import type { WorldState } from "./simulation.ts";

export type WhisperTone = "orden" | "consuelo" | "burla" | "pregunta" | "misterio";

export type DialogueKind = "susurro" | "respuesta" | "pensamiento" | "murmullo" | "oracion";

export interface DialogueLine {
  t: number;
  who: "deidad" | "humano";
  kind: DialogueKind;
  text: string;
}

const MOCK_WORDS = ["tonto", "inútil", "inutil", "patético", "patetico", "idiota", "débil", "debil", "basura", "cobarde", "fracasado", "nada val"];
const COMFORT_WORDS = ["tranqui", "tranquilo", "calma", "estoy aquí", "estoy contigo", "no estás solo", "ánimo", "animo", "bien hecho", "orgullo", "confía", "confia", "valiente", "descansa", "no temas", "te cuid", "buen trabajo", "lo hiciste bien"];
const ORDER_WORDS = ["trabaja", "trabajo", "vete", "hazlo", "come", "bebe", "duerme", "reza", "ora", "estudia", "entrena", "habla", "calla", "corre", "lucha", "deja", "busca", "ahorra", "aprende", "escucha", "obedece"];

export function classifyWhisper(text: string): WhisperTone {
  const lower = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (MOCK_WORDS.some((w) => lower.includes(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))) return "burla";
  if (COMFORT_WORDS.some((w) => lower.includes(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))) return "consuelo";
  if (ORDER_WORDS.some((w) => lower.includes(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))) return "orden";
  if (text.trim().endsWith("?")) return "pregunta";
  return "misterio";
}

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

export function beliefStage(opts: {
  trust: number; devotion: number; ordersHeard: number; comfortsHeard: number; mocksHeard: number;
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

function pick<T>(rng: Rng, arr: T[]): T {
  return rng.pick(arr);
}

interface Reaction {
  kind: DialogueKind;
  text: string;
  emotions?: Array<[string, number]>;
  stressDelta?: number;
}

export function generateReaction(rng: Rng, r: {
  tone: WhisperTone;
  trust: number; devotion: number; stress: number; mood: number;
  desconfianza: number; terquedad: number; alone: boolean;
}): Reaction {
  const openness = r.trust * 0.5 + r.devotion * 0.3 - r.stress * 0.2 + r.mood * 0.15 - r.desconfianza * 0.2;

  if (r.tone === "burla") {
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
          text: pick(rng, ["—Ya trabajaré cuando me dé la gana —masculla entre dientes.", "Todos me ordenan. Hasta lo que lleva días viviendo en mi cabeza."]),
          emotions: [["frustracion", 8]], stressDelta: 2,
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
          "Nadie le había dicho eso en años. Ni siquiera una voz invisible.",
        ]),
        emotions: [["felicidad", 10], ["satisfaccion", 8], ["tristeza", -6]],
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

/** Procesa una reacción pendiente: línea de diálogo, efectos y creencia. */
export function processReaction(w: WorldState, pending: PendingReaction): void {
  const h = w.human;
  const loc = w.findLocation(h.locationId);
  const socialSpot = loc.services.includes("social");
  const reaction = generateReaction(w.rng, {
    tone: pending.tone,
    trust: h.deity.trust,
    devotion: h.deity.devotion,
    stress: h.stress,
    mood: clamp(h.emotions.felicidad - h.emotions.tristeza - h.emotions.ansiedad, -100, 100),
    desconfianza: h.personality.traits.desconfianza,
    terquedad: h.personality.traits.terquedad,
    alone: !socialSpot,
  });

  w.dialogue.push({ t: w.clock.t, who: "humano", kind: reaction.kind, text: reaction.text });
  if (w.dialogue.length > 120) w.dialogue.shift();

  for (const [k, v] of reaction.emotions ?? []) {
    addEmotion(h.emotions, k as never, v as number);
  }
  if (reaction.stressDelta) h.stress = clamp(h.stress + reaction.stressDelta, 0, 100);

  if (pending.tone === "orden") w.ordersHeard += 1;
  if (pending.tone === "consuelo") w.comfortsHeard += 1;
  if (pending.tone === "burla") w.mocksHeard += 1;

  // El trato mueve el vínculo: consolar cae bien, burlar hunde, ordenar desgasta.
  const BOND: Record<WhisperTone, { trust: number; devotion: number }> = {
    consuelo: { trust: 2.2, devotion: 1.6 },
    orden: { trust: -0.6, devotion: 0.5 },
    burla: { trust: -3.2, devotion: -1.2 },
    pregunta: { trust: 0.8, devotion: 0.6 },
    misterio: { trust: 0.5, devotion: 0.3 },
  };
  const bond = BOND[pending.tone];
  h.deity.trust = clamp(h.deity.trust + bond.trust, -100, 100);
  h.deity.devotion = clamp(h.deity.devotion + bond.devotion, 0, 100);

  const stage = beliefStage({
    trust: h.deity.trust, devotion: h.deity.devotion,
    ordersHeard: w.ordersHeard, comfortsHeard: w.comfortsHeard, mocksHeard: w.mocksHeard,
  });
  const text = beliefText(stage);
  if (text !== h.deity.perceivedIntent) {
    h.deity.perceivedIntent = text;
    w.log.push({
      t: w.clock.t, category: "deity", type: "creencia",
      description: `Ahora cree que la voz es esto: "${text}"`,
      emotionalCharge: stage === "temor" ? -6 : 6,
    });
  }
}

/** El humano habla HACIA la voz (oración espontánea al rezar). */
export function pickPrayer(rng: Rng, trust: number, stress: number): string {
  const desperate = stress > 60;
  if (trust > 25) {
    return desperate
      ? pick(rng, ["—No sé si me oyes, pero si puedes hacer algo… hazlo. Ya.", "—Hoy no puedo más. Tú que estás arriba, toma el turno."])
      : pick(rng, ["—Ahí, ¿verdad que sigues ahí? Hoy no fue un mal día. Te lo cuento igual.", "—No sé qué eres todavía. Pero eres lo único que pregunta por mí."]);
  }
  if (trust < -20) {
    return pick(rng, ["—Si vas a atormentarme, hazlo rápido y no a ratos.", "—Déjame en paz. O ayúdame. Pero decide de una vez."]);
  }
  return pick(rng, ["—Si eres real… hazme una señal. Pequeña. Que no me dé vergüenza.", "—No sé a quién le hablo. Pero le hablo."]);
}
