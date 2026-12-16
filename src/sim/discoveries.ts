// Descubrimientos del mundo abierto: declarativos, ampliables, entran al
// marco memorial como episodios clave.

export interface Discovery {
  id: string;
  description: string;
  charge: number;
  money?: number;
  emotions?: Record<string, number>;
  presenciaDivina?: number;
  skillXp?: { key: string; xp: number };
  onlyAt?: string[];
}

export const DISCOVERIES: Discovery[] = [
  { id: "monedas_antiguas", description: "Encuentra un puñado de monedas antiguas medio enterradas. Nadie las reclamará.", charge: 9, money: 4 },
  { id: "vista_valle", description: "Desde una loma, el valle entero se abre ante él. Por un momento, el mundo es suyo.", charge: 8, emotions: { felicidad: 8, orgullo: 4 } },
  { id: "hierbas_utiles", description: "Reconoce unas hierbas que la gente del mercado paga bien.", charge: 6, money: 2, skillXp: { key: "medicina", xp: 20 }, onlyAt: ["colinas_pastoriles", "aldea_ribera", "camino_real"] },
  { id: "espiritus_minas", description: "Los espíritus de este lugar giran alrededor suyo, murmurando. No le hacen daño. Todavía.", charge: 10, presenciaDivina: 6, onlyAt: ["minas_zeal", "ermita_del_ermitano", "ruinas_olvidadas"] },
  { id: "historia_marinera", description: "Un pescador borracho le cuenta del río abajo, más allá del mapa que ha visto.", charge: 9, emotions: { motivacion: 7, aburrimiento: -8 }, onlyAt: ["puerto_fluvial", "puente_viejo"] },
  { id: "camino_desconocido", description: "Encuentra una senda que no aparece en ninguna conversación. La anota en la memoria, no en el suelo.", charge: 7, emotions: { motivacion: 5, curiosidad: 0 } },
  { id: "pajaros_muertos", description: "Aves muertas en círculo perfecto. Las entierra sin saber por qué.", charge: -7, emotions: { miedo: 6, tristeza: 4 }, presenciaDivina: 3 },
  { id: "cueva_refugio", description: "Una cavidad seca entre las rocas: refugio si el cielo se pone feo.", charge: 6, emotions: { satisfaccion: 6 } },
  { id: "brillo_lejano", description: "Algo brilló en las ruinas, lejos. Lo jura. Nadie más lo vio.", charge: 10, emotions: { motivacion: 9, miedo: 3 }, onlyAt: ["ruinas_olvidadas", "pantano_bajo", "bosque_sombrio"] },
];
