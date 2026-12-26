# DotaScope Coach — Plan detallado

Coach en tiempo real para Dota 2 con overlay y avisos de voz, usando solo Game State Integration (GSI) de Valve, datos públicos y entradas manuales del jugador. Sin lectura de memoria, sin inyección, sin automatización de acciones y sin información oculta.

## 1. Objetivo

Ayudar durante la partida con decisiones de timing y riesgo:

- Runas: bounty, agua y poder.
- Pulls, stacks, lotos y Shrines of Wisdom.
- Tormentor, Roshan, Aegis, día/noche e ítems neutrales.
- Riesgo probable de emboscada o rotación.
- Dónde colocar visión si eres support, con zona recomendada en un minimapa del overlay y motivo.
- Rotaciones de posición 4 al medio para asegurar runas de poder con el mid.
- Momento favorable o desfavorable para intentar Roshan.
- Próximo ítem, nivel, talento y picos de poder propios.

El coach no juega por el usuario: no pulsa teclas, no hace clics, no mueve la cámara y no revela enemigos fuera de visión.

## 2. Principios

1. **Solo GSI oficial**: Dota envía JSON a una app local configurada por el jugador.
2. **Local primero**: la partida se procesa en la PC; no hace falta servidor propio para el MVP.
3. **Reglas para timers, IA para contexto**: los avisos críticos son deterministas y testeables. Un LLM nunca decide si una runa aparece en 20 segundos.
4. **Pocos avisos, bien priorizados**: cada alerta tiene prioridad, ventana útil, cooldown y expiración. Nada de spam.
5. **Incertidumbre explícita**: “riesgo alto de rotación” no es “viene un gank”. La UI muestra confianza y motivo.
6. **Configuración por parche**: todos los timings viven en un archivo versionado, no dispersos por el código.
7. **Preview antes de publicar**: igual que en DotaScope, cada fase se prueba en simulador y luego en partida local/custom antes de usarla en ranked.

## 3. Arquitectura propuesta

### App de escritorio

- **Tauri 2 + React + TypeScript** para reutilizar el lenguaje visual y parte del stack de DotaScope con una app liviana.
- Ventana principal de configuración.
- Ventana overlay transparente, siempre encima, click-through y posicionable.
- Dota en **ventana sin bordes** para que el overlay sea visible.
- Atajos globales para mostrar/ocultar, silenciar y marcar eventos manuales.
- Voz en español con cola de prioridad; si la voz del webview no es fiable en Windows, usar la voz del sistema mediante el backend.

Si el spike de Tauri muestra problemas serios de overlay/click-through, el plan B es Electron. No se decide por gusto: se decide con una prueba en Windows.

### Flujo de datos

```text
Dota 2
  │  GSI: HTTP POST JSON a 127.0.0.1
  ▼
Receptor local con token
  ▼
Normalizador de estado ──► historial corto de la partida
  ▼
Motor de reglas ──► timers / riesgo / Roshan / picos propios
  ▼
Priorizador de alertas ──► overlay + voz
```

### Repositorio

Recomendación: repo separado, por ejemplo `Best-87/dota-scope-coach`, para no mezclar una app Windows con la PWA ni arriesgar su deploy. Comparte identidad visual y, más adelante, puede enlazar a DotaScope para el análisis post-partida.

Estructura inicial:

```text
src/
  app/            ventana principal y configuración
  overlay/        UI transparente en partida
  domain/         estado, timers, reglas, riesgo, Roshan
  gsi/            tipos y normalización del payload
  voice/          cola y síntesis de voz
  simulator/      reloj y escenarios de prueba
src-tauri/        servidor local, ventanas, atajos, instalador GSI
config/
  patch-timings.json
tests/
  fixtures/       payloads GSI de ejemplo sin datos personales
```

## 4. Datos disponibles y límites

GSI puede aportar, según la configuración y el modo: reloj y fase de partida, marcador, día/noche, héroe propio, nivel, vida/maná, oro, ítems, habilidades, edificios y eventos como Roshan/Aegis. La primera tarea técnica es capturar un payload real en la PC del usuario y fijar el contrato con fixtures, porque Valve puede cambiar campos sin avisar.

GSI jugando **no** debe asumirse como fuente de:

