import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'));
process.env.REGISTRY_DIR = dir; // antes de importar: el registro de prueba va a una carpeta temporal
const R = await import('./registry.mjs');
const ST = JSON.parse(fs.readFileSync(new URL('./strategy.json', import.meta.url), 'utf8'));
const STEP = { '4h': 144e5, '1d': 864e5, '1w': 6048e5 }, H = 36e5, M = 6e4;
const BASE = Date.UTC(2024, 0, 1);

// Velas falsas y deterministas: cada vela depende solo de su índice, así el pasado nunca cambia.
function fake(sym, tf, upTo) {
  const st = STEP[tf], b = tf === '1w' ? Date.UTC(2020, 0, 6) : BASE, n = Math.floor((upTo - b) / st) + 1, out = [];
  let p = 100, s = [...sym].reduce((a, c) => a + c.charCodeAt(0), 7);
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0; const u = s / 4294967296;
    s = (s * 1664525 + 1013904223) >>> 0; const v = s / 4294967296;
    const o = p, c = o * (1 + (u - 0.5) * 0.04), t = b + i * st;
    p = c;
    out.push([t, String(o), String(Math.max(o, c) * (1 + v * 0.004)), String(Math.min(o, c) * (1 - v * 0.004)), String(c), String(1000 + v * 500), t + st - 1]);
  }
  return out;
}
const fx = now => async url => {
  const q = new URL(url).searchParams;
  let a = fake(q.get('symbol').replace('USDT', ''), q.get('interval'), now);
  if (q.get('endTime')) a = a.filter(x => x[0] <= +q.get('endTime'));
  return { ok: true, json: async () => a.slice(-1000) };
};

const T0 = Date.UTC(2025, 5, 10, 12, 7); // martes 12:07 UTC
const P = ST.pairs.length;

test('primera corrida: una fila por par y marco, cadena válida', async () => {
  assert.equal(await R.logStep({ now: T0, fx: fx(T0) }), P * ST.tfs.length);
  const v = R.verify();
  assert.ok(v.ok, JSON.stringify(v));
});

test('idempotente: repetir no agrega nada', async () => {
  assert.equal(await R.logStep({ now: T0 + 10 * M, fx: fx(T0 + 10 * M) }), 0);
});

test('repone velas perdidas y marca las tardías', async () => {
  const t = T0 + 12 * H + 7 * M; // 12 h después: 3 velas de 4h y 1 diaria por par
  const n = await R.logStep({ now: t, fx: fx(t) });
  assert.equal(n, P * 4);
  const nuevas = R.readRows('signals.ndjson').slice(-n);
  assert.equal(nuevas.filter(r => !r.late).length, P * 2); // solo la última de 4h y la diaria llegaron a tiempo
  assert.ok(R.verify().ok);
});

test('detecta manipulación', () => {
  const f = path.join(dir, 'signals.ndjson'), orig = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, orig.replace(/"px":[0-9.e+-]+/, '"px":1'));
  assert.equal(R.verify().ok, false);
  fs.writeFileSync(f, orig);
  assert.ok(R.verify().ok);
});

test('muchos cierres: resultados, estadísticas y cadena íntegra', async () => {
  let t = T0 + 12 * H + 7 * M;
  for (let i = 0; i < 150; i++) { t += 4 * H; await R.logStep({ now: t, fx: fx(t) }); }
  const n = await R.resolveStep({ now: t, fx: fx(t) });
  assert.ok(n > 0, 'debería haber resultados');
  assert.equal(await R.resolveStep({ now: t, fx: fx(t) }), 0); // idempotente
  const s = R.statsStep(), oc = R.readRows('outcomes.ndjson');
  assert.equal(s.global.n, oc.length);
  assert.ok(oc.every(o => o.r === 0 || o.r === 1));
  const v = R.verify();
  assert.ok(v.ok && v.huecos.length === 0, JSON.stringify(v));
});
