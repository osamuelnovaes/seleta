// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
// Atualizações: consulta as Releases públicas do GitHub, compara com a versão instalada,
// mostra as novidades de cada versão e escolhe o instalador certo para este computador.
const REPO = 'osamuelnovaes/seleta';
const MARCA_NOVIDADES = /^##\s*✨?\s*O que há de novo\s*$/im;

function partes(v) {
  return String(v || '')
    .replace(/^v/, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
}

function compararVersoes(a, b) {
  const pa = partes(a);
  const pb = partes(b);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

// Pega a seção "O que há de novo" das notas da Release e devolve os itens da lista.
function extrairNovidades(corpo) {
  const texto = String(corpo || '').replace(/\r\n/g, '\n');
  const m = texto.match(MARCA_NOVIDADES);
  if (!m) return [];
  const resto = texto.slice(m.index + m[0].length);
  const fim = resto.search(/^##\s/m);
  const secao = fim === -1 ? resto : resto.slice(0, fim);
  return secao
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l))
    .map((l) => l.replace(/^[-*]\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1').trim())
    .filter(Boolean);
}

// Instalador certo para o sistema. Num Mac com chip Apple rodando a versão Intel
// (Rosetta), recomenda a versão Apple Silicon.
function escolherArquivo(assets, { platform, arch, rosetta = false }) {
  const nomes = (assets || []).filter((a) => a && a.name);
  let re;
  if (platform === 'darwin') re = arch === 'arm64' || rosetta ? /Mac-Apple-Silicon.*\.dmg$/i : /Mac-Intel.*\.dmg$/i;
  else if (platform === 'win32') re = /Windows.*\.exe$/i;
  else return null;
  const a = nomes.find((x) => re.test(x.name));
  return a ? { nome: a.name, url: a.browser_download_url, tamanho: a.size } : null;
}

function resumirReleases(releases, atual, sistema) {
  const validas = (releases || []).filter((r) => r && !r.draft && !r.prerelease && r.tag_name);
  validas.sort((a, b) => compararVersoes(b.tag_name, a.tag_name));
  const versoes = validas.map((r) => ({
    versao: r.tag_name.replace(/^v/, ''),
    data: r.published_at,
    novidades: extrairNovidades(r.body),
    pagina: r.html_url,
  }));
  const ultima = validas[0];
  const disponivel = !!ultima && compararVersoes(ultima.tag_name, atual) > 0;
  return {
    atual,
    ultima: ultima ? ultima.tag_name.replace(/^v/, '') : atual,
    disponivel,
    arquivo: disponivel ? escolherArquivo(ultima.assets, sistema) : null,
    pagina: ultima?.html_url || `https://github.com/${REPO}/releases/latest`,
    // Novidades de todas as versões mais novas que a instalada (para quem pulou versões).
    pendentes: versoes.filter((v) => compararVersoes(v.versao, atual) > 0),
    versoes,
  };
}

async function checarAtualizacoes({ atual, sistema, fetchImpl = fetch }) {
  const r = await fetchImpl(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': `Seleta/${atual} (+c8e58f5e0d32)` },
  });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  return resumirReleases(await r.json(), atual, sistema);
}

module.exports = { compararVersoes, extrairNovidades, escolherArquivo, resumirReleases, checarAtualizacoes, REPO };
