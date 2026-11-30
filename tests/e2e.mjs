// Teste de ponta a ponta (manual): abre o app real, configura, cria galeria, adiciona fotos,
// cria o link com túnel de verdade e espera alguém enviar a seleção pelo link.
// Uso: node tests/e2e.mjs <pasta-com-fotos> <pasta-saida>
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const [fotosDir, saida] = process.argv.slice(2);
fs.mkdirSync(saida, { recursive: true });
const userData = path.join(saida, 'userdata');
const exportDir = path.join(saida, 'exportadas');
fs.mkdirSync(exportDir, { recursive: true });
const fotos = fs.readdirSync(fotosDir).filter((f) => f.endsWith('.jpg')).map((f) => path.join(fotosDir, f));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const app = await electron.launch({ args: ['.'], env: { ...process.env, SELETA_USERDATA: userData } });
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
await win.setViewportSize?.({ width: 1280, height: 840 });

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
await win.waitForFunction((n) => document.querySelectorAll('.grade-fotos .foto').length === n, fotos.length, { timeout: 60000 });
log('fotos processadas:', fotos.length);
await win.screenshot({ path: path.join(saida, '2-galeria.png') });

// Criar link (túnel real)
await win.click('text=Criar link');
await win.waitForSelector('.url input', { timeout: 120000 });
const url = await win.inputValue('.url input');
log('LINK:', url);
fs.writeFileSync(path.join(saida, 'link.txt'), url);
await win.screenshot({ path: path.join(saida, '3-link.png') });

// Espera a seleção chegar (alguém abre o link e envia)
log('aguardando seleção…');
await win.waitForSelector('.lista-sel li', { timeout: 15 * 60 * 1000 });
await win.waitForTimeout(800);
log('seleção chegou');
await win.screenshot({ path: path.join(saida, '4-selecao.png') });

await win.click('text=Copiar originais para uma pasta…');
await win.waitForTimeout(1500);
log('exportadas:', fs.readdirSync(exportDir).join(', '));

// Desligar
await win.click('text=Desligar link');
await win.waitForSelector('text=Criar link');
await win.screenshot({ path: path.join(saida, '5-desligado.png') });
fs.writeFileSync(path.join(saida, 'fim.txt'), 'ok');
await app.close();
