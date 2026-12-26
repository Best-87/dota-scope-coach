#!/usr/bin/env node
// Receptor GSI local de desarrollo (Fase 0). Escucha SOLO en 127.0.0.1.
// Uso: GSI_TOKEN=tu-token node scripts/gsi-receiver.mjs [puerto]
import http from 'node:http';

const port = Number(process.argv[2] ?? 3001);
const expectedToken = process.env.GSI_TOKEN ?? 'TOKEN_DE_PRUEBA';

function summarize(p) {
  const items = Object.values(p.items ?? {}).map((i) => i?.name).filter((n) => n && n !== 'empty');
  return {
    clock: p.map?.clock_time ?? null,
    phase: p.map?.game_state ?? null,
    team: p.player?.team_name ?? null,
    gold: p.player?.gold ?? null,
    hero: p.hero?.name ?? null,
    level: p.hero?.level ?? null,
    hp: p.hero ? `${p.hero.health}/${p.hero.max_health}` : null,
    roshan: p.map?.roshan_state ?? null,
    items,
  };
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, service: 'dotascope-coach-gsi' }));
  }
  if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 1_000_000) req.destroy(); });
  req.on('end', () => {
    let payload;
    try { payload = JSON.parse(body); } catch { res.writeHead(400); return res.end('json invalido'); }
    if (payload?.auth?.token !== expectedToken) {
      console.log('[GSI] token rechazado');
      res.writeHead(401); return res.end('token invalido');
    }
    console.log('[GSI]', JSON.stringify(summarize(payload)));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
});

server.listen(port, '127.0.0.1', () =>
  console.log(`DotaScope Coach GSI escuchando en http://127.0.0.1:${port} (token por GSI_TOKEN)`));
