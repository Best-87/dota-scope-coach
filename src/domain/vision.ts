import { nextEvents, type Faction, type Role } from './timers';

export interface MapPoint { x: number; y: number } // 0-100, origen arriba-izquierda
export type WardType = 'Observer' | 'Sentry' | 'Observer + Sentry';
export type SpotSide = 'radiant' | 'dire' | 'neutral';
export type SpotTag = 'lane' | 'river' | 'rune' | 'wisdom' | 'tormentor' | 'roshan'
  | 'jungle' | 'defense' | 'offense' | 'bounty' | 'lotus' | 'highground' | 'base';

export interface WardSpot {
  id: string;
  name: string;
  point: MapPoint;
  side: SpotSide;
  tags: SpotTag[];
  wardType: WardType;
  risk: 1 | 2 | 3; // 1 seguro, 3 expuesto
  reason: string;
}

/**
 * Catálogo de spots de visión (coordenadas estilizadas propias, sin assets
 * del juego). Radiant: base abajo-izquierda, safe lane abajo, offlane arriba.
 * Dire: base arriba-derecha, safe lane arriba, offlane abajo.
 */
export const WARD_SPOTS: WardSpot[] = [
  { id: 'river-top', name: 'Río top (altura power rune)', point: { x: 40.1, y: 43.3 }, side: 'neutral', tags: ['river', 'rune', 'highground'], wardType: 'Observer + Sentry', risk: 2, reason: 'Ve quién llega a la power rune de arriba y la entrada a la jungla rival.' },
  { id: 'river-bottom', name: 'Río bottom (altura power rune)', point: { x: 57.1, y: 57.3 }, side: 'neutral', tags: ['river', 'rune', 'highground'], wardType: 'Observer + Sentry', risk: 2, reason: 'Ve quién llega a la power rune de abajo y la entrada a la jungla rival.' },
  { id: 'river-top-safe', name: 'Entrada segura río top (lado Radiant)', point: { x: 29, y: 43 }, side: 'radiant', tags: ['river', 'defense'], wardType: 'Observer', risk: 1, reason: 'Alternativa segura: avisa de cruces del río sin bajar a la zona disputada.' },
  { id: 'river-bottom-safe', name: 'Entrada segura río bottom (lado Dire)', point: { x: 71, y: 57 }, side: 'dire', tags: ['river', 'defense'], wardType: 'Observer', risk: 1, reason: 'Alternativa segura: avisa de cruces del río sin bajar a la zona disputada.' },
  { id: 'mid-radiant', name: 'Entrada mid Radiant', point: { x: 42, y: 58 }, side: 'radiant', tags: ['lane', 'river', 'defense'], wardType: 'Observer', risk: 1, reason: 'Ve rotaciones hacia mid y entradas a tu jungla principal.' },
  { id: 'mid-dire', name: 'Entrada mid Dire', point: { x: 58, y: 42 }, side: 'dire', tags: ['lane', 'river', 'defense'], wardType: 'Observer', risk: 1, reason: 'Ve rotaciones hacia mid y entradas a tu jungla principal.' },
  { id: 'wisdom-radiant', name: 'Shrine of Wisdom Radiant', point: { x: 1.2, y: 45.4 }, side: 'radiant', tags: ['wisdom', 'jungle', 'defense'], wardType: 'Observer', risk: 2, reason: 'Avisa si el rival viene a robar tu Shrine antes de canalizar.' },
  { id: 'wisdom-dire', name: 'Shrine of Wisdom Dire', point: { x: 99.3, y: 56.9 }, side: 'dire', tags: ['wisdom', 'jungle', 'defense'], wardType: 'Observer', risk: 2, reason: 'Avisa si el rival viene a robar tu Shrine antes de canalizar.' },
  { id: 'wisdom-radiant-invade', name: 'Shrine rival (invadir, lado Dire)', point: { x: 99.3, y: 56.9 }, side: 'dire', tags: ['wisdom', 'offense'], wardType: 'Observer + Sentry', risk: 3, reason: 'Para robar el Wisdom rival con información; solo con ventaja o smoke.' },
  { id: 'wisdom-dire-invade', name: 'Shrine rival (invadir, lado Radiant)', point: { x: 1.2, y: 45.4 }, side: 'radiant', tags: ['wisdom', 'offense'], wardType: 'Observer + Sentry', risk: 3, reason: 'Para robar el Wisdom rival con información; solo con ventaja o smoke.' },
  { id: 'tormentor-radiant', name: 'Entrada Tormentor esquina Radiant', point: { x: 96.7, y: 87.5 }, side: 'radiant', tags: ['tormentor', 'defense'], wardType: 'Observer + Sentry', risk: 2, reason: 'Disputar Tormentor sin visión regala la pelea; sentry limpia la visión rival.' },
  { id: 'tormentor-dire', name: 'Entrada Tormentor esquina Dire', point: { x: 3.7, y: 11.8 }, side: 'dire', tags: ['tormentor', 'defense'], wardType: 'Observer + Sentry', risk: 2, reason: 'Disputar Tormentor sin visión regala la pelea; sentry limpia la visión rival.' },
  { id: 'roshan-top', name: 'Roshan pit top / entrada río', point: { x: 30.7, y: 35.6 }, side: 'neutral', tags: ['roshan', 'river'], wardType: 'Observer + Sentry', risk: 3, reason: 'Controla el pit superior y quién entra a disputar Roshan.' },
  { id: 'roshan-bottom', name: 'Roshan pit bottom / entrada río', point: { x: 67.1, y: 66.5 }, side: 'neutral', tags: ['roshan', 'river'], wardType: 'Observer + Sentry', risk: 3, reason: 'Controla el pit inferior y quién entra a disputar Roshan.' },
  { id: 'lane-radiant-off', name: 'Offlane Radiant (top) / pull rival', point: { x: 22, y: 16 }, side: 'radiant', tags: ['lane', 'defense'], wardType: 'Observer', risk: 2, reason: 'Ve la rotación enemiga y el pull rival en tu offlane.' },
  { id: 'lane-dire-off', name: 'Offlane Dire (bottom) / pull rival', point: { x: 78, y: 84 }, side: 'dire', tags: ['lane', 'defense'], wardType: 'Observer', risk: 2, reason: 'Ve la rotación enemiga y el pull rival en tu offlane.' },
  { id: 'lane-radiant-safe', name: 'Safe lane Radiant (bottom)', point: { x: 72, y: 86 }, side: 'radiant', tags: ['lane', 'defense'], wardType: 'Observer', risk: 1, reason: 'Protege a tu carry de ganks por la jungla y el río.' },
  { id: 'lane-dire-safe', name: 'Safe lane Dire (top)', point: { x: 28, y: 14 }, side: 'dire', tags: ['lane', 'defense'], wardType: 'Observer', risk: 1, reason: 'Protege a tu carry de ganks por la jungla y el río.' },
  { id: 'jungle-radiant', name: 'Entrada principal jungla Radiant', point: { x: 30, y: 62 }, side: 'radiant', tags: ['jungle', 'defense'], wardType: 'Observer', risk: 1, reason: 'Protege el farm y avisa de smokes hacia tu jungla.' },
  { id: 'jungle-dire', name: 'Entrada principal jungla Dire', point: { x: 70, y: 38 }, side: 'dire', tags: ['jungle', 'defense'], wardType: 'Observer', risk: 1, reason: 'Protege el farm y avisa de smokes hacia tu jungla.' },
  { id: 'jungle-radiant-deep', name: 'Jungla profunda Radiant (cruce tier 2)', point: { x: 22, y: 72 }, side: 'radiant', tags: ['jungle', 'defense', 'base'], wardType: 'Observer', risk: 1, reason: 'Segunda línea defensiva cerca de tu tier 2.' },
  { id: 'jungle-dire-deep', name: 'Jungla profunda Dire (cruce tier 2)', point: { x: 78, y: 28 }, side: 'dire', tags: ['jungle', 'defense', 'base'], wardType: 'Observer', risk: 1, reason: 'Segunda línea defensiva cerca de tu tier 2.' },
  { id: 'triangle-radiant', name: 'Triángulo Radiant', point: { x: 18, y: 56 }, side: 'radiant', tags: ['jungle', 'defense'], wardType: 'Observer', risk: 2, reason: 'Cubre el triángulo de farm y la ruta hacia tu base.' },
  { id: 'triangle-dire', name: 'Triángulo Dire', point: { x: 82, y: 44 }, side: 'dire', tags: ['jungle', 'defense'], wardType: 'Observer', risk: 2, reason: 'Cubre el triángulo de farm y la ruta hacia tu base.' },
  { id: 'ancient-radiant', name: 'Ancients Radiant', point: { x: 33, y: 50 }, side: 'radiant', tags: ['jungle', 'defense'], wardType: 'Observer + Sentry', risk: 2, reason: 'Ve stacks rivales y ganks sobre tu campamento de ancients.' },
  { id: 'ancient-dire', name: 'Ancients Dire', point: { x: 67, y: 50 }, side: 'dire', tags: ['jungle', 'defense'], wardType: 'Observer + Sentry', risk: 2, reason: 'Ve stacks rivales y ganks sobre tu campamento de ancients.' },
  { id: 'bounty-radiant', name: 'Bounty Radiant (jungla offlane)', point: { x: 53.6, y: 78.1 }, side: 'radiant', tags: ['bounty', 'jungle'], wardType: 'Observer', risk: 2, reason: 'Controla tu bounty y la entrada a la jungla de offlane.' },
  { id: 'bounty-dire', name: 'Bounty Dire (jungla offlane)', point: { x: 44.0, y: 23.3 }, side: 'dire', tags: ['bounty', 'jungle'], wardType: 'Observer', risk: 2, reason: 'Controla tu bounty y la entrada a la jungla de offlane.' },
  { id: 'lotus-radiant', name: 'Lotus pool lado Radiant', point: { x: 95.3, y: 76.6 }, side: 'radiant', tags: ['lotus', 'lane'], wardType: 'Observer', risk: 1, reason: 'Ve quién viene por el lotus de tu safe lane.' },
  { id: 'lotus-dire', name: 'Lotus pool lado Dire', point: { x: 4.5, y: 24.6 }, side: 'dire', tags: ['lotus', 'lane'], wardType: 'Observer', risk: 1, reason: 'Ve quién viene por el lotus de tu safe lane.' },
  { id: 'offense-radiant-jungle', name: 'Jungla rival Radiant (ofensiva)', point: { x: 36, y: 70 }, side: 'radiant', tags: ['jungle', 'offense'], wardType: 'Observer + Sentry', risk: 3, reason: 'Visión profunda para cazar cores rivales cuando van adelante.' },
  { id: 'offense-dire-jungle', name: 'Jungla rival Dire (ofensiva)', point: { x: 64, y: 30 }, side: 'dire', tags: ['jungle', 'offense'], wardType: 'Observer + Sentry', risk: 3, reason: 'Visión profunda para cazar cores rivales cuando van adelante.' },
  { id: 'base-radiant', name: 'Entrada base Radiant (high ground)', point: { x: 18, y: 82 }, side: 'radiant', tags: ['base', 'defense', 'highground'], wardType: 'Observer + Sentry', risk: 1, reason: 'Defensa de high ground: ve el asedio y limpia visión rival.' },
  { id: 'base-dire', name: 'Entrada base Dire (high ground)', point: { x: 82, y: 18 }, side: 'dire', tags: ['base', 'defense', 'highground'], wardType: 'Observer + Sentry', risk: 1, reason: 'Defensa de high ground: ve el asedio y limpia visión rival.' },
];

