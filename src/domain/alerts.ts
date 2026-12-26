import { PATCH_TIMINGS, formatClock, isNight, isSupport, nextPeriodic, type Role } from './timers';

export interface CoachAlert {
  id: string;
  kind: 'rotation' | 'rune' | 'objective' | 'vision' | 'risk' | 'farm';
  priority: 1 | 2 | 3 | 4 | 5; // 5 = máxima
  at: number;                  // segundo de partida en que se dispara
  expiresAt: number;
  title: string;
  voice: string;
  reason: string;
  confidence: 'exacta' | 'alta' | 'media' | 'baja';
}

/**
 * Alertas por posición 1-5 cuyo disparo cae en (from, to]. La UI deduplica por id y aplica
 * cooldown de voz; un aviso vencido nunca se lee tarde.
 */
export function alertsInWindow(from: number, to: number, role: Role): CoachAlert[] {
  if (to <= from) return [];
  const out: CoachAlert[] = [];
  const add = (a: CoachAlert) => { if (a.at > from && a.at <= to) out.push(a); };
  const t = PATCH_TIMINGS;


  // Pos 1: farm seguro, bounty sin exponerse, lotus y patrón de stacks.
  if (role === 'pos1') {
    for (let b = t.bounty.first + t.bounty.every; b <= to + 25; b += t.bounty.every) {
      add({ id: `pos1-bounty@${b}`, kind: 'farm', priority: 2, at: b - 25, expiresAt: b + 10,
        title: `Bounty en 25s (${formatClock(b)}): farm seguro`,
        voice: 'Bounty en 25 segundos. No te expongas por ella: prioriza farm seguro y deja que tu support la cubra si puede.',
        reason: 'El carry no debe regalar una muerte por una bounty.', confidence: 'alta' });
    }
    for (let m = 180; m <= to + 20; m += 180) {
      add({ id: `pos1-stack@${m}`, kind: 'farm', priority: 2, at: m - 20, expiresAt: m + 30,
        title: 'Prepara stack / patrón de farm',
        voice: 'Revisa tu patrón de farm: stackea o pide stack si tu support está cerca, y mantén la línea empujada con seguridad.',
        reason: 'Patrón de farm eficiente sin perder la línea.', confidence: 'media' });
    }
    for (let l = t.lotus.first; l <= to + 20; l += t.lotus.every) {
      add({ id: `pos1-lotus@${l}`, kind: 'objective', priority: 2, at: l - 20, expiresAt: l + 20,
        title: `Lotus en 20s (${formatClock(l)})`,
        voice: 'Lotus en 20 segundos cerca de tu línea. Tómalo solo si es seguro.',
        reason: 'Sustain gratis en safe lane.', confidence: 'exacta' });
    }
  }

  // Pos 2: water runes y power runes propias.
  if (role === 'pos2') {
    for (const w of t.water.times) {
      add({ id: `pos2-water@${w}`, kind: 'rune', priority: 4, at: w - 20, expiresAt: w + 15,
        title: `Water rune en 20s (${formatClock(w)})`,
        voice: 'Water rune en 20 segundos. Empuja la oleada y posiciónate para tomar la tuya.',
        reason: 'La water rune define el sustain y el nivel 6 del mid.', confidence: 'exacta' });
    }
    for (let rune = t.power.first; rune <= to + 30; rune += t.power.every) {
      const mm = formatClock(rune);
      add({ id: `pos2-prep@${rune}`, kind: 'rotation', priority: 4, at: rune - 30, expiresAt: rune - 5,
        title: `Empuja y ve por la power rune ${mm}`,
        voice: 'Power rune en 30 segundos. Empuja la oleada, revisa tu botella y coordina con tu posición 4.',
        reason: 'Llegar con la oleada empujada evita perder farm y XP.', confidence: 'alta' });
      add({ id: `pos2-rune@${rune}`, kind: 'rune', priority: 5, at: rune, expiresAt: rune + 20,
        title: `Power rune ${mm}: tómala y rota`,
        voice: 'Power rune ahora. Tómala y decide: gank a una línea, farm o presión al mid rival.',
        reason: 'La runa marca el ritmo de rotaciones del mid.', confidence: 'exacta' });
    }
  }

  // Pos 3: cubrir río si la línea está empujada, Wisdom y Tormentor.
  if (role === 'pos3') {
    for (let rune = t.power.first; rune <= to + 30; rune += t.power.every) {
      add({ id: `pos3-rune@${rune}`, kind: 'rotation', priority: 3, at: rune - 30, expiresAt: rune + 10,
        title: `Power rune ${formatClock(rune)}: cubre si tu línea está empujada`,
        voice: 'Power rune en 30 segundos. Si tu línea está empujada, ayuda a cubrir el río; si no, presiona tu torre.',
        reason: 'El offlaner aporta presencia sin abandonar una línea perdida.', confidence: 'media' });
    }
    for (let w = t.wisdom.first; w <= to + 30; w += t.wisdom.every) {
      add({ id: `pos3-wisdom@${w}`, kind: 'objective', priority: 3, at: w - 30, expiresAt: w + 30,
        title: `Wisdom en 30s: cubre a tu support`,
        voice: 'Shrine of Wisdom en 30 segundos. Cubre la entrada para que tu support lo tome seguro.',
        reason: 'Proteger el Shrine evita robos y muertes de supports.', confidence: 'alta' });
    }
  }

  // Pos 4: rotación al medio por power runes, escalonada -45/-30/-10/0.
  if (role === 'pos4') {
    for (let rune = t.power.first; rune <= to + 45; rune += t.power.every) {
      const mm = formatClock(rune);
      add({ id: `pos4-prep@${rune}`, kind: 'rotation', priority: 3, at: rune - 45, expiresAt: rune - 20,
        title: `Prepara rotación al medio (runa ${mm})`,
        voice: `Posición 4, prepara la rotación al medio. Runa de poder en 45 segundos. Deja la línea segura y avisa a tu offlaner.`,
        reason: 'Salir con tiempo evita llegar tarde o abandonar la línea en mal momento.', confidence: 'alta' });
      add({ id: `pos4-move@${rune}`, kind: 'rotation', priority: 4, at: rune - 30, expiresAt: rune - 8,
        title: `Camina al río (runa ${mm} en 30s)`,
        voice: `Camina al río ahora. Cubre el lado contrario al de tu mid si pueden coordinarlo.`,
        reason: 'Desde offlane se llega al río en unos 20-30 segundos.', confidence: 'alta' });
      add({ id: `pos4-pos@${rune}`, kind: 'rotation', priority: 4, at: rune - 10, expiresAt: rune + 5,
        title: `Posiciónate en altura/fog (runa ${mm} en 10s)`,
        voice: `Posiciónate en altura o niebla cerca de la runa. No te muestres antes de tiempo.`,
        reason: 'Llegar escondido permite asegurar o denegar sin regalar la pelea.', confidence: 'alta' });
      add({ id: `pos4-rune@${rune}`, kind: 'rune', priority: 5, at: rune, expiresAt: rune + 20,
        title: `Power rune ${mm}: asegúrala para tu mid`,
        voice: `Runa de poder ahora. Asegúrala para tu mid o deniegala. Después: gank, ward de río o vuelve a tu línea.`,
        reason: 'La runa define la próxima rotación del mid.', confidence: 'exacta' });
    }
  }

  if (role === 'pos5') {
    // Pos 5: bounty y lotus cercanos a la safe lane, sin spam.
    for (let b = t.bounty.first + t.bounty.every; b <= to + 20; b += t.bounty.every) {
      add({ id: `pos5-bounty@${b}`, kind: 'rune', priority: 2, at: b - 20, expiresAt: b + 15,
        title: `Bounty rune en 20s (${formatClock(b)})`,
        voice: `Bounty rune en 20 segundos. Recógela si tu carry está seguro.`,
        reason: 'Oro para todo el equipo sin abandonar la safe lane mucho tiempo.', confidence: 'exacta' });
    }
    for (let l = t.lotus.first; l <= to + 20; l += t.lotus.every) {
      add({ id: `pos5-lotus@${l}`, kind: 'objective', priority: 2, at: l - 20, expiresAt: l + 20,
        title: `Lotus en 20s (${formatClock(l)})`,
        voice: 'Lotus en 20 segundos. Recógelo para tu carry si la línea está segura.',
        reason: 'Sustain para mantener a tu carry en línea.', confidence: 'exacta' });
    }
  }

  // Wisdom: supports, aviso a -30s (pos3 cubre, arriba).
  if (isSupport(role)) for (let w = t.wisdom.first; w <= to + 30; w += t.wisdom.every) {
    add({ id: `wisdom@${w}`, kind: 'objective', priority: 3, at: w - 30, expiresAt: w + 30,
      title: `Shrine of Wisdom en 30s (${formatClock(w)})`,
      voice: `Shrine of Wisdom en 30 segundos. Coordina quién lo toma y cubre la entrada.`,
      reason: 'XP clave para llegar a nivel 6 de support.', confidence: 'exacta' });
  }

  // Tormentor: aviso a -45s de su primera aparición.
  add({ id: `tormentor@${t.tormentor.first}`, kind: 'objective', priority: role === 'pos3' ? 4 : isSupport(role) ? 3 : 2,
    at: t.tormentor.first - (role === 'pos3' ? 60 : 45), expiresAt: t.tormentor.first + 60,
    title: 'Tormentor en 45s: prepara visión',
    voice: `Tormentor en 45 segundos. Prepara visión en su entrada y junta al equipo si van a disputarlo.`,
    reason: 'Llegar con visión evita pelear a ciegas en la esquina.', confidence: 'exacta' });

  return out.sort((a, b) => a.at - b.at || b.priority - a.priority);
}

