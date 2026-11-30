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

  function start(localPort, { onProgress } = {}) {
    if (url) return Promise.resolve(url);
    if (starting) return starting;
    starting = (async () => {
      const bin = await ensureBinary(onProgress);
      // Config vazio: evita que um ~/.cloudflared/config.yml do usuário atrapalhe o túnel rápido.
      const emptyCfg = path.join(binDir, 'vazio.yml');
      if (!fs.existsSync(emptyCfg)) fs.writeFileSync(emptyCfg, '');
      return await new Promise((resolve, reject) => {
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
          if (found) finish();
          else finish(new Error('O túnel demorou demais para abrir. Verifique a internet e tente de novo.'));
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
          finish(new Error(`O túnel fechou (código ${code}).`));
        });
      });
    })().finally(() => {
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

module.exports = { createTunnel, parseTunnelUrl, assetFor };
