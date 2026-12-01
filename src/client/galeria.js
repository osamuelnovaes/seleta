// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const id = location.pathname.split('/')[2] || '';
  const chaveSessao = `seleta:chave:${id}`;

  // A chave vem depois do "#" (não vai para servidor nenhum) e sai da barra de endereço.
  let chave = location.hash.slice(1);
  if (chave) {
    try { sessionStorage.setItem(chaveSessao, chave); } catch {}
    history.replaceState(null, '', location.pathname);
  } else {
    try { chave = sessionStorage.getItem(chaveSessao) || ''; } catch {}
  }

  const estado = { dados: null, fotos: [], escolhidas: new Set(), comentarios: {}, filtro: 'todas', visorIdx: -1, lista: [] };
  const bytes = new Map();
  const chaveLocal = `seleta:sel:${id}`;

  function api(caminho, opcoes = {}) {
    return fetch(`/api/g/${id}${caminho}`, { ...opcoes, headers: { 'x-chave': chave, ...(opcoes.headers || {}) }, cache: 'no-store', credentials: 'omit' });
  }

  function erro(msg) {
    $('#erro').textContent = msg;
    $('#erro').hidden = false;
    $('#titulo').textContent = 'Galeria indisponível';
  }

  function salvarLocal() {
    try { localStorage.setItem(chaveLocal, JSON.stringify({ fotos: [...estado.escolhidas], comentarios: estado.comentarios })); } catch {}
  }

  // ---------- imagens ----------
  async function obterBytes(f) {
    if (bytes.has(f.id)) return bytes.get(f.id);
    const p = api(`/f/${f.id}`).then((r) => {
      if (!r.ok) throw new Error('foto');
      return r.arrayBuffer();
    });
    bytes.set(f.id, p);
    p.catch(() => bytes.delete(f.id));
    return p;
  }

  // Remonta os blocos embaralhados numa tela e desenha no tamanho pedido.
  async function desenhar(f, canvas, largura, altura) {
    const buf = await obterBytes(f);
    const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }));
    const { cols, tamanho: B } = f.blocos;
    const W = f.w, H = f.h;
    const tela = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
    const t = tela.getContext('2d');
    for (let j = 0; j < f.perm.length; j++) {
      const s = f.perm[j];
      t.drawImage(bmp, (j % cols) * B, Math.floor(j / cols) * B, B, B, (s % cols) * B, Math.floor(s / cols) * B, B, B);
    }
    bmp.close && bmp.close();
    canvas.width = Math.max(1, Math.round(largura));
    canvas.height = Math.max(1, Math.round(altura));
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(tela, 0, 0, canvas.width, canvas.height);
    if (tela.width) { tela.width = 0; tela.height = 0; }
  }

  const fila = [];
  let ativos = 0;
  function enfileirar(tarefa) {
    fila.push(tarefa);
    processarFila();
  }
  function processarFila() {
    while (ativos < 4 && fila.length) {
      const t = fila.shift();
      ativos++;
      t().catch(() => {}).finally(() => { ativos--; processarFila(); });
    }
  }

  const observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      observador.unobserve(e.target);
      const f = estado.fotos.find((x) => x.id === e.target.dataset.id);
      const canvas = e.target.querySelector('canvas');
      enfileirar(async () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const larg = e.target.clientWidth * dpr;
        await desenhar(f, canvas, larg, (larg * f.h) / f.w);
        e.target.classList.add('pronta');
      });
    }
  }, { rootMargin: '800px 0px' });

  // ---------- grade ----------
  function criarBloco(f) {
    const fig = document.createElement('figure');
    fig.className = 'bloco';
    fig.dataset.id = f.id;
    fig.style.aspectRatio = `${f.w} / ${f.h}`;
    const canvas = document.createElement('canvas');
    const escudo = document.createElement('span');
    escudo.className = 'escudo';
    escudo.addEventListener('click', () => abrirVisor(f.id));
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(f.n);
    const coracao = document.createElement('button');
    coracao.className = 'coracao';
    coracao.type = 'button';
    coracao.addEventListener('click', (ev) => { ev.stopPropagation(); alternar(f.id); });
    fig.append(canvas, escudo, num, coracao);
    return fig;
  }

  function atualizarBloco(fig) {
    const escolhida = estado.escolhidas.has(fig.dataset.id);
    fig.classList.toggle('escolhida', escolhida);
    const b = fig.querySelector('.coracao');
    b.textContent = escolhida ? '♥' : '♡';
    b.setAttribute('aria-label', escolhida ? 'Remover da seleção' : 'Escolher esta foto');
    fig.hidden = estado.filtro === 'escolhidas' && !escolhida;
  }

  function atualizarTudo() {
    document.querySelectorAll('.bloco').forEach(atualizarBloco);
    const n = estado.escolhidas.size;
    $('#qtd').textContent = `${n} foto${n === 1 ? '' : 's'} escolhida${n === 1 ? '' : 's'}`;
    $('#cont-filtro').textContent = String(n);
    $('#resumo-preco').textContent = resumoPreco(n);
    $('#btn-revisar').disabled = n === 0;
    $('#barra').hidden = false;
  }

  function reais(v) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function resumoPreco(n) {
    const p = estado.dados?.preco || {};
    const incl = p.incluidas || 0;
    if (p.valorExtra > 0) {
      const extras = Math.max(0, n - incl);
      if (!incl) return `Total: ${reais(n * p.valorExtra)}`;
      return extras ? `${incl} no pacote + ${extras} extra${extras === 1 ? '' : 's'} = ${reais(extras * p.valorExtra)}` : `Seu pacote inclui ${incl} fotos`;
    }
    return incl ? `Seu pacote inclui ${incl} fotos` : '';
  }

  function alternar(fotoId) {
    if (estado.escolhidas.has(fotoId)) estado.escolhidas.delete(fotoId);
    else estado.escolhidas.add(fotoId);
    salvarLocal();
    atualizarTudo();
    if (estado.visorIdx >= 0) atualizarVisorBotoes();
  }

  // ---------- visor ----------
  function listaVisivel() {
    return estado.filtro === 'escolhidas' ? estado.fotos.filter((f) => estado.escolhidas.has(f.id)) : estado.fotos;
  }

  async function abrirVisor(fotoId) {
    estado.lista = listaVisivel();
    estado.visorIdx = estado.lista.findIndex((f) => f.id === fotoId);
    $('#visor').hidden = false;
    document.body.classList.add('travado');
    await mostrarVisor();
  }

  function fecharVisor() {
    estado.visorIdx = -1;
    $('#visor').hidden = true;
    document.body.classList.remove('travado');
  }

  function atualizarVisorBotoes() {
    const f = estado.lista[estado.visorIdx];
    if (!f) return;
    const escolhida = estado.escolhidas.has(f.id);
    const b = $('#visor-escolher');
    b.textContent = escolhida ? '♥ Escolhida' : '♡ Escolher';
    b.classList.toggle('sim', escolhida);
    $('#visor-comentario').hidden = !escolhida;
    $('#visor-comentario').value = estado.comentarios[f.id] || '';
  }

  async function mostrarVisor() {
    const f = estado.lista[estado.visorIdx];
    if (!f) return fecharVisor();
    $('#visor-num').textContent = `Foto ${f.n} · ${estado.visorIdx + 1} de ${estado.lista.length}`;
    atualizarVisorBotoes();
    const palco = document.querySelector('.visor-moldura');
    const maxW = Math.min(window.innerWidth - 24, 1600);
    const maxH = window.innerHeight - 170;
    const escala = Math.min(maxW / f.w, maxH / f.h);
    const cw = f.w * escala, ch = f.h * escala;
    palco.style.width = `${cw}px`;
    palco.style.height = `${ch}px`;
    const canvas = $('#visor-canvas');
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const atual = f.id;
    await desenhar(f, canvas, Math.min(f.w, cw * dpr), Math.min(f.h, ch * dpr)).catch(() => {});
    if (estado.lista[estado.visorIdx]?.id !== atual) return;
    const prox = estado.lista[estado.visorIdx + 1];
    if (prox) obterBytes(prox).catch(() => {});
  }

  function navegar(d) {
    const n = estado.visorIdx + d;
    if (n < 0 || n >= estado.lista.length) return;
    estado.visorIdx = n;
    mostrarVisor();
  }

  // ---------- envio ----------
  function abrirRevisao() {
    const nums = estado.fotos.filter((f) => estado.escolhidas.has(f.id)).map((f) => f.n);
    $('#revisao-resumo').textContent = `${nums.length} foto${nums.length === 1 ? '' : 's'}: nº ${nums.join(', ')}. ${resumoPreco(nums.length)}`;
    if (!$('#nome').value) $('#nome').value = estado.dados.selecao?.nome || estado.dados.cliente || '';
    $('#envio-erro').hidden = true;
    $('#revisao').hidden = false;
    $('#nome').focus();
  }

  async function enviar(ev) {
    ev.preventDefault();
    const btn = $('#btn-enviar');
    btn.disabled = true;
    btn.textContent = 'Enviando…';
    const fotos = estado.fotos.filter((f) => estado.escolhidas.has(f.id)).map((f) => f.id);
    const comentarios = {};
    for (const fid of fotos) if (estado.comentarios[fid]) comentarios[fid] = estado.comentarios[fid];
    try {
      const r = await api('/selecao', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nome: $('#nome').value, fotos, comentarios, observacao: $('#observacao').value }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar. O fotógrafo pode ter desligado o link.');
      $('#revisao').hidden = true;
      const wpp = String(estado.dados.estudio?.whatsapp || '');
      const link = $('#btn-whatsapp');
      if (wpp) {
        const num = wpp.length <= 11 ? `55${wpp}` : wpp;
        const nums = estado.fotos.filter((f) => estado.escolhidas.has(f.id)).map((f) => f.n);
        const txt = `Olá! Enviei minha seleção da galeria "${estado.dados.titulo}": ${nums.length} foto(s) — nº ${nums.join(', ')}.`;
        link.href = `https://wa.me/${num}?text=${encodeURIComponent(txt)}`;
        link.hidden = false;
      }
      $('#enviado').hidden = false;
    } catch (e) {
      $('#envio-erro').textContent = e.message;
      $('#envio-erro').hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enviar seleção';
    }
  }

  // ---------- proteções ----------
  // Nenhum site consegue bloquear o print do sistema. O que dá para fazer: perceber a
  // tentativa (teclas e ferramentas de recorte no computador) e apagar as fotos ANTES
  // da captura, avisando que é bloqueado; no celular, a foto grande só fica nítida
  // com o dedo na tela.
  const TOQUE = window.matchMedia('(pointer: coarse)').matches;
  let ultimoAvisoPrint = 0;

  function registrarTentativa(tipo) {
    const agora = Date.now();
    if (agora - ultimoAvisoPrint < 4000) return;
    ultimoAvisoPrint = agora;
    api('/evento', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tipo }) }).catch(() => {});
  }

  function printBloqueado(tipo = 'print') {
    ocultar(2500, 'print');
    try { navigator.clipboard.writeText('Print bloqueado — galeria protegida.'); } catch {}
    registrarTentativa(tipo);
  }

  function protecoes() {
    const bloquear = (e) => { if (!e.target.closest('input, textarea')) e.preventDefault(); };
    ['contextmenu', 'dragstart', 'selectstart', 'copy', 'cut'].forEach((t) => document.addEventListener(t, bloquear));
    document.addEventListener('keydown', (e) => {
      const k = (e.key || '').toLowerCase();
      const emCampo = e.target.closest && e.target.closest('input, textarea');
      // Teclas de captura: Cmd+Shift (Mac 3/4/5), Win+Shift+S, Ctrl+Shift+S, Print Screen.
      if (k === 'printscreen' || k === 'snapshot' || ((e.metaKey || k === 'meta' || k === 'os') && e.shiftKey) || (e.ctrlKey && e.shiftKey && k === 's')) {
        e.preventDefault();
        return printBloqueado();
      }
      // Cmd/Win sozinho costuma vir antes do atalho de print: esconde já, sem alarde.
      if (k === 'meta' || k === 'os') return ocultar(0, 'silencioso');
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'u', 'c'].includes(k) && !emCampo) e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k)) e.preventDefault();
      if (k === 'f12') e.preventDefault();
      if (estado.visorIdx >= 0) {
        if (k === 'escape') fecharVisor();
        if (k === 'arrowright') navegar(1);
        if (k === 'arrowleft') navegar(-1);
      }
    });
    document.addEventListener('keyup', (e) => {
      const k = (e.key || '').toLowerCase();
      if (k === 'printscreen' || k === 'snapshot') return printBloqueado();
      if ((k === 'meta' || k === 'os') && motivoOculto === 'silencioso') ocultar(500, 'silencioso');
    });
    // Ferramentas de recorte tiram o foco da página; app em segundo plano também.
    window.addEventListener('blur', () => ocultar(0, 'silencioso'));
    window.addEventListener('focus', () => { if (motivoOculto !== 'print') mostrar(); });
    document.addEventListener('visibilitychange', () => (document.hidden ? ocultar(0, 'silencioso') : motivoOculto !== 'print' && mostrar()));
    // Compartilhar/gravar a tela pelo navegador: se a página pedir, recusa.
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new Error('bloqueado'));
    }
    // Celular: a foto grande só fica nítida enquanto o dedo está nela.
    if (TOQUE && estado.dados?.protecao?.segurarParaVer !== false) {
      document.body.classList.add('modo-segurar');
      const moldura = document.querySelector('.visor-moldura');
      const soltar = () => moldura.classList.remove('segurando');
      moldura.addEventListener('touchstart', (e) => { if (e.touches.length === 1) moldura.classList.add('segurando'); else soltar(); }, { passive: true });
      moldura.addEventListener('touchmove', (e) => { if (e.touches.length !== 1) soltar(); }, { passive: true });
      moldura.addEventListener('touchend', soltar);
      moldura.addEventListener('touchcancel', soltar);
      // Mais de um dedo na tela (gestos de print de alguns Androids): apaga tudo.
      document.addEventListener('touchstart', (e) => { if (e.touches.length >= 3) printBloqueado('gesto'); }, { passive: true });
    }
    // Marca dinâmica com nome + data/hora por cima da foto grande (rastreia prints e fotos da tela).
    const marca = document.querySelector('.marca-viva');
    const atualizarMarca = () => {
      const quando = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      const quem = estado.dados?.cliente || 'Cliente';
      marca.textContent = Array(160).fill(`${quem} · ${quando} · prévia protegida`).join('   ');
    };
    atualizarMarca();
    setInterval(atualizarMarca, 30_000);
  }

  let timerOculto;
  let motivoOculto = null;
  function ocultar(ms, motivo = 'silencioso') {
    if (motivoOculto === 'print' && motivo === 'silencioso') { /* mantém o aviso de print */ } else motivoOculto = motivo;
    document.body.classList.add('oculto');
    $('#protecao').hidden = false;
    $('#protecao').dataset.motivo = motivoOculto;
    clearTimeout(timerOculto);
    if (ms) timerOculto = setTimeout(mostrar, ms);
  }
  function mostrar() {
    if (!document.hasFocus() && !TOQUE) return; // continua escondido até voltar o foco
    motivoOculto = null;
    document.body.classList.remove('oculto');
    $('#protecao').hidden = true;
  }

  // ---------- início ----------
  async function iniciar() {
    if (!id || !chave) return erro('Link incompleto. Peça ao fotógrafo para enviar o link de novo.');
    let r;
    try { r = await api(''); } catch { return erro('Não foi possível conectar. O computador do fotógrafo pode estar desligado — tente mais tarde.'); }
    if (!r.ok) return erro('Esta galeria não está disponível agora. O link pode ter sido desligado ou trocado; fale com o fotógrafo.');
    const d = await r.json();
    estado.dados = d;
    estado.fotos = d.fotos;
    const ids = new Set(d.fotos.map((f) => f.id));
    let local = null;
    try { local = JSON.parse(localStorage.getItem(chaveLocal) || 'null'); } catch {}
    const base = local || d.selecao || { fotos: [], comentarios: {} };
    estado.escolhidas = new Set((base.fotos || []).filter((x) => ids.has(x)));
    estado.comentarios = base.comentarios || {};

    document.title = `${d.titulo} · Seleção de fotos`;
    $('#estudio').textContent = d.estudio?.nome || '';
    $('#titulo').textContent = d.titulo;
    $('#ola').textContent = `${d.cliente ? `Olá, ${d.cliente.split(' ')[0]}! ` : ''}Toque no ♡ para escolher suas favoritas. Toque na foto para ver maior.`;
    const grade = $('#grade');
    for (const f of d.fotos) {
      const b = criarBloco(f);
      grade.append(b);
      observador.observe(b);
    }
    atualizarTudo();
    protecoes();
    if (!sessionStorage.getItem(`seleta:aviso:${id}`)) $('#aviso-protecao').hidden = false;
  }

  document.querySelectorAll('.filtro').forEach((b) =>
    b.addEventListener('click', () => {
      estado.filtro = b.dataset.filtro;
      document.querySelectorAll('.filtro').forEach((x) => x.classList.toggle('ativo', x === b));
      atualizarTudo();
    })
  );
  $('#visor-fechar').addEventListener('click', fecharVisor);
  $('#visor-ant').addEventListener('click', () => navegar(-1));
  $('#visor-prox').addEventListener('click', () => navegar(1));
  $('#visor-escolher').addEventListener('click', () => { const f = estado.lista[estado.visorIdx]; if (f) alternar(f.id); });
  $('#visor-comentario').addEventListener('input', (e) => {
    const f = estado.lista[estado.visorIdx];
    if (!f) return;
    const v = e.target.value.trim();
    if (v) estado.comentarios[f.id] = v; else delete estado.comentarios[f.id];
    salvarLocal();
  });
  let toqueX = null;
  $('#visor').addEventListener('touchstart', (e) => { toqueX = e.touches[0].clientX; }, { passive: true });
  $('#visor').addEventListener('touchend', (e) => {
    if (toqueX === null) return;
    const dx = e.changedTouches[0].clientX - toqueX;
    if (Math.abs(dx) > 50) navegar(dx < 0 ? 1 : -1);
    toqueX = null;
  });
  $('#aviso-protecao-ok').addEventListener('click', () => {
    $('#aviso-protecao').hidden = true;
    try { sessionStorage.setItem(`seleta:aviso:${id}`, '1'); } catch {}
  });
  $('#btn-revisar').addEventListener('click', abrirRevisao);
  $('#revisao-cancelar').addEventListener('click', () => ($('#revisao').hidden = true));
  $('#form-envio').addEventListener('submit', enviar);
  $('#enviado-fechar').addEventListener('click', () => ($('#enviado').hidden = true));
  window.addEventListener('resize', () => { if (estado.visorIdx >= 0) mostrarVisor(); });

  iniciar();
})();
