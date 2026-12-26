import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { formatClock, nextEvents, ROLES, ROLE_LABELS, type Faction, type Role } from './domain/timers';
import { alertsInWindow, estimateRisk, nextScheduledAlert, type CoachAlert } from './domain/alerts';
import { recommendVision, WARD_SPOTS, spotById, type WardSpot } from './domain/vision';
import { inferRole, rememberedRole, rememberRole } from './domain/roles';
import { speakSpanish } from './voice';
import type { NormalizedState } from './gsi/normalize';
import {
  GSI_TEST_TOKEN, deriveLiveUpdate, isNewMatchClock,
  prettyHero, prettyPhase, subscribeGsi,
} from './gsi/live';
import {
  EDIT_HOTKEY_LABEL, applyOverlayWindow, emitEditMode, emitRoleManual,
  listenOverlayEvents, onOverlayMoved, overlayIsVisible, registerEditHotkey,
  setOverlayVisible, startOverlayDrag,
} from './overlay';
import {
  EDIT_KEY, PRESET_LABELS, ROLE_SYNC_KEY, SETTINGS_KEY, loadEditMode,
  loadSettings, parseRoleSync, parseSettings, saveEditMode, saveRoleSync,
  saveSettings, type OverlayPreset, type OverlaySettings,
} from './overlaySettings';

