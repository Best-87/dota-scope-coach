# DotaScope Coach — Fase 0

Coach en tiempo real para Dota 2 (overlay + voz en español) usando solo
**Game State Integration (GSI)** oficial de Valve, reglas deterministas y
marcadores manuales. Sin lectura de memoria, sin inyección, sin
automatización, sin información oculta.

Esta Fase 0 es **simulador primero**, con el **GSI en vivo ya cableado**
para la prueba guiada en partida custom en Windows.

## Qué funciona hoy

- **Simulador** con reloj de partida, play/pausa, velocidad 1x/5x/20x,
  saltos a 0:00 / 2:00 / 4:00 / 5:15 / 6:00 / 7:00 / 15:00 y escenarios
  (pos 4 runa, pos 2 water/power, pos 1 farm, pos 3 Wisdom/Tormentor, pos 5 Tormentor).
- **Motor de timers** puro y testeado (`src/domain/timers.ts`): bounty
  0:00+4:00, water 2:00/4:00, power 6:00+2:00, lotus 3:00+3:00, Wisdom
  7:00+7:00, Tormentor 15:00 (+10:00 tras kill), día/noche 5:00, cue de
  stack en :53. Timings en `PATCH_TIMINGS`, a validar contra el parche.
- **Posiciones 1-5** (`src/domain/alerts.ts`): selector Pos 1-5 con avisos
  por rol — pos 1 farm/bounty seguro/lotus/stacks, pos 2 water y power
  runes, pos 3 cubrir río/Wisdom/Tormentor, pos 4 rotación escalonada
  −45/−30/−10/0s a la power rune, pos 5 bounty/lotus/Wisdom — con voz en
  español, feed, dedup por id y prioridades.
- **Detección automática de posición** (`src/domain/roles.ts`): GSI no
  reporta la posición, así que la app la sugiere desde los roles típicos
  del héroe (~90 héroes) + señales GSI (wards encima, items de
  support/core, botella, blink), mostrando confianza y motivos. Nunca pisa
  una elección manual; la elección se recuerda por héroe en localStorage.
- **Mapa de visión** (`src/domain/vision.ts`): mapa estilizado SVG propio
  (río, líneas, junglas, torres, bases, pits de Roshan, runas, Shrines) con
  catálogo de **34 spots de ward** en ambos lados (línea, río/runa, Wisdom,
  Tormentor, Roshan, jungla, defensa/ofensiva, bounty, lotus, high ground),
  todos clicables con detalle (tipo, riesgo, motivo). La app recomienda
  sola el mejor spot según reloj, facción, posición y próximo objetivo,
  con alternativa segura; botón **“Marcar ward puesto aquí”** por spot con
  expiración (Observer 6:00 / Sentry 7:00). El overlay muestra el spot
  recomendado.
- **Overlay mock** tal como se vería en partida: próximo evento, 3 timers,
  alerta principal, indicador de riesgo estimado y estado de conexión.
- **Overlay personalizable**: botón **🔓 Desbloquear overlay** en la ventana
  principal o atajo global **Ctrl+Shift+O** dentro de Dota. En modo edición
  el overlay deja de ser click-through y se arrastra desde la marca
  central ✋ o desde cualquier fondo del panel (los controles no
  arrastran); puede pegarse a los bordes sin perder el agarre, al entrar
  en edición se desplaza hacia adentro si quedó al borde y las flechas
  del teclado lo mueven de a 1px (Shift = 10px). También se puede
  cambiar tamaño (S/M/L o slider 80-140%), opacidad (35-100%), esquina
  (6 presets) y tu posición Pos 1-5 desde el propio overlay; el rol se
  sincroniza con la ventana principal como elección manual y se recuerda
  por héroe. Al pulsar **🔒 Bloquear** vuelve a click-through (y si se olvida en
  edición, se apaga solo a los 90s). Ajustes y posición libre se guardan
  (la final, al bloquear) y se restauran al arrancar.
- **Minimapa superpuesto**: ventana transparente always-on-top sobre el
  minimapa de Dota (abajo-izquierda por defecto) que muestra **solo
  marcadores**: destino actual de la voz (power/water/bounty rune, Wisdom,
  Tormentor, Roshan, lotus, stack o ward recomendado) con anillo pulsante,
  solo una cuenta atrás pequeña, ⭐ ward recomendado y ○ alternativa segura
  (sin líneas ni iconos extra). Click-through en modo normal.
  **Calibración estilo Aura (desbloquear → ajustar → bloquear)** con botón **🔓 Desbloquear minimapa** o
  **Ctrl+Shift+M**: el cuadrado queda **totalmente transparente** —se ve
  el minimapa de Dota en tiempo real— con solo el marco punteado, las asas, los anillos de ancla y puntos de
  torre tenues en coordenadas reales (sin líneas ni iconos)
  y **asas en esquinas y bordes estilo Aura**: estira el rectángulo
  transparente hasta que coincida exacto con los bordes de tu minimapa
  (puede quedar no cuadrado; se guarda el rectángulo). Botón **1080p**
  en la barra y en la tarjeta principal: preset Full HD 1920×1080 con
  rectángulo de 260×260 abajo-izquierda. Como ajuste fino quedan dos
  anillos arrastrables sin letras, verde y rojo: **arrástralos sobre
  los Ancients** reales (o tócalos y usa las flechas); la transformación de similitud
  (traslación + escala uniforme + rotación) que lleva los Ancients
  canónicos a las anclas se aplica a **todos** los marcadores (destino,
  ward recomendado, alternativa) y a los puntos de torre, así alinear
  los dos Ancients alinea todo el mapa. Las anclas se guardan como
  fracciones del cuadrado. Arrastrar un ancla mueve solo el ancla;
  arrastrar el fondo mueve la ventana; **rueda del ratón** o **+/−**
  cambian el tamaño anclando la esquina inferior-izquierda; **flechas**
  mueven la ventana de a 1px (Shift = 10px); tras tocar un anillo, las
  flechas ajustan ese anillo; **Enter/Esc** termina. Los controles van en una
  **barra compacta fuera del cuadrado** (arriba; abajo si no cabe) con
  tamaño −/+, opacidad −/+, mostrar/ocultar, volver abajo-izquierda,
  **⌖ restablecer anillos**, **1080p** y **🔒 Bloquear**; la ventana crece solo para la
  barra y **el cuadrado no se desplaza** ni al entrar ni al salir de
  calibrar. Al bloquear (botón, Enter/Esc, atajo o auto-apagado) el
  click-through se reaplica de inmediato y también al arrancar, al
  mostrar/ocultar y en cambios de foco: bloqueado, los clics llegan al
  minimapa de Dota. Todo persistido,
  restaurado al arrancar y conservado al reinstalar encima.
