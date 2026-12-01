// Seleta — Copyright © 2026 Samuel Novaes. https://github.com/osamuelnovaes/seleta
// Licença: PolyForm Strict 1.0.0 com permissões adicionais (LICENSE e LICENCA.md).
// Proibido vender, redistribuir, modificar ou usar este código como base para outro sistema.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);
const on = (channel) => (fn) => {
  const listener = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('seleta', {
  config: {
    obter: call('config:get'),
    salvar: call('config:set'),
    escolherLogo: call('config:escolherLogo'),
    removerLogo: call('config:removerLogo'),
    logoDados: call('config:logoDados'),
  },
  galerias: {
    listar: call('galerias:listar'),
    obter: call('galeria:obter'),
    criar: call('galeria:criar'),
    atualizar: call('galeria:atualizar'),
    excluir: call('galeria:excluir'),
    marcarVista: call('galeria:marcarVista'),
  },
  fotos: {
    escolher: call('fotos:escolher'),
    ler: call('fotos:ler'),
    adicionar: call('fotos:adicionar'),
    remover: call('fotos:remover'),
    caminhoDoArquivo: (file) => webUtils.getPathForFile(file),
  },
  link: {
    criar: call('link:criar'),
    desligar: call('link:desligar'),
    estadoTunel: call('tunel:estado'),
  },
  selecao: { exportar: call('selecao:exportar') },
  app: { versao: call('app:versao'), novidadesVistas: call('app:novidadesVistas'), sair: call('app:sair') },
  avisos: { ativar: call('avisos:ativar'), abrirAoLigar: call('sistema:abrirAoLigar'), concluirBoasVindas: call('boasVindas:concluir') },
  atualizacoes: { estado: call('atualizacoes:estado'), checar: call('atualizacoes:checar'), baixar: call('atualizacoes:baixar') },
  abrirExterno: call('abrirExterno'),
  eventos: {
    tunelMudou: on('tunel:mudou'),
    tunelBaixando: on('tunel:baixando'),
    selecaoNova: on('selecao:nova'),
    abrirGaleria: on('abrir:galeria'),
    atualizacao: on('atualizacao:estado'),
    abrirAtualizacoes: on('abrir:atualizacoes'),
    galeriaEvento: on('galeria:evento'),
    atualizacaoProgresso: on('atualizacao:progresso'),
  },
});
