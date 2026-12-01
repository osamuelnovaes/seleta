// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
// Teste de ponta a ponta: abre o app real, configura, cria galeria, adiciona fotos,
// cria o link com túnel de verdade e espera a seleção chegar pelo link.
// Uso: node tests/e2e.mjs <pasta-com-fotos> <pasta-saida>
// Variáveis opcionais:
//   SELETA_EXE=<caminho>     testa o app instalado (ex.: ...\Seleta.exe) em vez de `electron .`
//   SELETA_CLIENTE_AUTO=1    um navegador de celular faz o papel do cliente (sem isso, espera alguém)
//   Se a pasta de fotos não tiver .jpg, o teste gera fotos de exemplo nela.
import { _electron as electron, chromium, devices } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Caminhos absolutos: o Electron recusa caminho relativo em app.setPath (SELETA_USERDATA).
const [fotosDir, saida] = process.argv.slice(2).map((p) => path.resolve(p));
const AUTO = process.env.SELETA_CLIENTE_AUTO === '1';
const EXE = process.env.SELETA_EXE;
fs.mkdirSync(saida, { recursive: true });
fs.mkdirSync(fotosDir, { recursive: true });
const userData = path.join(saida, 'userdata');
const exportDir = path.join(saida, 'exportadas');
fs.mkdirSync(exportDir, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const falhar = (msg) => {
  throw new Error(msg);
};

async function gerarFotos(n = 6) {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (let i = 1; i <= n; i++) {
    const dataUrl = await p.evaluate((i) => {
      const c = document.createElement('canvas');
      c.width = i % 3 === 0 ? 2000 : 3000;
      c.height = i % 3 === 0 ? 3000 : 2000;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, c.width, c.height);
      g.addColorStop(0, `hsl(${i * 50}, 70%, 55%)`);
      g.addColorStop(1, `hsl(${i * 50 + 120}, 70%, 35%)`);
      x.fillStyle = g;
      x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#fff';
      x.font = 'bold 400px sans-serif';
      x.fillText(`FOTO ${i}`, 200, c.height / 2);
      return c.toDataURL('image/jpeg', 0.85);
    }, i);
    fs.writeFileSync(path.join(fotosDir, `IMG_${i}.jpg`), Buffer.from(dataUrl.split(',')[1], 'base64'));
  }
  await b.close();
}

let fotos = fs.readdirSync(fotosDir).filter((f) => f.endsWith('.jpg'));
if (!fotos.length) {
  await gerarFotos();
  fotos = fs.readdirSync(fotosDir).filter((f) => f.endsWith('.jpg'));
}
fotos = fotos.map((f) => path.join(fotosDir, f));
log('fotos:', fotos.length, EXE ? `app instalado: ${EXE}` : 'app de desenvolvimento');

const app = await electron.launch({
  ...(EXE ? { executablePath: EXE, args: [] } : { args: ['.'] }),
  env: { ...process.env, SELETA_USERDATA: userData },
  timeout: 120000,
});
await app.evaluate(({ dialog }, { fotos, exportDir }) => {
  dialog.showOpenDialog = async (_w, opts) => {
    const o = opts || _w;
    if (o.properties.includes('openDirectory')) return { canceled: false, filePaths: [exportDir] };
    return { canceled: false, filePaths: fotos };
  };
}, { fotos, exportDir });
const win = await app.firstWindow();
win.on('console', (m) => log('console:', m.text()));
win.on('pageerror', (e) => log('pageerror:', e.message));
// Registra no log os avisos (toasts) que o app mostra, ex.: erro ao criar link.
const registrarAvisos = () =>
  win.evaluate(() => {
    const a = document.querySelector('#aviso');
    if (!a || a.__obs) return;
    a.__obs = new MutationObserver(() => { if (!a.hidden) console.log('[aviso do app] ' + a.textContent); });
    a.__obs.observe(a, { attributes: true, childList: true, characterData: true, subtree: true });
  }).catch(() => {});
await win.setViewportSize?.({ width: 1280, height: 840 });
await win.waitForLoadState('domcontentloaded');
await win.waitForTimeout(1500);
await registrarAvisos();
const pular = win.locator('text=Agora não');
if (await pular.isVisible().catch(() => false)) await pular.click();

// Configurações
await win.click('#btn-config');
await win.fill('input[placeholder="Studio Luz"]', 'Studio Teste');
await win.fill('input[placeholder="11 91234-5678"]', '11 91234-5678');
await win.locator('input[placeholder="11 91234-5678"]').press('Tab');
await win.waitForTimeout(600);
await win.screenshot({ path: path.join(saida, '1-config.png') });