- Posiciones enemigas ocultas o estado de la niebla.
- Cooldowns, ítems u oro enemigos no visibles.
- Wards enemigos.
- Intención real de emboscada.

Por eso el sistema combina tres fuentes legítimas:

1. GSI.
2. Conocimiento del parche y del mapa.
3. Marcadores manuales con atajos: “falta el 4”, “smoke visto”, “ward puesto”, “ulti enemiga usada”, “Roshan murió” si el evento no llegara.

La lectura automática del minimapa por captura de pantalla queda fuera del MVP. Solo se evaluaría en una fase posterior, con revisión específica de reglas/riesgo, porque aunque usa lo que el jugador ve, automatizar esa interpretación puede entrar en zona gris.

## 5. Motor de alertas

Cada alerta se modela así:

```ts
type Alert = {
  id: string;
  kind: 'rune' | 'pull' | 'stack' | 'roshan' | 'risk' | 'item' | 'objective';
  priority: 1 | 2 | 3 | 4 | 5;
  startsAt: number;      // tiempo de partida
  expiresAt: number;
  title: string;         // texto corto para overlay
  voice?: string;        // frase corta, opcional
  reason: string;        // por qué se recomienda
  confidence: 'exacta' | 'alta' | 'media' | 'baja';
  cooldownKey: string;
};
```

Reglas del priorizador:

- Máximo una frase de voz cada pocos segundos, salvo prioridad crítica.
- Si dos avisos coinciden, gana el de ventana más corta.
- Un aviso vencido se descarta, no se lee tarde.
- Perfiles por posición 1–5 y por línea; un carry no recibe spam de stacks y un support no recibe cada detalle de farm.
- Modo “solo voz”, “solo overlay” y “silencio total” con atajo.

## 6. Timers del MVP

Valores a validar contra el parche vigente al implementar; hoy la referencia revisada indica:

| Evento | Timing base | Aviso sugerido |
| --- | --- | --- |
| Bounty runes | 0:00 y cada 4:00 | −20 s según rol |
| Water runes | 2:00 y 4:00 | −20 s, foco mid/support |
| Power runes | desde 6:00, cada 2:00 | −25 s y −5 s |
| Lotus pools | desde 3:00, cada 3:00 | −20 s si estás en línea lateral |
| Shrines of Wisdom | desde 7:00, cada 7:00 | −30 s |
| Stacks | cada minuto, segundo según campamento | −10 s |
| Pulls | según campamento/línea/facción | ventana de preparación |
| Tormentor | 15:00 y 10:00 tras morir | −45 s |
| Roshan | ventana tras morir; se acorta con cada kill | inicio de ventana y garantía |
| Aegis | expiración tras recogida | −60 s y −15 s |
| Día/noche | cada 5:00 | solo si afecta al héroe/plan |
| Ítems neutrales | tiers por tiempo | aviso breve |

Pull y stack necesitan una tabla por campamento, facción y línea validada en mapa actual. No se copiarán timings viejos sin probarlos en una partida custom.

## 7. Riesgo de emboscada

Salida: nivel de riesgo bajo/medio/alto, motivo principal y acción sugerida. Ejemplos:

- “Riesgo alto: power rune en 15 s y es de noche. Retrocede o pide visión.”
- “Riesgo medio: falta el support enemigo marcado hace 25 s.”
- “Riesgo alto: estás adelantado, sin ultimate y con poca vida.”

Factores iniciales:

- Reloj: power rune, noche, minutos típicos de rotación.
- Estado propio: vida/maná, posición aproximada si GSI la expone para el héroe propio, distancia a torre si puede derivarse, ultimate e ítems defensivos disponibles.
- Contexto: marcador, torres caídas, muertes recientes y eventos visibles.
- Marcadores manuales: enemigo ausente, smoke visto, ward propio expirado, ulti enemiga disponible/usada.
- Héroes enemigos conocidos tras el draft, si el dato está disponible de forma legítima en ese momento; si no, selección manual opcional.

Cada factor suma o resta puntos con decaimiento temporal. El modelo empieza como reglas transparentes y ajustables, no como caja negra. Se registra qué alertas aparecieron para revisar después si ayudaron o molestaron.

## 8. Visión para supports (posiciones 4 y 5)

