// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
// Túnel grátis da Cloudflare (Quick Tunnel): sem conta, gera um https://xxxx.trycloudflare.com
// que aponta para o servidor local da galeria. O programa `cloudflared` é baixado do
// GitHub oficial da Cloudflare na primeira vez que o fotógrafo clica em "Criar link".
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { spawn, execFile } = require('node:child_process');

const URL_RE = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/gi;
const READY_RE = /Registered tunnel connection|Connection [a-f0-9-]+ registered/i;

function parseTunnelUrl(text) {
  const m = String(text).match(URL_RE);
  return m ? m[0] : null;
}

// Pergunta o IP direto ao DNS público da Cloudflare (DoH), sem passar pelo DNS do
// roteador: assim o roteador não guarda um "não existe" enquanto o endereço é publicado.
function resolverPublico(host, fetchImpl = fetch) {
  return fetchImpl(`https://1.1.1.1/dns-query?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j?.Answer || []).filter((a) => a.type === 1).map((a) => a.data)[0] || null)
    .catch(() => null);
}

// Faz um GET /saude pelo túnel, conectando no IP já resolvido.
function testarPeloIp(url, ip, timeoutMs = 8000) {
  const { hostname } = new URL(url);
  return new Promise((resolve) => {
    const req = https.get(
      { host: ip, servername: hostname, path: '/saude', headers: { Host: hostname, 'User-Agent': 'Seleta' }, timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

// Espera o link abrir de verdade antes de entregá-lo ao fotógrafo.
async function esperarAlcance(url, { tentativas = 40, intervaloMs = 1500, resolver = resolverPublico, testar = testarPeloIp, esperar = (ms) => new Promise((r) => setTimeout(r, ms)), aoTentar = () => {} } = {}) {
  const host = new URL(url).hostname;
  for (let i = 0; i < tentativas; i++) {
    const ip = await resolver(host);
    const ok = !!ip && (await testar(url, ip));
    aoTentar(i + 1, ip, ok ? 'ok' : ip ? 'sem resposta' : 'dns');
    if (ok) return true;
    await esperar(intervaloMs);
  }
  return false;
}

function assetFor(platform = process.platform, arch = process.arch) {
  if (platform === 'darwin') return { asset: arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz', tgz: true, bin: 'cloudflared' };
  if (platform === 'win32') return { asset: arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe', tgz: false, bin: 'cloudflared.exe' };
  if (platform === 'linux') {
    const a = { x64: 'amd64', arm64: 'arm64', arm: 'arm', ia32: '386' }[arch] || 'amd64';
    return { asset: `cloudflared-linux-${a}`, tgz: false, bin: 'cloudflared' };
  }
  throw new Error(`Sistema não suportado: ${platform}`);
}

function download(url, dest, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('Redirecionamentos demais'));
    https
      .get(url, { headers: { 'User-Agent': 'Seleta' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(download(new URL(res.headers.location, url).toString(), dest, onProgress, redirects + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Download falhou (${res.statusCode})`));
        }
        const total = Number(res.headers['content-length']) || 0;
        let got = 0;
        const out = fs.createWriteStream(dest);
        res.on('data', (c) => {
          got += c.length;
          if (total) onProgress?.(got / total);
        });
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve()));
        out.on('error', reject);
        res.on('error', reject);
      })
      .on('error', reject);
  });
}

