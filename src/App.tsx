import { useEffect, useMemo, useRef, useState } from 'react';
import { formatClock, nextEvents, type Faction, type Role } from './domain/timers';
import { alertsInWindow, estimateRisk, nextScheduledAlert, type CoachAlert } from './domain/alerts';
import { recommendVision } from './domain/vision';
import { speakSpanish } from './voice';

const JUMPS = [0, 120, 240, 315, 360, 420, 900];
const SCENARIOS = [
  { label: '🎯 Pos 4: runa 6:00', at: 315, role: 'pos4' as Role },
  { label: '📖 Wisdom 7:00', at: 390, role: 'pos4' as Role },
  { label: '👹 Tormentor 15:00', at: 855, role: 'pos5' as Role },
  { label: '🌙 Noche / defensa', at: 905, role: 'pos5' as Role },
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
  const [wardExpiresAt, setWardExpiresAt] = useState<number | null>(null);
  const fired = useRef<Set<string>>(new Set());
  const prevClock = useRef(clock);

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
    setFeed((f) => [...fresh.reverse(), ...f].slice(0, 12));
    const top = [...fresh].sort((a, b) => b.priority - a.priority)[0];
    speakSpanish(top.voice, voiceOn, top.priority);
  }, [clock, role, voiceOn]);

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
  const wardLeft = wardExpiresAt != null ? wardExpiresAt - clock : null;
  const overlayOnly = typeof window !== 'undefined' && window.location.hash === '#overlay';

  if (overlayOnly) {
    return (
      <div className="overlay overlay-only">
        <div className="ov-head">
          <span className="dot on" /> Coach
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
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <h1>⚔️ DotaScope <span>Coach</span></h1>
          <p>Fase 0 · Simulador — sin tocar tu Dota todavía</p>
        </div>
        <div className="status">
          <span className={`dot ${mode === 'simulador' ? 'on' : 'wait'}`} />
          {mode === 'simulador' ? 'Simulador activo' : 'Esperando GSI (stub)'}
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
          <label>Tu posición</label>
          <div className="seg">
            <button className={role === 'pos4' ? 'active' : ''} onClick={() => setRole('pos4')}>Pos 4</button>
            <button className={role === 'pos5' ? 'active' : ''} onClick={() => setRole('pos5')}>Pos 5</button>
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
      </section>

      {mode === 'gsi' && (
        <div className="banner">🛰️ Modo GSI real: en esta Fase 0 el receptor local existe como script (<code>npm run gsi</code>) y en el esqueleto Tauri. La conexión con tu partida se prueba en Windows, en la siguiente etapa.</div>
      )}

      <main className="grid">
        <section className="card simulator">
          <h2>⏱️ Simulador de partida</h2>
          <div className="clock">{formatClock(clock)}</div>
          <div className="row">
            <button className="primary" onClick={() => setPlaying((p) => !p)} disabled={mode !== 'simulador'}>
              {playing ? '⏸ Pausar' : '▶ Jugar'}
            </button>
            {[1, 5, 20].map((s) => (
              <button key={s} className={speed === s ? 'active chip' : 'chip'} onClick={() => setSpeed(s)}>{s}x</button>
            ))}
          </div>
          <label className="sub">Saltar a…</label>
          <div className="row wrap">
            {JUMPS.map((j) => <button key={j} className="chip" onClick={() => jump(j)}>{formatClock(j)}</button>)}
          </div>
          <label className="sub">Escenarios</label>
          <div className="row wrap">
            {SCENARIOS.map((s) => <button key={s.label} className="chip" onClick={() => jump(s.at, s.role)}>{s.label}</button>)}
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
          <h2>👁️ Visión recomendada ({role === 'pos4' ? 'Pos 4' : 'Pos 5'})</h2>
          <div className="vision-flex">
            <svg viewBox="0 0 100 100" className="minimap" role="img" aria-label="Minimapa estilizado">
              <rect x="2" y="2" width="96" height="96" rx="4" className="map-bg" />
              <polygon points="0,72 72,0 100,0 28,100 0,100" className="river" />
              <line x1="8" y1="92" x2="8" y2="10" className="lane" />
              <line x1="8" y1="92" x2="92" y2="92" className="lane" />
              <line x1="92" y1="8" x2="92" y2="90" className="lane" />
              <line x1="92" y1="8" x2="10" y2="8" className="lane" />
              <line x1="10" y1="90" x2="90" y2="10" className="lane mid" />
              <circle cx="10" cy="90" r="4" className="base radiant" />
              <circle cx="90" cy="10" r="4" className="base dire" />
              <circle cx={vision.alternativePoint.x} cy={vision.alternativePoint.y} r="4.5" className="ward-alt" />
              <circle cx={vision.point.x} cy={vision.point.y} r="3.2" className="ward-main" />
              <circle cx={vision.point.x} cy={vision.point.y} r="7" className="ward-ring" />
            </svg>
            <div>
              <p className="objective">{vision.objective} · {vision.wardType}</p>
              <p><strong className="gold">● {vision.zone}</strong></p>
              <p className="muted">○ Alternativa segura: {vision.alternativeZone}</p>
              <p>{vision.reason}</p>
              <p className="muted">🕐 {vision.when} · Confianza {vision.confidence}</p>
              <button className="primary" onClick={() => setWardExpiresAt(clock + 360)}>👁️ Ward puesto</button>
              {wardLeft != null && (
                <p className={wardLeft <= 30 ? 'danger' : 'muted'}>
                  {wardLeft > 0 ? `Tu Observer expira en ${formatClock(wardLeft)}` : 'Tu Observer ya expiró: renueva la visión.'}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="card overlay-card">
          <h2>🪟 Overlay en partida (vista previa)</h2>
          <div className="game-mock">
            <div className="overlay">
              <div className="ov-head">
                <span className="dot on" /> Coach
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
            </div>
            <span className="game-note">Dota en ventana sin bordes · overlay click-through: tus clics pasan al juego</span>
          </div>
          <p className="muted">Riesgo estimado: {risk.reason}. Es una estimación, no información oculta.</p>
        </section>

        <section className="card feed">
          <h2>📣 Avisos del coach</h2>
          {nextAlert && <p className="muted">Siguiente aviso programado: <strong>{nextAlert.title}</strong> a las {formatClock(nextAlert.at)}</p>}
          {feed.length === 0 && <p className="muted">Dale a ▶ Jugar (prueba el escenario Pos 4 a 5:15) y los avisos aparecerán aquí y por voz.</p>}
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
