// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
// Processamento das fotos no computador do fotógrafo (canvas, sem enviar nada para fora):
// 1. reduz a foto para o tamanho de prévia (sem metadados da câmera);
// 2. grava a marca d'água em toda a imagem (texto/logo em diagonal + nome do cliente + linhas);
// 3. gera a miniatura que só o app usa;
// 4. EMBARALHA a prévia em blocos de 64 px. O arquivo que trafega pela internet fica
//    ilegível; só a página da galeria sabe remontar a imagem na tela.
(function () {
  const BLOCO = 64;

  function carregarImagem(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Não foi possível ler o logo.'));
      img.src = src;
    });
  }

  function embaralhar(n) {
    const perm = Array.from({ length: n }, (_, i) => i);
    const rnd = new Uint32Array(n);
    crypto.getRandomValues(rnd);
    for (let i = n - 1; i > 0; i--) {
      const j = rnd[i] % (i + 1);
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    return perm;
  }

  function paraBytes(canvas, qualidade) {
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        async (b) => (b ? resolve(new Uint8Array(await b.arrayBuffer())) : reject(new Error('Falha ao gerar JPEG'))),
        'image/jpeg',
        qualidade
      )
    );
  }

  // Desenha a marca d'água por cima de toda a imagem.
  function desenharMarca(ctx, W, H, { texto, cliente, opacidade = 0.35, logo }) {
    const lado = Math.max(W, H);
    const diag = Math.hypot(W, H);
    ctx.save();

    // Linhas diagonais finas: atrapalham ferramentas de "apagar marca" por IA.
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 6);
    ctx.globalAlpha = Math.min(0.5, opacidade * 0.45);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, lado / 900);
    const passoLinha = lado / 22;
    for (let y = -diag; y < diag; y += passoLinha) {
      ctx.beginPath();
      ctx.moveTo(-diag, y);
      ctx.lineTo(diag, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#000000';
    ctx.globalAlpha = Math.min(0.35, opacidade * 0.3);
    for (let y = -diag + passoLinha / 2; y < diag; y += passoLinha) {
      ctx.beginPath();
      ctx.moveTo(-diag, y);
      ctx.lineTo(diag, y);
      ctx.stroke();
    }

    // Texto repetido em diagonal (estúdio) intercalado com o nome do cliente.
    const fonte = Math.round(lado * 0.034);
    const fonteMenor = Math.round(fonte * 0.5);
    const principal = (texto || 'PRÉVIA').toUpperCase();
    const secundario = `PRÉVIA · ${cliente ? cliente.toUpperCase() + ' · ' : ''}USO NÃO AUTORIZADO`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const passoY = fonte * 3.2;
    let linha = 0;
    for (let y = -diag; y < diag; y += passoY, linha++) {
      const ehPrincipal = linha % 2 === 0;
      const t = ehPrincipal ? principal : secundario;
      ctx.font = `${ehPrincipal ? 700 : 600} ${ehPrincipal ? fonte : fonteMenor}px "Helvetica Neue", Arial, sans-serif`;
      const larg = ctx.measureText(t).width + fonte * 2.2;
      const desloc = (linha % 4) * (larg / 4);
      for (let x = -diag - desloc; x < diag; x += larg) {
        ctx.globalAlpha = opacidade;
        ctx.lineWidth = Math.max(1, fonte * 0.06);
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText(t, x, y);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(t, x, y);
      }
    }
    ctx.restore();

    // Logo grande no centro + logos menores espalhados.
    if (logo) {
      ctx.save();
      const escalaCentro = (Math.min(W, H) * 0.5) / Math.max(logo.width, logo.height);
      const lw = logo.width * escalaCentro;
      const lh = logo.height * escalaCentro;
      ctx.globalAlpha = Math.min(0.85, opacidade * 1.3);
      ctx.drawImage(logo, (W - lw) / 2, (H - lh) / 2, lw, lh);
      const escalaPeq = (lado * 0.09) / Math.max(logo.width, logo.height);
      const pw = logo.width * escalaPeq;
      const ph = logo.height * escalaPeq;
      ctx.globalAlpha = opacidade * 0.8;
      const passo = lado / 4.2;
      let l = 0;
      for (let y = passo * 0.35; y < H; y += passo * 0.75, l++) {
        for (let x = (l % 2 ? passo / 2 : 0) + passo * 0.2; x < W; x += passo) ctx.drawImage(logo, x - pw / 2, y - ph / 2, pw, ph);
      }
      ctx.restore();
    } else {
      // Sem logo: texto grande no centro.
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-Math.PI / 6);
      const grande = Math.round(lado * 0.1);
      ctx.font = `800 ${grande}px "Helvetica Neue", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = Math.min(0.8, opacidade * 1.2);
      ctx.lineWidth = Math.max(2, grande * 0.04);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(principal, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(principal, 0, 0);
      ctx.restore();
    }
  }

  async function processarFoto(fonte, { tamanho = 1280, texto, cliente, opacidade, logoSrc } = {}) {
    const bmp = await createImageBitmap(fonte, { imageOrientation: 'from-image' });
    try {
      const escala = Math.min(1, tamanho / Math.max(bmp.width, bmp.height));
      const W = Math.max(BLOCO, Math.floor((bmp.width * escala) / BLOCO) * BLOCO);
      const H = Math.max(BLOCO, Math.floor((bmp.height * escala) / BLOCO) * BLOCO);

      const base = document.createElement('canvas');
      base.width = W;
      base.height = H;
      const ctx = base.getContext('2d');
      const cobre = Math.max(W / bmp.width, H / bmp.height);
      const dw = bmp.width * cobre;
      const dh = bmp.height * cobre;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, (W - dw) / 2, (H - dh) / 2, dw, dh);

      const logo = logoSrc ? await carregarImagem(logoSrc) : null;
      desenharMarca(ctx, W, H, { texto, cliente, opacidade, logo });

      // Miniatura (só no app do fotógrafo, nunca vai para o cliente).
      const mEscala = 480 / Math.max(W, H);
      const mini = document.createElement('canvas');
      mini.width = Math.round(W * mEscala);
      mini.height = Math.round(H * mEscala);
      const mctx = mini.getContext('2d');
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(base, 0, 0, mini.width, mini.height);

      // Embaralha em blocos: bloco j do arquivo = bloco perm[j] da foto.
      const cols = W / BLOCO;
      const rows = H / BLOCO;
      const perm = embaralhar(cols * rows);
      const emb = document.createElement('canvas');
      emb.width = W;
      emb.height = H;
      const ectx = emb.getContext('2d');
      for (let j = 0; j < perm.length; j++) {
        const s = perm[j];
        ectx.drawImage(base, (s % cols) * BLOCO, Math.floor(s / cols) * BLOCO, BLOCO, BLOCO, (j % cols) * BLOCO, Math.floor(j / cols) * BLOCO, BLOCO, BLOCO);
      }

      return {
        previa: await paraBytes(emb, 0.82),
        miniatura: await paraBytes(mini, 0.8),
        largura: W,
        altura: H,
        blocos: { cols, rows, tamanho: BLOCO },
        perm,
      };
    } finally {
      bmp.close?.();
    }
  }

  // Exemplo usado na tela de configurações para pré-visualizar a marca d'água.
  async function exemploMarca(canvas, opcoes) {
    const W = canvas.width;
    const H = canvas.height;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#c9b49a');
    g.addColorStop(0.5, '#7d8a8f');
    g.addColorStop(1, '#2f3438');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,240,220,0.55)';
    ctx.beginPath();
    ctx.arc(W * 0.72, H * 0.3, H * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,24,26,0.55)';
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(W * 0.35, H * 0.5);
    ctx.lineTo(W * 0.6, H * 0.75);
    ctx.lineTo(W * 0.85, H * 0.45);
    ctx.lineTo(W, H * 0.6);
    ctx.lineTo(W, H);
    ctx.fill();
    const logo = opcoes.logoSrc ? await carregarImagem(opcoes.logoSrc) : null;
    desenharMarca(ctx, W, H, { ...opcoes, logo });
  }

  window.SeletaProcessamento = { processarFoto, exemploMarca, BLOCO };
})();