export const spotById = (id: string) => WARD_SPOTS.find((s) => s.id === id);

export interface VisionRecommendation {
  objective: string;
  wardType: WardType;
  spot: WardSpot;
  alternative: WardSpot;
  zone: string;
  point: MapPoint;
  alternativeZone: string;
  alternativePoint: MapPoint;
  reason: string;
  when: string;
  confidence: 'alta' | 'media';
}

function make(objective: string, spotId: string, altId: string, reason: string, when: string, confidence: 'alta' | 'media'): VisionRecommendation {
  const spot = spotById(spotId)!;
  const alternative = spotById(altId)!;
  return {
    objective, wardType: spot.wardType, spot, alternative,
    zone: spot.name, point: spot.point,
    alternativeZone: alternative.name, alternativePoint: alternative.point,
    reason, when, confidence,
  };
}

/**
 * Recomendación automática según reloj, facción, posición y próximo objetivo.
 * Sin datos de ventaja (GSI no da oro rival), asume contexto neutro/defensivo.
 */
export function recommendVision(now: number, faction: Faction, role: Role): VisionRecommendation {
  const events = nextEvents(now);
  const soon = (kind: string, within: number) => events.find((e) => e.kind === kind && e.inSeconds <= within);
  const radiant = faction === 'radiant';
  // Lado del río que cubre cada rol: pos4/pos3 offlane, pos5/pos1 safe, pos2 ambos.
  const offSideTop = radiant; // offlane Radiant = top, Dire = bottom
  const roleTop = role === 'pos4' || role === 'pos3' ? offSideTop
    : role === 'pos5' || role === 'pos1' ? !offSideTop
    : radiant;

  const powerSoon = soon('power', 75);
  const wisdomSoon = soon('wisdom', 100);
  if (now >= 240 && powerSoon && (!wisdomSoon || powerSoon.inSeconds <= wisdomSoon.inSeconds)) {
    return roleTop
      ? make('Power rune / río', 'river-top', 'river-top-safe',
          'Ver quién llega a la runa permite asegurar, denegar o evitar la pelea. Sentry por si el rival ya wardeó el río.',
          'En la rotación previa, 45-30s antes de la runa, si es seguro.', 'alta')
      : make('Power rune / río', 'river-bottom', 'river-bottom-safe',
          'Ver quién llega a la runa permite asegurar, denegar o evitar la pelea. Sentry por si el rival ya wardeó el río.',
          'En la rotación previa, 45-30s antes de la runa, si es seguro.', 'alta');
  }

  if (now >= 1200) {
    // Tarde: Roshan / high ground según rol.
    if (role === 'pos4' || role === 'pos5' || role === 'pos3') {
      return radiant
        ? make('Roshan / río', 'roshan-bottom', 'river-bottom-safe',
            'En late la visión de Roshan decide la partida; entra acompañado y con sentry.',
            'Antes de agruparse o tras una pelea ganada.', 'media')
        : make('Roshan / río', 'roshan-top', 'river-top-safe',
            'En late la visión de Roshan decide la partida; entra acompañado y con sentry.',
            'Antes de agruparse o tras una pelea ganada.', 'media');
    }
  }


  if (wisdomSoon && (role === 'pos4' || role === 'pos5' || role === 'pos3')) {
    return radiant
      ? make('Shrine of Wisdom', 'wisdom-radiant', 'bounty-radiant',
          'El rival puede venir a robar el Shrine; visión en la entrada avisa antes de canalizar.',
          '30-45s antes de que se active.', 'alta')
      : make('Shrine of Wisdom', 'wisdom-dire', 'bounty-dire',
          'El rival puede venir a robar el Shrine; visión en la entrada avisa antes de canalizar.',
          '30-45s antes de que se active.', 'alta');
  }

  if (now >= 780 && soon('tormentor', 180)) {
    return radiant
      ? make('Tormentor / esquina', 'tormentor-radiant', 'jungle-radiant-deep',
          'Disputar Tormentor sin visión regala la pelea; sentry limpia la visión rival de la entrada.',
          '60-45s antes, acompañado si el riesgo es alto.', 'media')
      : make('Tormentor / esquina', 'tormentor-dire', 'jungle-dire-deep',
          'Disputar Tormentor sin visión regala la pelea; sentry limpia la visión rival de la entrada.',
          '60-45s antes, acompañado si el riesgo es alto.', 'media');
  }

  if (now < 240) {
    if (role === 'pos2') {
      return radiant
        ? make('Mid / río', 'mid-radiant', 'river-top-safe',
            'Visión de mid para ver rotaciones del support rival y cuidar tu runa.',
            'Al inicio o tras la primera water rune.', 'alta')
        : make('Mid / río', 'mid-dire', 'river-bottom-safe',
            'Visión de mid para ver rotaciones del support rival y cuidar tu runa.',
            'Al inicio o tras la primera water rune.', 'alta');
    }
    const off = role === 'pos4' || role === 'pos3';
    if (radiant) {
      return off
        ? make('Línea / pull', 'lane-radiant-off', 'wisdom-radiant',
            'Ver la rotación enemiga y el pull rival protege a tu offlaner en los primeros minutos.',
            'Al inicio o en tu primera vuelta a línea.', 'alta')
        : make('Línea / pull', 'lane-radiant-safe', 'lotus-radiant',
            'Ver la rotación enemiga protege a tu carry en los primeros minutos.',
            'Al inicio o en tu primera vuelta a línea.', 'alta');
    }
    return off
      ? make('Línea / pull', 'lane-dire-off', 'wisdom-dire',
          'Ver la rotación enemiga y el pull rival protege a tu offlaner en los primeros minutos.',
          'Al inicio o en tu primera vuelta a línea.', 'alta')
      : make('Línea / pull', 'lane-dire-safe', 'lotus-dire',
          'Ver la rotación enemiga protege a tu carry en los primeros minutos.',
          'Al inicio o en tu primera vuelta a línea.', 'alta');
  }

  // Sin objetivo inminente: defensa de jungla / farm de tu lado.
  return radiant
    ? make('Defensa de jungla / farm', role === 'pos1' ? 'ancient-radiant' : 'jungle-radiant', 'jungle-radiant-deep',
        'Sin objetivo inminente, la mejor visión protege el farm y avisa de smokes hacia tu jungla.',
        'Cuando vuelvas de base o rotes cerca; no dejes el stock lleno.', 'media')
    : make('Defensa de jungla / farm', role === 'pos1' ? 'ancient-dire' : 'jungle-dire', 'jungle-dire-deep',
        'Sin objetivo inminente, la mejor visión protege el farm y avisa de smokes hacia tu jungla.',
        'Cuando vuelvas de base o rotes cerca; no dejes el stock lleno.', 'media');
}
