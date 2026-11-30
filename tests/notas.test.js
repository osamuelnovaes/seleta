const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { montarNotas } = require('../scripts/notas-release');
const { extrairNovidades } = require('../src/main/updates');
const pkg = require('../package.json');

test('a versão do package.json tem novidades escritas, e o app consegue lê-las das notas', () => {
  const notas = montarNotas(path.join(__dirname, '..'), pkg.version);
  const itens = extrairNovidades(notas);
  assert.ok(itens.length >= 1, 'escreva a seção da versão em NOVIDADES.md');
  assert.ok(!itens.some((i) => /Qual arquivo/.test(i)), 'não pode misturar a tabela de download');
  assert.match(notas, new RegExp(`Seleta-${pkg.version.replace(/\./g, '\\.')}-Mac-Intel\\.dmg`));
});

test('versão sem novidades escritas falha (não publica Release muda)', () => {
  assert.throws(() => montarNotas(path.join(__dirname, '..'), '99.0.0'), /NOVIDADES\.md/);
});
