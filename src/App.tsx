import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { formatClock, nextEvents, ROLES, ROLE_LABELS, type Faction, type Role } from './domain/timers';
import { alertsInWindow, estimateRisk, nextScheduledAlert, type CoachAlert } from './domain/alerts';
import { recommendVision, WARD_SPOTS, spotById, type SpotTag, type VisionRecommendation, type WardSpot } from './domain/vision';
import { deriveDestination, laneAnchor, type Destination } from './domain/destination';
import { inferRole, rememberedRole, rememberRole } from './domain/roles';
import { speakSpanish } from './voice';
import type { NormalizedState } from './gsi/normalize';
import {
  GSI_TEST_TOKEN, deriveLiveUpdate, isNewMatchClock,
  prettyHero, prettyPhase, subscribeGsi,
} from './gsi/live';
import {
  EDIT_HOTKEY_LABEL, applyOverlayWindow, currentOverlayPosition,
  emitEditMode, emitRoleManual, listenOverlayEvents, nudgeOverlayWindow,
  onOverlayMoved, overlayIsVisible, registerEditHotkey,
  setOverlayVisible, startOverlayDrag,
} from './overlay';
import { isDragBlockedTarget } from './drag';
import {
  EDIT_KEY, PRESET_LABELS, ROLE_SYNC_KEY, SETTINGS_KEY, loadEditMode,
  loadSettings, parseRoleSync, parseSettings, saveEditMode, saveRoleSync,
  saveSettings, type OverlayPreset, type OverlaySettings,
} from './overlaySettings';
import {
  MINIMAP_HOTKEY_LABEL, applyMinimapWindow, currentMinimapSquarePosition,
  emitMinimapEdit, listenMinimapEvents, minimapIsVisible,
  nudgeMinimapWindow, onMinimapFocusChanged, onMinimapMoved, registerMinimapHotkey,
  resolveMinimapLayout, setMinimapLocked, setMinimapVisible, startMinimapDrag,
} from './minimap';
import {
  MINIMAP_EDIT_KEY, MINIMAP_SETTINGS_KEY, MINIMAP_SIZE_STEP,
  MINIMAP_TOOLBAR_HEIGHT, loadMinimapEdit, loadMinimapSettings,
  minimap1080pPatch, minimapHandlePatch, minimapLayout, minimapOpacityPatch,
  minimapResetAnchorsPatch,
  minimapSizePatch, minimapWindowSize,
  parseMinimapSettings, saveMinimapEdit, saveMinimapSettings,
  type MinimapHandle, type MinimapLayout, type MinimapSettings,
} from './minimapSettings';
import {
  CALIBRATION_LANES,
  CALIBRATION_TOWERS,
} from './domain/landmarks';
import {
  clampAnchors, nudgeAnchor, transformPoint,
  type AnchorFaction, type MinimapAnchors,
} from './domain/anchorTransform';

