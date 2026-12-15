# Mapeo de mecánicas de referencia → Motor del Humano

Antes de escribir código revisamos cómo resuelven estos problemas los juegos de referencia.
Cada sección: qué hace el juego de referencia, qué tomamos, qué descartamos.

## 1. Godville (base directa del proyecto)

**Qué hace**: el héroe actúa solo; el jugador es un dios que escribe en un diario que el héroe
puede obedecer o ignorar; hay barra de progreso de aventura, personalidad alineada (bruta/buena),
nivel, oro, inventario, mascota, misiones automáticas y un log cronológico de todo.

**Tomamos**:
- El héroe como agente autónomo cuyo comportamiento surge de su estado interno, no de órdenes.
- El log cronológico de acontecimientos como registro canónico de la partida (nuestro `EventLog`).
- La relación dios→héroe como canal de influencia con probabilidad de éxito variable (stub de susurros).
- La idea de "el mundo sigue avanzando sin el jugador" (simulación en segundo plano / catch-up).

**Descartamos**: la barra única de progreso, el tono humorístico forzado, el avance lineal
de aventura, las estadísticas planas tipo MMORPG.

## 2. Crusader Kings III (CK3)

**Qué hace**: personajes con traits con intensidad binaria/terciaria, sistema de *stress* que
acumula al actuar contra la propia personalidad, *opinions* por pares con múltiples causas,
*lifestyles* (XP de estilo de vida con perks), esquemas (plans a largo plazo), salud con
curvas por edad y eventos de vida con decisiones.

**Tomamos**:
- Traits con intensidad (nuestro: 0–100 en vez de 3 niveles discretos).
- **Estrés por incongruencia**: cuando una acción elegida contradice valores/traits, sube estrés
  y resentimiento interno (mecánica CK3 de "coping"). Esto es clave para que la personalidad
  *inhiba* opciones además de bonus-score.
- Opiniones por pares con varias dimensiones independientes (nuestro vector de relación de 7 ejes,
  -100..100 cada uno, en vez de la opinión única de CK3).
- Curvas de salud/envejecimiento por edad con riesgo creciente de enfermedad/muerte.
- Objetivos a largo plazo (nuestro `Goal` con prioridad) análogos a schemes/lifestyles.

**Descartamos**: el mapa político, los esquemas como minijuego, la genética dinámica de traits.

## 3. The Sims (1–4)

**Qué hace**: necesidades (motives) que decaen con el tiempo y con la actividad; autonomía por
*utility scoring* (cada objeto/acción puntúa según urgencia de motives + personalidad + estado de
ánimo); el personaje elige continuamente la acción de mayor puntuación.

**Tomamos**:
- Curvas de urgencia por necesidad: lineal bajo el 50 %, exponencial por encima; hambre/sueño
  críticos **dominan** sobre cualquier otra puntuación (no se muere de hambre por ir de fiesta).
- Utilidades multiplicativas, no aditivas puras: score = relevancia_para_necesidad × urgencia ×
  modificador de personalidad, con ruido para conducta emergente.
- Decay diferenciado: dormir recupera energía pero no hambre; trabajar gasta energía y hambre más
  rápido. Cada acción declara sus deltas por hora de juego.

**Descartamos**: los objetos interactivos como nodos (nuestras acciones son actividades con
duracion), el modo construcción.

## 4. RimWorld

**Qué hace**: pawn con traits fijos, necesidades, mood agregado (media ponderada de
pensamientos/moodlets recientes con decay), riesgos de *break* (colapso mental) por umbral de
mood, prioridades de trabajo, salud por partes del cuerpo, y biblias de datos en XML.

**Tomamos**:
- **Moodlets**: emociones como pensamientos puntuales con intensidad y decay hacia 0
  (nuestro `Emotion` con half-life), no estados binarios.
- **Umbral de colapso**: si el ánimo agregado cae bajo un umbral dependiente de compostura/voluntad,
  el humano entra en un estado alterado (apático, ansioso, iracundo) que altera sus decisiones
  durante horas/días.
- Salud por condición (lesiones, enfermedades, crónicas) con severidad y recuperación, en vez de
  una sola barra de HP.