function createTunnel({ binDir, onLog = () => {} }) {
  let proc = null;
  let url = null;
  let starting = null;
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn({ ativo: !!url, url }));

  async function ensureBinary(onProgress) {
    const { asset, tgz, bin } = assetFor();
    const binPath = path.join(binDir, bin);
    if (fs.existsSync(binPath)) return binPath;
    fs.mkdirSync(binDir, { recursive: true });
    const src = `https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`;
    const tmp = path.join(binDir, `${asset}.part`);
    await download(src, tmp, onProgress);
    if (tgz) {
      await new Promise((resolve, reject) => execFile('tar', ['-xzf', tmp, '-C', binDir], (e) => (e ? reject(e) : resolve())));
      fs.rmSync(tmp, { force: true });
    } else {
      fs.renameSync(tmp, binPath);
    }
    if (process.platform !== 'win32') fs.chmodSync(binPath, 0o755);
    return binPath;
  }

  // Abre um processo cloudflared e devolve o endereço https://….trycloudflare.com.
  async function abrirProcesso(localPort, onProgress) {
    const bin = await ensureBinary(onProgress);
    // Config vazio: evita que um ~/.cloudflared/config.yml do usuário atrapalhe o túnel rápido.
    const emptyCfg = path.join(binDir, 'vazio.yml');
    if (!fs.existsSync(emptyCfg)) fs.writeFileSync(emptyCfg, '');
    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['tunnel', '--no-autoupdate', '--config', emptyCfg, '--url', `http://127.0.0.1:${localPort}`], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      proc = child;
      let found = null;
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) {
          child.kill();
          reject(err);
        } else {
          url = found;
          emit();
          resolve(found);
        }
      };
      const timer = setTimeout(() => {
        if (found) finish(); // conectou mas não confirmou no log: a verificação decide
        else finish(Object.assign(new Error('O túnel demorou demais para abrir.'), { fechouCedo: true }));
      }, 45_000);
      const onData = (buf) => {
        const text = buf.toString();
        onLog(text);
        found = found || parseTunnelUrl(text);
        if (found && READY_RE.test(text)) finish();
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.on('error', (e) => finish(e));
      child.on('exit', (code) => {
        if (proc === child) {
          proc = null;
          url = null;
          emit();
        }
        finish(Object.assign(new Error(`O túnel fechou (código ${code}).`), { fechouCedo: !found }));
      });
    });
  }

  async function abrirEConferir(localPort, onProgress) {
    let ultimoErro;
    // Até 3 túneis: a Cloudflare às vezes recusa o pedido por alguns segundos ou entrega
    // um endereço que não "pega". Cada tentativa nova usa outro endereço.
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      let u;
      try {
        u = await abrirProcesso(localPort, onProgress);
      } catch (e) {
        ultimoErro = e;
        if (!e.fechouCedo) throw e;
        onLog(`[seleta] tentativa ${tentativa}: o túnel não abriu (${e.message})`);
        await new Promise((r) => setTimeout(r, tentativa * 5000));
        continue;
      }
      onProgress?.('verificando');
      onLog(`[seleta] conferindo ${u} (tentativa ${tentativa})`);
      const ok = await esperarAlcance(u, { aoTentar: (i, ip, st) => onLog(`[seleta] ${i}: ip=${ip || 'nenhum'} resposta=${st}`) });
      onLog(`[seleta] resultado: ${ok ? 'abriu' : 'não abriu'}`);
      if (ok) return u;
      stop();
      ultimoErro = new Error('O link foi criado, mas não abriu pela internet.');
    }
    throw new Error(
      ultimoErro?.fechouCedo
        ? 'A Cloudflare não liberou o link agora. Aguarde um minuto e clique em “Criar link” de novo.'
        : 'O link foi criado, mas ainda não está abrindo pela internet. Tente de novo em alguns segundos.'
    );
  }

  function start(localPort, { onProgress } = {}) {
    if (url) return Promise.resolve(url);
    if (starting) return starting;
    starting = abrirEConferir(localPort, onProgress).finally(() => {
      starting = null;
    });
    return starting;
  }

  function stop() {
    if (proc) {
      const p = proc;
      proc = null;
      url = null;
      p.kill();
      emit();
    }
  }

  return {
    start,
    stop,
    ensureBinary,
    get url() {
      return url;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

module.exports = { createTunnel, parseTunnelUrl, assetFor, esperarAlcance, resolverPublico, download };
