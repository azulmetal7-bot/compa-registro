// registry.mjs — notario de Compa Brújula: registra, resuelve y verifica señales.
// Solo se agrega, nunca se edita. Uso: node registry.mjs log | resolve | stats | verify [--alerta] | anchor-notes
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENG_SRC = fs.readFileSync(path.join(HERE, 'engine.js'), 'utf8');
const E = createRequire(import.meta.url)('./engine.js')();
const ST = JSON.parse(fs.readFileSync(path.join(HERE, 'strategy.json'), 'utf8'));
const DIR = process.env.REGISTRY_DIR || path.join(HERE, 'registry');
const STEP = { '4h': 144e5, '1d': 864e5, '1w': 6048e5 };
const GEN = '0'.repeat(64), SIG = 'signals.ndjson', OUT = 'outcomes.ndjson';
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const ENG_H = sha(ENG_SRC).slice(0, 12);
const r8 = x => +Number(x).toPrecision(8), r4 = x => Math.round(x * 1e4) / 1e4;
const file = n => path.join(DIR, n);

export const readRows = n =>
  fs.existsSync(file(n)) ? fs.readFileSync(file(n), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

// Cada fila lleva el hash de la anterior (p) y el suyo (h = sha256 de la fila sin h).
function append(n, bodies) {
  if (!bodies.length) return 0;
  const cur = readRows(n);
  let p = cur.length ? cur[cur.length - 1].h : GEN;
  const out = [];
  for (const b of bodies) { const o = { ...b, p }; o.h = sha(JSON.stringify(o)); out.push(JSON.stringify(o)); p = o.h; }
  fs.mkdirSync(DIR, { recursive: true });
  fs.appendFileSync(file(n), out.join('\n') + '\n');
  return out.length;
}

// Velas CERRADAS (por hora de cierre de la bolsa), hasta `pages` páginas de 1000.
export async function klines(sym, tf, now, fx = fetch, pages = ST.pages) {
  for (const host of ST.hosts) {
    let all = [], end = '';
    for (let pg = 0; pg < pages; pg++) {
      let r = null;
      try {
        const res = await fx(`${host}/api/v3/klines?symbol=${sym}USDT&interval=${tf}&limit=1000${end}`, { signal: AbortSignal.timeout(15000) });
        r = res.ok ? await res.json() : null;
      } catch { r = null; }
      if (!Array.isArray(r) || !r.length) { if (!pg) all = null; break; }
      all = r.concat(all);
      if (r.length < 1000) break;
      end = '&endTime=' + (r[0][0] - 1);
    }
    if (all && all.length > 100)
      return { host: new URL(host).host, c: all.filter(x => x[6] < now).map(x => [x[0], +x[1], +x[2], +x[3], +x[4], +x[5]]) };
  }
  return null;
}

// Misma regla que el backtest: una entrada por vez; la siguiente, tras hz+1 velas. Las tardías no cuentan.
export function openTrades(sg) {
  const by = {}, out = [];
  for (const r of sg) (by[r.s + '|' + r.f] ||= []).push(r);
  for (const k in by) {
    let free = -Infinity;
    for (const r of by[k].sort((a, b) => a.t - b.t))
      if (!r.late && r.sig && r.t >= free) { out.push(r); free = r.t + (r.hz + 1) * STEP[r.f]; }
  }
  return out;
}

// Una fila por vela cerrada, par y marco (incluso sin señal). Repone las velas que falten.
export async function logStep({ now = Date.now(), fx = fetch } = {}) {
  const last = {};
  for (const r of readRows(SIG)) { const k = r.s + '|' + r.f; last[k] = Math.max(last[k] ?? 0, r.t); }
  const bodies = [];
  for (const tf of ST.tfs) for (const sym of ST.pairs) {
    const key = sym + '|' + tf, lt = last[key], step = STEP[tf];
    if (lt != null && now < lt + 2 * step) continue; // todavía no cierra una vela nueva
    const k = await klines(sym, tf, now, fx);
    if (!k) { console.log('::warning::sin datos para ' + key); continue; }
    const c = k.c, from = lt == null ? c.length - 1 : c.findIndex(x => x[0] > lt);
    if (from < 0) continue;
    for (let i = Math.max(from, c.length - ST.maxCatchup); i < c.length; i++) {
      const w = c.slice(0, i + 1), s = E.state(w, 0, ST.params); // solo velas hasta i: nada del futuro
      if (!s) continue;
      bodies.push({
        v: 1, s: sym, f: tf, t: c[i][0], px: c[i][4], sig: s.sig, tr: s.tr, cf: s.conf,
        er: r8(s.er), a: r8(s.a), vr: r8(s.vr), inv: s.inv == null ? null : r8(s.inv), rg: s.regime,
        k: ST.params.k, hz: ST.hz[tf], sv: ST.version, eng: ENG_H,
        n: w.length, t0: w[0][0], dh: sha(JSON.stringify(w)), src: k.host,
        lat: now, late: now - (c[i][0] + step - 1) > ST.lateMin[tf] * 6e4,
      });
    }
  }
  return append(SIG, bodies);
}

// Resultado de cada entrada: +k ATR antes que -k ATR en hz velas (empate en la misma vela = pérdida).
export async function resolveStep({ now = Date.now(), fx = fetch } = {}) {
  const done = new Set(readRows(OUT).map(o => `${o.s}|${o.f}|${o.t}`)), cache = {}, bodies = [];
  for (const x of openTrades(readRows(SIG))) {
    if (done.has(`${x.s}|${x.f}|${x.t}`) || now < x.t + 2 * STEP[x.f]) continue;
    const key = x.s + '|' + x.f;
    if (!(key in cache)) cache[key] = await klines(x.s, x.f, now, fx, 1);
    const k = cache[key];
    if (!k) continue;
    const i = k.c.findIndex(q => q[0] === x.t);
    if (i < 0) continue;
    const r = E.resolve(k.c, i, x.sig, x.a, x.hz, x.k);
    if (r == null) continue;
    bodies.push({ v: 1, s: x.s, f: x.f, t: x.t, d: x.sig, e: x.px, a: x.a, k: x.k, hz: x.hz, r, sv: x.sv, eng: x.eng, sh: x.h, rt: now });
  }
  return append(OUT, bodies);
}

const wil = (w, n) => {
  if (!n) return { n: 0, w: 0, p: 0, lo: 0, hi: 0, R: 0, Rlo: 0, Rhi: 0 };
  const p = w / n, z = 1.96, d = 1 + z * z / n, ce = p + z * z / (2 * n), ad = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  const lo = (ce - ad) / d, hi = (ce + ad) / d, R = x => r4(2 * x - 1 - ST.cost);
  return { n, w, p: r4(p), lo: r4(lo), hi: r4(hi), R: R(p), Rlo: R(lo), Rhi: R(hi) };
};
const grp = (rs, f) => {
  const o = {};
  for (const r of rs) (o[f(r)] ||= []).push(r);
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, wil(v.filter(x => x.r === 1).length, v.length)]));
};

