import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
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
  MINIMAP_HOTKEY_LABEL, applyMinimapWindow, currentMinimapPosition,
  emitMinimapEdit, listenMinimapEvents, minimapIsVisible,
  nudgeMinimapWindow, onMinimapMoved, registerMinimapHotkey,
  setMinimapVisible, startMinimapDrag,
} from './minimap';
import {
  MINIMAP_EDIT_KEY, MINIMAP_SETTINGS_KEY, MINIMAP_SIZE_PRESETS,
  loadMinimapEdit, loadMinimapSettings, parseMinimapSettings,
  saveMinimapEdit, saveMinimapSettings, type MinimapSettings,
} from './minimapSettings';

const TOWERS: Array<[number, number]> = [
  [10, 62], [10, 38], [10, 20], [34, 90], [58, 90], [80, 90],
  [90, 38], [90, 62], [90, 80], [66, 10], [42, 10], [20, 10],
  [32, 68], [50, 50], [68, 32],
];
const TREES: Array<[number, number]> = [
  [18, 48], [24, 54], [28, 44], [20, 66], [38, 78], [46, 84], [56, 74],
  [82, 52], [76, 46], [72, 56], [80, 34], [62, 22], [54, 16], [44, 26],
  [16, 36], [84, 64], [36, 58], [64, 42],
];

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
      aria-label="Mapa de visión con destino y spots de ward">
      {!markersOnly && (
        <>
          <rect x="1" y="1" width="98" height="98" rx="4" className="map-bg" />
          <polygon points="4,96 4,30 34,30 52,48 52,96" className="jungle radiant-j" />
          <polygon points="96,4 96,70 66,70 48,52 48,4" className="jungle dire-j" />
          <polygon points="4,96 4,64 26,64 40,78 40,96" className="highground radiant-hg" />
          <polygon points="96,4 96,36 74,36 60,22 60,4" className="highground dire-hg" />
          <polygon points="0,66 66,0 100,0 34,100 0,100" className="river" />
          <path d="M6,72 Q30,44 52,30 T96,6" className="river-flow" fill="none" />
          {TREES.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.7" className="tree" />
          ))}
          <path d="M10,90 L10,14 Q10,8 16,8 L90,8" className="lane" fill="none" />
          <path d="M10,90 L84,90 Q90,90 90,84 L90,10" className="lane" fill="none" />
          <line x1="10" y1="90" x2="90" y2="10" className="lane mid" />
          <text x="4" y="52" className="map-lane-label">TOP</text>
          <text x="46" y="55" className="map-lane-label">MID</text>
          <text x="88" y="52" className="map-lane-label">BOT</text>
          {TOWERS.map(([x, y], i) => (
            <rect key={i} x={x - 1.4} y={y - 1.4} width="2.8" height="2.8"
              className={`tower ${x + y < 100 ? 'tower-radiant' : 'tower-dire'}`} />
          ))}
          <circle cx="10" cy="90" r="4.5" className="base radiant" />
          <circle cx="90" cy="10" r="4.5" className="base dire" />
          <text x="4" y="99" className="map-label">Radiant</text>
          <text x="86" y="5" className="map-label">Dire</text>
          <circle cx="27" cy="31" r="3.2" className="roshan" /><text x="24.4" y="28" className="map-icon">👹</text>
          <circle cx="73" cy="69" r="3.2" className="roshan" /><text x="70.4" y="66" className="map-icon">👹</text>
          <text x="34.5" y="34.5" className="map-icon">⚡</text>
          <text x="60.5" y="60.5" className="map-icon">⚡</text>
          <text x="17" y="25" className="map-icon">📖</text>
          <text x="77" y="69" className="map-icon">📖</text>
          <text x="12" y="40" className="map-icon small">◆</text>
          <text x="83" y="56" className="map-icon small">◆</text>
          <text x="57" y="88" className="map-icon small">🌸</text>
          <text x="37" y="8" className="map-icon small">🌸</text>
          <text x="11" y="76" className="map-icon small">👹</text>
          <text x="83" y="20" className="map-icon small">👹</text>
        </>
      )}
      {/* Guía visual desde tu zona de línea al destino (no es pathfinding) */}
      <line x1={origin.x} y1={origin.y} x2={destination.point.x} y2={destination.point.y}
        className="route-guide" />
      <circle cx={origin.x} cy={origin.y} r="2" className="route-origin" />
      {spots.map((spot) => {
        const isRec = spot.id === vision.spot.id;
        const isAlt = spot.id === vision.alternative.id;
        const isSel = spot.id === selectedSpot.id;
        const placed = placedWards[spot.id] != null && placedWards[spot.id] > clock;
        return (
          <g key={spot.id} className="spot" onClick={onSelect ? () => onSelect(spot.id) : undefined}>
            <title>{spot.name} · {spot.wardType} · riesgo {spot.risk}/3</title>
            {isRec && <circle cx={spot.point.x} cy={spot.point.y} r="6.5" className="ward-ring" />}
            <circle cx={spot.point.x} cy={spot.point.y} r={isRec || isSel ? 3.4 : 2.2}
              className={isRec ? 'ward-main' : isAlt ? 'ward-alt' : isSel ? 'ward-sel' : placed ? 'ward-placed' : 'ward-spot'} />
            {isRec && <text x={spot.point.x - 2} y={spot.point.y - 5} className="map-icon">⭐</text>}
            {isAlt && <text x={spot.point.x - 1.6} y={spot.point.y - 4.4} className="map-icon small alt-mark">○</text>}
            {placed && <text x={spot.point.x + 2.5} y={spot.point.y - 2.5} className="map-icon small">👁️</text>}
          </g>
        );
      })}
      {/* Destino de la voz: anillo pulsante + icono */}
      <circle cx={destination.point.x} cy={destination.point.y} r="7.5" className="dest-ring" />
      <circle cx={destination.point.x} cy={destination.point.y} r="4.6" className="dest-ring2" />
      <circle cx={destination.point.x} cy={destination.point.y} r="2.4" className="dest-dot" />
      <text x={destination.point.x - 2.2} y={destination.point.y - 6.2} className="map-icon dest-icon">
        {destination.icon}
      </text>
    </svg>
  );
}

