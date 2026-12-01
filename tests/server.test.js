const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../src/main/store');
const { createGalleryServer, createLimiter } = require('../src/main/server');
const { parseTunnelUrl, assetFor, esperarAlcance } = require('../src/main/tunnel');

const clientDir = path.join(__dirname, '..', 'src', 'client');

async function montar() {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'seleta-test-'));
  const store = createStore(dir);
  store.setConfig({ estudio: 'Studio Luz', whatsapp: '(11) 91234-5678' });
  const g = store.createGallery({ titulo: 'Ensaio', cliente: 'Ana', preco: { incluidas: 2, valorExtra: '25' } });
  const f1 = store.addPhoto(g.id, { nome: 'IMG_1.jpg', caminho: '/originais/IMG_1.jpg', largura: 128, altura: 64, blocos: { cols: 2, rows: 1, tamanho: 64 }, perm: [1, 0] }, Buffer.from('previa-1'), Buffer.from('mini-1'));
  const f2 = store.addPhoto(g.id, { nome: 'IMG_2.jpg', caminho: '/originais/IMG_2.jpg', largura: 64, altura: 64, blocos: { cols: 1, rows: 1, tamanho: 64 }, perm: [0] }, Buffer.from('previa-2'), Buffer.from('mini-2'));
  const selecoes = [];
  const srv = createGalleryServer({ store, clientDir, onSelection: (gal, sel) => selecoes.push(sel) });
  const port = await srv.listen(0);
  const base = `http://127.0.0.1:${port}`;
  return { dir, store, g, f1, f2, srv, base, selecoes };
}

test('link desligado: nada é servido, nem com a chave antiga', async () => {
  const t = await montar();
  try {
    let r = await fetch(`${t.base}/api/g/${t.g.id}`);
    assert.equal(r.status, 404);
    const chave = t.store.setLink(t.g.id, true).link.chave;
    r = await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': chave } });
    assert.equal(r.status, 200);
    t.store.setLink(t.g.id, false);
    r = await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': chave } });
    assert.equal(r.status, 404);
    // Religar gera chave nova: a antiga continua inválida.
    const nova = t.store.setLink(t.g.id, true).link.chave;
    assert.notEqual(nova, chave);
    r = await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': chave } });
    assert.equal(r.status, 404);
  } finally {
    await t.srv.close();
  }
});

test('galeria pública não expõe nomes nem caminhos dos originais', async () => {
  const t = await montar();
  try {
    const chave = t.store.setLink(t.g.id, true).link.chave;
    const r = await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': chave } });
    const texto = await r.text();
    assert.ok(!texto.includes('IMG_1'), 'nome do arquivo vazou');
    assert.ok(!texto.includes('/originais'), 'caminho vazou');
    const d = JSON.parse(texto);
    assert.equal(d.fotos.length, 2);
    assert.deepEqual(d.fotos[0].perm, [1, 0]);
    assert.equal(d.estudio.nome, 'Studio Luz');
    assert.equal(d.estudio.whatsapp, '11912345678');
    assert.equal(r.headers.get('cache-control'), 'no-store, max-age=0');
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.match(r.headers.get('x-robots-tag'), /noimageindex/);
  } finally {
    await t.srv.close();
  }
});

