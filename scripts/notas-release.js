// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
// Monta as notas da Release: "O que há de novo" (de NOVIDADES.md) + "Qual arquivo baixar?".
// Uso: node scripts/notas-release.js 0.2.0 > notas.md
const fs = require('node:fs');
const path = require('node:path');

function secaoNovidades(md, versao) {
  const linhas = md.replace(/\r\n/g, '\n').split('\n');
  const ini = linhas.findIndex((l) => l.trim() === `## ${versao}`);
  if (ini === -1) return null;
  const fim = linhas.findIndex((l, i) => i > ini && /^##\s/.test(l));
  const itens = linhas.slice(ini + 1, fim === -1 ? undefined : fim).filter((l) => /^\s*[-*]\s+/.test(l));
  return itens.length ? itens.join('\n') : null;
}

function montarNotas(raiz, versao) {
  const novidades = secaoNovidades(fs.readFileSync(path.join(raiz, 'NOVIDADES.md'), 'utf8'), versao);
  if (!novidades) throw new Error(`NOVIDADES.md não tem a seção "## ${versao}" com itens.`);
  const download = fs.readFileSync(path.join(raiz, '.github', 'release-notes.md'), 'utf8').replace(/\{\{V\}\}/g, versao);
  return `## ✨ O que há de novo\n${novidades}\n\n${download}`;
}

if (require.main === module) {
  const v = (process.argv[2] || '').replace(/^v/, '');
  try {
    process.stdout.write(montarNotas(path.join(__dirname, '..'), v));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = { secaoNovidades, montarNotas };