El coach recomienda **zona y momento**, no solo “pon un ward”. El overlay muestra un minimapa pequeño con el punto/zona sugerida, una alternativa más segura y el motivo: por ejemplo, “Observer en la entrada alta del río antes de la runa de las 6:00” o “Visión defensiva en la entrada de tu jungla: van por detrás y Roshan vuelve en 1:30”.

### Cómo decide

Entradas:

- Facción, posición (4 o 5), línea y fase de partida.
- Próximo objetivo: power rune, bounty, Wisdom, loto, Tormentor, Roshan o torre.
- Torres vivas/caídas y si el equipo va por delante o por detrás (marcador y estado visible).
- Día/noche y pit de Roshan correspondiente.
- Wards que llevas y, si GSI lo expone de forma fiable, cambios en tus cargas al colocarlos.
- Wards propios registrados: si tu posición propia está disponible en GSI al bajar una carga, se guarda lugar y hora para avisar expiración; si no, atajo manual “ward puesto aquí” y selección rápida de zona.
- Riesgo de emboscada: si ir solo es peligroso, recomienda esperar, ir con compañero, usar smoke o elegir el punto defensivo alternativo.

Salida:

- Tipo: Observer, Sentry o ambos.
- Zona principal y alternativa segura en minimapa.
- Cuándo ir: por ejemplo, 45–30 s antes del objetivo, no encima del minuto.
- Motivo y confianza.
- Aviso de expiración a los 6:00 de Observer y 7:00 de Sentry, y recordatorio de no dejar stock lleno sin usar. Valores a validar por parche.

### Reglas por momento

- **Inicio/línea:** visión de entrada a línea y campamento de pull; sentry si el rival bloquea o hay invisibles.
- **Antes de power rune:** visión de río/altura cercana al lado que cubrirás, colocada en la rotación previa cuando sea seguro.
- **Bounty/Wisdom/loto:** cubrir la entrada al objetivo sin regalar posición.
- **Si van por delante:** visión ofensiva en jungla enemiga y salidas hacia objetivos.
- **Si van por detrás:** visión defensiva en entradas a tu jungla y zona de farm del carry.
- **Antes de Roshan/Tormentor:** entradas al pit y rutas de llegada enemigas; sentry para limpiar visión rival si el equipo va a disputarlo.
- **Tras perder un ward rápido:** no repetir el mismo punto exacto; sugerir desplazamiento lateral y posible sentry enemiga.

Limitación honesta: sin lectura de pantalla ni datos ocultos, el coach no sabe dónde están todos los wards aliados/enemigos. Por eso registra los tuyos y permite marcar “ward aliado aquí” o “me dewardearon” con atajos; con eso evita duplicar zonas y aprende qué puntos están quemados en esa partida.

## 9. Posición 4: rotación al medio por runas

Perfil específico de pos 4, activo sobre todo entre los minutos 4 y 14:

- **Water runes 2:00 y 4:00:** normalmente no abandonar la línea solo por esto, porque aparecen en ambos lados; avisar solo si ya estás cerca del río, tu offlaner está seguro o hay oportunidad clara de gank.
- **Power runes 6:00, 8:00, 10:00, 12:00…:** secuencia de avisos:
  - **−45 s:** “Prepara rotación: deja la línea segura y avisa a tu offlaner.”
  - **−30/−20 s:** “Camina al río; cubre el lado contrario al que va tu mid si pueden coordinarlo.”
  - **−10 s:** “Posiciónate en altura/fog cerca de la runa; no te muestres antes de tiempo.”
  - **Al aparecer:** asegurar para el mid, denegar al rival o pelear si tienen ventaja.
  - **Después:** siguiente acción sugerida: gank con la runa, ward de río, stack de vuelta o regresar a la offlane antes de perder demasiada experiencia.
- Condiciones para cancelar o bajar prioridad: offlaner bajo torre con dive probable, tu vida/maná bajos, sin TP si la vuelta es larga, enemigo pos 4 ya mostrado en tu línea o mid sin necesidad porque domina y tiene visión.
- Coordinación con visión: si llevas Observer/Sentry, la rotación incluye dónde dejar visión de río sin exponerte.
- El aviso se adapta a facción y distancia: salir de offlane top Radiant no tarda lo mismo que desde otra ruta; los tiempos se calibran en custom/simulador y se ajustan por héroe/velocidad si GSI expone esos datos.

