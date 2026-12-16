// El mundo abierto: el juego no va de un castillo, va de un don nadie que
// recorre un mapa con distancias reales, peligro y clima.

export type Weather = "despejado" | "nublado" | "lluvia" | "tormenta" | "niebla";
export type ServiceKind = "comida" | "bebida" | "alojamiento" | "compra" | "social" | "trabajo" | "entrenamiento" | "templo" | "naturaleza";

export interface LocationDef {
  id: string;
  name: string;
  /** km desde el centro urbano (cuartos de servicio). */
  km: number;
  /** 0..5 */
  danger: number;
  /** Zona abierta: se puede explorar. */
  outdoor: boolean;
  description: string;
  services: ServiceKind[];
}

export const LOCATIONS: LocationDef[] = [
  { id: "cuartos_servicio", name: "Cuartos de servicio", km: 0, danger: 0, outdoor: false, description: "Un camastro, una vela y el olor a ceniza de todo un castillo cayendo por la chimenea.", services: ["alojamiento"] },
  { id: "castillo_zeal", name: "Castillo de la casa Zeal", km: 1, danger: 1, outdoor: false, description: "Piedra fría, órdenes y criados que miran al suelo. Aquí trabaja la gente de la casa Zeal.", services: ["trabajo", "comida"] },
  { id: "mercado_este", name: "Mercado del Este", km: 1, danger: 1, outdoor: true, description: "Puestos de lona, pregones, monedas que cambian de mano. Todo se compra y todo se murmura.", services: ["compra", "comida", "social"] },
  { id: "taberna_gamusino", name: "Taberna El Gamusino", km: 2, danger: 2, outdoor: false, description: "Vino aguado, dados cargados y la mejor colección de rumores por jarra.", services: ["bebida", "comida", "social", "alojamiento"] },
  { id: "plaza_rio", name: "Plaza del río", km: 2, danger: 1, outdoor: true, description: "El agua baja sucia pero el sol da igual. Gente parada mirando el río como si esperara algo.", services: ["social", "naturaleza"] },
  { id: "academia_menor", name: "Academia menor", km: 2, danger: 0, outdoor: false, description: "Libros encadenados, un maestro con tos y tinta por todo lo demás.", services: ["compra", "social"] },
  { id: "herreria_oeste", name: "Herrería del oeste", km: 3, danger: 1, outdoor: false, description: "El martillo nunca calla del todo. Huele a hierro caliente y a vida corta.", services: ["trabajo", "entrenamiento"] },
  { id: "camino_real", name: "Camino real", km: 3, danger: 1, outdoor: true, description: "Polvo, carretas y kilómetros. Todo lo que pasa por la ciudad pasó antes por aquí.", services: ["naturaleza"] },
  { id: "puente_viejo", name: "Puente viejo", km: 5, danger: 2, outdoor: true, description: "Dice la gente que bajo el puente vive algo. La gente dice mucho.", services: ["naturaleza"] },
  { id: "aldea_ribera", name: "Aldea de la ribera", km: 7, danger: 1, outdoor: true, description: "Huele a pan y a estiércol. La gente saluda primero y pregunta después.", services: ["comida", "social", "compra", "alojamiento"] },
  { id: "bosque_sombrio", name: "Bosque sombrío", km: 6, danger: 3, outdoor: true, description: "Los árboles tapan el cielo. Algo se mueve siempre a la altura exacta del ojo.", services: ["naturaleza"] },
  { id: "colinas_pastoriles", name: "Colinas pastoriles", km: 9, danger: 2, outdoor: true, description: "Ovejas, viento y horizonte. El mundo parece más grande y los problemas más pequeños.", services: ["naturaleza"] },
  { id: "ermita_del_ermitano", name: "Ermita del ermitaño", km: 11, danger: 1, outdoor: true, description: "Una capilla torcida y un viejo que dice saber de voces. Cobra en velas, no en monedas.", services: ["templo", "naturaleza"] },
  { id: "minas_zeal", name: "Minas de la casa Zeal", km: 12, danger: 4, outdoor: true, description: "La Casa Zeal saca plata de aquí. A veces también saca cadáveres, pero eso no se anuncia.", services: ["trabajo", "entrenamiento"] },
  { id: "pantano_bajo", name: "Pantano bajo", km: 14, danger: 5, outdoor: true, description: "El agua no fluye, espera. Hasta las aves pasan de largo.", services: ["naturaleza"] },
  { id: "ruinas_olvidadas", name: "Ruinas olvidadas", km: 15, danger: 4, outdoor: true, description: "Piedras de un reino del que ya no queda ni el nombre. Algo brilló allí la semana pasada.", services: ["naturaleza"] },
  { id: "puerto_fluvial", name: "Puerto fluvial", km: 18, danger: 2, outdoor: true, description: "Barcazas, estibadores y cartas que alguien firmó con nombre falso. El mundo empieza aquí.", services: ["compra", "bebida", "social", "trabajo", "naturaleza"] },
  { id: "granja_aislada", name: "Granja aislada", km: 10, danger: 1, outdoor: true, description: "Calabazas gordas, un perro viejo y una vieja que paga mal pero alimenta. Nadie pregunta de dónde vienes.", services: ["comida", "trabajo", "naturaleza"] },
];

export function findLocation(id: string): LocationDef {
  return LOCATIONS.find((l) => l.id === id) ?? LOCATIONS[0];
}

const WEATHER_MULT: Record<Weather, number> = {
  despejado: 1.0, nublado: 1.05, niebla: 1.25, lluvia: 1.3, tormenta: 1.5,
};

/** Duración del viaje en minutos de juego: km × 9 min, penalizado por clima. */
export function travelMinutes(fromId: string, toId: string, weather: Weather): number {
  const from = findLocation(fromId);
  const to = findLocation(toId);
  return Math.max(10, Math.round(Math.abs(to.km - from.km) * 9 * WEATHER_MULT[weather]));
}

export const NAMES_MALE = ["Aldric", "Bruno", "Ciro", "Damián", "Elio", "Fedor", "Gaspar", "Hugo"];
export const NAMES_FEMALE = ["Alba", "Elia", "Vera", "Lina", "Marta", "Nina", "Rosa", "Tecla"];
