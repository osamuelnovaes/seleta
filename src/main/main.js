// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Notification, powerSaveBlocker, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { createStore } = require('./store');
const { createGalleryServer } = require('./server');
const { createTunnel, download } = require('./tunnel');
const { checarAtualizacoes, compararVersoes } = require('./updates');

protocol.registerSchemesAsPrivileged([{ scheme: 'seleta', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

if (process.env.SELETA_USERDATA) app.setPath('userData', process.env.SELETA_USERDATA);
if (!app.requestSingleInstanceLock()) app.quit();

const ROOT = path.join(__dirname, '..');
let win = null;
let store;
let galleryServer;
let localPort;
let tunnel;
let blockerId = null;
const VERSAO = process.env.SELETA_FINGIR_VERSAO || app.getVersion();
let atualizacao = null; // último resultado da checagem
let baixando = null;
const avisosPrint = new Map();

function sistema() {
  return { platform: process.platform, arch: process.arch, rosetta: !!app.runningUnderARM64Translation };
}

async function checar() {
  try {
    atualizacao = { ...(await checarAtualizacoes({ atual: VERSAO, sistema: sistema() })), checadoEm: new Date().toISOString(), erro: null };
  } catch (e) {
    atualizacao = { ...(atualizacao || { atual: VERSAO, disponivel: false, versoes: [], pendentes: [] }), erro: 'Não foi possível procurar atualizações agora (sem internet?).' };
  }
  send('atualizacao:estado', atualizacao);
  avisarAtualizacaoNoSistema(atualizacao);
  return atualizacao;
}

// Aviso do sistema (central de notificações) uma vez por versão nova.
function avisarAtualizacaoNoSistema(a) {
  if (!a?.disponivel || !Notification.isSupported()) return;
  const cfg = store.getConfig();
  // Só depois que o fotógrafo ativou os avisos (senão o aviso se perde antes da permissão).
  if (!cfg.avisosAtivados || cfg.ultimaVersaoNotificada === a.ultima) return;
  const primeira = a.pendentes?.[0]?.novidades?.[0];
  const n = new Notification({
    title: `Nova versão do Seleta: ${a.ultima}`,
    body: primeira ? `${primeira.slice(0, 120)}${primeira.length > 120 ? '…' : ''} Clique para ver tudo e atualizar.` : 'Clique para ver o que mudou e atualizar.',
  });
  n.on('click', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
    send('abrir:atualizacoes');
  });
  n.show();
  store.setConfig({ ultimaVersaoNotificada: a.ultima });
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function linkUrl(g) {
  return g?.link?.ativo && tunnel.url ? `${tunnel.url}/g/${g.id}#${g.link.chave}` : null;
}

function summary(g) {
  const sel = store.getSelection(g.id);
  return {
    ...g,
    linkUrl: linkUrl(g),
    selecao: sel,
    eventos: store.getEventos(g.id),
    selecaoNova: !!sel && (!g.selecaoVistaEm || g.selecaoVistaEm < sel.enviadoEm),
  };
}

function anyActive() {
  return store.listGalleries().some((g) => g.link?.ativo);
}

function updatePowerBlocker() {
  const active = !!tunnel.url;
  if (active && blockerId === null) blockerId = powerSaveBlocker.start('prevent-app-suspension');
  if (!active && blockerId !== null) {
    powerSaveBlocker.stop(blockerId);
    blockerId = null;
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'Seleta',
    backgroundColor: '#f6f4f0',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(ROOT, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (!tunnel.url || app.isQuitting) return;
    const r = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Fechar e desligar links', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      message: 'Há links de galeria ligados.',
      detail: 'Se você fechar o Seleta, seus clientes não vão conseguir abrir as galerias até você criar os links de novo.',
    });
    if (r === 1) e.preventDefault();
  });
}

function registerIpc() {
  const h = (name, fn) => ipcMain.handle(name, (_e, ...args) => fn(...args));

  h('config:get', () => store.getConfig());
  h('config:set', (patch) => store.setConfig(patch || {}));
  h('config:escolherLogo', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Logo', extensions: ['png', 'jpg', 'jpeg'] }] });
    if (r.canceled || !r.filePaths[0]) return store.getConfig();
    const file = r.filePaths[0];
    store.saveLogo(fs.readFileSync(file), path.extname(file).slice(1).toLowerCase());
    return store.getConfig();
  });
  h('config:removerLogo', () => store.setConfig({ logo: null }));
  h('config:logoDados', () => {
    const p = store.logoPath();
    if (!p || !fs.existsSync(p)) return null;
    const mime = p.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`;
  });

  h('galerias:listar', () => store.listGalleries().map(summary));
  h('galeria:obter', (id) => {
    const g = store.getGallery(id);
    return g ? summary(g) : null;
  });
  h('galeria:criar', (dados) => summary(store.createGallery(dados)));
  h('galeria:atualizar', (id, patch) => summary(store.updateGallery(id, patch)));
  h('galeria:excluir', async (id) => {
    const g = store.getGallery(id);
    if (!g) return false;
    const r = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['Excluir galeria', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      message: `Excluir a galeria "${g.titulo}"?`,
      detail: 'As prévias e a seleção do cliente serão apagadas deste computador. Suas fotos originais não são tocadas.',
    });
    if (r.response !== 0) return false;
    store.deleteGallery(id);
    if (!anyActive()) tunnel.stop();
    return true;
  });
  h('galeria:marcarVista', (id) => summary(store.updateGallery(id, { selecaoVistaEm: new Date().toISOString() })));

  h('fotos:escolher', async () => {
    const r = await dialog.showOpenDialog(win, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Fotos', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
    });
    return r.canceled ? [] : r.filePaths.map((p) => ({ caminho: p, nome: path.basename(p) }));
  });
  h('fotos:ler', (caminho) => {
    if (!/\.(jpe?g|png|webp)$/i.test(caminho)) throw new Error('Formato não suportado');
    return new Uint8Array(fs.readFileSync(caminho));
  });
  h('fotos:adicionar', (id, meta, previa, miniatura) => store.addPhoto(id, meta, previa, miniatura));
  h('fotos:remover', (id, fotoId) => summary(store.removePhoto(id, fotoId)));

  h('link:criar', async (id) => {
    const g = store.getGallery(id);
    if (!g) throw new Error('Galeria não encontrada');
    if (!g.fotos.length) throw new Error('Adicione fotos antes de criar o link.');
    await tunnel.start(localPort, { onProgress: (p) => send('tunel:baixando', p) });
    const ng = store.setLink(id, true);
    updatePowerBlocker();
    return summary(ng);
  });
  h('link:desligar', (id) => {
    const g = store.setLink(id, false);
    if (!anyActive()) tunnel.stop();
    updatePowerBlocker();
    return summary(g);
  });
  h('tunel:estado', () => ({ ativo: !!tunnel.url, url: tunnel.url }));

  h('selecao:exportar', async (id) => {
    const g = store.getGallery(id);
    const sel = store.getSelection(id);
    if (!g || !sel) throw new Error('Ainda não há seleção.');
    const r = await dialog.showOpenDialog(win, { title: 'Escolha a pasta para copiar as fotos selecionadas', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const destino = r.filePaths[0];
    let copiadas = 0;
    const faltando = [];
    for (const fotoId of sel.fotos) {
      const f = g.fotos.find((x) => x.id === fotoId);
      if (!f) continue;
      if (f.caminho && fs.existsSync(f.caminho)) {
        let alvo = path.join(destino, path.basename(f.caminho));
        if (fs.existsSync(alvo)) alvo = path.join(destino, `${f.n}-${path.basename(f.caminho)}`);
        fs.copyFileSync(f.caminho, alvo, fs.constants.COPYFILE_EXCL);
        copiadas++;
      } else faltando.push(f.nome);
    }
    shell.openPath(destino);
    return { copiadas, faltando, destino };
  });

  h('app:versao', async () => {
    const cfg = store.getConfig();
    const anterior = cfg.ultimaVersaoVista;
    // Instalação nova: não mostra "o que mudou". Atualização: mostra uma vez.
    if (!anterior) store.setConfig({ ultimaVersaoVista: VERSAO });
    const atualizado = !!anterior && compararVersoes(VERSAO, anterior) > 0;
    return { versao: VERSAO, atualizadoDe: atualizado ? anterior : null };
  });
  h('app:novidadesVistas', () => store.setConfig({ ultimaVersaoVista: VERSAO }) && true);
  h('atualizacoes:estado', () => atualizacao || checar());
  h('atualizacoes:checar', () => checar());
  h('atualizacoes:baixar', async () => {
    if (baixando) return baixando;
    const a = atualizacao?.disponivel ? atualizacao.arquivo : null;
    if (!a) throw new Error('Nenhuma atualização para baixar.');
    const destino = path.join(app.getPath('downloads'), a.nome);
    baixando = (async () => {
      const tmp = `${destino}.baixando`;
      await download(a.url, tmp, (p) => send('atualizacao:progresso', p));
      fs.renameSync(tmp, destino);
      const erro = await shell.openPath(destino);
      if (erro) throw new Error(erro);
      if (process.platform === 'win32') setTimeout(() => { app.isQuitting = true; app.quit(); }, 1500);
      return { caminho: destino, plataforma: process.platform };
    })().finally(() => {
      baixando = null;
    });
    return baixando;
  });
  h('avisos:ativar', () => {
    if (!Notification.isSupported()) return { suportado: false };
    new Notification({
      title: 'Avisos do Seleta ativados ✓',
      body: 'Você vai ser avisado quando sair uma versão nova e quando um cliente enviar a seleção.',
    }).show();
    store.setConfig({ avisosAtivados: true });
    // Se já existe versão nova esperando, avisa agora.
    setTimeout(() => avisarAtualizacaoNoSistema(atualizacao), 2500);
    return { suportado: true };
  });
  h('sistema:abrirAoLigar', (ativo) => {
    if (typeof ativo === 'boolean' && app.isPackaged) app.setLoginItemSettings({ openAtLogin: ativo });
    return { ativo: app.isPackaged ? app.getLoginItemSettings().openAtLogin : !!ativo, disponivel: app.isPackaged };
  });
  h('boasVindas:concluir', () => store.setConfig({ boasVindasVistas: true }) && true);
  h('app:sair', () => {
    app.isQuitting = true;
    app.quit();
  });

  h('abrirExterno', (url) => {
    if (/^https:\/\//.test(String(url))) shell.openExternal(url);
  });
}

if (process.platform === 'win32') app.setAppUserModelId('io.github.osamuelnovaes.seleta');

app.whenReady().then(async () => {
  store = createStore(path.join(app.getPath('userData'), 'dados'));
  // O túnel não sobrevive ao fechamento do app: começa sempre com os links desligados.
  for (const g of store.listGalleries()) if (g.link?.ativo) store.setLink(g.id, false);

  // Registro do túnel (ajuda a descobrir por que um link não abriu).
  const tunelLog = path.join(app.getPath('userData'), 'tunel.log');
  try { fs.writeFileSync(tunelLog, ''); } catch {}
  const logTunel = (t) => { try { fs.appendFileSync(tunelLog, t.endsWith('\n') ? t : `${t}\n`); } catch {} };
  tunnel = createTunnel({ binDir: path.join(app.getPath('userData'), 'bin'), onLog: logTunel });
  tunnel.onChange((estado) => {
    if (!estado.ativo) for (const g of store.listGalleries()) if (g.link?.ativo) store.setLink(g.id, false);
    updatePowerBlocker();
    send('tunel:mudou', estado);
  });

  galleryServer = createGalleryServer({
    store,
    onEvento: (g, ev) => {
      send('galeria:evento', { id: g.id });
      // Aviso ao fotógrafo (no máximo 1 por galeria a cada 30 s, para não virar spam).
      const agora = Date.now();
      if (Notification.isSupported() && agora - (avisosPrint.get(g.id) || 0) > 30_000) {
        avisosPrint.set(g.id, agora);
        const n = new Notification({
          title: `🚫 Tentativa de print bloqueada: ${g.titulo}`,
          body: `${g.cliente || 'O cliente'} tentou tirar print da galeria. As fotos foram escondidas na hora. Total de tentativas: ${ev.prints}.`,
        });
        n.on('click', () => {
          win?.show();
          send('abrir:galeria', { id: g.id });
        });
        n.show();
      }
    },
    clientDir: path.join(ROOT, 'client'),
    onSelection: (g, sel) => {
      send('selecao:nova', { id: g.id });
      if (Notification.isSupported()) {
        const n = new Notification({ title: `Nova seleção: ${g.titulo}`, body: `${sel.nome} escolheu ${sel.fotos.length} foto(s).` });
        n.on('click', () => {
          win?.show();
          send('abrir:galeria', { id: g.id });
        });
        n.show();
      }
    },
  });
  localPort = await galleryServer.listen(Number(process.env.SELETA_PORT) || 0);

  protocol.handle('seleta', (req) => {
    const u = new URL(req.url);
    const [, galeria, foto] = u.pathname.split('/');
    const file = u.host === 'miniatura' && store.photoFile(galeria, foto, 'miniaturas');
    if (!file) return new Response('não encontrado', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
    );
  } else Menu.setApplicationMenu(null);

  registerIpc();
  createWindow();
  setTimeout(checar, 4000);
  setInterval(checar, 6 * 60 * 60 * 1000);
});

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on('before-quit', () => {
  app.isQuitting = true;
  tunnel?.stop();
});
app.on('window-all-closed', () => {
  tunnel?.stop();
  app.quit();
});