Ejemplo de voz: “Pos 4, en 30 segundos salí hacia el río para la runa de las seis. Dejá visión en la entrada alta si es seguro.”

## 10. Recomendación de Roshan

No basta con “Roshan está vivo”. El coach calcula una ventana y una recomendación:

- **Preparar**: Roshan vuelve pronto; poner visión, juntar equipo, guardar ultimates.
- **Intentar**: ventaja numérica o de ítems, enemigos muertos/lejos según información visible o marcada, Aegis valioso para el carry, pit favorable por día/noche.
- **Evitar/ceder**: equipo sin ultimates, enemigos con buyback probable, desventaja clara o Aegis a punto de no aprovecharse.
- **Aprovechar Aegis**: tiempo restante y objetivo sugerido: torre, Tormentor, pelea o farm seguro.

La recomendación siempre muestra 2–3 motivos. Si faltan datos, baja la confianza en vez de inventar.

## 11. Interfaz

Estilo DotaScope: fondo casi negro, bordes dorados finos, verde/rojo solo para estados.

Overlay mínimo:

- Próximo evento con cuenta atrás.
- Hasta tres timers secundarios.
- Una alerta principal cuando importa.
- Indicador de riesgo discreto.
- Estado de conexión GSI.

Ventana principal:

- Estado de instalación GSI y botón para instalar/reparar.
- Rol, línea, héroe y perfil de avisos.
- Volumen, voz, anticipación de avisos y posición del overlay.
- Simulador con reloj acelerado y escenarios.
- Registro de alertas de la última partida.

## 12. Cómo funcionará en Windows

La app es **para Windows** y se entrega como instalador `.exe`/`.msi`, no como página web. El usuario no necesita Node, Rust ni consola.

### Experiencia del usuario

1. Instalas DotaScope Coach como cualquier programa. Queda en el menú Inicio y, si quieres, en la bandeja del sistema.
2. Al abrirlo por primera vez, un asistente detecta Steam y la carpeta de Dota 2. Si hay varias bibliotecas de Steam, te deja elegir.
3. Pulsas **“Instalar conexión con Dota”**. La app crea el archivo:
   `...\steamapps\common\dota 2 beta\game\dota\cfg\gamestate_integration\gamestate_integration_dotascope_coach.cfg`
   Ese archivo solo le dice a Dota: “envía el estado a esta app local, con este token”.
4. La app te muestra el único paso manual en Steam: clic derecho en Dota 2 → Propiedades → Opciones de lanzamiento → añadir `-gamestateintegration`. No editamos la configuración de Steam por detrás.
5. En Dota eliges **Ventana sin bordes**. En pantalla completa exclusiva, Windows/Dota tapan cualquier overlay.
6. Abres el coach antes o durante la partida. Escucha solo en `127.0.0.1` (tu propia PC), verifica el token y muestra “Esperando partida” → “Conectado” cuando GSI empieza a enviar datos.
7. El overlay aparece encima del juego, transparente y click-through: tus clics pasan a Dota. Con atajos globales lo ocultas, lo mueves en modo edición, silencias la voz o marcas eventos.
8. La voz usa voces de Windows en español cuando estén instaladas; si no, la app avisa y permite elegir otra voz o solo texto.
9. Al desinstalar o pulsar “Quitar conexión”, se borra el `.cfg` del coach y Dota deja de enviar datos. No se modifican archivos del juego ni se inyecta nada en el proceso.

### Detalles técnicos Windows

- **Tauri 2**: ventana principal + ventana overlay always-on-top, transparente y click-through; atajos globales y bandeja del sistema.
- **Sin permisos de administrador** en uso normal, salvo que la carpeta de Steam esté protegida; en ese caso la app lo explica y pide confirmación puntual.
- **Firewall**: al escuchar solo en localhost no debería pedir abrir puertos a Internet. Si Windows pregunta, la recomendación es permitir solo red privada/local según el diálogo mostrado.
- **Escala y monitores**: soporte de DPI 100–200 %, resoluciones 1080p/1440p/ultrawide y posición guardada por monitor.
- **Rendimiento**: objetivo de CPU/RAM bajos y sin captura de pantalla en el MVP; se mide FPS con y sin overlay en la Fase 0.
- **SmartScreen/antivirus**: un instalador sin firma puede mostrar aviso de Windows. Para uso personal se documenta; si se distribuye a otros, se evalúa firma de código.
- **Compilación**: el instalador Windows se compila y prueba en un entorno Windows (GitHub Actions `windows-latest` y tu PC), porque generar y validar un `.msi` desde Linux no es fiable.
- **Actualizaciones**: primero manuales desde GitHub Releases; automáticas solo cuando el instalador esté estable.