/** Próxima alerta programada desde `now` (para el panel principal). */
export function nextScheduledAlert(now: number, role: Role): CoachAlert | undefined {
  return alertsInWindow(now, now + 900, role)[0];
}

export interface Risk { level: 'bajo' | 'medio' | 'alto'; score: number; reason: string }

/** Riesgo estimado de emboscada/rotación. Nunca afirma un gank: estima. */
export function estimateRisk(now: number, role: Role): Risk {
  let score = 0;
  const reasons: string[] = [];
  const nextPower = nextPeriodic(now, PATCH_TIMINGS.power.first, PATCH_TIMINGS.power.every);
  if (now >= 300 && nextPower - now <= 30) { score += 2; reasons.push('power rune inminente, el mid enemigo puede rotar'); }
  if (isNight(now)) { score += 1; reasons.push('es de noche, menos visión'); }
  if (now >= 240 && now < 900) { score += 1; reasons.push('minutos típicos de rotación de supports'); }
  if (role === 'pos4' && now >= 315 && now < 360) { score += 1; reasons.push('estás rotando al río, zona disputada'); }
  if (role === 'pos1' && isNight(now) && now >= 600) { score += 1; reasons.push('farm nocturno: juega cerca de tu equipo y tu visión'); }
  if (role === 'pos2' && now >= 300 && nextPower - now <= 30) { score += 1; reasons.push('el río estará disputado por la runa'); }
  const level = score >= 3 ? 'alto' : score >= 2 ? 'medio' : 'bajo';
  return { level, score, reason: reasons[0] ?? 'sin factores de riesgo claros ahora' };
}