test('prévia exige a chave e sai como binário (não como imagem)', async () => {
  const t = await montar();
  try {
    const chave = t.store.setLink(t.g.id, true).link.chave;
    let r = await fetch(`${t.base}/api/g/${t.g.id}/f/${t.f1.id}`);
    assert.equal(r.status, 404);
    r = await fetch(`${t.base}/api/g/${t.g.id}/f/${t.f1.id}`, { headers: { 'x-chave': chave } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'application/octet-stream');
    assert.equal(await r.text(), 'previa-1');
    r = await fetch(`${t.base}/api/g/${t.g.id}/f/AAAAAAAAAAAAAAAA`, { headers: { 'x-chave': chave } });
    assert.equal(r.status, 404);
  } finally {
    await t.srv.close();
  }
});

test('seleção é validada, salva e avisa o app', async () => {
  const t = await montar();
  try {
    const chave = t.store.setLink(t.g.id, true).link.chave;
    const post = (body) => fetch(`${t.base}/api/g/${t.g.id}/selecao`, { method: 'POST', headers: { 'x-chave': chave, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let r = await post({ nome: '', fotos: [t.f1.id] });
    assert.equal(r.status, 400);
    r = await post({ nome: 'Ana', fotos: ['inexistente'] });
    assert.equal(r.status, 400);
    r = await post({ nome: 'Ana <b>', fotos: [t.f1.id, t.f1.id, 'x'], comentarios: { [t.f1.id]: 'tirar fundo', [t.f2.id]: 'não escolhida' }, observacao: 'obrigada' });
    assert.equal(r.status, 200);
    const sel = t.store.getSelection(t.g.id);
    assert.deepEqual(sel.fotos, [t.f1.id]);
    assert.deepEqual(sel.comentarios, { [t.f1.id]: 'tirar fundo' });
    assert.equal(sel.nome, 'Ana <b>');
    assert.equal(t.selecoes.length, 1);
    // A galeria devolve a seleção salva para o cliente continuar de onde parou.
    const d = await (await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': chave } })).json();
    assert.deepEqual(d.selecao.fotos, [t.f1.id]);
    // Sem chave não envia.
    r = await fetch(`${t.base}/api/g/${t.g.id}/selecao`, { method: 'POST', body: '{}' });
    assert.equal(r.status, 404);
  } finally {
    await t.srv.close();
  }
});

test('envio gigante é recusado', async () => {
  const t = await montar();
  try {
    const chave = t.store.setLink(t.g.id, true).link.chave;
    const r = await fetch(`${t.base}/api/g/${t.g.id}/selecao`, { method: 'POST', headers: { 'x-chave': chave }, body: 'x'.repeat(200 * 1024) });
    assert.equal(r.status, 413);
  } finally {
    await t.srv.close();
  }
});

test('só a página da galeria e seus arquivos são públicos', async () => {
  const t = await montar();
  try {
    assert.equal((await fetch(`${t.base}/g/${t.g.id}`)).status, 200);
    assert.equal((await fetch(`${t.base}/static/galeria.js`)).status, 200);
    for (const p of ['/', '/static/../main/store.js', '/galeria.html', `/api/g/${t.g.id}/../../config.json`, '/static/galeria.html']) {
      const r = await fetch(`${t.base}${p}`);
      assert.equal(r.status, 404, p);
    }
  } finally {
    await t.srv.close();
  }
});

test('tentativas erradas de chave são limitadas por IP', async () => {
  const t = await montar();
  try {
    t.store.setLink(t.g.id, true);
    const statuses = [];
    for (let i = 0; i < 18; i++) {
      const r = await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': `errada${i}`, 'cf-connecting-ip': '9.9.9.9' } });
      statuses.push(r.status);
    }
    assert.equal(statuses[0], 404);
    assert.equal(statuses.at(-1), 429);
  } finally {
    await t.srv.close();
  }
});

test('limitador libera de novo depois da janela', () => {
  let agora = 0;
  const lim = createLimiter({ max: 2, windowMs: 1000, now: () => agora });
  assert.equal(lim('a'), true);
  assert.equal(lim('a'), true);
  assert.equal(lim('a'), false);
  agora = 1500;
  assert.equal(lim('a'), true);
});

test('store não aceita ids com caminho e remove foto e galeria', async () => {
  const t = await montar();
  try {
    assert.throws(() => t.store.updateGallery('../../etc', {}));
    assert.equal(t.store.getGallery('../x'), null);
    t.store.removePhoto(t.g.id, t.f2.id);
    assert.equal(t.store.getGallery(t.g.id).fotos.length, 1);
    assert.equal(t.store.photoFile(t.g.id, t.f2.id), null);
    t.store.deleteGallery(t.g.id);
    assert.equal(t.store.getGallery(t.g.id), null);
  } finally {
    await t.srv.close();
  }
});

test('lê a URL do túnel no log do cloudflared', () => {
  const log = `2026-11-30T12:00:00Z INF |  https://ocean-lamp-river-test.trycloudflare.com                                   |`;
  assert.equal(parseTunnelUrl(log), 'https://ocean-lamp-river-test.trycloudflare.com');
  assert.equal(parseTunnelUrl('erro em https://api.trycloudflare.com/tunnel'), null);
  assert.equal(parseTunnelUrl('sem url'), null);
});

test('escolhe o binário certo para cada sistema', () => {
  assert.equal(assetFor('darwin', 'arm64').asset, 'cloudflared-darwin-arm64.tgz');
  assert.equal(assetFor('darwin', 'x64').asset, 'cloudflared-darwin-amd64.tgz');
  assert.equal(assetFor('win32', 'x64').asset, 'cloudflared-windows-amd64.exe');
  assert.equal(assetFor('win32', 'x64').bin, 'cloudflared.exe');
});

test('/saude responde para a verificação do túnel', async () => {
  const t = await montar();
  try {
    const r = await fetch(`${t.base}/saude`);
    assert.equal(r.status, 200);
    assert.equal(await r.text(), 'ok');
  } finally {
    await t.srv.close();
  }
});

test('só entrega o link depois que o DNS público e o túnel respondem', async () => {
  const chamadas = [];
  let n = 0;
  const ok = await esperarAlcance('https://abc-def.trycloudflare.com', {
    intervaloMs: 0,
    esperar: async () => {},
    resolver: async (host) => { chamadas.push(host); n++; return n < 3 ? null : '104.16.230.132'; },
    testar: async (_u, ip) => n >= 4 && ip === '104.16.230.132',
  });
  assert.equal(ok, true);
  assert.equal(n, 4);
  assert.equal(chamadas[0], 'abc-def.trycloudflare.com');
  const falhou = await esperarAlcance('https://x-y.trycloudflare.com', { tentativas: 3, esperar: async () => {}, resolver: async () => null, testar: async () => true });
  assert.equal(falhou, false);
});

test('tentativa de print é registrada e o app é avisado', async () => {
  const t = await montar();
  const avisos = [];
  const srv = createGalleryServer({ store: t.store, clientDir, onEvento: (g, ev) => avisos.push(ev.prints) });
  const port = await srv.listen(0);
  try {
    const chave = t.store.setLink(t.g.id, true).link.chave;
    const url = `http://127.0.0.1:${port}/api/g/${t.g.id}/evento`;
    assert.equal((await fetch(url, { method: 'POST', body: '{"tipo":"print"}' })).status, 404); // sem chave
    for (const tipo of ['print', 'gesto', 'qualquer']) {
      const r = await fetch(url, { method: 'POST', headers: { 'x-chave': chave }, body: JSON.stringify({ tipo }) });
      assert.equal(r.status, 200);
    }
    const ev = t.store.getEventos(t.g.id);
    assert.equal(ev.prints, 3);
    assert.equal(ev.ultimoTipo, 'print');
    assert.deepEqual(avisos, [1, 2, 3]);
  } finally {
    await srv.close();
    await t.srv.close();
  }
});

test('galeria informa o modo "segure para ver" (ligado por padrão)', async () => {
  const t = await montar();
  try {
    const chave = t.store.setLink(t.g.id, true).link.chave;
    let d = await (await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': chave } })).json();
    assert.equal(d.protecao.segurarParaVer, true);
    t.store.updateGallery(t.g.id, { protecao: { segurarParaVer: false } });
    d = await (await fetch(`${t.base}/api/g/${t.g.id}`, { headers: { 'x-chave': chave } })).json();
    assert.equal(d.protecao.segurarParaVer, false);
  } finally {
    await t.srv.close();
  }
});
