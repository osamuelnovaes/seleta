// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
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

  // append que ignora itens vazios (senão o DOM escreve "null" na tela).
  const anexar = (pai, ...filhos) => pai.append(...filhos.filter((f) => f !== null && f !== undefined && f !== false));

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
    estado.tela = null;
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
    estado.tela = null;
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
    estado.tela = null;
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
    estado.tela = null;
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
                // Enquanto o link é criado, o túnel pode cair e subir de novo (novas tentativas);
                // estado.criandoLink impede que isso redesenhe a tela no meio do caminho.
                estado.criandoLink = true;
                const off = seleta.eventos.tunelBaixando((p) => renderLink(gg, true, p));
                try {
                  await seleta.link.criar(gg.id);
                  avisar('Link criado!');
                } catch (e) {
                  avisar(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'erro');
                } finally {
                  off();
                  estado.criandoLink = false;
                  // Redesenha a galeria inteira com o estado real (link ligado ou não).
                  if (estado.atual === gg.id) await abrirGaleria(gg.id);
                  else atualizarLista();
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

    // ----- proteção contra print -----
    const segurar = el('input', { type: 'checkbox', checked: g.protecao?.segurarParaVer !== false });
    segurar.addEventListener('change', async () => {
      await seleta.galerias.atualizar(g.id, { protecao: { segurarParaVer: segurar.checked } });
      avisar(segurar.checked ? 'No celular, a foto grande só fica nítida com o dedo nela.' : 'Modo “segure para ver” desligado.');
    });
    const ev = g.eventos || { prints: 0 };
    const cartaoProtecao = el(
      'section',
      { class: 'cartao' },
      el('div', { class: 'linha-entre' }, el('h2', { texto: 'Proteção contra print' }), ev.prints ? el('span', { class: 'pill pill-destaque', texto: `${ev.prints} tentativa${ev.prints === 1 ? '' : 's'} bloqueada${ev.prints === 1 ? '' : 's'}` }) : el('span', { class: 'pill pill-verde', texto: 'ativa' })),
      el('p', { class: 'nota', texto: 'No computador, as fotos somem e aparece “Print bloqueado” quando o cliente tenta tirar print ou usar ferramenta de recorte. Toda foto leva o nome do cliente e a data e hora.' }),
      el('label', { class: 'check' }, segurar, el('span', {}, el('strong', { texto: 'Celular: “segure para ver”' }), el('small', { texto: 'A foto grande só fica nítida enquanto o cliente segura o dedo nela. Celulares não deixam nenhum site bloquear o print, então isso dificulta a captura.' }))),
      ev.prints ? el('p', { class: 'nota', texto: `Última tentativa: ${dataHora(ev.ultimo)}.` }) : null
    );

    // ----- seleção -----
    const cartaoSelecao = el('section', { class: `cartao selecao${g.selecaoNova ? ' nova' : ''}` });
    if (!sel) {
      cartaoSelecao.append(el('h2', { texto: 'Seleção do cliente' }), el('p', { class: 'nota', texto: 'Quando o cliente enviar as favoritas, elas aparecem aqui e você recebe um aviso.' }));
    } else {
      const fotosSel = sel.fotos.map((id) => g.fotos.find((f) => f.id === id)).filter(Boolean);
      const calc = calcularTotal(g.preco, fotosSel.length);
      anexar(cartaoSelecao,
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
        el('div', { class: 'grade-cartoes' }, el('div', { class: 'coluna' }, cartaoLink, cartaoProtecao, cartaoPreco), cartaoSelecao),
        el('section', { class: 'cartao' }, el('h2', { texto: 'Fotos' }), soltar, progresso, grade)
      )
    );
  }

  // ---------- boas-vindas (primeira coisa depois de instalar) ----------
  function cartaoAvisos({ destaque = false, aoAtivar } = {}) {
    const cartao = el('section', { class: `cartao avisos${destaque ? ' destaque-atualizacao' : ''}` });
    const status = el('span', { class: 'pill', texto: '…' });
    const btn = el('button', { class: 'btn btn-primario', texto: '🔔 Ativar avisos' });
    const abrir = el('input', { type: 'checkbox' });
    const linhaAbrir = el('label', { class: 'check' }, abrir, el('span', {}, el('strong', { texto: 'Abrir o Seleta quando o computador ligar' }), el('small', { texto: 'Recomendado: assim ele procura atualizações todo dia, mesmo se você esquecer de abrir.' })));
    const pintar = (ativos) => {
      status.textContent = ativos ? 'avisos ativados' : 'avisos desligados';
      status.className = `pill ${ativos ? 'pill-verde' : 'pill-destaque'}`;
      btn.textContent = ativos ? 'Enviar aviso de teste' : '🔔 Ativar avisos';
      btn.className = ativos ? 'btn' : 'btn btn-primario';
    };
    btn.addEventListener('click', async () => {
      const r = await seleta.avisos.ativar();
      if (!r.suportado) return avisar('Este computador não permite avisos do sistema. Você ainda verá as atualizações aqui no app.', 'erro');
      pintar(true);
      avisar('Pronto! Se o computador perguntar, clique em “Permitir”.');
      aoAtivar && aoAtivar();
    });
    abrir.addEventListener('change', async () => {
      const r = await seleta.avisos.abrirAoLigar(abrir.checked);
      abrir.checked = r.ativo;
    });
    (async () => {
      const cfg = await seleta.config.obter();
      pintar(cfg.avisosAtivados);
      const r = await seleta.avisos.abrirAoLigar();
      abrir.checked = r.ativo;
      linhaAbrir.hidden = !r.disponivel;
    })();
    cartao.append(
      el('div', { class: 'linha-entre' }, el('h2', { texto: 'Avisos no computador' }), status),
      el('p', { class: 'nota', texto: 'O Seleta avisa na central de notificações quando sair uma versão nova (com o que mudou) e quando um cliente enviar a seleção.' }),
      el('div', { class: 'acoes' }, btn),
      linhaAbrir
    );
    return cartao;
  }

  async function telaBoasVindas() {
    estado.atual = null;
    estado.tela = 'boasvindas';
    const continuar = el('button', {
      class: 'btn btn-primario',
      texto: 'Continuar',
      onclick: async () => {
        await seleta.avisos.concluirBoasVindas();
        estado.galerias.length ? abrirGaleria(estado.galerias[0].id) : telaConfig();
      },
    });
    const pular = el('button', {
      class: 'btn btn-fantasma',
      texto: 'Agora não',
      onclick: async () => {
        await seleta.avisos.concluirBoasVindas();
        estado.galerias.length ? abrirGaleria(estado.galerias[0].id) : telaVazia();
      },
    });
    principal.replaceChildren(
      el(
        'section',
        { class: 'tela boas-vindas' },
        el('span', { class: 'passo', texto: 'Passo 1 de 2' }),
        el('h1', { texto: 'Bem-vindo ao Seleta 👋' }),
        el('p', { class: 'sub', texto: 'Antes de tudo, ative os avisos. Assim você nunca perde uma atualização nem uma seleção de cliente.' }),
        cartaoAvisos({ destaque: true, aoAtivar: () => continuar.focus() }),
        el('div', { class: 'acoes' }, continuar, pular),
        el('p', { class: 'nota', texto: 'Depois vem o passo 2: sua marca d’água. Você pode mudar os avisos quando quiser em Atualizações.' })
      )
    );
  }

  // ---------- atualizações ----------
  const dataCurta = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : '');

  function mostrarAvisoAtualizacao(a) {
    estado.atualizacao = a;
    const tem = !!a?.disponivel;
    $('#aviso-atualizacao').hidden = !tem;
    $('#ponto-atualizacao').hidden = !tem;
    if (tem) $('#aviso-versao').textContent = a.ultima;
    if (estado.tela === 'atualizacoes') telaAtualizacoes();
  }

  function listaNovidades(itens) {
    return itens.length
      ? el('ul', { class: 'lista-novidades' }, ...itens.map((t) => el('li', { texto: t })))
      : el('p', { class: 'nota', texto: 'Correções e melhorias internas.' });
  }

  async function telaAtualizacoes() {
    estado.atual = null;
    estado.tela = 'atualizacoes';
    atualizarLista();
    const a = estado.atualizacao || (await seleta.atualizacoes.estado());
    estado.atualizacao = a;
    const sistema = navigator.userAgent.includes('Windows') ? 'win' : 'mac';

    const topo = el('section', { class: `cartao${a.disponivel ? ' destaque-atualizacao' : ''}` });
    if (a.disponivel) {
      const progresso = el('div', { class: 'progresso', hidden: true }, el('div', { class: 'barra' }), el('span', { class: 'progresso-texto' }));
      const btn = el('button', {
        class: 'btn btn-primario',
        texto: a.arquivo ? `Baixar e instalar a versão ${a.ultima}` : 'Abrir página de download',
        onclick: async () => {
          if (!a.arquivo) return seleta.abrirExterno(a.pagina);
          btn.disabled = true;
          progresso.hidden = false;
          $('.progresso-texto', progresso).textContent = 'Baixando…';
          const off = seleta.eventos.atualizacaoProgresso((p) => {
            $('.barra', progresso).style.width = `${Math.round(p * 100)}%`;
            $('.progresso-texto', progresso).textContent = `Baixando… ${Math.round(p * 100)}%`;
          });
          try {
            const r = await seleta.atualizacoes.baixar();
            $('.barra', progresso).style.width = '100%';
            if (r.plataforma === 'darwin') {
              topo.append(
                el(
                  'div',
                  { class: 'passos-mac' },
                  el('strong', { texto: 'Quase lá! Uma janela do instalador abriu:' }),
                  el('ol', {}, el('li', { texto: 'Clique em “Fechar o Seleta agora” aqui embaixo.' }), el('li', { texto: 'Na janela que abriu, arraste o Seleta para a pasta Aplicativos e escolha “Substituir”.' }), el('li', { texto: 'Abra o Seleta de novo. Suas galerias continuam lá.' })),
                  el('button', { class: 'btn btn-primario', texto: 'Fechar o Seleta agora', onclick: () => seleta.app.sair() })
                )
              );
              $('.progresso-texto', progresso).textContent = `Baixado em Downloads: ${r.caminho.split(/[\\/]/).pop()}`;
            } else {
              $('.progresso-texto', progresso).textContent = 'Abrindo o instalador… o Seleta vai fechar para atualizar.';
            }
          } catch (e) {
            btn.disabled = false;
            $('.progresso-texto', progresso).textContent = 'Não deu para baixar. Tente de novo ou use a página de download.';
            avisar(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'erro');
          } finally {
            off();
          }
        },
      });
      topo.append(
        el('div', { class: 'linha-entre' }, el('h2', { texto: `Nova versão disponível: ${a.ultima}` }), el('span', { class: 'pill pill-destaque', texto: `você tem a ${a.atual}` })),
        ...a.pendentes.map((v) => el('div', { class: 'versao-bloco' }, el('h3', {}, `O que há de novo na ${v.versao}`, el('small', { texto: dataCurta(v.data) })), listaNovidades(v.novidades))),
        el('div', { class: 'acoes' }, btn, el('button', { class: 'btn btn-fantasma', texto: 'Ver no GitHub', onclick: () => seleta.abrirExterno(a.pagina) })),
        progresso,
        el('p', { class: 'nota', texto: sistema === 'mac' ? 'O arquivo certo para o seu Mac é escolhido automaticamente. Suas galerias e configurações não são apagadas.' : 'O instalador abre sozinho e o Seleta fecha para atualizar. Suas galerias e configurações não são apagadas.' })
      );
    } else {
      topo.append(
        el('div', { class: 'linha-entre' }, el('h2', { texto: 'Você está na versão mais recente' }), el('span', { class: 'pill pill-verde', texto: `versão ${a.atual}` })),
        el('p', { class: 'nota', texto: a.erro || (a.checadoEm ? `Última verificação: ${dataHora(a.checadoEm)}. O Seleta procura atualizações sozinho ao abrir e a cada 6 horas.` : '') }),
        el('div', { class: 'acoes' }, el('button', {
          class: 'btn',
          texto: 'Procurar atualizações agora',
          onclick: async (e) => {
            e.target.disabled = true;
            e.target.textContent = 'Procurando…';
            mostrarAvisoAtualizacao(await seleta.atualizacoes.checar());
            if (!estado.atualizacao.disponivel) avisar(estado.atualizacao.erro || 'Nenhuma atualização nova.', estado.atualizacao.erro ? 'erro' : 'ok');
            telaAtualizacoes();
          },
        }))
      );
    }

    const historico = el(
      'section',
      { class: 'cartao' },
      el('h2', { texto: 'Histórico de novidades' }),
      ...(a.versoes || []).map((v) =>
        el('div', { class: 'versao-bloco' }, el('h3', {}, `Versão ${v.versao}`, v.versao === a.atual ? el('span', { class: 'pill pill-verde', texto: 'instalada' }) : null, el('small', { texto: dataCurta(v.data) })), listaNovidades(v.novidades))
      )
    );
    if (!(a.versoes || []).length) historico.append(el('p', { class: 'nota', texto: 'Sem conexão para carregar o histórico agora.' }));

    principal.replaceChildren(el('section', { class: 'tela' }, el('h1', { texto: 'Atualizações' }), el('p', { class: 'sub', texto: `Seleta versão ${a.atual}` }), topo, cartaoAvisos(), historico));
  }

  function cmpVersao(a, b) {
    const pa = String(a).split('.').map(Number);
    const pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    return 0;
  }

  // Depois de atualizar, mostra uma vez o que mudou.
  async function mostrarNovidadesSeAtualizou() {
    const v = await seleta.app.versao();
    $('#versao-app').textContent = `v${v.versao}`;
    if (!v.atualizadoDe) return;
    const a = await seleta.atualizacoes.estado();
    const desta = (a.versoes || []).filter((x) => cmpVersao(x.versao, v.atualizadoDe) > 0 && cmpVersao(x.versao, v.versao) <= 0);
    $('#modal-novidades-titulo').textContent = `Seleta atualizado para a versão ${v.versao} 🎉`;
    const itens = desta.flatMap((x) => x.novidades);
    $('#modal-novidades-lista').replaceChildren(...(itens.length ? itens : ['Correções e melhorias internas.']).map((t) => el('li', { texto: t })));
    $('#modal-novidades').hidden = false;
  }
  $('#modal-novidades-ok').addEventListener('click', async () => {
    $('#modal-novidades').hidden = true;
    await seleta.app.novidadesVistas();
  });

  // ---------- eventos ----------
  $('#btn-atualizacoes').addEventListener('click', telaAtualizacoes);
  $('#aviso-atualizacao').addEventListener('click', telaAtualizacoes);
  seleta.eventos.atualizacao(mostrarAvisoAtualizacao);
  seleta.eventos.abrirAtualizacoes(() => telaAtualizacoes());
  seleta.eventos.galeriaEvento(({ id }) => {
    if (estado.atual === id && !estado.processando) abrirGaleria(id);
  });
  $('#btn-nova').addEventListener('click', telaNova);
  $('#btn-config').addEventListener('click', telaConfig);
  $('#link-licenca').addEventListener('click', () => seleta.abrirExterno('https://github.com/osamuelnovaes/seleta/blob/main/LICENCA.md'));
  seleta.eventos.tunelMudou((s) => {
    estado.tunel = s;
    atualizarStatusTunel();
    atualizarLista();
    if (!s.ativo && estado.atual && !estado.criandoLink) abrirGaleria(estado.atual);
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
    mostrarNovidadesSeAtualizou().catch(() => {});
    seleta.atualizacoes.estado().then(mostrarAvisoAtualizacao).catch(() => {});
    atualizarStatusTunel();
    await atualizarLista();
    const cfg = await seleta.config.obter();
    if (!cfg.boasVindasVistas) telaBoasVindas();
    else if (estado.galerias.length) abrirGaleria(estado.galerias[0].id);
    else telaVazia();
  })();
})();
