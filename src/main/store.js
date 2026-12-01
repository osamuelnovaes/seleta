// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
// Armazenamento local do fotógrafo: tudo fica numa pasta do computador dele.
// Estrutura:
//   <base>/config.json                         configurações (estúdio, marca d'água)
//   <base>/galerias/<id>/galeria.json           dados da galeria
//   <base>/galerias/<id>/previas/<foto>.jpg     prévia embaralhada (é o que o cliente baixa)
//   <base>/galerias/<id>/miniaturas/<foto>.jpg  miniatura normal (só para o app do fotógrafo)
//   <base>/galerias/<id>/selecao.json           última seleção enviada pelo cliente
// Os ORIGINAIS nunca são copiados para cá: guardamos só o caminho deles.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ID_RE = /^[A-Za-z0-9]{10,40}$/;

function randomId(len = 12) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += abc[bytes[i] % abc.length];
  return out;
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

const DEFAULT_CONFIG = {
  estudio: '',
  whatsapp: '',
  marcaTexto: '',
  marcaOpacidade: 0.35,
  logo: null, // nome do arquivo do logo dentro de <base>
  tamanhoPrevia: 1280,
  ultimaVersaoVista: null,
  boasVindasVistas: false,
  avisosAtivados: false,
  ultimaVersaoNotificada: null,
};