- **Mapa principal limpio**: mitades Radiant verde / Dire oscura separadas
  por una banda fina de río, líneas suavizadas que pasan por las torres
  reales, puntos de torre e iconos de objetivos pequeños, leyenda, filtros
  por categoría y lado, destino de la voz resaltado con guía punteada.
- **GSI en vivo**: normalizador tolerante (`src/gsi/normalize.ts`) +
  cableado (`src/gsi/live.ts`): la app Tauri escucha en `127.0.0.1:3001`,
  emite `gsi-payload` a la ventana principal y al overlay, y al primer
  dato la UI pasa sola a modo GSI: reloj real (incluido pregame negativo),
  facción automática, héroe/nivel/oro/fase/wards encima, timers y avisos
  con voz desde el reloj real (dedup por id, sin leer avisos vencidos tras
  una reconexión, voz solo en la ventana principal). En navegador/preview
  la suscripción es no-op y el simulador queda intacto. Receptor Node
  (`scripts/gsi-receiver.mjs`) para probar sin Dota, con token.
- **Esqueleto Tauri 2** (`src-tauri/`): ventana principal + overlay
  transparente always-on-top click-through, visible desde el arranque
  arriba a la derecha (margen 16px, con escala DPI) y con botón
  Mostrar/Ocultar overlay en la ventana principal, listener GSI en Rust que emite
  el payload al frontend. Workflow de GitHub Actions (`windows.yml`) que compila el
  instalador MSI/NSIS en `windows-latest` en cada push a `main` y sube el
  artefacto `dotascope-coach-windows`. Los iconos del bundle se generan en
  CI con `scripts/make-icon.py` (el repo queda solo texto). Plan completo en
  [`docs/PLAN.md`](docs/PLAN.md).

## Cómo correr

```bash
npm install
npm test          # vitest: timers, alertas, visión, GSI
npm run dev       # simulador en el navegador
npm run build     # build de producción
node scripts/make-preview.mjs   # preview HTML de un solo archivo
GSI_TOKEN=tu-token npm run gsi  # receptor GSI local en 127.0.0.1:3001
```

Probar el receptor sin Dota:

```bash
curl -X POST http://127.0.0.1:3001/ -H 'content-type: application/json' \
  --data @tests/fixtures/gsi-playing.json
```

## Windows: prueba GSI guiada (partida custom)

1. Descargar el artefacto `dotascope-coach-windows` desde GitHub Actions
   (pestaña Actions → última corrida verde → Artifacts) e instalar el
   `.exe` NSIS (instalación por usuario, sin admin) o el `.msi`.
2. Copiar `config/gamestate_integration_dotascope_coach.cfg` a
   `...\steamapps\common\dota 2 beta\game\dota\cfg\gamestate_integration\`
   (crear la carpeta `gamestate_integration` si no existe). Para esta
   prueba el token ya viene como `TOKEN_DE_PRUEBA`, el mismo que espera la
   app; en Fase 1 será un token generado por instalación.
3. Añadir `-gamestateintegration` en opciones de lanzamiento de Steam
   (Dota 2 → Propiedades → Opciones de lanzamiento) y jugar en
   **ventana sin bordes**.
4. Abrir DotaScope Coach, entrar a una partida **custom** (no ranked
   todavía): al primer dato GSI el estado pasa a «GSI conectado» con tu
   héroe y reloj, y el overlay (arriba a la derecha, botón Mostrar/Ocultar en la
   ventana principal) sigue la partida. Validar overlay
   click-through, FPS, voz y campos reales (en especial cargas de wards
   combinadas) antes de usarlo en partidas reales.

## Límites conocidos / stubs honestos

- **Sin prueba con Dota real todavía**: el payload GSI es un fixture
  construido según la forma documentada; los campos reales se confirman en
  la PC del usuario.
- **Tauri compilado en CI Windows**, no en Linux: el instalador sale del
  workflow; el comportamiento del overlay en una PC real aún se valida en
  la prueba guiada.
- El modo “GSI real” ya escucha el evento de Tauri; falta validarlo con un
  payload real en la PC del usuario (custom) y, en Fase 1, token generado
  por instalación e instalador guiado del `.cfg`.
- Riesgo de emboscada y visión son **estimaciones con motivo**, nunca
  información oculta. Pull/stack por campamento y timings exactos se
  validan en custom contra el parche vigente.
- La voz depende de las voces en español del sistema/navegador; si no hay,
  quedan los avisos en texto.