- Definición de contenido en datos planos (nuestros catálogos de acciones/traits/skills son
  tablas declarativas, fáciles de expandir).

**Descartamos**: la simulación por partes del cuerpo (demasiado para la base), las facciones.

## 5. Dwarf Fortress

**Qué hace**: personalidad como facetas + valores + creencias; *stress* acumulativo por
experiencias negativas con memoria; necesidades ("pray to X", "be with friends") que generan
pensamientos si quedan insatisfechas; recuerdos episódicos que re-abren heridas emocionales.

**Tomamos**:
- Separación **facetas (traits) / valores / motivaciones** como tres capas distintas de
  personalidad, cada una afectando decisiones de forma diferente.
- **Memoria episódica con carga emocional**: los eventos guardan un `emotionalCharge`; recuerdos
  recientes y muy cargados re-aparecen como moodlets (la base para la IA de memoria futura).
- Necesidades "superiores" (social, ocio, devoción) que generan incomodidad progresiva si no se
  atienden, modelada como decay lento y umbral de queja.

**Descartamos**: la simulación geológica/ecológica, el nivel de detalle por miembro.

## 6. Victoria 3 (referencia del usuario para investigación)

**Qué hace**: investigación por *buckets* (innovación se acumula hacia tecnologías con
prerrequisitos), población con profesiones y cualificaciones (qualifications) que requieren
alfabetización/riqueza para desbloquear empleos.

**Tomamos**:
- **Cualificación previa**: no puedes ejercer/en aprender ciertas profesiones sin requisitos
  (skill level, atributos, dinero, reputación). Modelado como `Requirements` en profesiones.
- Progreso por acumulación continua hacia objetivos con prerrequisitos en cadena (lo usaremos
  para el sistema de rituales/árboles divinos; en el humano, para especializaciones profesionales).

**Descartamos**: economía de mercado nacional (para la base solo economía personal).

## 7. DREDGE (referencia para bestiario/aberraciones)

**Qué hace**: criaturas reconocibles por su organismo base + alteración descrita, sin taxonomía
artificial; tensión/peligro creciente en zonas.

**Tomamos** (para el mundo, no el motor humano): nomenclatura descriptiva de aberraciones y
ecosistema con roles (depredador/presa/carroñero). Se integrará en la capa de mundo, no ahora.

## 8. Síntesis: arquitectura del motor resultante

```
Tick (minutos de juego)
 ├─ TimeSystem      : avanza reloj, dispara catch-up tras ausencia (Godville: mundo que no espera)
 ├─ NeedsSystem     : decay por hora + efectos de acción (Sims: curvas de urgencia)
 ├─ EmotionSystem   : moodlets con decay exponencial, mood agregado, umbral de colapso (RimWorld)
 ├─ HealthSystem    : condiciones, enfermedad, envejecimiento, riesgo de muerte (CK3/RimWorld)
 ├─ Personality     : traits 0-100 + valores + motivaciones 1-100 (DF: 3 capas separadas)
 ├─ DecisionSystem  : utility scoring con inhibición por incongruencia (Sims + CK3 stress)
 ├─ ActionSystem    : catálogo declarativo de acciones con duración, requisitos y efectos
 ├─ SkillSystem     : XP con gating de estudio (-200% sin estudio), requisitos (Victoria 3)
 ├─ EconomySystem   : dinero personal, salarios, precios, compras
 ├─ RelationSystem  : 7 ejes por par + memoria de eventos (CK3 opiniones)
 ├─ MemorySystem    : log canónico + recuerdos episódicos con carga emocional (DF)
 └─ DeityLink (stub): confianza, percepción de la deidad, canal de susurros (Godville)
```

Reglas transversales:
- **Determinismo**: RNG con semilla; misma semilla + mismas entradas = misma crónica (testeado).
- **Catch-up cronológico**: al reabrir, se simulan los minutos en orden reconstruyendo eventos;
  no se "saltan" a un estado final (decisión confirmada en el diseño).
- **Datos declarativos**: añadir acciones/skills/traits = añadir entradas a tablas, no tocar el motor.
- **Puertos para IA**: memoria episódica y percepción de la deidad ya son estructuras del estado;
  la IA (modelo local) se enchufará después sobre ellas sin reescribir el motor.