/** Panel de edición del overlay: rol, tamaño, opacidad y posición. */
function OverlayEditor(props: {
  settings: OverlaySettings;
  role: Role;
  onSettings: (patch: Partial<OverlaySettings>) => void;
  onRole: (r: Role) => void;
  onDone?: () => void;
  draggable?: boolean;
}) {
  const { settings, role, onSettings, onRole, onDone, draggable } = props;
  return (
    <div className="ov-editor">
      {draggable && (
        <div
          className="ov-drag"
          title="Arrastra para mover el overlay"
          onMouseDown={(e) => { e.preventDefault(); void startOverlayDrag(); }}
        >
          ✋ Arrastra aquí para mover
        </div>
      )}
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
  const gsiRef = useRef<NormalizedState | null>(null);
  const fired = useRef<Set<string>>(new Set());
  const prevClock = useRef(clock);
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const staleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overlayOnly = typeof window !== 'undefined' && window.location.hash === '#overlay';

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
    if (overlayOnly) document.body.classList.add('overlay-body');
    if (!overlayOnly) {
      overlayIsVisible().then((v) => {
        if (v != null) setOverlayVisibleState(v);
      });
    }
  }, [overlayOnly]);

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
    if (edit && !overlayOnly) {
      // Entrar a editar desde la principal: asegurar overlay visible.
      void setOverlayVisible(true, true).then((r) => {
        if (r != null) setOverlayVisibleState(r);
      });
    }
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
    return () => {
      cancelled = true;
      window.removeEventListener('storage', onStorage);
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La ventana overlay aplica tamaño/posición/click-through al cambiar ajustes.
  useEffect(() => {
    if (!overlayOnly) return;
    const id = setTimeout(() => {
      void applyOverlayWindow(ovSettings, ovEdit);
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

  // Seguridad: el modo edición se apaga solo tras 90s sin tocarlo, para
  // que el overlay nunca quede robando clics en plena partida.
  useEffect(() => {
    if (!overlayOnly || !ovEdit) return;
    const id = setTimeout(() => setEditModeAll(false), 90000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayOnly, ovEdit, ovInteractAt]);

  // Atajo global Ctrl+Shift+O (registrado desde la ventana principal).
  useEffect(() => {
    if (overlayOnly) return;
    let unregister: (() => void) | undefined;
    let cancelled = false;
    registerEditHotkey(() => setEditModeAll(!ovEditRef.current)).then((fn) => {
      if (cancelled) fn();
      else unregister = fn;
    });
    return () => {
      cancelled = true;
      unregister?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayOnly]);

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
    // Solo la ventana principal habla; el overlay muestra sin duplicar voz.
    if (!overlayOnly && top.expiresAt >= clock) {
      speakSpanish(top.voice, voiceOn, top.priority);
    }
  }, [clock, role, voiceOn, overlayOnly]);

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
      >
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
        <div className="ov-ward">👁️ Ward: {vision.spot.name}</div>
        {ovEdit ? (
          <OverlayEditor
            settings={ovSettings}
            role={role}
            onSettings={updateOvSettings}
            onRole={pickRole}
            onDone={() => setEditModeAll(false)}
            draggable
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
          <h2>👁️ Mapa de visión · {ROLE_LABELS[role]}</h2>
          <p className="muted map-hint">
            ⭐ recomendado ahora · ○ alternativa segura · 👁️ ward puesto · toca cualquier spot para verlo y marcarlo.
          </p>
          <div className="vision-flex">
            <svg viewBox="0 0 100 100" className="minimap" role="img" aria-label="Mapa de visión con spots de ward">
              <rect x="1" y="1" width="98" height="98" rx="4" className="map-bg" />
              {/* junglas */}
              <polygon points="4,96 4,30 34,30 52,48 52,96" className="jungle radiant-j" />
              <polygon points="96,4 96,70 66,70 48,52 48,4" className="jungle dire-j" />
              {/* río diagonal */}
              <polygon points="0,66 66,0 100,0 34,100 0,100" className="river" />
              {/* líneas */}
              <path d="M10,90 L10,14 Q10,8 16,8 L90,8" className="lane" fill="none" />
              <path d="M10,90 L84,90 Q90,90 90,84 L90,10" className="lane" fill="none" />
              <line x1="10" y1="90" x2="90" y2="10" className="lane mid" />
              {/* torres aprox */}
              {[[10,62],[10,38],[10,20],[34,90],[58,90],[80,90],[90,38],[90,62],[90,80],[66,10],[42,10],[20,10],[32,68],[50,50],[68,32]].map(([x,y],i) => (
                <rect key={i} x={x-1.4} y={y-1.4} width="2.8" height="2.8" className="tower" />
              ))}
              {/* bases */}
              <circle cx="10" cy="90" r="4.5" className="base radiant" />
              <circle cx="90" cy="10" r="4.5" className="base dire" />
              <text x="10" y="98" className="map-label">Radiant</text>
              <text x="84" y="6" className="map-label">Dire</text>
              {/* Roshan pits y runas */}
              <circle cx="27" cy="31" r="3" className="roshan" /><text x="24" y="28" className="map-icon">👹</text>
              <circle cx="73" cy="69" r="3" className="roshan" /><text x="70" y="66" className="map-icon">👹</text>
              <text x="35" y="31" className="map-icon">⚡</text>
              <text x="59" y="63" className="map-icon">⚡</text>
              <text x="17" y="25" className="map-icon">📖</text>
              <text x="77" y="69" className="map-icon">📖</text>
              {/* spots clicables */}
              {WARD_SPOTS.map((spot) => {
                const isRec = spot.id === vision.spot.id;
                const isAlt = spot.id === vision.alternative.id;
                const isSel = spot.id === selectedSpot.id;
                const placed = placedWards[spot.id] != null && placedWards[spot.id] > clock;
                return (
                  <g key={spot.id} className="spot" onClick={() => setSelectedSpotId(spot.id)}>
                    <title>{spot.name} · {spot.wardType} · riesgo {spot.risk}/3</title>
                    {isRec && <circle cx={spot.point.x} cy={spot.point.y} r="6.5" className="ward-ring" />}
                    <circle cx={spot.point.x} cy={spot.point.y} r={isRec || isSel ? 3.4 : 2.2}
                      className={isRec ? 'ward-main' : isAlt ? 'ward-alt' : isSel ? 'ward-sel' : placed ? 'ward-placed' : 'ward-spot'} />
                    {isRec && <text x={spot.point.x - 2} y={spot.point.y - 5} className="map-icon">⭐</text>}
                    {placed && <text x={spot.point.x + 2.5} y={spot.point.y - 2.5} className="map-icon small">👁️</text>}
                  </g>
                );
              })}
            </svg>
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
              <div className="ov-ward">👁️ Ward: {vision.spot.name}</div>
              <div className="ov-hint">✏️ {EDIT_HOTKEY_LABEL} para editar posición, tamaño y rol</div>
            </div>
            <span className="game-note">Dota en ventana sin bordes · overlay click-through: tus clics pasan al juego</span>
          </div>
          <p className="muted">
            Personalízalo aquí o en el propio overlay con <strong>✏️ Editar overlay</strong> /{' '}
            <strong>{EDIT_HOTKEY_LABEL}</strong>: en edición puedes arrastrarlo, cambiar
            tamaño, opacidad, esquina y tu posición (Pos 1-5). Al terminar vuelve a
            click-through; si lo olvidas en edición, se apaga solo a los 90s.
          </p>
          <OverlayEditor
            settings={ovSettings}
            role={role}
            onSettings={updateOvSettings}
            onRole={pickRole}
          />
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