/** Marca central de agarre en modo edición: el punto evidente para arrastrar. */
function DragGrip() {
  return (
    <div className="drag-grip" aria-hidden="true" title="Arrastra desde aquí o desde cualquier fondo">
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
 * Marcadores del minimapa superpuesto: SOLO destino, ward recomendado,
 * alternativa y guía, sobre fondo transparente (en el mock, sobre el
 * mapa estilizado). La etiqueta lleva destino + cuenta atrás.
 */
function MinimapMarkers(props: {
  vision: VisionRecommendation;
  destination: Destination;
  origin: { x: number; y: number };
  opacity: number;
  editMode?: boolean;
  mock?: boolean;
}) {
  const { vision, destination, origin, opacity, editMode, mock } = props;
  const labelLeft = Math.min(80, Math.max(20, destination.point.x));
  const labelTop = Math.min(88, Math.max(12, destination.point.y));
  return (
    <div className={`mm-square${editMode ? ' calibrating' : ''}${mock ? ' mock' : ''}`}
      style={{ opacity: editMode ? Math.max(opacity, 0.92) : opacity }}>
      {mock && (
        <MapSvg vision={vision} destination={destination} origin={origin}
          spots={[]} selectedSpot={vision.spot} placedWards={{}} clock={0}
          className="mm-mock-bg" />
      )}
      <MapSvg vision={vision} destination={destination} origin={origin}
        spots={[vision.spot, vision.alternative]} selectedSpot={vision.spot}
        placedWards={{}} clock={0} markersOnly className="mm-markers" />
      <div className="mm-label" style={{ left: `${labelLeft}%`, top: `${labelTop}%` }}>
        {destination.icon} {destination.label}
        {destination.inSeconds > 0 && <strong> · {formatClock(destination.inSeconds)}</strong>}
        {destination.urgent && <strong className="mm-now"> · ¡ahora!</strong>}
      </div>
      <div className="mm-ward-label"
        style={{
          left: `${Math.min(82, Math.max(18, vision.spot.point.x))}%`,
          top: `${Math.min(92, Math.max(8, vision.spot.point.y))}%`,
        }}>
        ⭐ ward
      </div>
      {editMode && <DragGrip />}
      {editMode && <div className="mm-frame-note">Alinea este marco con el minimapa de Dota</div>}
    </div>
  );
}

/** Panel de calibración del minimapa superpuesto. */
function MinimapEditor(props: {
  settings: MinimapSettings;
  onSettings: (patch: Partial<MinimapSettings>) => void;
  onDone?: () => void;
  /** Sobre el propio cuadrado en calibración: controles compactos. */
  compact?: boolean;
}) {
  const { settings, onSettings, onDone, compact } = props;
  return (
    <div className={`ov-editor mm-editor${compact ? ' compact' : ''}`}>
      <p className="drag-hint">{DRAG_HINT}</p>
      <label className="ov-label">Tamaño del minimapa · {settings.size}px</label>
      <div className="ov-row">
        <div className="seg ov-seg">
          {MINIMAP_SIZE_PRESETS.map((p) => (
            <button key={p.size} className={settings.size === p.size ? 'active' : ''}
              onClick={() => onSettings({ size: p.size })}>{p.label}</button>
          ))}
        </div>
      </div>
      <input type="range" min={180} max={420} step={5} value={settings.size}
        onChange={(e) => onSettings({ size: Number(e.target.value) })} />
      <label className="ov-label">Opacidad · {Math.round(settings.opacity * 100)}%</label>
      <input type="range" min={0.35} max={1} step={0.05} value={settings.opacity}
        onChange={(e) => onSettings({ opacity: Number(e.target.value) })} />
      <div className="ov-row">
        <button className={settings.visible ? 'chip active' : 'chip'}
          onClick={() => onSettings({ visible: !settings.visible })}>
          {settings.visible ? '👁️ Visible' : '🙈 Oculto'}
        </button>
        <button className="chip" onClick={() => onSettings({ freePos: null })}>
          ↙ Volver abajo-izquierda
        </button>
      </div>
      {settings.freePos && <p className="ov-free">📍 Posición calibrada por ti</p>}
      {onDone && (
        <button className="primary ov-done" onClick={onDone}>
          ✅ Listo, volver a click-through
        </button>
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
          ✅ Listo, volver a click-through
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
    void emitMinimapEdit(edit);
    if (edit && windowKind === 'main') {
      updateMmSettings({ visible: true });
      void setMinimapVisible(true, true);
    }
  };

  const toggleMinimap = () => {
    const next = !mmSettings.visible;
    updateMmSettings({ visible: next });
    void setMinimapVisible(next, mmEditRef.current);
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
  // ajustes, con el mismo trato de bordes que el overlay: al calibrar se
  // desplaza hacia adentro si hace falta y al terminar se guarda la
  // posición final alineada.
  useEffect(() => {
    if (!minimapOnly) return;
    const enteredEdit = mmEdit && !prevMmEditRef.current;
    const exitedEdit = !mmEdit && prevMmEditRef.current;
    prevMmEditRef.current = mmEdit;
    const id = setTimeout(async () => {
      let settings = mmSettings;
      if (exitedEdit && settings.freePos) {
        const pos = await currentMinimapPosition();
        if (pos) {
          settings = saveMinimapSettings({ ...settings, freePos: pos });
          setMmSettings(settings);
        }
      }
      void applyMinimapWindow(settings, mmEdit, { enteredEdit });
    }, 50);
    return () => clearTimeout(id);
  }, [minimapOnly, mmSettings, mmEdit]);

  // Arrastre de calibración: guardar la posición donde quedó alineado.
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
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
      if (timer) clearTimeout(timer);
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

  useEffect(() => {
    if (!minimapOnly || !mmEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element
        && e.target.closest('input, select, textarea')) return;
      void nudgeMinimapWindow(mmSettingsRef.current, e.key, e.shiftKey)
        .then((pos) => {
          if (!pos) return;
          setMmInteractAt(Date.now());
          setMmSettings((prev) => saveMinimapSettings({ ...prev, freePos: pos }));
        });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
    return (
      <div
        className={`mm-window${mmEdit ? ' calibrating' : ''}`}
        style={{ width: Math.max(mmSettings.size, mmEdit ? 300 : mmSettings.size), height: mmSettings.size }}
        onPointerDown={() => setMmInteractAt(Date.now())}
        onMouseDown={mmEdit ? (e) => dragFromBackground(e, startMinimapDrag) : undefined}
      >
        <div style={{ width: mmSettings.size, height: mmSettings.size }}>
          <MinimapMarkers vision={vision} destination={destination} origin={origin}
            opacity={mmSettings.opacity} editMode={mmEdit} />
        </div>
        {mmEdit && (
          <div className="mm-calibration">
            <MinimapEditor settings={mmSettings} onSettings={updateMmSettings}
              onDone={() => setMmEditAll(false)} compact />
          </div>
        )}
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
              {ovEdit ? '✅ Terminar edición' : '✏️ Editar overlay'}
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
              {mmEdit ? '✅ Terminar calibración' : '🗺️ Calibrar minimapa'}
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
            Personalízalo aquí o en el propio overlay con <strong>✏️ Editar overlay</strong> /{' '}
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
            y guía punteada— sin tapar el minimapa del juego. Calíbralo una vez
            con <strong>🗺️ Calibrar minimapa</strong> o <strong>{MINIMAP_HOTKEY_LABEL}</strong>:
            arrástralo desde el ✋ central o cualquier fondo y ajusta el tamaño
            (flechas para el ajuste fino de 1px) hasta alinear el marco con tu
            minimapa, aunque quede pegado a la esquina. En modo normal es
            click-through.
          </p>
          <div className="mm-mock-wrap" style={{ width: mmSettings.size, height: mmSettings.size }}>
            <MinimapMarkers vision={vision} destination={destination} origin={origin}
              opacity={mmSettings.opacity} editMode={mmEdit} mock />
          </div>
          <MinimapEditor settings={mmSettings} onSettings={updateMmSettings} />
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