## 13. Fases

### Fase 0 — Spike de viabilidad

- Esqueleto Tauri/React.
- Receptor GSI local con token y fixture grabado.
- Overlay transparente click-through en ventana sin bordes.
- Instalación guiada del `.cfg` y opción `-gamestateintegration`.
- Simulador básico.

**Aceptación:** en la PC del usuario, una partida custom muestra reloj y héroe en overlay sin robar clics ni bajar FPS de forma perceptible.

### Fase 1 — MVP de timers

- Runas, lotos, Wisdom, stack/pull básico, Tormentor, Roshan/Aegis, día/noche.
- Perfil pos 4 con rotación al medio para power runes desde 6:00 y avisos escalonados.
- Visión support v1: zona recomendada en minimapa por objetivo/fase, alternativa segura y expiración de wards propios registrados.
- Voz en español y perfiles por rol.
- Configuración de anticipación y silencio.
- Tests unitarios de cada timer y escenarios de simulador.

**Aceptación:** una partida completa sin avisos tardíos, duplicados o fuera de rol; timers correctos al pausar/reanudar.

### Fase 2 — Coach contextual

- Próximo ítem y oro faltante, nivel/talento, ultimate lista.
- Marcadores manuales con atajos.
- Riesgo de emboscada v1 y recomendación Roshan v1 con motivos.
- Resumen post-partida de alertas.

**Aceptación:** cada recomendación explica su motivo y nivel de confianza; el usuario puede desactivar cualquier familia de avisos.

### Fase 3 — Integración DotaScope

- Enlace a análisis post-partida.
- Builds y matchups del héroe desde datos ya usados por DotaScope.
- Ajuste de perfiles según historial propio: por ejemplo, si suele perder power runes o morir antes de Roshan.
- IA opcional para resumen entre partidas, no para timers en vivo.

### Fase 4 — Solo si vale la pena

- Segunda pantalla/móvil como companion por red local.
- Evaluación separada de lectura de minimapa, con decisión explícita de riesgo.
- Instalador firmado y actualizaciones automáticas.

## 14. Pruebas

- Unitarias: timers, pausa, saltos de reloj, cambio de parche, priorización y cooldowns.
- Fixtures GSI: draft, inicio, pausa, Roshan, Aegis, fin de partida y payloads incompletos.
- Simulador: escenarios guionados a velocidad normal y acelerada.
- Manual en custom: overlay, clics, alt-tab, resolución/escala de Windows, FPS y voz.
- Privacidad: servidor solo en `127.0.0.1`, token por instalación, sin subir payloads.

## 15. Riesgos y decisiones

| Riesgo | Mitigación |
| --- | --- |
| Valve cambia GSI | Contrato con fixtures, parser tolerante y modo degradado |
| Overlay bloquea clics | Click-through probado en Fase 0; atajo de ocultado |
| Spam de voz | Prioridades, cooldowns, perfiles por rol |
| Timings de parche viejos | Config versionada y validación en custom |
| Zona gris de terceros | Solo GSI + manual; nada de memoria/inyección/automatización |
| Instalador sin firma genera aviso de Windows | Documentarlo; firma solo si se distribuye en serio |
| Recomendación mala de Roshan/gank | Motivos, confianza y registro para ajustar reglas |

Decisiones para antes de construir:

1. ¿Repo nuevo `dota-scope-coach` o dentro de `dota-scope`? Recomendado: nuevo.
2. ¿Juegas más pos 4, pos 5 o ambos? Ambos perfiles están en el plan; se afina primero el que más uses.
3. ¿Overlay, voz o ambos por defecto? Recomendado: ambos, voz muy selectiva.
4. Windows confirmado como plataforma objetivo.

## 16. Primer entregable si apruebas

Fase 0 + una primera pantalla del overlay en simulador para que la veas y la apruebes antes de tocar tu instalación de Dota. Después, prueba guiada en partida custom con el archivo GSI.