// Nova galeria
await win.click('#btn-nova');
await win.fill('input[name=titulo]', 'Ensaio Família Souza');
await win.fill('input[name=cliente]', 'Ana Souza');
await win.fill('input[name=incluidas]', '3');
await win.fill('input[name=valorExtra]', '25');
await win.click('button[type=submit]');
await win.waitForSelector('text=Arraste as fotos aqui');
await win.click('text=Escolher fotos…');
await win.waitForFunction((n) => document.querySelectorAll('.grade-fotos .foto').length === n, fotos.length, { timeout: 120000 });
log('fotos processadas:', fotos.length);
await win.screenshot({ path: path.join(saida, '2-galeria.png') });

// Criar link (túnel real)
await win.click('text=Criar link');
try {
  await win.waitForSelector('.url input', { timeout: 180000 });
} catch (e) {
  await win.screenshot({ path: path.join(saida, '3-link-falhou.png') }).catch(() => {});
  log('tela quando o link falhou:', (await win.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ').slice(0, 600));
  try {
    const tl = fs.readFileSync(path.join(userData, 'tunel.log'), 'utf8').split('\n').filter((l) => l.trim() && !/Thank you for trying/.test(l));
    log('registro do túnel:\n' + tl.slice(-60).join('\n'));
  } catch (e2) {
    log('sem registro do túnel:', e2.message);
  }
  throw e;
}
const url = await win.inputValue('.url input');
log('LINK:', url);
fs.writeFileSync(path.join(saida, 'link.txt'), url);
await win.screenshot({ path: path.join(saida, '3-link.png') });

// Cliente no celular
const ESCOLHER = Math.min(4, fotos.length);
if (AUTO) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log('cliente pageerror:', e.message));
  let ok = false;
  for (let t = 1; t <= 5 && !ok; t++) {
    try {
      await p.goto(url, { waitUntil: 'load', timeout: 60000 });
      await p.waitForSelector('.bloco.pronta', { timeout: 60000 });
      ok = true;
    } catch (e) {
      log(`cliente: tentativa ${t} falhou (${e.message.split('\n')[0]})`);
      await p.waitForTimeout(5000);
    }
  }
  if (!ok) falhar('O cliente não conseguiu abrir a galeria pelo link.');
  await p.waitForFunction((n) => document.querySelectorAll('.bloco.pronta').length === n, fotos.length, { timeout: 60000 });
  // Aviso "Galeria protegida" aparece na primeira visita.
  const entendi = p.locator('#aviso-protecao-ok');
  if (await entendi.isVisible().catch(() => false)) await entendi.click();
  await p.screenshot({ path: path.join(saida, 'cliente-1-galeria.png') });
  const coracoes = p.locator('.bloco .coracao');
  for (let i = 0; i < ESCOLHER; i++) await coracoes.nth(i).click();
  await p.click('#btn-revisar');
  await p.fill('#nome', 'Ana Souza');
  await p.fill('#observacao', 'Teste automático do instalador.');
  await p.click('#btn-enviar');
  await p.waitForSelector('#enviado:not([hidden])', { timeout: 60000 });
  await p.screenshot({ path: path.join(saida, 'cliente-2-enviado.png') });
  log('cliente enviou', ESCOLHER, 'fotos');
  await b.close();
}

// Espera a seleção chegar
log('aguardando seleção…');
await win.waitForSelector('.lista-sel li', { timeout: AUTO ? 120000 : 15 * 60 * 1000 });
await win.waitForTimeout(800);
const recebidas = await win.locator('.lista-sel li').count();
log('seleção chegou:', recebidas, 'fotos');
await win.screenshot({ path: path.join(saida, '4-selecao.png') });

await win.click('text=Copiar originais para uma pasta…');
for (let i = 0; i < 30 && fs.readdirSync(exportDir).length < recebidas; i++) await win.waitForTimeout(500);
const exportadas = fs.readdirSync(exportDir);
log('exportadas:', exportadas.join(', '));

// Desligar
await win.click('text=Desligar link');
await win.waitForSelector('text=Criar link');
await win.screenshot({ path: path.join(saida, '5-desligado.png') });
await app.close();

if (AUTO) {
  if (recebidas !== ESCOLHER) falhar(`Esperava ${ESCOLHER} fotos na seleção, chegaram ${recebidas}.`);
  if (exportadas.length !== ESCOLHER) falhar(`Esperava ${ESCOLHER} originais copiados, vieram ${exportadas.length}.`);
}
fs.writeFileSync(path.join(saida, 'fim.txt'), 'ok');
log('TUDO OK');
