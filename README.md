# Seleta

**Galeria de seleção de fotos para fotógrafos.** O fotógrafo coloca as fotos do cliente no app, o app aplica a marca d’água e gera um link. O cliente abre o link no celular, escolhe as favoritas e envia. A seleção chega no app, com o nome do arquivo original de cada foto.

- Grátis para usar, inclusive no trabalho com seus clientes. O código é público, mas não pode ser vendido, copiado nem usado para criar outro sistema (veja [Licença](#licença)).
- Funciona no **Windows** e no **Mac**.
- **Sem servidor, sem conta e sem mensalidade.** O próprio computador do fotógrafo serve a galeria por um túnel seguro e grátis da Cloudflare.
- **Os originais nunca saem do seu computador.** O cliente só recebe prévias pequenas, com marca d’água e embaralhadas.

![Tela da galeria no app](docs/app-galeria.png)

## Baixar

Vá em **[Releases](https://github.com/osamuelnovaes/seleta/releases/latest)** e baixe o arquivo do seu sistema:

| Seu computador | Baixe este arquivo |
|---|---|
| 🍎 Mac com chip Apple (M1, M2, M3, M4) | `Seleta-x.y.z-Mac-Apple-Silicon-M1-M2-M3-M4.dmg` |
| 🍎 Mac com processador Intel (mais antigos) | `Seleta-x.y.z-Mac-Intel.dmg` |
| 🪟 Windows 10 ou 11 | `Seleta-x.y.z-Windows.exe` |

**Não sabe qual é o seu Mac?** Menu  → **Sobre Este Mac**. “Chip Apple M…” = Apple Silicon. “Processador Intel” = Intel.

### Primeira vez abrindo (aviso de segurança)

O Seleta é gratuito e não usa certificado pago da Apple/Microsoft, então o sistema avisa na primeira vez. É normal:

- **Mac:** abra o `.dmg` e arraste o Seleta para **Aplicativos**. Ao abrir, se aparecer “não pode ser aberto porque a Apple não pode verificá-lo”, clique em **OK**, vá em **Ajustes do Sistema → Privacidade e Segurança**, role até o fim e clique em **Abrir Mesmo Assim**. Só precisa fazer isso uma vez.
  - Se aparecer “está danificado”, abra o Terminal e rode: `xattr -cr /Applications/Seleta.app`
- **Windows:** se aparecer a tela azul “O Windows protegeu o computador”, clique em **Mais informações → Executar assim mesmo**.

## Como usar

1. **Marca d’água e estúdio:** coloque o nome do estúdio, seu WhatsApp, o texto da marca e, se quiser, o seu logo (PNG transparente fica melhor). Ajuste a intensidade vendo a prévia ao lado.
2. **+ Nova galeria:** dê um nome, o nome do cliente e, se quiser, quantas fotos o pacote inclui e o valor da foto extra.
3. **Arraste as fotos** (ou clique em “Escolher fotos…”). O app cria as prévias com marca d’água. Seus arquivos originais continuam onde estão.
4. **Criar link** → **Copiar link** ou **Enviar pelo WhatsApp**.
5. O cliente abre no celular, toca no ♡ nas favoritas, pode comentar cada foto e clica em **Enviar seleção**. Você recebe um aviso no computador.
6. Na galeria aparece quem escolheu, quais fotos (com o nome do arquivo original), os comentários e o total a cobrar. O botão **Copiar originais para uma pasta…** junta os originais escolhidos numa pasta para você editar.
7. **Desligar link:** corta o acesso na hora.

> **Importante:** o link funciona enquanto o Seleta estiver aberto e o computador ligado (o app impede que ele durma enquanto houver link ligado). Se você desligar e criar o link de novo, o endereço muda e precisa ser reenviado. A seleção que o cliente já fez fica salva.

## Segurança: o que o Seleta faz e o que nenhum sistema consegue fazer

Nenhum site ou app consegue impedir que alguém fotografe a tela com outro celular. O objetivo é que o que pode ser capturado **não tenha valor**: foto pequena, marcada e com o nome do cliente. O original só sai quando você mesmo entregar.

| Camada | Como funciona |
|---|---|
| Originais ficam no seu computador | O app guarda só o *caminho* do arquivo. Nada em alta resolução é enviado para lugar nenhum. |
| Marca d’água gravada na imagem | Texto ou logo em diagonal repetido, logo grande no centro, nome do cliente (“PRÉVIA · ANA SOUZA · USO NÃO AUTORIZADO”) e linhas finas cobrindo a foto inteira. Isso atrapalha as ferramentas de “apagar marca” com IA. |
| Prévia pequena | 1000, 1280 ou 1600 px no lado maior. Não serve para impressão, e os dados da câmera (EXIF/GPS) são removidos. |
| Arquivo embaralhado | A prévia é cortada em blocos de 64 px e embaralhada. Quem baixar o arquivo pela rede (extensões, “inspecionar”, sites de download) recebe um mosaico ilegível. Só a página da galeria remonta a foto, desenhando num `canvas`. |
| Print bloqueado (computador) | Ao apertar Print Screen, Cmd+Shift (Mac), Win+Shift+S ou abrir ferramenta de recorte, as fotos somem na hora e aparece “🚫 Print bloqueado”. O fotógrafo recebe uma notificação de cada tentativa. |
| “Segure para ver” (celular) | Celulares não deixam nenhum site bloquear o print. Por isso a foto grande só fica nítida com o dedo nela, e leva o nome do cliente com data e hora. Bloqueio total (tela preta, como na Netflix) só com DRM pago. |
| Sem “salvar imagem” | Não existe `<img>` na página do cliente: botão direito, arrastar, segurar o dedo, copiar, imprimir e `Ctrl+S` ficam bloqueados. As fotos se borram quando a janela perde o foco ou a tecla Print Screen é usada. |
| Link com chave | O link tem uma chave aleatória depois do `#`, que não passa pelos servidores do túnel. Sem a chave, nada abre. Criar o link de novo gera uma chave nova. |
| Desligar na hora | “Desligar link” derruba o acesso imediatamente. Com todos os links desligados, o túnel é fechado. |
| Contra robôs | Há limite de requisições por IP e bloqueio após tentativas erradas de chave. As páginas e as imagens vão com `noindex`/`noimageindex` e `no-store`. |

## Como funciona por dentro

```
[Computador do fotógrafo]                                        [Celular do cliente]
 App Seleta (Electron)                                            navegador
  ├─ processa as fotos (canvas): reduz, marca d’água, embaralha
  ├─ guarda prévias em .../Seleta/dados/galerias/<id>/
  ├─ servidor local 127.0.0.1:<porta>  ◀── cloudflared (Quick Tunnel) ◀── https://xxxx.trycloudflare.com/g/<id>#<chave>
  └─ recebe a seleção e avisa
```

- `src/main/` — processo principal: `store.js` (dados locais), `server.js` (galeria do cliente e API), `tunnel.js` (baixa e controla o `cloudflared` oficial da Cloudflare na primeira vez que você cria um link), `main.js` (janela, IPC, avisos).
- `src/renderer/` — interface do fotógrafo e `processamento.js` (marca d’água e embaralhamento).
- `src/client/` — página que o cliente vê.

Onde ficam os dados:
- **Mac:** `~/Library/Application Support/Seleta/dados`
- **Windows:** `%APPDATA%\Seleta\dados`

## Desenvolvimento

```bash
npm install
npm start          # abre o app
npm test           # testes do servidor, da loja de dados e do túnel
npm run e2e -- <pasta-com-jpgs> <pasta-saida>   # teste real com túnel (espera alguém enviar a seleção)
npm run dist:mac   # gera o .dmg
npm run dist:win   # gera o .exe (rode no Windows)
```

Para publicar uma versão, atualize `version` no `package.json` e envie uma tag:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

O GitHub Actions gera os instaladores do Mac e do Windows e cria a Release sozinho.

## Contribuir

Issues e pull requests são bem-vindos. Veja como enviar em [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## Licença

Copyright © 2026 Samuel Novaes. O Seleta usa a [PolyForm Strict License 1.0.0](./LICENSE) com permissões adicionais. O resumo em português e as permissões estão em [`LICENCA.md`](./LICENCA.md).

- **Pode:** usar de graça, inclusive no seu trabalho de fotógrafo com clientes pagantes, e alterar o código só para enviar pull requests a este repositório.
- **Não pode:** vender, redistribuir, dizer que é seu, modificar ou usar o código, ou parte dele, para criar outro sistema.

As versões 0.1.1, 0.2.0 e 0.2.1 foram publicadas sob a licença MIT e continuam com ela para quem já as obteve.

O `cloudflared` é da Cloudflare (Apache 2.0) e é baixado direto do GitHub oficial deles. O Quick Tunnel é um serviço gratuito da Cloudflare, sem garantia de disponibilidade.
