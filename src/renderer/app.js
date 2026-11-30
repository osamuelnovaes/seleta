/* global seleta, SeletaProcessamento */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const principal = $('#principal');
  const estado = { atual: null, galerias: [], processando: false, tunel: { ativo: false, url: null } };

  // Cria elementos sem innerHTML (nomes vindos do cliente nunca viram HTML).
  function el(tag, attrs = {}, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'texto') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return e;
  }

  let avisoTimer;
  function avisar(msg, tipo = 'ok') {
    const a = $('#aviso');
    a.textContent = msg;
    a.dataset.tipo = tipo;
    a.hidden = false;
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => (a.hidden = true), 4200);
  }

  const reais = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataHora = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const miniatura = (g, f) => `seleta://miniatura/${g.id}/${f.id}`;

  function calcularTotal(preco, qtd) {
    if (!preco || !preco.valorExtra) return null;
    const extras = Math.max(0, qtd - (preco.incluidas || 0));
    return { extras, total: extras * preco.valorExtra };
  }

  // ---------- lateral ----------
  async function atualizarLista() {
    estado.galerias = await seleta.galerias.listar();
    const nav = $('#lista-galerias');
    nav.replaceChildren(
      ...estado.galerias.map((g) =>
        el(
          'button',
          { class: `item-galeria${estado.atual === g.id ? ' ativo' : ''}`, onclick: () => abrirGaleria(g.id) },
          el('span', { class: 'item-titulo', texto: g.titulo }),
          el(
            'span',
            { class: 'item-meta' },
            `${g.fotos.length} foto${g.fotos.length === 1 ? '' : 's'}`,
            g.link.ativo ? el('span', { class: 'pill pill-verde', texto: 'link ligado' }) : null,
            g.selecaoNova ? el('span', { class: 'pill pill-destaque', texto: 'nova seleção' }) : null
          )
        )
      )
    );
    if (!estado.galerias.length) nav.append(el('p', { class: 'lista-vazia', texto: 'Nenhuma galeria ainda.' }));
  }

  function atualizarStatusTunel() {
    const s = $('#status-tunel');
    s.dataset.ativo = String(estado.tunel.ativo);
    $('.texto', s).textContent = estado.tunel.ativo ? 'Links ligados · mantenha o computador ligado' : 'Nenhum link ligado';
  }

  // ---------- telas ----------
  function telaVazia() {
    estado.atual = null;
    principal.replaceChildren(
      el(
        'section',
        { class: 'vazio' },
        el('h1', { texto: 'Suas galerias de seleção' }),
        el('p', {
          texto:
            'Crie uma galeria para cada cliente, arraste as fotos e clique em “Criar link”. O cliente escolhe as favoritas pelo celular e a seleção chega aqui.',
        }),
        el('ol', { class: 'passos' }, el('li', { texto: 'Configure sua marca d’água' }), el('li', { texto: 'Crie a galeria e adicione as fotos' }), el('li', { texto: 'Crie o link e mande para o cliente' })),
        el('div', { class: 'acoes' }, el('button', { class: 'btn btn-primario', onclick: telaNova, texto: '+ Nova galeria' }), el('button', { class: 'btn', onclick: telaConfig, texto: 'Configurar marca d’água' }))
      )
    );
    atualizarLista();
  }

  function campo(rotulo, input, ajuda) {
    return el('label', { class: 'campo' }, el('span', { class: 'rotulo', texto: rotulo }), input, ajuda ? el('small', { texto: ajuda }) : null);
  }

  function telaNova() {
    estado.atual = null;
    atualizarLista();
    const titulo = el('input', { name: 'titulo', required: true, maxlength: 80, placeholder: 'Ensaio gestante — Ana' });
    const cliente = el('input', { name: 'cliente', maxlength: 80, placeholder: 'Ana Souza' });
    const incluidas = el('input', { name: 'incluidas', type: 'number', min: 0, step: 1, placeholder: '0' });
    const valorExtra = el('input', { name: 'valorExtra', type: 'number', min: 0, step: '0.01', placeholder: '0,00' });
    const form = el(
      'form',
      {
        class: 'cartao form',
        onsubmit: async (e) => {
          e.preventDefault();
          const g = await seleta.galerias.criar({
            titulo: titulo.value,
            cliente: cliente.value,
            preco: { incluidas: incluidas.value, valorExtra: valorExtra.value },
          });
          await abrirGaleria(g.id);
        },
      },
      campo('Nome da galeria', titulo),
      campo('Nome do cliente', cliente, 'Aparece na marca d’água das prévias.'),
      el('div', { class: 'grade-2' }, campo('Fotos incluídas no pacote', incluidas, 'Deixe 0 se não houver pacote.'), campo('Valor por foto extra (R$)', valorExtra, 'Opcional. O cliente vê o total ao escolher.')),
      el('div', { class: 'acoes' }, el('button', { class: 'btn btn-primario', type: 'submit', texto: 'Criar galeria' }))
    );
    principal.replaceChildren(el('section', { class: 'tela' }, el('h1', { texto: 'Nova galeria' }), form));
    titulo.focus();
  }

  async function telaConfig() {
    estado.atual = null;
    atualizarLista();
    let cfg = await seleta.config.obter();
    let logoSrc = await seleta.config.logoDados();
    const estudio = el('input', { value: cfg.estudio, maxlength: 60, placeholder: 'Studio Luz' });
    const whatsapp = el('input', { value: cfg.whatsapp, inputmode: 'tel', placeholder: '11 91234-5678' });
    const texto = el('input', { value: cfg.marcaTexto, maxlength: 40, placeholder: 'Se vazio, usa o nome do estúdio' });
    const opacidade = el('input', { type: 'range', min: 0.1, max: 0.9, step: 0.05, value: cfg.marcaOpacidade });
    const tamanho = el(
      'select',
      {},
      ...[
        [1000, 'Pequena (1000 px) — mais segura'],
        [1280, 'Média (1280 px) — recomendada'],
        [1600, 'Grande (1600 px)'],
      ].map(([v, t]) => el('option', { value: v, selected: Number(cfg.tamanhoPrevia) === v, texto: t }))
    );
    const canvas = el('canvas', { width: 960, height: 640, class: 'exemplo' });
    const logoInfo = el('span', { class: 'logo-info' });
    const btnRemoverLogo = el('button', { type: 'button', class: 'btn btn-fantasma' , texto: 'Remover logo' });

    const desenhar = () =>
      SeletaProcessamento.exemploMarca(canvas, {
        texto: texto.value || estudio.value,
        cliente: 'Nome do cliente',
        opacidade: Number(opacidade.value),
        logoSrc,
      });
    const atualizarLogo = () => {
      logoInfo.textContent = logoSrc ? 'Logo carregado' : 'Nenhum logo (usa só o texto)';
      btnRemoverLogo.hidden = !logoSrc;
    };

    const salvar = async () => {
      cfg = await seleta.config.salvar({
        estudio: estudio.value,
        whatsapp: whatsapp.value,
        marcaTexto: texto.value,
        marcaOpacidade: Number(opacidade.value),
        tamanhoPrevia: Number(tamanho.value),
      });
    };
    for (const i of [estudio, texto, opacidade]) i.addEventListener('input', desenhar);
    for (const i of [estudio, whatsapp, texto, opacidade, tamanho]) i.addEventListener('change', async () => {
      await salvar();
      avisar('Configurações salvas.');
    });
    btnRemoverLogo.addEventListener('click', async () => {
      await seleta.config.removerLogo();
      logoSrc = null;
      atualizarLogo();
      desenhar();
    });

    principal.replaceChildren(
      el(
        'section',
        { class: 'tela' },
        el('h1', { texto: 'Marca d’água e estúdio' }),
        el('p', { class: 'sub', texto: 'Vale para as próximas fotos que você adicionar. Fotos já processadas mantêm a marca antiga.' }),
        el(
          'div',
          { class: 'config-grade' },
          el(
            'div',
            { class: 'cartao form' },
            campo('Nome do estúdio', estudio, 'Aparece para o cliente no topo da galeria.'),
            campo('WhatsApp do estúdio', whatsapp, 'O cliente pode te avisar por aqui depois de enviar a seleção.'),
            campo('Texto da marca d’água', texto),
            el(
              'div',
              { class: 'campo' },
              el('span', { class: 'rotulo', texto: 'Logo (PNG transparente fica melhor)' }),
              el(
                'div',
                { class: 'linha' },
                el('button', {
                  type: 'button',
                  class: 'btn',
                  texto: 'Escolher logo…',
                  onclick: async () => {
                    cfg = await seleta.config.escolherLogo();
                    logoSrc = await seleta.config.logoDados();
                    atualizarLogo();
                    desenhar();
                  },
                }),
                btnRemoverLogo,
                logoInfo
              )
            ),
            campo('Intensidade da marca', opacidade, 'Mais forte = mais difícil de remover.'),
            campo('Tamanho da prévia', tamanho, 'Prévias menores são inúteis para impressão e mais difíceis de “melhorar” com IA.')
          ),
          el('div', { class: 'cartao' }, el('span', { class: 'rotulo', texto: 'Como o cliente vai ver' }), canvas)
        )
      )
    );
    atualizarLogo();
    desenhar();
  }

  async function abrirGaleria(id) {
    estado.atual = id;
    const g = await seleta.galerias.obter(id);
    if (!g) return telaVazia();
    await atualizarLista();
    renderGaleria(g);
  }

  function renderGaleria(g) {
    const sel = g.selecao;
    const selecionadas = new Set(sel?.fotos || []);

    const cabecalho = el(
      'header',
      { class: 'cab-galeria' },
      el(
        'div',
        {},
        el('h1', { texto: g.titulo }),
        el('p', { class: 'sub' }, g.cliente ? `Cliente: ${g.cliente} · ` : '', `${g.fotos.length} foto${g.fotos.length === 1 ? '' : 's'} · criada em ${dataHora(g.criadoEm)}`)
      ),
      el('button', {
        class: 'btn btn-fantasma perigo',
        texto: 'Excluir galeria',
        onclick: async () => {
          if (await seleta.galerias.excluir(g.id)) {
            avisar('Galeria excluída.');
            telaVazia();
          }
        },
      })
    );

    // ----- link -----
    const cartaoLink = el('section', { class: 'cartao link' });
    function renderLink(gg, carregando = false, progresso = null) {
      if (carregando) {
        cartaoLink.replaceChildren(
          el('h2', { texto: 'Link do cliente' }),
          el('p', { class: 'carregando', texto: progresso === 'verificando' ? 'Conferindo se o link já abre pela internet…' : progresso !== null ? `Preparando o túnel pela primeira vez… ${Math.round(progresso * 100)}%` : 'Abrindo o túnel seguro…' })
        );
        return;
      }
      if (gg.link.ativo && gg.linkUrl) {
        const url = gg.linkUrl;
        const msg = `Olá${gg.cliente ? `, ${gg.cliente.split(' ')[0]}` : ''}! Suas fotos estão prontas para seleção: ${url}`;
        cartaoLink.replaceChildren(
          el('div', { class: 'linha-entre' }, el('h2', { texto: 'Link do cliente' }), el('span', { class: 'pill pill-verde', texto: 'ligado' })),
          el('div', { class: 'url' }, el('input', { readonly: true, value: url, onclick: (e) => e.target.select() })),
          el(
            'div',
            { class: 'acoes' },
            el('button', {
              class: 'btn btn-primario',
              texto: 'Copiar link',
              onclick: async () => {
                await navigator.clipboard.writeText(url);
                avisar('Link copiado. É só colar na conversa com o cliente.');
              },
            }),
            el('button', { class: 'btn', texto: 'Enviar pelo WhatsApp', onclick: () => seleta.abrirExterno(`https://wa.me/?text=${encodeURIComponent(msg)}`) }),
            el('button', {
              class: 'btn btn-fantasma perigo',
              texto: 'Desligar link',
              onclick: async () => {
                const ng = await seleta.galerias.obter(gg.id);
                renderLink(await seleta.link.desligar(ng.id));
                atualizarLista();
                avisar('Link desligado. Ninguém mais consegue abrir esta galeria.');
              },
            })
          ),
          el('p', { class: 'nota', texto: 'Deixe o Seleta aberto e o computador ligado enquanto o cliente escolhe. Se desligar e criar de novo, o endereço muda e o link antigo para de funcionar.' })
        );
      } else {
        cartaoLink.replaceChildren(
          el('div', { class: 'linha-entre' }, el('h2', { texto: 'Link do cliente' }), el('span', { class: 'pill', texto: 'desligado' })),
          el('p', { class: 'nota', texto: gg.fotos.length ? 'Crie o link quando quiser liberar a galeria para o cliente.' : 'Adicione as fotos primeiro.' }),
          el(
            'div',
            { class: 'acoes' },
            el('button', {
              class: 'btn btn-primario',
              texto: 'Criar link',
              disabled: !gg.fotos.length,
              onclick: async () => {
                renderLink(gg, true);
                const off = seleta.eventos.tunelBaixando((p) => renderLink(gg, true, p));
                try {
                  const ng = await seleta.link.criar(gg.id);
                  renderLink(ng);
                  atualizarLista();
                  avisar('Link criado!');
                } catch (e) {
                  renderLink(gg);
                  avisar(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'erro');
                } finally {
                  off();
                }
              },
            })
          )
        );
      }
    }
    renderLink(g);

    // ----- preço -----
    const incluidas = el('input', { type: 'number', min: 0, step: 1, value: g.preco.incluidas });
    const valorExtra = el('input', { type: 'number', min: 0, step: '0.01', value: g.preco.valorExtra || '' , placeholder: '0,00' });
    const salvarPreco = async () => {
      await seleta.galerias.atualizar(g.id, { preco: { incluidas: incluidas.value, valorExtra: valorExtra.value } });
      avisar('Valores salvos.');
      abrirGaleria(g.id);
    };
    incluidas.addEventListener('change', salvarPreco);
    valorExtra.addEventListener('change', salvarPreco);
    const cartaoPreco = el('section', { class: 'cartao' }, el('h2', { texto: 'Pacote' }), el('div', { class: 'grade-2' }, campo('Fotos incluídas', incluidas), campo('Valor por foto extra (R$)', valorExtra)));

    // ----- seleção -----
    const cartaoSelecao = el('section', { class: `cartao selecao${g.selecaoNova ? ' nova' : ''}` });
    if (!sel) {
      cartaoSelecao.append(el('h2', { texto: 'Seleção do cliente' }), el('p', { class: 'nota', texto: 'Quando o cliente enviar as favoritas, elas aparecem aqui e você recebe um aviso.' }));
    } else {
      const fotosSel = sel.fotos.map((id) => g.fotos.find((f) => f.id === id)).filter(Boolean);
      const calc = calcularTotal(g.preco, fotosSel.length);
      cartaoSelecao.append(
        el('div', { class: 'linha-entre' }, el('h2', { texto: 'Seleção do cliente' }), g.selecaoNova ? el('span', { class: 'pill pill-destaque', texto: 'nova' }) : null),
        el('p', {}, el('strong', { texto: sel.nome }), ` escolheu ${fotosSel.length} foto${fotosSel.length === 1 ? '' : 's'} · enviada em ${dataHora(sel.enviadoEm)}`),
        calc ? el('p', { class: 'total' }, `${g.preco.incluidas} incluídas + ${calc.extras} extra${calc.extras === 1 ? '' : 's'} = `, el('strong', { texto: reais(calc.total) })) : null,
        sel.observacao ? el('blockquote', { texto: sel.observacao }) : null,
        el(
          'ul',
          { class: 'lista-sel' },
          ...fotosSel.map((f) =>
            el(
              'li',
              {},
              el('img', { src: miniatura(g, f), alt: '' }),
              el('div', {}, el('strong', { texto: `#${f.n} ` }), el('span', { class: 'arquivo', texto: f.nome }), sel.comentarios?.[f.id] ? el('p', { class: 'comentario', texto: `“${sel.comentarios[f.id]}”` }) : null)
            )
          )
        ),
        el(
          'div',
          { class: 'acoes' },
          el('button', {
            class: 'btn btn-primario',
            texto: 'Copiar originais para uma pasta…',
            onclick: async () => {
              const r = await seleta.selecao.exportar(g.id);
              if (!r) return;
              avisar(r.faltando.length ? `${r.copiadas} copiadas. Não encontrei: ${r.faltando.join(', ')}` : `${r.copiadas} fotos copiadas.`, r.faltando.length ? 'erro' : 'ok');
            },
          }),
          el('button', {
            class: 'btn',
            texto: 'Copiar nomes dos arquivos',
            onclick: async () => {
              await navigator.clipboard.writeText(fotosSel.map((f) => f.nome).join('\n'));
              avisar('Nomes copiados.');
            },
          })
        )
      );
      if (g.selecaoNova) seleta.galerias.marcarVista(g.id).then(atualizarLista);
    }

    // ----- fotos -----
    const progresso = el('div', { class: 'progresso', hidden: true }, el('div', { class: 'barra' }), el('span', { class: 'progresso-texto' }));
    const grade = el(
      'div',
      { class: 'grade-fotos' },
      ...g.fotos.map((f) =>
        el(
          'figure',
          { class: `foto${selecionadas.has(f.id) ? ' escolhida' : ''}` },
          el('img', { src: miniatura(g, f), alt: f.nome, loading: 'lazy' }),
          el('figcaption', {}, el('span', { texto: `#${f.n}` }), el('span', { class: 'arquivo', texto: f.nome, title: f.nome })),
          selecionadas.has(f.id) ? el('span', { class: 'coracao', title: 'Escolhida pelo cliente', texto: '♥' }) : null,
          el('button', {
            class: 'remover',
            title: 'Remover foto',
            'aria-label': `Remover ${f.nome}`,
            texto: '×',
            onclick: async () => {
              renderGaleria(await seleta.fotos.remover(g.id, f.id));
              atualizarLista();
            },
          })
        )
      )
    );
    const soltar = el(
      'div',
      { class: 'soltar' },
      el('strong', { texto: 'Arraste as fotos aqui' }),
      el('span', { texto: 'JPG, PNG ou WEBP. Os originais ficam onde estão; o Seleta guarda só prévias com marca d’água.' }),
      el('button', {
        class: 'btn',
        texto: 'Escolher fotos…',
        onclick: async () => {
          const arquivos = await seleta.fotos.escolher();
          if (arquivos.length) adicionar(arquivos.map((a) => ({ ...a, ler: () => seleta.fotos.ler(a.caminho).then((b) => new Blob([b])) })));
        },
      })
    );
    soltar.addEventListener('dragover', (e) => {
      e.preventDefault();
      soltar.classList.add('sobre');
    });
    soltar.addEventListener('dragleave', () => soltar.classList.remove('sobre'));
    soltar.addEventListener('drop', (e) => {
      e.preventDefault();
      soltar.classList.remove('sobre');
      const files = [...e.dataTransfer.files].filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name));
      if (!files.length) return avisar('Arraste arquivos JPG, PNG ou WEBP.', 'erro');
      adicionar(files.map((f) => ({ nome: f.name, caminho: seleta.fotos.caminhoDoArquivo(f), ler: async () => f })));
    });

    async function adicionar(lista) {
      if (estado.processando) return avisar('Aguarde terminar o envio atual.', 'erro');
      estado.processando = true;
      const cfg = await seleta.config.obter();
      const logoSrc = await seleta.config.logoDados();
      const atual = await seleta.galerias.obter(g.id);
      progresso.hidden = false;
      let ok = 0;
      const erros = [];
      for (let i = 0; i < lista.length; i++) {
        const item = lista[i];
        $('.progresso-texto', progresso).textContent = `Aplicando marca d’água ${i + 1} de ${lista.length}: ${item.nome}`;
        $('.barra', progresso).style.width = `${(i / lista.length) * 100}%`;
        try {
          const r = await SeletaProcessamento.processarFoto(await item.ler(), {
            tamanho: cfg.tamanhoPrevia,
            texto: cfg.marcaTexto || cfg.estudio,
            cliente: atual.cliente,
            opacidade: cfg.marcaOpacidade,
            logoSrc,
          });
          await seleta.fotos.adicionar(g.id, { nome: item.nome, caminho: item.caminho, largura: r.largura, altura: r.altura, blocos: r.blocos, perm: r.perm }, r.previa, r.miniatura);
          ok++;
        } catch (e) {
          erros.push(item.nome);
          console.error(e);
        }
      }
      estado.processando = false;
      avisar(erros.length ? `${ok} adicionadas. Falharam: ${erros.join(', ')}` : `${ok} foto${ok === 1 ? '' : 's'} adicionada${ok === 1 ? '' : 's'}.`, erros.length ? 'erro' : 'ok');
      if (estado.atual === g.id) abrirGaleria(g.id);
    }

    principal.replaceChildren(
      el(
        'section',
        { class: 'tela' },
        cabecalho,
        el('div', { class: 'grade-cartoes' }, el('div', { class: 'coluna' }, cartaoLink, cartaoPreco), cartaoSelecao),
        el('section', { class: 'cartao' }, el('h2', { texto: 'Fotos' }), soltar, progresso, grade)
      )
    );
  }

  // ---------- eventos ----------
  $('#btn-nova').addEventListener('click', telaNova);
  $('#btn-config').addEventListener('click', telaConfig);
  seleta.eventos.tunelMudou((s) => {
    estado.tunel = s;
    atualizarStatusTunel();
    atualizarLista();
    if (!s.ativo && estado.atual) abrirGaleria(estado.atual);
  });
  seleta.eventos.selecaoNova(({ id }) => {
    atualizarLista();
    if (estado.atual === id) abrirGaleria(id);
    else avisar('Chegou uma nova seleção de cliente!');
  });
  seleta.eventos.abrirGaleria(({ id }) => abrirGaleria(id));
  // Bloqueia abrir arquivos soltos fora da área de fotos.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  (async () => {
    estado.tunel = await seleta.link.estadoTunel();
    atualizarStatusTunel();
    await atualizarLista();
    if (estado.galerias.length) abrirGaleria(estado.galerias[0].id);
    else telaVazia();
  })();
})();