function createStore(baseDir) {
  const galeriasDir = path.join(baseDir, 'galerias');
  fs.mkdirSync(galeriasDir, { recursive: true });

  const gDir = (id) => {
    if (!ID_RE.test(id)) throw new Error('id inválido');
    return path.join(galeriasDir, id);
  };
  const gFile = (id) => path.join(gDir(id), 'galeria.json');

  function getConfig() {
    return { ...DEFAULT_CONFIG, ...readJson(path.join(baseDir, 'config.json'), {}) };
  }

  function setConfig(patch) {
    const allowed = Object.keys(DEFAULT_CONFIG);
    const next = getConfig();
    for (const k of allowed) if (k in patch) next[k] = patch[k];
    next.marcaOpacidade = Math.min(0.9, Math.max(0.1, Number(next.marcaOpacidade) || 0.35));
    next.tamanhoPrevia = [1000, 1280, 1600].includes(Number(next.tamanhoPrevia)) ? Number(next.tamanhoPrevia) : 1280;
    next.whatsapp = String(next.whatsapp || '').replace(/\D/g, '').slice(0, 15);
    writeJsonAtomic(path.join(baseDir, 'config.json'), next);
    return next;
  }

  function saveLogo(bytes, ext) {
    const e = ext === 'png' ? 'png' : ext === 'jpg' || ext === 'jpeg' ? 'jpg' : null;
    if (!e) throw new Error('logo deve ser PNG ou JPG');
    const name = `logo-${Date.now()}.${e}`;
    const old = getConfig().logo;
    fs.writeFileSync(path.join(baseDir, name), Buffer.from(bytes));
    setConfig({ logo: name });
    if (old) fs.rmSync(path.join(baseDir, path.basename(old)), { force: true });
    return name;
  }

  function logoPath() {
    const l = getConfig().logo;
    return l ? path.join(baseDir, path.basename(l)) : null;
  }

  function listGalleries() {
    const ids = fs.readdirSync(galeriasDir).filter((d) => ID_RE.test(d));
    return ids
      .map((id) => readJson(path.join(galeriasDir, id, 'galeria.json')))
      .filter(Boolean)
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  }

  function getGallery(id) {
    try {
      return readJson(gFile(id));
    } catch {
      return null;
    }
  }

  function saveGallery(g) {
    writeJsonAtomic(gFile(g.id), g);
    return g;
  }

  function cleanText(v, max) {
    return String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  }

  function normalizePreco(p = {}) {
    const incluidas = Math.max(0, Math.floor(Number(p.incluidas) || 0));
    const valorExtra = Math.max(0, Math.round((Number(p.valorExtra) || 0) * 100) / 100);
    return { incluidas, valorExtra };
  }

  function createGallery({ titulo, cliente, preco } = {}) {
    const g = {
      id: randomId(12),
      titulo: cleanText(titulo, 80) || 'Nova galeria',
      cliente: cleanText(cliente, 80),
      criadoEm: new Date().toISOString(),
      preco: normalizePreco(preco),
      fotos: [],
      link: { ativo: false, chave: null, ativadoEm: null },
      selecaoVistaEm: null,
      protecao: { segurarParaVer: true },
    };
    fs.mkdirSync(path.join(gDir(g.id), 'previas'), { recursive: true });
    fs.mkdirSync(path.join(gDir(g.id), 'miniaturas'), { recursive: true });
    return saveGallery(g);
  }

  function updateGallery(id, patch = {}) {
    const g = getGallery(id);
    if (!g) throw new Error('galeria não encontrada');
    if ('titulo' in patch) g.titulo = cleanText(patch.titulo, 80) || g.titulo;
    if ('cliente' in patch) g.cliente = cleanText(patch.cliente, 80);
    if ('preco' in patch) g.preco = normalizePreco(patch.preco);
    if ('selecaoVistaEm' in patch) g.selecaoVistaEm = patch.selecaoVistaEm;
    if (patch.protecao && typeof patch.protecao === 'object') g.protecao = { segurarParaVer: patch.protecao.segurarParaVer !== false };
    return saveGallery(g);
  }

  function addPhoto(id, { nome, caminho, largura, altura, blocos, perm }, previaBytes, miniaturaBytes) {
    const g = getGallery(id);
    if (!g) throw new Error('galeria não encontrada');
    const fotoId = randomId(16);
    fs.writeFileSync(path.join(gDir(id), 'previas', `${fotoId}.jpg`), Buffer.from(previaBytes));
    fs.writeFileSync(path.join(gDir(id), 'miniaturas', `${fotoId}.jpg`), Buffer.from(miniaturaBytes));
    const n = g.fotos.reduce((m, f) => Math.max(m, f.n), 0) + 1;
    g.fotos.push({
      id: fotoId,
      n,
      nome: cleanText(nome, 200),
      caminho: caminho ? String(caminho) : null,
      w: largura,
      h: altura,
      blocos,
      perm,
    });
    saveGallery(g);
    return g.fotos[g.fotos.length - 1];
  }

  function removePhoto(id, fotoId) {
    const g = getGallery(id);
    if (!g) throw new Error('galeria não encontrada');
    g.fotos = g.fotos.filter((f) => f.id !== fotoId);
    fs.rmSync(path.join(gDir(id), 'previas', `${path.basename(fotoId)}.jpg`), { force: true });
    fs.rmSync(path.join(gDir(id), 'miniaturas', `${path.basename(fotoId)}.jpg`), { force: true });
    return saveGallery(g);
  }

  function deleteGallery(id) {
    fs.rmSync(gDir(id), { recursive: true, force: true });
  }

  function photoFile(id, fotoId, tipo = 'previas') {
    const g = getGallery(id);
    if (!g || !g.fotos.some((f) => f.id === fotoId)) return null;
    const pasta = tipo === 'miniaturas' ? 'miniaturas' : 'previas';
    return path.join(gDir(id), pasta, `${fotoId}.jpg`);
  }

  function setLink(id, ativo) {
    const g = getGallery(id);
    if (!g) throw new Error('galeria não encontrada');
    // Cada vez que o link é criado, a chave é nova: links antigos param de funcionar.
    g.link = ativo
      ? { ativo: true, chave: crypto.randomBytes(18).toString('base64url'), ativadoEm: new Date().toISOString() }
      : { ativo: false, chave: null, ativadoEm: null };
    return saveGallery(g);
  }

  function getSelection(id) {
    try {
      return readJson(path.join(gDir(id), 'selecao.json'));
    } catch {
      return null;
    }
  }

  // Tentativas de print percebidas na galeria do cliente.
  function registrarEvento(id, tipo, quando = new Date().toISOString()) {
    const file = path.join(gDir(id), 'eventos.json');
    const ev = readJson(file, { prints: 0, ultimo: null });
    ev.prints = (ev.prints || 0) + 1;
    ev.ultimo = quando;
    ev.ultimoTipo = tipo;
    writeJsonAtomic(file, ev);
    return ev;
  }

  function getEventos(id) {
    try {
      return readJson(path.join(gDir(id), 'eventos.json'), { prints: 0, ultimo: null });
    } catch {
      return { prints: 0, ultimo: null };
    }
  }

  function saveSelection(id, sel) {
    writeJsonAtomic(path.join(gDir(id), 'selecao.json'), sel);
    return sel;
  }

  return {
    baseDir,
    getConfig,
    setConfig,
    saveLogo,
    logoPath,
    listGalleries,
    getGallery,
    createGallery,
    updateGallery,
    addPhoto,
    removePhoto,
    deleteGallery,
    photoFile,
    setLink,
    getSelection,
    saveSelection,
    registrarEvento,
    getEventos,
  };
}

module.exports = { createStore, randomId };
