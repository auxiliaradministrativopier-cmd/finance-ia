# Gestão Financeira

App para controlar as finanças pessoais: contas a pagar com vencimento, análise de gastos, DRE mensal, fluxo de caixa, painel de indicadores, dívidas e lançamentos. Funciona no computador e no celular (pode ser instalado como app).

- **Site:** publicado pelo GitHub Pages a partir deste repositório.
- **Dados:** ficam na planilha do Google "Gestão Financeira" (abas Lancamentos, Contas, Pagamentos, Dividas, Receitas previstas, A receber, Provisionamentos, Categorias, Config e Usuarios; as abas novas são criadas sozinhas no primeiro uso. A aba Receitas previstas, das versões antigas, não é mais usada).
- **Ligação entre os dois:** o código em `apps-script/Codigo.gs`, instalado na planilha em Extensões → Apps Script.

Nenhum valor, conta ou senha fica neste repositório: tudo fica só na planilha.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html`, `estilo.css`, `app.js` | O site |
| `vendor/pdfjs/` | pdf.js (Mozilla, Apache 2.0), usado para ler o extrato em PDF no aparelho |
| `importar.js` | Leitura do extrato bancário (OFX, CSV e PDF) no próprio aparelho |
| `config.js` | Endereço do Apps Script (link do App da Web, termina em `/exec`) |
| `manifest.json`, `sw.js`, `icon-*.png` | Instalação como app no celular e no computador |
| `apps-script/Codigo.gs` | Código que lê e grava na planilha e manda os lembretes por e-mail |

## Instalação (uma vez só)

1. **Planilha.** Suba o arquivo `Finanças Pessoais - planilha inicial.xlsx` no Google Drive, abra e use **Arquivo → Salvar como Planilhas Google**. Renomeie para "Gestão Financeira".
2. **Apps Script.** Na planilha: **Extensões → Apps Script**. Apague o que estiver lá, cole todo o `apps-script/Codigo.gs` e salve.
3. **Autorizar.** No editor, escolha a função `autorizar` e clique em **Executar**. Aceite as permissões (planilha, envio de e-mail e gatilho diário). O **Registro de execução** mostra o usuário (`alexsandro`) e a **senha provisória**.
4. **Implantar.** **Implantar → Nova implantação → App da Web**. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**. Copie o link que termina em `/exec`.
5. **config.js.** Cole o link em `config.js`, entre as aspas de `window.FINANCAS_API_URL`, e salve no GitHub.
6. **GitHub Pages.** No repositório: **Settings → Pages → Branch: main / (root) → Save**. Em um ou dois minutos o site abre em `https://<seu-usuário>.github.io/<repositório>/`.
7. **Primeira entrada.** Entre com o usuário e a senha provisória, vá em **Configurações**, troque a senha e cadastre o e-mail dos lembretes.

## Telas

No computador, o menu fica à esquerda, separado em Visão geral, Dia a dia, Análises, Planejamento e Sistema. No celular, o menu abre pelo botão ☰ e há atalhos na barra de baixo (Painel, Contas, Receber, Lançamentos e Menu).

- **Painel:** resultado, taxa de poupança, renda e gasto médios, contas do próximo mês, peso da renda de clientes, dívidas e reserva, e o gráfico de entradas e saídas por mês.
- **Contas a pagar:** contas de cada mês com vencimento, parcela e situação (vencida, vence hoje, vence em X dias). Marque como paga na caixa. Embaixo, o cadastro de contas (fixas ou parceladas).
- **A receber:** salário, clientes e outros valores esperados, com vencimento e status (A receber, Recebido, Cancelado). Dá para repetir um valor por vários meses. Os atrasados entram no e-mail de lembrete e no Painel.
- **Gastos:** gastos por grupo e categoria, mapa de calor por mês e os 10 maiores gastos.
- **DRE:** receitas, repasses a prestadores, receita líquida, despesas por grupo, resultado e margem, mês a mês.
- **Fluxo de caixa:** resultado de cada mês, saldo acumulado e previsão dos próximos meses (receitas previstas menos contas).
- **Provisionamentos:** planejamento mês a mês por categoria (receitas, despesas e quanto guardar), com saldo do mês e acumulado, preenchimento pela média ou pelas contas cadastradas, editor para lançar um valor de um mês até outro, e previsto x realizado.
- **Categorias** (dentro de Provisionamentos): incluir, renomear, escolher o emoji, mudar o grupo e desativar categorias. O emoji aparece em listas, tabelas, gráficos e DRE; sem emoji escolhido, o app usa um padrão pelo nome. Ficam na aba Categorias da planilha e valem para o app inteiro; ao renomear, lançamentos, contas, a receber e provisionamentos mudam junto.
- **Dívidas:** valor original, com desconto e status de cada negociação.
- **Lançamentos:** importar extrato bancário (PDF, OFX ou CSV), incluir, editar e excluir lançamentos, com busca e filtro. Na importação, o app sugere a categoria (pelas regras e pelo que você já classificou antes), marca o que já está cadastrado e só grava o que você confirmar. O arquivo do extrato é lido no aparelho e não é guardado. No PDF (Itaú, Bradesco, Santander e parecidos), o app lê a tabela do extrato, ignora as linhas de saldo e os lançamentos futuros e pede a senha se o PDF tiver uma; PDF escaneado (imagem) não dá para ler.
- **Configurações:** Equipe, e-mail, antecedência e horário dos lembretes, e troca de senha.
- **Equipe** (dentro de Configurações, só para o administrador): dá login próprio a outras pessoas, como o financeiro. Cada pessoa tem um acesso: **Só visualizar** (vê tudo, não altera nada), **Pode editar** (lança, paga contas, importa extrato e mexe no provisionamento, mas não mexe em Equipe nem nos lembretes) ou **Administrador** (tudo). Ao incluir alguém ou gerar nova senha, o app mostra uma senha provisória uma única vez; a pessoa troca no primeiro acesso. **Bloqueado** tira o acesso na hora, sem apagar. O app sempre mantém pelo menos um administrador ativo.

