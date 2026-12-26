# DotaScope Coach — Fase 0

Coach en tiempo real para Dota 2 (overlay + voz en español) usando solo
**Game State Integration (GSI)** oficial de Valve, reglas deterministas y
marcadores manuales. Sin lectura de memoria, sin inyección, sin
automatización, sin información oculta.

Esta Fase 0 es **simulador primero**: todo se prueba sin tocar Dota ni Steam.

## Qué funciona hoy

- **Simulador** con reloj de partida, play/pausa, velocidad 1x/5x/20x,
  saltos a 0:00 / 2:00 / 4:00 / 5:15 / 6:00 / 7:00 / 15:00 y escenarios
  (runa pos 4, Wisdom, Tormentor, noche/defensa).
- **Motor de timers** puro y testeado (`src/domain/timers.ts`): bounty
  0:00+4:00, water 2:00/4:00, power 6:00+2:00, lotus 3:00+3:00, Wisdom
  7:00+7:00, Tormentor 15:00 (+10:00 tras kill), día/noche 5:00, cue de
  stack en :53. Timings en `PATCH_TIMINGS`, a validar contra el parche.
- **Rotación pos 4 al medio** (`src/domain/alerts.ts`): avisos escalonados
  −45/−30/−10/0s antes de cada power rune, con voz en español
  (`speechSynthesis`, con guarda y cooldown), feed de avisos, dedup por id
  y prioridades. Pos 5 recibe bounty/wisdom sin spam de rotación.
- **Visión support** (`src/domain/vision.ts`): minimapa estilizado SVG (sin
  asset del juego) con zona recomendada + alternativa segura + motivo,
  según objetivo próximo (runa/río, Wisdom, Tormentor), fase, facción y
  rol. Botón **“Ward puesto”** con cuenta atrás de expiración Observer 6:00.
- **Overlay mock** tal como se vería en partida: próximo evento, 3 timers,
  alerta principal, indicador de riesgo estimado y estado de conexión.
- **Capa GSI**: normalizador tolerante (`src/gsi/normalize.ts`) + fixture +
  receptor local Node (`scripts/gsi-receiver.mjs`) en `127.0.0.1` con
  chequeo de token, probado con curl.
- **Esqueleto Tauri 2** (`src-tauri/`): ventana principal + overlay
  transparente always-on-top click-through, listener GSI en Rust que emite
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

## Windows: pasos siguientes (Fase 1)

1. Descargar el artefacto `dotascope-coach-windows` desde GitHub Actions
   (pestaña Actions → última corrida verde → Artifacts) e instalar el
   `.exe` NSIS (instalación por usuario, sin admin) o el `.msi`.
2. En la PC del usuario: instalar la app, que detecte Steam/Dota y copie
   `config/gamestate_integration_dotascope_coach.cfg` a
   `...\dota 2 beta\game\dota\cfg\gamestate_integration\` con token propio.
3. Añadir `-gamestateintegration` en opciones de lanzamiento de Steam y
   jugar en **ventana sin bordes**.
4. Capturar un payload GSI real en partida custom, fijar el contrato con
   fixtures reales (en especial: cargas de wards combinadas y posición
   propia) y validar overlay click-through + FPS.

## Límites conocidos / stubs honestos

- **Sin prueba con Dota real todavía**: el payload GSI es un fixture
  construido según la forma documentada; los campos reales se confirman en
  la PC del usuario.
- **Tauri compilado en CI Windows**, no en Linux: el instalador sale del
  workflow; el comportamiento del overlay en una PC real aún se valida en
  la prueba guiada.
- El modo “GSI real” de la UI es un stub visual; la conexión viva llega con
  la app Windows.
- Riesgo de emboscada y visión son **estimaciones con motivo**, nunca
  información oculta. Pull/stack por campamento y timings exactos se
  validan en custom contra el parche vigente.
- La voz depende de las voces en español del sistema/navegador; si no hay,
  quedan los avisos en texto.
