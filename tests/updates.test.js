const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compararVersoes, extrairNovidades, escolherArquivo, resumirReleases } = require('../src/main/updates');

const corpo = `## ✨ O que há de novo
- **Avisos de atualização** dentro do app
- O link só aparece quando já abre

## ⬇️ Qual arquivo baixar?
- não é novidade`;

const assets = [
  { name: 'Seleta-0.2.0-Mac-Apple-Silicon-M1-M2-M3-M4.dmg', browser_download_url: 'https://x/arm.dmg', size: 1 },
  { name: 'Seleta-0.2.0-Mac-Intel.dmg', browser_download_url: 'https://x/intel.dmg', size: 2 },
  { name: 'Seleta-0.2.0-Windows.exe', browser_download_url: 'https://x/win.exe', size: 3 },
];

test('compara versões', () => {
  assert.equal(compararVersoes('0.2.0', '0.1.9'), 1);
  assert.equal(compararVersoes('v0.1.1', '0.1.1'), 0);
  assert.equal(compararVersoes('0.1.10', '0.1.9'), 1);
  assert.equal(compararVersoes('1.0.0', '1.0.1'), -1);
});

test('extrai só a seção de novidades, sem markdown', () => {
  assert.deepEqual(extrairNovidades(corpo), ['Avisos de atualização dentro do app', 'O link só aparece quando já abre']);
  assert.deepEqual(extrairNovidades('## ⬇️ Qual arquivo baixar?\n- x'), []);
  assert.deepEqual(extrairNovidades(null), []);
});

test('escolhe o instalador do computador', () => {
  assert.equal(escolherArquivo(assets, { platform: 'darwin', arch: 'arm64' }).url, 'https://x/arm.dmg');
  assert.equal(escolherArquivo(assets, { platform: 'darwin', arch: 'x64' }).url, 'https://x/intel.dmg');
  assert.equal(escolherArquivo(assets, { platform: 'darwin', arch: 'x64', rosetta: true }).url, 'https://x/arm.dmg');
  assert.equal(escolherArquivo(assets, { platform: 'win32', arch: 'x64' }).url, 'https://x/win.exe');
  assert.equal(escolherArquivo(assets, { platform: 'linux', arch: 'x64' }), null);
});

test('resume releases: avisa versão nova e junta novidades puladas', () => {
  const releases = [
    { tag_name: 'v0.1.1', body: '## ✨ O que há de novo\n- correção do link', assets: [], published_at: '2026-11-30' },
    { tag_name: 'v0.2.0', body: corpo, assets, published_at: '2026-12-01' },
    { tag_name: 'v0.3.0-beta', prerelease: true, body: '', assets: [] },
    { tag_name: 'v0.9.0', draft: true, body: '', assets: [] },
  ];
  const r = resumirReleases(releases, '0.1.0', { platform: 'darwin', arch: 'arm64' });
  assert.equal(r.disponivel, true);
  assert.equal(r.ultima, '0.2.0');
  assert.equal(r.arquivo.nome, 'Seleta-0.2.0-Mac-Apple-Silicon-M1-M2-M3-M4.dmg');
  assert.deepEqual(r.pendentes.map((v) => v.versao), ['0.2.0', '0.1.1']);
  const em_dia = resumirReleases(releases, '0.2.0', { platform: 'win32', arch: 'x64' });
  assert.equal(em_dia.disponivel, false);
  assert.equal(em_dia.arquivo, null);
  assert.equal(em_dia.versoes.length, 2);
});