/** Polilínea suavizada (Catmull-Rom -> Bézier) para las líneas del mapa. */
function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 3) return pts.map((pt, i) => `${i ? 'L' : 'M'}${pt.x},${pt.y}`).join(' ');
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x},${p2.y}`;
  }
  return d;
}

/**
 * Mapa principal / fondo estilizado del mock: terreno, río, líneas,
 * junglas, torres, bases y objetivos. Con `markersOnly` no dibuja el
 * terreno (para superponer sobre el minimapa real de Dota).
 */
function MapSvg(props: {
  vision: VisionRecommendation;
  destination: Destination;
  origin: { x: number; y: number };
  spots: WardSpot[];
  selectedSpot: WardSpot;
  placedWards: Record<string, number>;
  clock: number;
  onSelect?: (id: string) => void;
  markersOnly?: boolean;
  className?: string;
}) {
  const { vision, destination, origin, spots, selectedSpot, placedWards, clock, onSelect, markersOnly } = props;
  return (
    <svg viewBox="0 0 100 100" className={props.className ?? 'minimap'} role="img"
      preserveAspectRatio={markersOnly || (props.className ?? '').startsWith('mm-') ? 'none' : undefined}
      aria-label="Mapa de visión con destino y spots de ward">
      {!markersOnly && (
        <>
          <defs>
            <clipPath id="map-clip"><rect x="1" y="1" width="98" height="98" rx="4" /></clipPath>
            <linearGradient id="radiant-terrain" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#1d3317" /><stop offset="1" stopColor="#16260f" />
            </linearGradient>
            <linearGradient id="dire-terrain" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2b1a14" /><stop offset="1" stopColor="#1c120e" />
            </linearGradient>
          </defs>
          <g clipPath="url(#map-clip)">
            <rect x="0" y="0" width="100" height="100" fill="url(#radiant-terrain)" />
            <polygon points="0,0 100,0 100,100" fill="url(#dire-terrain)" />
            <line x1="-4" y1="-4" x2="104" y2="104" className="river-band" />
            {CALIBRATION_LANES.map((lane, i) => (
              <path key={i} className="lane" fill="none" d={smoothPath(lane)} />
            ))}
          </g>
          <rect x="1" y="1" width="98" height="98" rx="4" className="map-frame" />
          {CALIBRATION_TOWERS.map((tower, i) => (
            <circle key={i} cx={tower.point.x} cy={tower.point.y} r="1.15"
              className={`tower tower-${tower.faction}`} />
          ))}
          <circle cx="14.3" cy="82.3" r="3" className="base radiant" />
          <circle cx="83.3" cy="19.8" r="3" className="base dire" />
          <text x="4" y="98" className="map-label">Radiant</text>
          <text x="89" y="6" className="map-label">Dire</text>
          <circle cx="30.7" cy="35.6" r="2.4" className="roshan" /><text x="29.2" y="33.4" className="map-icon small">👹</text>
          <circle cx="67.1" cy="66.5" r="2.4" className="roshan" /><text x="65.6" y="64.3" className="map-icon small">👹</text>
          <text x="38.6" y="41.8" className="map-icon small">⚡</text>
          <text x="55.6" y="55.8" className="map-icon small">⚡</text>
          <text x="0.5" y="43.5" className="map-icon small">📖</text>
          <text x="95.5" y="55.5" className="map-icon small">📖</text>
          <text x="52.5" y="76.5" className="map-icon small">◆</text>
          <text x="42.5" y="21.5" className="map-icon small">◆</text>
          <text x="93.8" y="75" className="map-icon small">🌸</text>
          <text x="3" y="23" className="map-icon small">🌸</text>
          <text x="95" y="86" className="map-icon small">👹</text>
          <text x="2.2" y="10.5" className="map-icon small">👹</text>
        </>
      )}
      {/* Guía visual solo en el mapa principal (no es pathfinding) */}
      {!markersOnly && (
        <>
          <line x1={origin.x} y1={origin.y} x2={destination.point.x} y2={destination.point.y}
            className="route-guide" />
          <circle cx={origin.x} cy={origin.y} r="1.6" className="route-origin" />
        </>
      )}
      {spots.map((spot) => {
        const isRec = spot.id === vision.spot.id;
        const isAlt = spot.id === vision.alternative.id;
        const isSel = spot.id === selectedSpot.id;
        const placed = placedWards[spot.id] != null && placedWards[spot.id] > clock;
        return (
          <g key={spot.id} className="spot" onClick={onSelect ? () => onSelect(spot.id) : undefined}>
            <title>{spot.name} · {spot.wardType} · riesgo {spot.risk}/3</title>
            {isRec && !markersOnly && <circle cx={spot.point.x} cy={spot.point.y} r="5" className="ward-ring" />}
            <circle cx={spot.point.x} cy={spot.point.y} r={markersOnly ? (isRec ? 2.2 : 1.7) : (isRec || isSel ? 2.6 : 1.6)}
              className={isRec ? 'ward-main' : isAlt ? 'ward-alt' : isSel ? 'ward-sel' : placed ? 'ward-placed' : 'ward-spot'} />
            {isRec && <text x={spot.point.x - 2} y={spot.point.y - 5} className="map-icon">⭐</text>}
            {isAlt && <text x={spot.point.x - 1.6} y={spot.point.y - 4.4} className="map-icon small alt-mark">○</text>}
            {placed && <text x={spot.point.x + 2.5} y={spot.point.y - 2.5} className="map-icon small">👁️</text>}
          </g>
        );
      })}
      {/* Destino de la voz: anillo pulsante + icono */}
      <circle cx={destination.point.x} cy={destination.point.y} r={markersOnly ? 6 : 7.5} className="dest-ring" />
      <circle cx={destination.point.x} cy={destination.point.y} r={markersOnly ? 3.6 : 4.6} className="dest-ring2" />
      <circle cx={destination.point.x} cy={destination.point.y} r="1.9" className="dest-dot" />
      {!markersOnly && (
        <text x={destination.point.x - 2.2} y={destination.point.y - 6.2} className="map-icon dest-icon">
          {destination.icon}
        </text>
      )}
    </svg>
  );
}

/** Marca central de agarre en modo edición: el punto evidente para arrastrar. */
function DragGrip(props: { small?: boolean }) {
  return (
    <div className={`drag-grip${props.small ? ' small' : ''}`} aria-hidden="true"
      title="Arrastra desde aquí o desde cualquier fondo">
      <span>✋</span>
    </div>
  );
}

const DRAG_HINT = '✋ Arrastra desde el centro o cualquier fondo · Flechas: 1px (Shift: 10px)';

/**
 * En edición se arrastra desde cualquier fondo; los controles
 * (botones, sliders) reciben su clic y no arrastran.
 */
function dragFromBackground(
  e: ReactMouseEvent,
  start: () => Promise<void>,
): void {
  if (e.button !== 0 || isDragBlockedTarget(e.target)) return;
  e.preventDefault();
  void start();
}

/**
 * Calibración minimalista sobre fondo TOTALMENTE transparente: solo
 * marco punteado y puntos de torre tenues (coordenadas reales,
 * transformados por las anclas). Sin líneas ni iconos: el minimapa
 * real de Dota se ve debajo sin ruido encima.
 */
function CalibrationGhosts(props: { opacity: number; anchors: MinimapAnchors }) {
  // Minimalismo total: marco punteado + puntos de torre tenues. Nada más:
  // sin líneas, sin iconos, sin etiquetas sobre el minimapa real.
  const ghostOpacity = 0.3 + 0.4 * props.opacity;
  return (
    <svg viewBox="0 0 100 100" className="mm-ghosts" role="img" preserveAspectRatio="none"
      aria-label="Marco y torres para alinear con el minimapa de Dota"
      style={{ opacity: ghostOpacity }}>
      <rect x="0.6" y="0.6" width="98.8" height="98.8" className="ghost-frame" />
      {CALIBRATION_TOWERS.map((tower, i) => {
        const c = transformPoint(tower.point, props.anchors);
        return (
          <circle key={i} cx={c.x} cy={c.y} r="0.95"
            className={`ghost-tower ${tower.faction}`} />
        );
      })}
    </svg>
  );
}

/**
 * Marcadores del minimapa superpuesto. En modo normal: SOLO destino,
 * ward recomendado, alternativa y guía, sobre fondo transparente, todo
 * transformado por las anclas ●R/●D para caer sobre el minimapa real.
 * En calibración: fantasmas tenues + las dos anclas arrastrables
 * (verde R sobre el Ancient Radiant, roja D sobre el Dire); arrastrar
 * un ancla mueve solo el ancla, arrastrar el fondo mueve la ventana.
 */
function MinimapMarkers(props: {
  vision: VisionRecommendation;
  destination: Destination;
  origin: { x: number; y: number };
  opacity: number;
  anchors: MinimapAnchors;
  onAnchors?: (anchors: MinimapAnchors) => void;
  editMode?: boolean;
  mock?: boolean;
  /** Rectángulo inicial para estirar con las asas (estilo Aura). */
  getRectStart?: () => Promise<{ freePos: { x: number; y: number }; size: number; height: number }>;
  onRect?: (patch: Partial<MinimapSettings>) => void;
}) {
  const { vision, destination, origin, opacity, anchors, onAnchors, editMode, mock } = props;
  const handleDrag = useRef<{
    handle: MinimapHandle; screenX: number; screenY: number;
    start: { freePos: { x: number; y: number }; size: number; height: number };
  } | null>(null);
  const squareRef = useRef<HTMLDivElement>(null);
  const draggingAnchor = useRef<AnchorFaction | null>(null);
  const [selectedAnchor, setSelectedAnchor] = useState<AnchorFaction>('radiant');
  // Tras tocar un anillo, las flechas (sin Alt) mueven ESE anillo: es el
  // respaldo si arrastrar falla. Tocar el fondo devuelve las flechas a
  // la ventana. Captura + stopPropagation para ganar al handler de la
  // ventana minimapa que mueve el cuadrado con las mismas flechas.
  const [anchorFocused, setAnchorFocused] = useState(false);
  const anchorsRef = useRef(anchors);
  anchorsRef.current = anchors;

  useEffect(() => {
    if (!editMode || !onAnchors) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey && !anchorFocused) return;
      const next = nudgeAnchor(anchorsRef.current, selectedAnchor, e.key, e.shiftKey);
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      onAnchors(next);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editMode, onAnchors, selectedAnchor, anchorFocused]);

  if (editMode) {
    const moveAnchor = (faction: AnchorFaction, e: ReactPointerEvent) => {
      const rect = squareRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || !onAnchors) return;
      onAnchors(clampAnchors({
        ...anchorsRef.current,
        [faction]: {
          x: (e.clientX - rect.left) / rect.width,
          y: (e.clientY - rect.top) / rect.height,
        },
      }));
    };
    const anchorRing = (faction: AnchorFaction) => (
      <button
        type="button"
        data-no-drag
        className={`mm-anchor ${faction}${selectedAnchor === faction ? ' selected' : ''}`}
        style={{
          left: `${anchors[faction].x * 100}%`,
          top: `${anchors[faction].y * 100}%`,
        }}
        title={faction === 'radiant'
          ? 'Arrastra el anillo verde sobre el Ancient Radiant (o tócalo y usa las flechas)'
          : 'Arrastra el anillo rojo sobre el Ancient Dire (o tócalo y usa las flechas)'}
        aria-label={faction === 'radiant'
          ? 'Ancla Radiant: arrastrar sobre el Ancient Radiant'
          : 'Ancla Dire: arrastrar sobre el Ancient Dire'}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setSelectedAnchor(faction);
          setAnchorFocused(true);
          draggingAnchor.current = faction;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
        }}
        onPointerMove={(e) => {
          if (draggingAnchor.current === faction) moveAnchor(faction, e);
        }}
        onPointerUp={() => { draggingAnchor.current = null; }}
        onPointerCancel={() => { draggingAnchor.current = null; }}
      >
        <span className="mm-anchor-ring" aria-hidden="true" />
      </button>
    );
    return (
      <div ref={squareRef} className={`mm-square calibrating${mock ? ' mock' : ''}`}
        onPointerDown={(e) => {
          if (!(e.target instanceof Element && e.target.closest('.mm-anchor'))) {
            setAnchorFocused(false);
          }
        }}>
        {mock && (
          <MapSvg vision={vision} destination={destination} origin={origin}
            spots={[]} selectedSpot={vision.spot} placedWards={{}} clock={0}
            className="mm-mock-bg" />
        )}
        <CalibrationGhosts opacity={opacity} anchors={anchors} />
        {anchorRing('radiant')}
        {anchorRing('dire')}
        {props.onRect && props.getRectStart && (
          (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as MinimapHandle[]).map((handle) => (
            <button key={handle} type="button" data-no-drag
              className={`mm-handle ${handle}`}
              aria-label={`Estirar borde ${handle} del rectángulo`}
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={async (e) => {
                e.stopPropagation();
                e.preventDefault();
                const start = await props.getRectStart!();
                handleDrag.current = {
                  handle, screenX: e.screenX, screenY: e.screenY, start,
                };
                try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
              }}
              onPointerMove={(e) => {
                const drag = handleDrag.current;
                if (!drag || drag.handle !== handle) return;
                props.onRect!(minimapHandlePatch(
                  drag.start, handle,
                  e.screenX - drag.screenX, e.screenY - drag.screenY));
              }}
              onPointerUp={() => { handleDrag.current = null; }}
              onPointerCancel={() => { handleDrag.current = null; }}
            />
          ))
        )}
      </div>
    );
  }

  // Modo normal: destino, ward, alternativa y guía pasan por la misma
  // transformación de anclas que los fantasmas de calibración.
  const t = (pt: { x: number; y: number }) => transformPoint(pt, anchors);
  const destPoint = t(destination.point);
  const spotPoint = t(vision.spot.point);
  const altPoint = t(vision.alternative.point);
  const visionOnMap: VisionRecommendation = {
    ...vision,
    point: spotPoint,
    alternativePoint: altPoint,
    spot: { ...vision.spot, point: spotPoint },
    alternative: { ...vision.alternative, point: altPoint },
  };
  const labelLeft = Math.min(80, Math.max(20, destPoint.x));
  const labelTop = Math.min(88, Math.max(12, destPoint.y));
  return (
    <div className={`mm-square${mock ? ' mock' : ''}`} style={{ opacity }}>
      {mock && (
        <MapSvg vision={vision} destination={destination} origin={origin}
          spots={[]} selectedSpot={vision.spot} placedWards={{}} clock={0}
          className="mm-mock-bg" />
      )}
      <MapSvg vision={visionOnMap} destination={{ ...destination, point: destPoint }}
        origin={t(origin)}
        spots={[visionOnMap.spot, visionOnMap.alternative]}
        selectedSpot={visionOnMap.spot}
        placedWards={{}} clock={0} markersOnly className="mm-markers" />
      {(destination.inSeconds > 0 || destination.urgent) && (
        <div className="mm-label" style={{ left: `${labelLeft}%`, top: `${labelTop}%` }}>
          {formatClock(destination.inSeconds)}
        </div>
      )}
    </div>
  );
}
/**
 * Barra compacta de calibración, FUERA del cuadrado: tamaño −/+,
 * opacidad −/+, visible, volver abajo-izquierda y Listo. Sin px, sin
 * presets, sin porcentajes: nada que tape el minimapa. El tamaño
 * ancla la esquina inferior-izquierda del cuadrado.
 */
function MinimapToolbar(props: {
  settings: MinimapSettings;
  onSettings: (patch: Partial<MinimapSettings>) => void;
  onDone?: () => void;
}) {
  const { settings, onSettings, onDone } = props;
  const resize = (direction: 1 | -1) =>
    onSettings(minimapSizePatch(settings, settings.size + direction * MINIMAP_SIZE_STEP));
  return (
    <div className="mm-toolbar" role="toolbar" aria-label="Calibración del minimapa"
      title="Arrastra los anillos verde y rojo sobre los Ancients">
      <span className="mm-tool-group" title="Tamaño (o rueda del ratón sobre el cuadrado, o teclas +/−)">
        <span className="mm-tool-icon" aria-hidden="true">⤢</span>
        <button type="button" aria-label="Minimapa más pequeño" onClick={() => resize(-1)}>−</button>
        <button type="button" aria-label="Minimapa más grande" onClick={() => resize(1)}>+</button>
      </span>
      <span className="mm-tool-group" title="Opacidad de los marcadores">
        <span className="mm-tool-icon" aria-hidden="true">◐</span>
        <button type="button" aria-label="Menos opacidad"
          onClick={() => onSettings(minimapOpacityPatch(settings, -1))}>−</button>
        <button type="button" aria-label="Más opacidad"
          onClick={() => onSettings(minimapOpacityPatch(settings, 1))}>+</button>
      </span>
      <button type="button" className={settings.visible ? 'active' : ''}
        title={settings.visible ? 'Ocultar marcadores al terminar' : 'Mostrar marcadores al terminar'}
        aria-label="Mostrar u ocultar marcadores"
        onClick={() => onSettings({ visible: !settings.visible })}>
        {settings.visible ? '👁️' : '🙈'}
      </button>
      <button type="button" title="Volver abajo-izquierda" aria-label="Volver abajo-izquierda"
        onClick={() => onSettings({ freePos: null })}>↙</button>
      <button type="button" title="Restablecer anillos (arrástralos sobre los Ancients)"
        aria-label="Restablecer anclas"
        onClick={() => onSettings(minimapResetAnchorsPatch())}>⌖</button>
      <button type="button" className="mm-1080p"
        title="Preset Full HD 1920×1080: cuadrado de 260px abajo-izquierda y anillos restablecidos"
        aria-label="Preset 1080p"
        onClick={() => onSettings(minimap1080pPatch())}>1080p</button>
      {onDone && (
        <button type="button" className="primary mm-done"
          title="Bloquear: el ratón vuelve a pasar al juego (Enter o Esc)"
          aria-label="Bloquear minimapa" onClick={onDone}>🔒 Bloquear</button>
      )}
    </div>
  );
}

/** Panel de edición del overlay: rol, tamaño, opacidad y posición. */
function OverlayEditor(props: {
  settings: OverlaySettings;
  role: Role;
  onSettings: (patch: Partial<OverlaySettings>) => void;
  onRole: (r: Role) => void;
  onDone?: () => void;
}) {
  const { settings, role, onSettings, onRole, onDone } = props;
  return (
    <div className="ov-editor">
      <p className="drag-hint">{DRAG_HINT}</p>
      <label className="ov-label">Tu posición</label>
      <div className="seg ov-seg">
        {ROLES.map((r) => (
          <button key={r} className={role === r ? 'active' : ''} title={ROLE_LABELS[r]} onClick={() => onRole(r)}>
            {r.replace('pos', 'Pos ')}
          </button>
        ))}
      </div>
      <label className="ov-label">Tamaño · {Math.round(settings.scale * 100)}%</label>
      <div className="ov-row">
        <div className="seg ov-seg">
          {([['S', 0.85], ['M', 1], ['L', 1.25]] as const).map(([label, v]) => (
            <button key={label} className={Math.abs(settings.scale - v) < 0.03 ? 'active' : ''}
              onClick={() => onSettings({ scale: v })}>{label}</button>
          ))}
        </div>
        <input type="range" min={0.8} max={1.4} step={0.05} value={settings.scale}
          onChange={(e) => onSettings({ scale: Number(e.target.value) })} />
      </div>
      <label className="ov-label">Opacidad · {Math.round(settings.opacity * 100)}%</label>
      <input type="range" min={0.35} max={1} step={0.05} value={settings.opacity}
        onChange={(e) => onSettings({ opacity: Number(e.target.value) })} />
      <label className="ov-label">Posición en pantalla</label>
      <div className="ov-presets">
        {(Object.keys(PRESET_LABELS) as Exclude<OverlayPreset, 'free'>[]).map((p) => (
          <button key={p} className={settings.preset === p ? 'active chip' : 'chip'}
            onClick={() => onSettings({ preset: p, freePos: null })}>
            {PRESET_LABELS[p]}
          </button>
        ))}
      </div>
      {settings.preset === 'free' && <p className="ov-free">📍 Posición libre (arrastrada por ti)</p>}
      {onDone && (
        <button className="primary ov-done" onClick={onDone}>
          🔒 Bloquear, volver a click-through
        </button>
      )}
    </div>
  );
}

const JUMPS = [0, 120, 240, 315, 360, 420, 900];
const SCENARIOS = [
  { label: '🎯 Pos 4: runa 6:00', at: 315, role: 'pos4' as Role },
  { label: '⚡ Pos 2: water/power', at: 100, role: 'pos2' as Role },
  { label: '🌲 Pos 1: farm/bounty', at: 215, role: 'pos1' as Role },
  { label: '🛡️ Pos 3: Wisdom/Tormentor', at: 840, role: 'pos3' as Role },
  { label: '📖 Wisdom 7:00', at: 390, role: 'pos4' as Role },
  { label: '👹 Tormentor 15:00', at: 855, role: 'pos5' as Role },
];

export default function App() {
  const [mode, setMode] = useState<'simulador' | 'gsi'>('simulador');
  const [clock, setClock] = useState(315);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(5);
  const [role, setRole] = useState<Role>('pos4');
  const [faction, setFaction] = useState<Faction>('radiant');
  const [voiceOn, setVoiceOn] = useState(true);
  const [feed, setFeed] = useState<CoachAlert[]>([]);
  const [placedWards, setPlacedWards] = useState<Record<string, number>>({});
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);
  const [roleAuto, setRoleAuto] = useState(true);
  const manualRole = useRef(false);
  const [gsi, setGsi] = useState<NormalizedState | null>(null);
  const [gsiConnected, setGsiConnected] = useState(false);
  const [overlayVisible, setOverlayVisibleState] = useState(true);
  const [ovSettings, setOvSettings] = useState<OverlaySettings>(() => loadSettings());
  const [ovEdit, setOvEdit] = useState<boolean>(() => loadEditMode());
  const [ovInteractAt, setOvInteractAt] = useState(Date.now());
  const ovEditRef = useRef(ovEdit);
  ovEditRef.current = ovEdit;
  const ovSettingsRef = useRef(ovSettings);
  ovSettingsRef.current = ovSettings;
  const [mmSettings, setMmSettings] = useState<MinimapSettings>(() => loadMinimapSettings());
  const [mmEdit, setMmEdit] = useState<boolean>(() => loadMinimapEdit());
  const [mmInteractAt, setMmInteractAt] = useState(Date.now());
  const mmEditRef = useRef(mmEdit);
  mmEditRef.current = mmEdit;
  const mmSettingsRef = useRef(mmSettings);
  mmSettingsRef.current = mmSettings;
  // Layout vigente de la ventana minimapa (barra arriba/abajo y offset
  // del cuadrado). El cuadrado en pantalla no cambia al calibrar.
  const [mmLayout, setMmLayout] = useState<MinimapLayout>(() =>
    minimapLayout(null, loadMinimapSettings().freePos ?? { x: 8, y: 8 },
      loadMinimapSettings(), loadMinimapEdit()));
  const mmLayoutRef = useRef(mmLayout);
  mmLayoutRef.current = mmLayout;
  // Modo del último layout APLICADO a la ventana: al entrar/salir de
  // calibrar se renderiza con ese layout hasta que la ventana se mueve,
  // así el cuadrado no salta ni un frame.
  const [mmAppliedEdit, setMmAppliedEdit] = useState<boolean>(() => loadMinimapEdit());
  const prevOvEditRef = useRef(false);
  const prevMmEditRef = useRef(false);
  const [mapTagFilter, setMapTagFilter] = useState<SpotTag | 'all'>('all');
  const [mapSideFilter, setMapSideFilter] = useState<'all' | 'radiant' | 'dire' | 'neutral'>('all');
  const gsiRef = useRef<NormalizedState | null>(null);
  const fired = useRef<Set<string>>(new Set());
  const prevClock = useRef(clock);
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const staleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const windowKind = typeof window !== 'undefined' && window.location.hash === '#overlay'
    ? 'overlay'
    : typeof window !== 'undefined' && window.location.hash === '#minimap'
      ? 'minimap'
      : 'main';
  const overlayOnly = windowKind === 'overlay';
  const minimapOnly = windowKind === 'minimap';

  // GSI en vivo: el backend Tauri emite 'gsi-payload' a TODAS las ventanas
  // (principal y overlay). En preview/navegador subscribeGsi es un no-op.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    subscribeGsi((state) => {
      const update = deriveLiveUpdate(state);
      gsiRef.current = state;
      setGsi(state);
      setGsiConnected(true);
      setMode('gsi');
      setPlaying(false);
      if (update.faction) setFaction(update.faction);
      // Posición automática: GSI no la reporta; se sugiere por héroe/items
      // y jamás pisa una elección manual. Lo recordado por héroe manda.
      if (!manualRole.current && state.heroName) {
        const remembered = rememberedRole(state.heroName);
        if (remembered) setRole(remembered);
        else {
          const inferred = inferRole(state);
          if (inferred) setRole(inferred.role);
        }
      }
      if (update.clockSeconds != null) {
        if (isNewMatchClock(clockRef.current, update.clockSeconds)) {
          // Partida nueva: avisos y feed desde cero.
          fired.current = new Set();
          setFeed([]);
          setPlacedWards({});
          setSelectedSpotId(null);
          prevClock.current = update.clockSeconds;
        }
        setClock(update.clockSeconds);
      }
      if (staleTimer.current) clearTimeout(staleTimer.current);
      staleTimer.current = setTimeout(() => setGsiConnected(false), 20000);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
      if (staleTimer.current) clearTimeout(staleTimer.current);
    };
  }, []);

  // Overlay: fondo transparente en su ventana y estado real del botón.
  useEffect(() => {
    if (overlayOnly || minimapOnly) document.body.classList.add('overlay-body');
    if (windowKind === 'main') {
      overlayIsVisible().then((v) => {
        if (v != null) setOverlayVisibleState(v);
      });
      minimapIsVisible().then((v) => {
        if (v != null) setMmSettings((prev) => ({ ...prev, visible: v }));
      });
    }
  }, [overlayOnly, minimapOnly, windowKind]);

  const toggleOverlay = async () => {
    const next = !overlayVisible;
    const result = await setOverlayVisible(next, ovEditRef.current);
    // En preview sin Tauri no hay ventana: el botón no cambia nada real.
    if (result != null) setOverlayVisibleState(result);
  };

  // ---- Personalización del overlay (ajustes compartidos entre ventanas) ----
  const updateOvSettings = (patch: Partial<OverlaySettings>) => {
    setOvInteractAt(Date.now());
    setOvSettings((prev) => saveSettings({ ...prev, ...patch }));
  };

  const setEditModeAll = (edit: boolean) => {
    saveEditMode(edit);
    setOvEdit(edit);
    setOvInteractAt(Date.now());
    void emitEditMode(edit);
    if (edit && windowKind === 'main') {
      // Entrar a editar desde la principal: asegurar overlay visible.
      void setOverlayVisible(true, true).then((r) => {
        if (r != null) setOverlayVisibleState(r);
      });
    }
  };

  // ---- Minimapa superpuesto (ajustes compartidos entre ventanas) ----
  const updateMmSettings = (patch: Partial<MinimapSettings>) => {
    setMmInteractAt(Date.now());
    setMmSettings((prev) => saveMinimapSettings({ ...prev, ...patch }));
  };

  const setMmEditAll = (edit: boolean) => {
    saveMinimapEdit(edit);
    setMmEdit(edit);
    setMmInteractAt(Date.now());
    // Click-through inmediato en TODAS las vías de bloqueo (botón de la
    // barra o de la principal, Enter/Esc, atajo, auto-apagado): no
    // esperar al efecto de la ventana minimapa, que podía cancelarse
    // al guardar la posición y dejar el mapa robando clics.
    void setMinimapLocked(!edit);
    void emitMinimapEdit(edit);
    if (edit && windowKind === 'main') {
      updateMmSettings({ visible: true });
      void setMinimapVisible(true, true);
    }
  };

  const toggleMinimap = () => {
    const next = !mmSettings.visible;
    updateMmSettings({ visible: next });
    // Mostrar/ocultar reaplica el estado de bloqueo: si está bloqueado,
    // al volver a mostrarse los clics siguen pasando a Dota.
    void setMinimapVisible(next, mmEditRef.current)
      .then(() => setMinimapLocked(!mmEditRef.current));
  };

  // Rueda del ratón sobre el cuadrado en calibración: tamaño con ancla
  // inferior-izquierda, viendo el minimapa de Dota en tiempo real.
  const minimapWheelResize = (e: ReactWheelEvent) => {
    if (!mmEditRef.current || e.deltaY === 0) return;
    const direction = e.deltaY < 0 ? 1 : -1;
    const current = mmSettingsRef.current;
    updateMmSettings(minimapSizePatch(
      current, current.size + direction * MINIMAP_SIZE_STEP));
  };

  const applyRemoteRole = (r: Role) => {
    if (!ROLES.includes(r)) return;
    manualRole.current = true;
    setRoleAuto(false);
    setRole(r);
    const hero = gsiRef.current?.heroName;
    if (hero) rememberRole(hero, r);
  };

  const pickRole = (r: Role) => {
    applyRemoteRole(r);
    // Sincroniza la otra ventana: el rol elegido en el overlay manda
    // también en la principal (y al revés), como elección manual.
    saveRoleSync(r);
    void emitRoleManual(r);
  };

  // Sincronización entre ventanas: localStorage (storage) + eventos Tauri.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SETTINGS_KEY) setOvSettings(parseSettings(e.newValue));
      else if (e.key === EDIT_KEY) setOvEdit(e.newValue === '1');
      else if (e.key === MINIMAP_SETTINGS_KEY) setMmSettings(parseMinimapSettings(e.newValue));
      else if (e.key === MINIMAP_EDIT_KEY) setMmEdit(e.newValue === '1');
      else if (e.key === ROLE_SYNC_KEY) {
        const sync = parseRoleSync(e.newValue);
        if (sync) applyRemoteRole(sync.role);
      }
    };
    window.addEventListener('storage', onStorage);
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    listenOverlayEvents({
      onEditMode: (edit) => setOvEdit(edit),
      onRoleManual: (r) => applyRemoteRole(r),
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    let unlistenMm: (() => void) | undefined;
    listenMinimapEvents({
      onEditMode: (edit) => setMmEdit(edit),
    }).then((fn) => {
      if (cancelled) fn();
      else unlistenMm = fn;
    });
    return () => {
      cancelled = true;
      window.removeEventListener('storage', onStorage);
      unlisten?.();
      unlistenMm?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La ventana overlay aplica tamaño/posición/click-through al cambiar
  // ajustes. Al entrar en edición se desplaza hacia adentro si quedó al
  // borde; al salir (Listo, atajo o auto-apagado) se guarda la posición
  // final donde quedó, no la de antes de editar.
  useEffect(() => {
    if (!overlayOnly) return;
    const enteredEdit = ovEdit && !prevOvEditRef.current;
    const exitedEdit = !ovEdit && prevOvEditRef.current;
    prevOvEditRef.current = ovEdit;
    const id = setTimeout(async () => {
      let settings = ovSettings;
      if (exitedEdit && settings.preset === 'free') {
        const pos = await currentOverlayPosition();
        if (pos) {
          settings = saveSettings({ ...settings, freePos: pos });
          setOvSettings(settings);
        }
      }
      void applyOverlayWindow(settings, ovEdit, { enteredEdit });
    }, 50);
    return () => clearTimeout(id);
  }, [overlayOnly, ovSettings, ovEdit]);

  // Arrastre libre en modo edición: guardar la posición donde quedó.
  useEffect(() => {
    if (!overlayOnly) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    onOverlayMoved((pos) => {
      if (!ovEditRef.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setOvSettings((prev) => saveSettings({ ...prev, preset: 'free', freePos: pos }));
      }, 250);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
      if (timer) clearTimeout(timer);
    };
  }, [overlayOnly]);

  // La ventana minimapa aplica tamaño/posición/click-through al cambiar
  // ajustes. La posición guardada es la del CUADRADO: en calibración la
  // ventana crece solo para la barra (arriba, o abajo si no cabe) y el
  // cuadrado transparente no se desplaza ni al entrar ni al salir.
  const mmWindowKeyRef = useRef<string>('');
  useEffect(() => {
    if (!minimapOnly) return;
    // Solo tamaño/posición/visibilidad/edición tocan la ventana. Cambiar
    // anclas u opacidad es solo render: reaplicar la ventana en cada
    // movimiento del arrastre la reposicionaba con un freePos viejo.
    const windowKey = [mmSettings.size, mmSettings.height, mmSettings.visible,
      mmSettings.freePos?.x ?? '', mmSettings.freePos?.y ?? '', mmEdit].join('|');
    // Una transición bloquear/desbloquear NUNCA se salta, aunque la
    // clave se repita: es la que reaplica el click-through.
    if (windowKey === mmWindowKeyRef.current && mmEdit === prevMmEditRef.current) return;
    mmWindowKeyRef.current = windowKey;
    const exitedEdit = !mmEdit && prevMmEditRef.current;
    const editLayout = mmLayoutRef.current;
    prevMmEditRef.current = mmEdit;
    let cancelled = false;
    const id = setTimeout(async () => {
      const settings = mmSettings;
      // Primero aplicar (click-through al bloquear), DESPUÉS guardar la
      // posición: guardar antes disparaba otro render que cancelaba
      // esta aplicación y el bloqueo nunca llegaba a la ventana.
      const layout = await resolveMinimapLayout(settings, mmEdit);
      const applied = await applyMinimapWindow(settings, mmEdit, { layout });
      if (!cancelled) {
        setMmLayout(applied ?? layout);
        setMmAppliedEdit(mmEdit);
      }
      if (exitedEdit && settings.freePos) {
        // Guardar dónde quedó el cuadrado alineado (descontando la barra).
        const pos = await currentMinimapSquarePosition(editLayout);
        if (pos && (pos.x !== settings.freePos.x || pos.y !== settings.freePos.y)) {
          setMmSettings(saveMinimapSettings({ ...settings, freePos: pos }));
        }
      }
    }, 40);
    return () => { cancelled = true; clearTimeout(id); };
  }, [minimapOnly, mmSettings, mmEdit]);

  // Arrastre de calibración: guardar la posición del cuadrado alineado.
  useEffect(() => {
    if (!minimapOnly) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    onMinimapMoved((pos) => {
      if (!mmEditRef.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setMmSettings((prev) => saveMinimapSettings({ ...prev, freePos: pos }));
      }, 250);
    }, () => mmLayoutRef.current).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
      if (timer) clearTimeout(timer);
    };
  }, [minimapOnly]);

  // Al arrancar, el minimapa siempre nace bloqueado (click-through),
  // aunque la sesión anterior se cerrara calibrando.
  const mmStartupLockRef = useRef(false);
  useEffect(() => {
    if (!minimapOnly || mmStartupLockRef.current) return;
    mmStartupLockRef.current = true;
    setMmEditAll(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimapOnly]);

  // Focus/blur de la ventana minimapa: reaplicar el bloqueo. En
  // Windows un cambio de foco puede resetear el click-through y dejar
  // el minimapa en primer plano sin dejar pasar los clics a Dota.
  useEffect(() => {
    if (!minimapOnly) return;
    const reapply = () => { void setMinimapLocked(!mmEditRef.current); };
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    onMinimapFocusChanged(reapply).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    window.addEventListener('focus', reapply);
    window.addEventListener('blur', reapply);
    return () => {
      cancelled = true;
      unlisten?.();
      window.removeEventListener('focus', reapply);
      window.removeEventListener('blur', reapply);
    };
  }, [minimapOnly]);

  // Seguridad: la calibración se apaga sola tras 90s sin tocarla.
  useEffect(() => {
    if (!minimapOnly || !mmEdit) return;
    const id = setTimeout(() => setMmEditAll(false), 90000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimapOnly, mmEdit, mmInteractAt]);

  // Flechas del teclado en edición/calibración: ajuste fino de 1px
  // (Shift = 10px), ideal para alinear el minimapa sin pelear con el ratón.
  useEffect(() => {
    if (!overlayOnly || !ovEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element
        && e.target.closest('input, select, textarea')) return;
      void nudgeOverlayWindow(ovSettingsRef.current, e.key, e.shiftKey)
        .then((pos) => {
          if (!pos) return;
          setOvInteractAt(Date.now());
          setOvSettings((prev) => saveSettings({ ...prev, preset: 'free', freePos: pos }));
        });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlayOnly, ovEdit]);

  // Calibración con teclado: flechas 1px (Shift = 10px) mueven la
  // ventana, Alt+flechas ajustan el ancla seleccionada (en
  // MinimapMarkers), +/− tamaño con ancla inferior-izquierda,
  // Enter/Esc termina y vuelve a click-through.
  useEffect(() => {
    if (!minimapOnly || !mmEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element
        && e.target.closest('input, select, textarea')) return;
      if (e.key === 'Escape' || (e.key === 'Enter'
        && !(e.target instanceof Element && e.target.closest('button')))) {
        e.preventDefault();
        setMmEditAll(false);
        return;
      }
      if (e.altKey) return; // Alt+flechas: ancla seleccionada
      if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
        e.preventDefault();
        const direction = e.key === '+' || e.key === '=' ? 1 : -1;
        const current = mmSettingsRef.current;
        updateMmSettings(minimapSizePatch(
          current, current.size + direction * MINIMAP_SIZE_STEP));
        return;
      }
      void nudgeMinimapWindow(
        mmSettingsRef.current, e.key, e.shiftKey, mmLayoutRef.current,
      ).then((pos) => {
        if (!pos) return;
        setMmInteractAt(Date.now());
        setMmSettings((prev) => saveMinimapSettings({ ...prev, freePos: pos }));
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimapOnly, mmEdit]);

  // Seguridad: el modo edición se apaga solo tras 90s sin tocarlo, para
  // que el overlay nunca quede robando clics en plena partida.
  useEffect(() => {
    if (!overlayOnly || !ovEdit) return;
    const id = setTimeout(() => setEditModeAll(false), 90000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayOnly, ovEdit, ovInteractAt]);

  // Atajos globales (registrados desde la ventana principal):
  // Ctrl+Shift+O edita el overlay, Ctrl+Shift+M calibra el minimapa.
  useEffect(() => {
    if (windowKind !== 'main') return;
    let unregister: (() => void) | undefined;
    let unregisterMm: (() => void) | undefined;
    let cancelled = false;
    registerEditHotkey(() => setEditModeAll(!ovEditRef.current)).then((fn) => {
      if (cancelled) fn();
      else unregister = fn;
    });
    registerMinimapHotkey(() => setMmEditAll(!mmEditRef.current)).then((fn) => {
      if (cancelled) fn();
      else unregisterMm = fn;
    });
    return () => {
      cancelled = true;
      unregister?.();
      unregisterMm?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [windowKind]);

  useEffect(() => {
    if (!playing || mode !== 'simulador') return;
    const id = setInterval(() => setClock((c) => c + speed * 0.25), 250);
    return () => clearInterval(id);
  }, [playing, speed, mode]);

  useEffect(() => {
    const from = prevClock.current;
    prevClock.current = clock;
    if (clock <= from) return;
    const fresh = alertsInWindow(from, clock, role).filter((a) => !fired.current.has(a.id));
    if (!fresh.length) return;
    fresh.forEach((a) => fired.current.add(a.id));
    // Salto grande (reconexión GSI / pausa larga): no leer avisos vencidos.
    if (clock - from > 15) return;
    setFeed((f) => [...fresh.reverse(), ...f].slice(0, 12));
    const top = [...fresh].sort((a, b) => b.priority - a.priority)[0];
    // Solo la ventana principal habla; overlay/minimapa muestran sin duplicar.
    if (windowKind === 'main' && top.expiresAt >= clock) {
      speakSpanish(top.voice, voiceOn, top.priority);
    }
  }, [clock, role, voiceOn, windowKind]);

  const jump = (at: number, nextRole?: Role) => {
    if (nextRole) setRole(nextRole);
    fired.current = new Set([...fired.current].filter((id) => {
      const t = Number(id.split('@')[1]);
      return Number.isNaN(t) || t <= at;
    }));
    prevClock.current = at;
    setClock(at);
  };

  const events = useMemo(() => nextEvents(clock), [clock]);
  const vision = useMemo(() => recommendVision(clock, faction, role), [clock, faction, role]);
  const destination = useMemo(() => deriveDestination(clock, faction, role), [clock, faction, role]);
  const origin = useMemo(() => laneAnchor(faction, role), [faction, role]);
  const visibleSpots = useMemo(() => WARD_SPOTS.filter((s) =>
    s.id === vision.spot.id || s.id === vision.alternative.id
    || ((mapTagFilter === 'all' || s.tags.includes(mapTagFilter))
      && (mapSideFilter === 'all' || s.side === mapSideFilter))),
  [vision, mapTagFilter, mapSideFilter]);
  const risk = useMemo(() => estimateRisk(clock, role), [clock, role]);
  const nextAlert = useMemo(() => nextScheduledAlert(clock, role), [clock, role]);
  const mainAlert = feed[0] ?? nextAlert;
  const inference = useMemo(() => (gsi ? inferRole(gsi) : null), [gsi]);
  const remembered = gsi?.heroName ? rememberedRole(gsi.heroName) : null;
  const selectedSpot: WardSpot = (selectedSpotId && spotById(selectedSpotId)) || vision.spot;
  const markWardPlaced = (spot: WardSpot) => {
    const duration = spot.wardType === 'Sentry' ? 420 : 360;
    setPlacedWards((w) => ({ ...w, [spot.id]: clock + duration }));
  };
  const heroLabel = prettyHero(gsi?.heroName ?? null);
  const phaseLabel = prettyPhase(gsi?.phase ?? null);

  if (minimapOnly) {
    // El cuadrado va en su offset dentro de la ventana; la barra de
    // controles queda fuera (arriba o abajo), nunca sobre el minimapa.
    const layout: MinimapLayout = {
      placement: mmLayout.placement,
      squareOffset: mmAppliedEdit ? mmLayout.squareOffset : { x: 0, y: 0 },
      windowSize: minimapWindowSize(mmSettings, mmAppliedEdit),
    };
    return (
      <div
        className={`mm-window${mmEdit ? ' calibrating' : ''}`}
        style={{ width: layout.windowSize.width, height: layout.windowSize.height }}
        onPointerDown={() => setMmInteractAt(Date.now())}
        onMouseDown={mmEdit ? (e) => dragFromBackground(e, startMinimapDrag) : undefined}
        onWheel={mmEdit ? minimapWheelResize : undefined}
      >
        {mmEdit && (
          <div className={`mm-toolbar-wrap ${layout.placement}`}
            style={{ height: MINIMAP_TOOLBAR_HEIGHT }}>
            <MinimapToolbar settings={mmSettings} onSettings={updateMmSettings}
              onDone={() => setMmEditAll(false)} />
          </div>
        )}
        <div className="mm-square-wrap"
          style={{
            left: layout.squareOffset.x,
            top: layout.squareOffset.y,
            width: mmSettings.size,
            height: mmSettings.height,
          }}>
          <MinimapMarkers vision={vision} destination={destination} origin={origin}
            opacity={mmSettings.opacity} anchors={mmSettings.anchors}
            onAnchors={(anchors) => updateMmSettings({ anchors })}
            editMode={mmEdit}
            getRectStart={async () => ({
              freePos: mmSettings.freePos
                ?? await currentMinimapSquarePosition(layout) ?? { x: 0, y: 740 },
              size: mmSettings.size, height: mmSettings.height,
            })}
            onRect={(patch) => updateMmSettings(patch)} />
        </div>
      </div>
    );
  }

  if (overlayOnly) {
    return (
      <div
        className={`overlay overlay-only${ovEdit ? ' editing' : ''}`}
        style={{
          // En edición nunca tan transparente que no se pueda leer.
          opacity: ovEdit ? Math.max(ovSettings.opacity, 0.92) : ovSettings.opacity,
          zoom: ovSettings.scale,
        } as CSSProperties}
        onPointerDown={() => setOvInteractAt(Date.now())}
        onMouseDown={ovEdit ? (e) => dragFromBackground(e, startOverlayDrag) : undefined}
      >
        {ovEdit && <DragGrip />}
        <div className="ov-head">
          <span className={`dot ${gsiConnected ? 'on' : 'wait'}`} /> Coach {formatClock(clock)}
          <span className="ov-role">{role.replace('pos', 'Pos ')}</span>
          <span className={`risk ${risk.level}`}>Riesgo {risk.level}</span>
        </div>
        {!gsiConnected && <div className="ov-alert">🛰️ Esperando GSI… entra a una partida custom.</div>}
        {events[0] && (
          <div className="ov-next">{events[0].icon} {events[0].label} <strong>{formatClock(events[0].inSeconds)}</strong></div>
        )}
        <div className="ov-timers">
          {events.slice(1, 4).map((e) => (
            <span key={e.id}>{e.icon} {formatClock(e.inSeconds)}</span>
          ))}
        </div>
        {mainAlert && <div className="ov-alert">⚠️ {mainAlert.title}</div>}
        <div className="ov-ward">🎯 Ve a: {destination.icon} {destination.label}{destination.inSeconds > 0 ? ` · ${formatClock(destination.inSeconds)}` : ' · ¡ahora!'}</div>
        <div className="ov-ward">👁️ Ward: {vision.spot.name}</div>
        {ovEdit ? (
          <OverlayEditor
            settings={ovSettings}
            role={role}
            onSettings={updateOvSettings}
            onRole={pickRole}
            onDone={() => setEditModeAll(false)}
          />
        ) : (
          <div className="ov-hint">✏️ {EDIT_HOTKEY_LABEL} para editar posición, tamaño y rol</div>
        )}
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <h1>⚔️ DotaScope <span>Coach</span></h1>
          <p>Fase 0 · Simulador + GSI en vivo (prueba en partida custom)</p>
        </div>
        <div className="status">
          <span className={`dot ${mode === 'simulador' || gsiConnected ? 'on' : 'wait'}`} />
          {mode === 'simulador'
            ? 'Simulador activo'
            : gsiConnected
              ? `GSI conectado${heroLabel ? ` · ${heroLabel}` : ''} · ${formatClock(clock)}`
              : 'Esperando GSI…'}
        </div>
      </header>

      <section className="controls card">
        <div className="group">
          <label>Modo</label>
          <div className="seg">
            <button className={mode === 'simulador' ? 'active' : ''} onClick={() => setMode('simulador')}>Simulador</button>
            <button className={mode === 'gsi' ? 'active' : ''} onClick={() => { setMode('gsi'); setPlaying(false); }}>GSI real</button>
          </div>
        </div>
        <div className="group">
          <label>Tu posición{roleAuto && mode === 'gsi' ? ' (automática)' : ''}</label>
          <div className="seg">
            {ROLES.map((r) => (
              <button key={r} className={role === r ? 'active' : ''} title={ROLE_LABELS[r]} onClick={() => pickRole(r)}>
                {r.replace('pos', 'Pos ')}
              </button>
            ))}
          </div>
        </div>
        <div className="group">
          <label>Facción</label>
          <div className="seg">
            <button className={faction === 'radiant' ? 'active' : ''} onClick={() => setFaction('radiant')}>🟢 Radiant</button>
            <button className={faction === 'dire' ? 'active' : ''} onClick={() => setFaction('dire')}>🔴 Dire</button>
          </div>
        </div>
        <div className="group">
          <label>Voz en español</label>
          <div className="seg">
            <button className={voiceOn ? 'active' : ''} onClick={() => { setVoiceOn(true); speakSpanish('Voz del coach activada.', true, 5); }}>🔊 Sí</button>
            <button className={!voiceOn ? 'active' : ''} onClick={() => setVoiceOn(false)}>🔇 No</button>
          </div>
        </div>
        <div className="group">
          <label>Overlay</label>
          <div className="seg">
            <button className={overlayVisible ? 'active' : ''} onClick={toggleOverlay}>
              {overlayVisible ? '🙈 Ocultar' : '👁️ Mostrar'}
            </button>
            <button className={ovEdit ? 'active' : ''} onClick={() => setEditModeAll(!ovEdit)}>
              {ovEdit ? '🔒 Bloquear overlay' : '🔓 Desbloquear overlay'}
            </button>
          </div>
          <small className="muted">o {EDIT_HOTKEY_LABEL} dentro de Dota</small>
        </div>
        <div className="group">
          <label>Minimapa superpuesto</label>
          <div className="seg">
            <button className={mmSettings.visible ? 'active' : ''} onClick={toggleMinimap}>
              {mmSettings.visible ? '🙈 Ocultar' : '👁️ Mostrar'}
            </button>
            <button className={mmEdit ? 'active' : ''} onClick={() => setMmEditAll(!mmEdit)}>
              {mmEdit ? '🔒 Bloquear minimapa' : '🔓 Desbloquear minimapa'}
            </button>
          </div>
          <small className="muted">o {MINIMAP_HOTKEY_LABEL} dentro de Dota</small>
        </div>
      </section>

      {mode === 'gsi' && !gsiConnected && (
        <div className="banner">
          🛰️ <strong>Esperando GSI</strong> en <code>127.0.0.1:3001</code>. Para la prueba:
          copia <code>gamestate_integration_dotascope_coach.cfg</code> a{' '}
          <code>…\dota 2 beta\game\dota\cfg\gamestate_integration\</code> con token{' '}
          <code>{GSI_TEST_TOKEN}</code>, añade <code>-gamestateintegration</code> en las
          opciones de lanzamiento de Steam, usa <strong>ventana sin bordes</strong> y entra a
          una partida <strong>custom</strong>. Al llegar el primer dato, el coach se conecta solo.
        </div>
      )}
      {mode === 'gsi' && gsiConnected && gsi && (
        <div className="banner">
          ✅ <strong>GSI conectado</strong>
          {heroLabel && <> · {heroLabel}{gsi.heroLevel != null && ` nivel ${gsi.heroLevel}`}</>}
          <> · {faction === 'radiant' ? '🟢 Radiant' : '🔴 Dire'}</>
          {phaseLabel && <> · {phaseLabel}</>}
          {gsi.gold != null && <> · {gsi.gold} de oro</>}
          {(gsi.observerWards != null || gsi.sentryWards != null) && (
            <> · 👁️ {gsi.observerWards ?? 0} Observer / {gsi.sentryWards ?? 0} Sentry encima</>
          )}
          <>. Reloj, timers y avisos siguen tu partida real.</>
        </div>
      )}

      {mode === 'gsi' && gsiConnected && heroLabel && (
        <div className="banner">
          🎯 <strong>{ROLE_LABELS[role]}</strong>
          {remembered === role && !roleAuto
            ? <> · posición recordada para {heroLabel}.</>
            : inference && roleAuto
              ? <> · detectada automáticamente (confianza {inference.confidence}: {inference.reasons.join('; ')}). GSI no reporta tu posición, así que es una sugerencia.</>
              : <> · elegida por ti.</>}
          {inference && roleAuto && (
            <> <button className="chip" onClick={() => pickRole(role)}>Confirmar {role.replace('pos', 'Pos ')}</button></>
          )}
          <span className="muted"> Cambia con los botones Pos 1-5 y lo recordaré para este héroe.</span>
        </div>
      )}

      <main className="grid">
        <section className="card simulator">
          <h2>{mode === 'gsi' ? '⏱️ Partida en vivo (GSI)' : '⏱️ Simulador de partida'}</h2>
          <div className="clock">{formatClock(clock)}</div>
          <div className="row">
            <button className="primary" onClick={() => setPlaying((p) => !p)} disabled={mode !== 'simulador'}>
              {playing ? '⏸ Pausar' : '▶ Jugar'}
            </button>
            {[1, 5, 20].map((s) => (
              <button key={s} className={speed === s ? 'active chip' : 'chip'} disabled={mode !== 'simulador'} onClick={() => setSpeed(s)}>{s}x</button>
            ))}
          </div>
          <label className="sub">Saltar a…</label>
          <div className="row wrap">
            {JUMPS.map((j) => <button key={j} className="chip" disabled={mode !== 'simulador'} onClick={() => jump(j)}>{formatClock(j)}</button>)}
          </div>
          <label className="sub">Escenarios</label>
          <div className="row wrap">
            {SCENARIOS.map((s) => <button key={s.label} className="chip" disabled={mode !== 'simulador'} onClick={() => jump(s.at, s.role)}>{s.label}</button>)}
          </div>

          <h3>Próximos eventos</h3>
          <ul className="events">
            {events.slice(0, 7).map((e) => (
              <li key={e.id} className={e.inSeconds <= 30 ? 'soon' : ''}>
                <span>{e.icon} {e.label}</span>
                <span className="mono">{formatClock(e.at)} · en {formatClock(e.inSeconds)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card vision">
          <h2>👁️ Mapa de visión y destino · {ROLE_LABELS[role]}</h2>
          <p className="dest-banner">
            🎯 <strong>Ve a: {destination.icon} {destination.label}</strong>
            {destination.inSeconds > 0
              ? <> en <strong>{formatClock(destination.inSeconds)}</strong></>
              : <> · <strong>¡ahora!</strong></>}
            <span className="muted"> — {destination.reason} La línea punteada es una guía visual desde tu zona de línea, no una ruta calculada.</span>
          </p>
          <div className="map-filters">
            <label>Categoría
              <select value={mapTagFilter} onChange={(e) => setMapTagFilter(e.target.value as SpotTag | 'all')}>
                <option value="all">Todas</option>
                <option value="lane">Línea</option>
                <option value="river">Río</option>
                <option value="rune">Runas</option>
                <option value="wisdom">Wisdom</option>
                <option value="tormentor">Tormentor</option>
                <option value="roshan">Roshan</option>
                <option value="jungle">Jungla</option>
                <option value="defense">Defensa</option>
                <option value="offense">Ofensiva</option>
                <option value="bounty">Bounty</option>
                <option value="lotus">Lotus</option>
                <option value="highground">High ground</option>
                <option value="base">Base</option>
              </select>
            </label>
            <label>Lado
              <select value={mapSideFilter} onChange={(e) => setMapSideFilter(e.target.value as typeof mapSideFilter)}>
                <option value="all">Ambos</option>
                <option value="radiant">Radiant</option>
                <option value="dire">Dire</option>
                <option value="neutral">Neutral</option>
              </select>
            </label>
            <span className="muted">{visibleSpots.length} spots visibles</span>
          </div>
          <div className="map-legend">
            <span>🎯 destino de la voz (anillo pulsante)</span>
            <span>⭐ ward recomendado</span>
            <span>○ alternativa segura</span>
            <span>👁️ ward puesto</span>
            <span>⚡ power rune</span>
            <span>📖 Wisdom</span>
            <span>👹 Roshan/Tormentor</span>
            <span>◆ bounty · 🌸 lotus</span>
            <span>▪ torre</span>
          </div>
          <div className="vision-flex">
            <MapSvg vision={vision} destination={destination} origin={origin}
              spots={visibleSpots} selectedSpot={selectedSpot}
              placedWards={placedWards} clock={clock}
              onSelect={(id) => setSelectedSpotId(id)} />
            <div className="vision-detail">
              <p className="objective">{vision.objective} · {vision.wardType}</p>
              <p><strong className="gold">⭐ {vision.zone}</strong></p>
              <p className="muted">○ Alternativa segura: {vision.alternativeZone}</p>
              <p>{vision.reason}</p>
              <p className="muted">🕐 {vision.when} · Confianza {vision.confidence}</p>
              {selectedSpotId && selectedSpot.id !== vision.spot.id && (
                <button className="chip" onClick={() => setSelectedSpotId(null)}>↩ Volver a la recomendación automática</button>
              )}
              <hr className="sep" />
              <p><strong>{selectedSpot.name}</strong></p>
              <p className="muted">
                {selectedSpot.wardType} · riesgo {selectedSpot.risk}/3 ·{' '}
                {selectedSpot.side === 'neutral' ? 'zona neutral' : selectedSpot.side === 'radiant' ? 'lado Radiant' : 'lado Dire'} ·{' '}
                {selectedSpot.tags.join(', ')}
              </p>
              <p>{selectedSpot.reason}</p>
              <button className="primary" onClick={() => markWardPlaced(selectedSpot)}>
                👁️ Marcar ward puesto aquí
              </button>
              {Object.entries(placedWards).filter(([, exp]) => exp > clock - 60).map(([id, exp]) => {
                const spot = spotById(id);
                const left = exp - clock;
                return (
                  <p key={id} className={left <= 30 ? 'danger' : 'muted'}>
                    {left > 0
                      ? `👁️ ${spot?.name}: expira en ${formatClock(left)}`
                      : `⚠️ ${spot?.name}: ward expirado, renueva la visión.`}
                  </p>
                );
              })}
            </div>
          </div>
        </section>

        <section className="card overlay-card">
          <h2>🪟 Overlay en partida (vista previa)</h2>
          <div className="game-mock">
            <div
              className="overlay"
              style={{ opacity: ovSettings.opacity, zoom: ovSettings.scale } as CSSProperties}
            >
              <div className="ov-head">
                <span className="dot on" /> Coach
                <span className="ov-role">{role.replace('pos', 'Pos ')}</span>
                <span className={`risk ${risk.level}`}>Riesgo {risk.level}</span>
              </div>
              {events[0] && (
                <div className="ov-next">{events[0].icon} {events[0].label} <strong>{formatClock(events[0].inSeconds)}</strong></div>
              )}
              <div className="ov-timers">
                {events.slice(1, 4).map((e) => (
                  <span key={e.id}>{e.icon} {formatClock(e.inSeconds)}</span>
                ))}
              </div>
              {mainAlert && <div className="ov-alert">⚠️ {mainAlert.title}</div>}
              <div className="ov-ward">🎯 Ve a: {destination.icon} {destination.label}{destination.inSeconds > 0 ? ` · ${formatClock(destination.inSeconds)}` : ' · ¡ahora!'}</div>
              <div className="ov-ward">👁️ Ward: {vision.spot.name}</div>
              <div className="ov-hint">✏️ {EDIT_HOTKEY_LABEL} para editar posición, tamaño y rol</div>
              {ovEdit && <DragGrip />}
            </div>
            <span className="game-note">Dota en ventana sin bordes · overlay click-through: tus clics pasan al juego</span>
          </div>
          <p className="muted">
            Desbloquéalo aquí o en el propio overlay con <strong>🔓 Desbloquear overlay</strong> /{' '}
            <strong>{EDIT_HOTKEY_LABEL}</strong>: en edición lo arrastras desde el
            ✋ central o desde cualquier fondo (puede pegarse a los bordes, el
            agarre nunca se pierde), ajustas con las flechas de a 1px y cambias
            tamaño, opacidad, esquina y tu posición (Pos 1-5). Al terminar vuelve a
            click-through; si lo olvidas en edición, se apaga solo a los 90s.
          </p>
          <OverlayEditor
            settings={ovSettings}
            role={role}
            onSettings={updateOvSettings}
            onRole={pickRole}
          />
          <hr className="sep" />
          <h3>🗺️ Minimapa superpuesto (vista previa)</h3>
          <p className="muted">
            Así se verá sobre el minimapa de Dota: solo marcadores transparentes
            —destino de la voz con cuenta atrás, ⭐ ward recomendado, ○ alternativa
            y guía punteada— sin tapar el minimapa del juego. Desbloquéalo con
            <strong> 🔓 Desbloquear minimapa</strong> o <strong>{MINIMAP_HOTKEY_LABEL}</strong>,
            ajústalo y pulsa <strong>🔒 Bloquear</strong>: el ratón vuelve a
            pasar al juego y la calibración queda guardada (sobrevive
            reinstalar la app encima).
            el rectángulo queda transparente y ves tu minimapa en tiempo real.
            <strong> Estira las asas de esquinas y bordes</strong> hasta que el
            rectángulo coincida exacto con los bordes de tu minimapa (como en
            Aura); arrastrar el interior lo mueve. Si aún falta ajuste fino,
            arrastra el anillo verde y el rojo sobre los Ancients. La rueda
            del ratón o +/− cambian el tamaño, las flechas ajustan de a 1px,
            tocar un anillo y usar las flechas ajusta ese anillo y Enter/Esc
            bloquea. Los controles van en una barra fuera del rectángulo
            (⌖ restablece los anillos). En modo normal es click-through.
          </p>
          <div className="mm-mock-wrap" style={{ width: mmSettings.size, height: mmSettings.height }}
            onWheel={mmEdit ? minimapWheelResize : undefined}>
            <MinimapMarkers vision={vision} destination={destination} origin={origin}
                opacity={mmSettings.opacity} anchors={mmSettings.anchors}
              onAnchors={(anchors) => updateMmSettings({ anchors })}
              editMode={mmEdit} mock
              getRectStart={async () => ({
                freePos: mmSettings.freePos ?? { x: 0, y: 1080 - mmSettings.height },
                size: mmSettings.size, height: mmSettings.height,
              })}
              onRect={(patch) => updateMmSettings(patch)} />
          </div>
          <MinimapToolbar settings={mmSettings} onSettings={updateMmSettings} />
          <div className="seg">
            <button onClick={() => updateMmSettings(minimap1080pPatch())}>
              📺 Preset 1080p (1920×1080)
            </button>
          </div>
          <small className="muted">
            Monitor Full HD: coloca el cuadrado de 260px abajo-izquierda y
            restablece los anillos; luego calibra arrastrando el anillo verde
            y el rojo sobre los Ancients.
          </small>
          <p className="muted">Riesgo estimado: {risk.reason}. Es una estimación, no información oculta.</p>
        </section>

        <section className="card feed">
          <h2>📣 Avisos del coach</h2>
          {nextAlert && <p className="muted">Siguiente aviso programado: <strong>{nextAlert.title}</strong> a las {formatClock(nextAlert.at)}</p>}
          {feed.length === 0 && <p className="muted">{mode === 'gsi' ? 'Los avisos de tu partida aparecerán aquí y por voz.' : 'Dale a ▶ Jugar (prueba el escenario Pos 4 a 5:15) y los avisos aparecerán aquí y por voz.'}</p>}
          <ul>
            {feed.map((a) => (
              <li key={a.id} className={`p${a.priority}`}>
                <span className="mono">{formatClock(a.at)}</span>
                <div><strong>{a.title}</strong><small>{a.reason}</small></div>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer>Solo GSI oficial + reglas deterministas · Sin lectura de memoria · Sin automatización · Fase 0 local</footer>
    </div>
  );
}