// stats.json se deriva de los dos archivos: mismos datos, mismo resultado (no cambia sin filas nuevas).
export function statsStep() {
  const sg = readRows(SIG), oc = readRows(OUT);
  const out = {
    sv: ST.version, eng: ENG_H, desde: sg.length ? sg[0].t : null,
    filas: { signals: sg.length, outcomes: oc.length }, tardias: sg.filter(r => r.late).length,
    head: { signals: sg.length ? sg[sg.length - 1].h : GEN, outcomes: oc.length ? oc[oc.length - 1].h : GEN },
    global: wil(oc.filter(x => x.r === 1).length, oc.length),
    porPar: grp(oc, r => r.s + '|' + r.f), porVersion: grp(oc, r => r.sv + '/' + r.eng),
  };
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file('stats.json'), JSON.stringify(out, null, 1) + '\n');
  return out;
}

// Recalcula las dos cadenas; avisa de huecos y de pares/marcos atrasados (más de 4 velas sin registro).
export function verify() {
  const errores = [], huecos = [], rezagados = [];
  for (const n of [SIG, OUT]) {
    if (!fs.existsSync(file(n))) continue;
    let p = GEN, i = 0;
    for (const ln of fs.readFileSync(file(n), 'utf8').split('\n').filter(Boolean)) {
      i++;
      let o;
      try { o = JSON.parse(ln); } catch { errores.push(`${n} #${i}: JSON inválido`); break; }
      const { h, ...rest } = o;
      if (o.p !== p) { errores.push(`${n} #${i}: enlace roto`); break; }
      if (sha(JSON.stringify(rest)) !== h) { errores.push(`${n} #${i}: el hash no coincide`); break; }
      p = h;
    }
  }
  if (!errores.length) {
    const last = {};
    for (const r of readRows(SIG)) {
      const k = r.s + '|' + r.f;
      if (last[k] != null && r.t - last[k] !== STEP[r.f]) huecos.push(`${k}: ${new Date(last[k]).toISOString()} → ${new Date(r.t).toISOString()}`);
      last[k] = r.t;
    }
    for (const [k, t] of Object.entries(last)) if (Date.now() - t > 4 * STEP[k.split('|')[1]]) rezagados.push(k);
    if (!Object.keys(last).length) rezagados.push('sin filas');
  }
  return { ok: !errores.length, errores, huecos, rezagados };
}

function anchorNotes() {
  const s = statsStep();
  return [
    `# Ancla ${new Date().toISOString().slice(0, 10)}`, '',
    `- Estrategia ${s.sv} · motor ${s.eng}`,
    `- Señales: ${s.filas.signals} (tardías: ${s.tardias}) · resultados: ${s.filas.outcomes}`,
    `- Cabeza de señales: \`${s.head.signals}\``,
    `- Cabeza de resultados: \`${s.head.outcomes}\``, '',
    'Verificar: baja los archivos de esta release y corre `node registry.mjs verify`; con la CLI de GitHub, `gh release verify <tag>`.',
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  if (cmd === 'log') console.log('señales nuevas:', await logStep());
  else if (cmd === 'resolve') console.log('resultados nuevos:', await resolveStep());
  else if (cmd === 'stats') { statsStep(); console.log('stats listo'); }
  else if (cmd === 'verify') {
    const r = verify();
    console.log(JSON.stringify(r, null, 1));
    if (!r.ok || (process.argv.includes('--alerta') && r.rezagados.length)) process.exit(1);
  } else if (cmd === 'anchor-notes') console.log(anchorNotes());
  else { console.error('uso: node registry.mjs log | resolve | stats | verify [--alerta] | anchor-notes'); process.exit(2); }
}
