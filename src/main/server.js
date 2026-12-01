// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
// Servidor da galeria do cliente. Roda no computador do fotógrafo, só em 127.0.0.1;
// o túnel da Cloudflare é que leva o cliente até aqui.
// Ele só entrega PRÉVIAS (pequenas, com marca d'água e embaralhadas). Originais nunca.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, noimageindex',
  'Cache-Control': 'no-store, max-age=0',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

const STATIC = {
  '/static/galeria.js': ['galeria.js', 'text/javascript; charset=utf-8'],
  '/static/galeria.css': ['galeria.css', 'text/css; charset=utf-8'],
};

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb) && a.length === b.length;
}

// Limite simples por IP: segura robôs e tentativas de adivinhar a chave.
function createLimiter({ max, windowMs, now = () => Date.now() }) {
  const hits = new Map();
  return (key) => {
    const t = now();
    const h = hits.get(key);
    if (!h || t - h.start > windowMs) {
      hits.set(key, { start: t, count: 1 });
      if (hits.size > 5000) hits.clear();
      return true;
    }
    h.count++;
    return h.count <= max;
  };
}

function clientIp(req) {
  return String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '?');
}

function createGalleryServer({ store, clientDir, onSelection = () => {}, onEvento = () => {}, now = () => new Date() }) {
  const geral = createLimiter({ max: 600, windowMs: 60_000 });
  const falhas = createLimiter({ max: 15, windowMs: 10 * 60_000 });
  const envios = createLimiter({ max: 20, windowMs: 10 * 60_000 });
  const eventos = createLimiter({ max: 30, windowMs: 10 * 60_000 });

  function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
    const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, ...extra });
    res.end(payload);
  }

  const notFound = (res) => send(res, 404, { erro: 'Galeria indisponível.' });

  // Galeria liberada só se o link estiver ligado e a chave bater.
  function authorize(req, id) {
    const g = store.getGallery(id);
    const chave = req.headers['x-chave'];
    if (!g || !g.link?.ativo || !safeEqual(String(chave || ''), g.link.chave)) return null;
    return g;
  }

  function publicGallery(g) {
    const cfg = store.getConfig();
    const sel = store.getSelection(g.id);
    return {
      titulo: g.titulo,
      cliente: g.cliente,
      estudio: { nome: cfg.estudio, whatsapp: cfg.whatsapp },
      preco: g.preco,
      protecao: { segurarParaVer: g.protecao?.segurarParaVer !== false },
      fotos: g.fotos.map((f) => ({ id: f.id, n: f.n, w: f.w, h: f.h, blocos: f.blocos, perm: f.perm })),
      selecao: sel ? { nome: sel.nome, fotos: sel.fotos, comentarios: sel.comentarios, observacao: sel.observacao, enviadoEm: sel.enviadoEm } : null,
    };
  }

  async function readBody(req, limit) {
    if (Number(req.headers['content-length']) > limit) throw Object.assign(new Error('grande demais'), { status: 413 });
    const chunks = [];
    let size = 0;
    let excedeu = false;
    for await (const c of req) {
      size += c.length;
      if (size > limit) excedeu = true;
      else chunks.push(c);
    }
    if (excedeu) throw Object.assign(new Error('grande demais'), { status: 413 });
    return Buffer.concat(chunks).toString('utf8');
  }

  function validateSelection(g, raw) {
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return { erro: 'Dados inválidos.' };
    }
    const ids = new Set(g.fotos.map((f) => f.id));
    const nome = String(data?.nome ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80);
    if (!nome) return { erro: 'Informe seu nome.' };
    const fotos = Array.isArray(data.fotos) ? [...new Set(data.fotos.filter((x) => ids.has(x)))] : [];
    if (!fotos.length) return { erro: 'Escolha pelo menos uma foto.' };
    const comentarios = {};
    if (data.comentarios && typeof data.comentarios === 'object') {
      for (const [k, v] of Object.entries(data.comentarios)) {
        const t = String(v ?? '').trim().slice(0, 300);
        if (ids.has(k) && t && fotos.includes(k)) comentarios[k] = t;
      }
    }
    const observacao = String(data.observacao ?? '').trim().slice(0, 1000);
    return { selecao: { nome, fotos, comentarios, observacao, enviadoEm: now().toISOString() } };
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    const ip = clientIp(req);
    if (!geral(ip)) return send(res, 429, { erro: 'Muitas requisições. Aguarde um minuto.' });

    if (req.method === 'GET' && p === '/saude') return send(res, 200, 'ok', 'text/plain; charset=utf-8');
    if (req.method === 'GET' && (p === '/' || p === '/favicon.ico')) return send(res, 404, 'Não encontrado', 'text/plain; charset=utf-8');

    if (req.method === 'GET' && /^\/g\/[A-Za-z0-9]{10,40}$/.test(p)) {
      return send(res, 200, fs.readFileSync(path.join(clientDir, 'galeria.html')), 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && STATIC[p]) {
      const [file, type] = STATIC[p];
      return send(res, 200, fs.readFileSync(path.join(clientDir, file)), type);
    }

    const m = p.match(/^\/api\/g\/([A-Za-z0-9]{10,40})(?:\/(f)\/([A-Za-z0-9]{10,40})|\/(selecao)|\/(evento))?$/);
    if (!m) return send(res, 404, 'Não encontrado', 'text/plain; charset=utf-8');
    const [, id, isFoto, fotoId, isSelecao, isEvento] = m;

    const g = authorize(req, id);
    if (!g) {
      if (!falhas(ip)) return send(res, 429, { erro: 'Muitas tentativas. Aguarde alguns minutos.' });
      return notFound(res);
    }

    if (!isFoto && !isSelecao && !isEvento && req.method === 'GET') return send(res, 200, publicGallery(g));

    if (isEvento && req.method === 'POST') {
      if (!eventos(ip)) return send(res, 429, { erro: 'Muitos eventos.' });
      let tipo = 'print';
      try {
        const d = JSON.parse(await readBody(req, 1024));
        if (['print', 'gesto'].includes(d?.tipo)) tipo = d.tipo;
      } catch {}
      const ev = store.registrarEvento(id, tipo, now().toISOString());
      try {
        onEvento(g, ev);
      } catch {}
      return send(res, 200, { ok: true });
    }

    if (isFoto && req.method === 'GET') {
      const file = store.photoFile(id, fotoId, 'previas');
      if (!file || !fs.existsSync(file)) return notFound(res);
      // Tipo genérico de propósito: o arquivo está embaralhado e não deve abrir como imagem.
      return send(res, 200, fs.readFileSync(file), 'application/octet-stream', { 'Content-Disposition': 'inline' });
    }

    if (isSelecao && req.method === 'POST') {
      if (!envios(ip)) return send(res, 429, { erro: 'Muitos envios. Aguarde alguns minutos.' });
      let raw;
      try {
        raw = await readBody(req, 64 * 1024);
      } catch (e) {
        return send(res, e.status || 400, { erro: 'Envio muito grande.' }, undefined, { Connection: 'close' });
      }
      const { erro, selecao } = validateSelection(g, raw);
      if (erro) return send(res, 400, { erro });
      store.saveSelection(id, selecao);
      try {
        onSelection(g, selecao);
      } catch {}
      return send(res, 200, { ok: true, enviadoEm: selecao.enviadoEm });
    }

    return send(res, 405, { erro: 'Método não permitido.' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, { erro: 'Erro interno.' });
      else res.end();
    });
  });

  return {
    server,
    listen(port = 0) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => resolve(server.address().port));
      });
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

module.exports = { createGalleryServer, createLimiter, safeEqual };