O seletor **Período**, no topo, vale para Painel, Gastos, DRE, Fluxo e Lançamentos.

## Zerar os dados (começar do zero)

No site, em **Configurações → Zerar dados** (só o administrador): marque o que apagar (Lançamentos, Contas a pagar e pagamentos, A receber, Provisionamentos, Dívidas), digite ZERAR e confirme. Antes de apagar, a planilha faz uma cópia de segurança completa no Drive e o site mostra o link. Categorias, login, Equipe e lembretes continuam. Também existe o menu **Gestão Financeira → Zerar dados** na planilha, que apaga tudo menos as Dívidas.

## Oferecer para outras pessoas

Cada pessoa usa o mesmo site com uma planilha própria, no Google Drive dela. Ninguém vê os dados de ninguém.

- Divulgue a página **Como começar**: `comecar.html` (link também na tela de entrada).
- Ela leva à **planilha modelo** (vazia, com o código), pelo link "Fazer uma cópia".
- Na cópia, o menu **Gestão Financeira → 1. Configurar e criar meu login** cria o login a partir do e-mail da pessoa e já cadastra esse e-mail para os lembretes.
- A pessoa publica o App da Web e, no site, clica em **Usar minha própria planilha** e cola o endereço. O aparelho lembra a escolha; **Voltar para a planilha padrão** desfaz.
- O site só aceita endereços `https://script.google.com/macros/s/…/exec`, para a senha nunca ir para outro lugar.
- Ao mudar o código, atualize também a planilha modelo (Extensões → Apps Script). Quem já copiou precisa colar a versão nova na própria planilha.

## Como os lançamentos são classificados

Cada lançamento tem um **grupo**, calculado pela categoria:

- **Receita:** Salário, Clientes e serviços, Arca da Vila, Família (Katia) e Outras entradas.
- **Despesa:** as demais categorias. Uma **entrada** numa categoria de despesa (estorno, Pix devolvido) abate a despesa.
- **Reserva:** Reserva / investimento. Não conta como despesa: é dinheiro guardado.
- **Fora do resultado:** Transferência entre contas e Adiantamento devolvido.

O valor fica com sinal: entradas positivas, saídas negativas.

## Lembretes por e-mail

Todo dia, no horário escolhido em Configurações, o Apps Script confere as contas do mês passado, do mês atual e do próximo. Se houver alguma vencida ou vencendo dentro da antecedência escolhida e ainda não marcada como paga, ou algum valor a receber atrasado ou vencendo, ele manda um e-mail (pela sua conta Google) para o endereço cadastrado. Nos dias sem nada a vencer, não manda nada. O botão **Enviar lembrete agora** testa na hora.

## Segurança

- **Senhas:** a aba Usuarios guarda só um código da senha (hash com sal e um segredo nas propriedades do script). Uma senha digitada direto na planilha vale uma vez e vira código na primeira entrada.
- **Sessões:** o aparelho guarda só um código de sessão, nunca a senha. A sessão termina depois de 24 h sem uso ou 30 dias depois da entrada. **Sair** encerra a sessão.
- **Permissões:** quem pode fazer o quê é conferido no Apps Script a cada pedido, não só escondendo botões no site. Quem é "Só visualizar" não consegue gravar nada, mesmo tentando direto.
- **Tentativas:** 5 senhas erradas seguidas bloqueiam o login por 15 minutos.
- **Dados:** os lançamentos nunca ficam guardados no aparelho; o site busca na planilha a cada abertura.

## Se mudar o código do Apps Script

Cole a versão nova, salve, rode `autorizar` uma vez e use **Implantar → Gerenciar implantações → editar (lápis) → Versão: Nova versão → Implantar**. Assim o link continua o mesmo e o `config.js` não precisa mudar.
