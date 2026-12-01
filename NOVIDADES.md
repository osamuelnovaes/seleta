# Novidades do Seleta

Cada versão tem uma seção `## X.Y.Z` com uma lista em linguagem simples.
O GitHub Actions copia a seção da versão para a página de download, e o app mostra esse texto em **Atualizações**.

## 0.3.3
- Correção: quando o Seleta precisava tentar mais de uma vez para criar o link, o link ficava pronto mas não aparecia na tela. Agora ele aparece normalmente, com os botões Copiar e WhatsApp.

## 0.3.2
- **“Criar link” mais resistente:** quando a Cloudflare recusa o pedido por alguns segundos, o Seleta espera e tenta de novo sozinho, até 3 vezes. Antes aparecia “O túnel fechou” e era preciso clicar de novo.
- Se mesmo assim não der, a mensagem explica o que fazer: aguardar um minuto e clicar em “Criar link” de novo.

## 0.3.1
- O Seleta agora guarda um registro de cada vez que cria um link (arquivo tunel.log na pasta de dados). Se um link não abrir, esse registro mostra o motivo.
- O teste automático do instalador foi ajustado para o novo aviso “Galeria protegida”.

## 0.3.0
- **Print bloqueado no computador:** quando o cliente aperta as teclas de print (Print Screen, Cmd+Shift no Mac, Win+Shift+S no Windows) ou abre uma ferramenta de recorte, as fotos somem na hora e aparece o aviso “🚫 Print bloqueado”.
- **Você é avisado:** cada tentativa de print chega como notificação no seu computador, e a galeria mostra quantas tentativas foram bloqueadas e quando.
- **Celular: “segure para ver”.** A foto grande só fica nítida enquanto o cliente segura o dedo nela. Os celulares não deixam nenhum site bloquear o print, então isso dificulta a captura. Pode ser desligado em cada galeria.
- A foto grande ganhou uma marca com o nome do cliente e a data e hora, para identificar de onde saiu qualquer print ou foto da tela.
- Ao abrir a galeria, o cliente vê o aviso de que prints e downloads são bloqueados.
- Criar o link ficou mais confiável: se o endereço demorar a funcionar, o Seleta tenta de novo sozinho com outro.

## 0.2.1
- **Avisos logo na primeira tela:** ao instalar, o Seleta pede para ativar os avisos do computador antes de tudo, para você nunca perder uma atualização.
- Quando sair uma versão nova, chega um aviso na central de notificações com o que mudou. É só clicar para ver e atualizar.
- Nova opção **Abrir o Seleta quando o computador ligar**, para ele procurar atualizações todo dia.
- Os avisos podem ser testados e ajustados a qualquer momento em **Atualizações**.

## 0.2.0
- **Avisos de atualização dentro do app:** quando sair uma versão nova, aparece um aviso na barra lateral com a lista do que mudou.
- Novo botão **Baixar e instalar**, que já escolhe o arquivo certo para o seu computador (Mac Apple Silicon, Mac Intel ou Windows).
- Nova tela **Atualizações**, com a versão instalada e o histórico de novidades de todas as versões.
- Depois de atualizar, o app mostra uma vez o que mudou na versão nova.

## 0.1.1
- O link do cliente só aparece quando já está abrindo pela internet. Antes, quem abria logo depois de criar via “servidor não encontrado”.
- A página de download deixa claro qual arquivo é para Mac Apple Silicon, Mac Intel e Windows.

## 0.1.0
- Primeira versão: galerias por cliente, marca d’água automática, link por túnel com “Criar link” e “Desligar link”, seleção do cliente com comentários e total do pacote.
