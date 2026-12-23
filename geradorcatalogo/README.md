# Gerador de Catálogos

Transforma as listas de produtos que você manda no WhatsApp em catálogos prontos
para stories — 9:16, 2160×3840 (4K vertical), em PNG.

Duas formas de usar:

| | Para quê | Fidelidade |
|---|---|---|
| **`index.html`** | Colar a lista, escolher tema, baixar. Não precisa instalar nada. | Boa |
| **`tools/render.mjs`** | Gerar em lote pelo terminal. | Exata |

O estúdio no navegador rasteriza via `<foreignObject>` de SVG, que é rápido mas
depende das fontes do sistema e não desenha emoji. O renderizador de linha de
comando fotografa um Chromium de verdade — é o caminho para publicar.

## Começando

```bash
npm install                 # só para o renderizador de linha de comando
npm test                    # parser + estúdio ponta a ponta

# um catálogo
node tools/render.mjs samples/smartphones.txt --tema noite --marca "@sualoja"

# vários de uma vez, cada um com o seu tema sorteado
node tools/render.mjs samples/*.txt --tema aleatorio --saida ./saida
```

Para o estúdio, sirva a pasta (não abra por `file://` — os módulos ES precisam
de HTTP):

```bash
npx serve .        # ou: python3 -m http.server
```

### Opções do renderizador

| Opção | Padrão | O que faz |
|---|---|---|
| `--tema` | `noite` | 121 temas, ou `aleatorio` para sortear |
| `--semente` | relógio | Torna o sorteio reproduzível |
| `--tom` | `qualquer` | Com `--tema aleatorio`: `claro` ou `escuro` sorteia só desse tom |
| `--saida` | `./saida` | Diretório de destino |
| `--marca` | — | Assinatura no rodapé |
| `--sobretitulo` | `Lista de produtos` | Linha acima do título; vazio esconde |
| `--titulo` | o da lista | Substitui o título |
| `--data` | a da lista | Substitui a data |
| `--sem-data` / `--sem-subtitulo` | — | Escondem essas linhas |
| `--selo` | — | Destaca o lançamento como cápsula com esse texto |
| `--largura` | `2160` | Largura final; a altura sai de 16/9 |
| `--escala-max` | `1.15` | Teto do ajuste tipográfico |
| `--fundo-imagem` | — | Foto de fundo (jpg/png/webp), embutida em base64 |
| `--veu` | do tema | Cor/gradiente por cima da foto |
| `--paginas-max` | `1` | Teto de páginas por catálogo |
| `--layout` | `tabela` | `tabela`, `duplo`, `grade`, `vitrine` ou `mosaico` |
| `--colunas` / `--linhas` | `3` / `4` | Mosaico: cartões por linha (1–6) e linhas por imagem (1–10) |
| `--acabamento` | `classico` | `profissional` usa o desenho do Catálogo Pro da calculadora, em qualquer layout |
| `--precos` | `ambos` | `avista` só dinheiro/Pix, `cartao` só cartão — em todos os layouts |
| `--centavos-menores` | — | Deixa os centavos (`,99`, `,00`) menores que o valor em reais |
| `--ordem-precos` | `avista` | Mosaico e vitrine: `avista` (dinheiro em cima) ou `cartao` (cartão em cima) |
| `--caixa-preco` | do tema | `avista` ou `cartao` — ativa a caixa colorida de destaque no preço escolhido |
| `--caixa-formato` | `tema` | Formato da caixa: `tema`, `reto` (quinas vivas), `suave`, `arredondado` ou `capsula` |
| `--caixa-cor` | do tema | Cor personalizada em hex (`#15803d`) para a caixa de preço |
| `--enfase` | `avista` | Mosaico: `avista` ou `cartao` — qual preço sai grande |
| `--cartao` | `total` | Mosaico: `total` ou `parcelas` (destaca o valor da parcela de cada produto) |
| `--sem-total` | — | Mosaico/parcelas: só a parcela, sem o total miúdo embaixo |
| `--disposicao` | `separado` | Mosaico: `separado` (nome em cima, preço embaixo), `centro` ou `topo` |
| `--centralizar` | — | Mosaico: linha incompleta com os cartões no meio |
| `--contorno` | — | Mosaico: contorno na cor de destaque do tema |

Vários arquivos de entrada podem ser passados de uma vez; cada um vira a sua
imagem.
| `--remover` | — | Palavras a tirar do nome, separadas por vírgula |
| `--alinhar-nome` | `esquerda` | `esquerda`, `centro`, `direita` ou `justificado` (também nos cartões) |
| `--alinhar-cor` | `centro` | idem |
| `--alinhar-preco` | `centro` | idem |
| `--margens` | `padrao` | `padrao` ou `stories` (reserva a área da interface) |
| `--margem-topo` / `--margem-lateral` / `--margem-base` | do preset | Em px, base 1080×1920 |
| `--html` | — | Grava também o HTML de cada página |

### Acabamento profissional

É o padrão no estúdio: o desenho do Catálogo Pro da calculadora por cima de
qualquer layout e tema. Sobretítulo e data viram uma etiqueta só, o cartão ganha
sombra, a foto vem antes do nome, e **um preço só** fica na caixa colorida — o
outro é texto. Não muda quantas imagens saem. *Clássico* volta ao desenho
anterior. As oito paletas da calculadora ficam em `src/themes/profissionais.js`.

Quem chega pelo botão "Gerador completo" encontra a mesma cor que usava lá.

### Mosaico: cartões em colunas × linhas

Os outros layouts encolhem a lista até caber numa imagem. O mosaico faz o
contrário: **a grade é fixa** — você escolhe colunas e linhas (atalhos 2×3,
2×4, 3×4, 3×5, 4×6) — e o que não cabe vai para a imagem seguinte, com o mesmo
cabeçalho e o contador 1/3, 2/3… Só a letra se ajusta: a maior que caiba em
todos os cartões, igual em todas as imagens. A última imagem completa as
linhas que faltam com vagas vazias, para o cartão ter o mesmo tamanho em todas.

Cada cartão traz o nome no topo, a cor, e embaixo o preço de dinheiro/pix com
o de cartão abaixo dele:

- **Preço em destaque** escolhe qual sai grande (dinheiro ou cartão).
- **Ordem dos preços** escolhe qual fica em cima e qual fica embaixo (dinheiro em cima ou cartão em cima).
- **Caixa de destaque no preço** ativa a caixa colorida mesmo fora do tema aleatório, escolhendo se fica no dinheiro ou no cartão, o formato (quinas vivas, cantos suaves, arredondado, cápsula ou do tema) e a cor.
- **Preço de cartão: "Parcelas"** destaca o valor da parcela de cada produto,
  como está na lista: "10x de" pequeno, "94,90" grande, sem cifrão. O total
  vai embaixo bem miúdo — ou some, desmarcando "Mostrar o total", para o
  valor baixo da parcela chamar a atenção sozinho.
- **Conteúdo do cartão:** nome em cima e preço embaixo (padrão), tudo no
  centro, ou tudo em cima.
- **Centralizar linhas incompletas:** a seção com 1 ou 3 aparelhos numa grade
  de 5 põe os cartões no meio, no mesmo tamanho dos outros.
- **Contorno:** borda na cor de destaque do tema, ligada ou não.
- Produto com um preço só mostra só ele. Na lista de atacado, sem forma de
  pagamento escrita, o rótulo é "Preço".
- Seção (MOTOROLA, SAMSUNG…) abre uma linha nova com uma faixa, que não conta
  como linha da grade.

```bash
node tools/render.mjs lista.txt --layout mosaico --colunas 3 --linhas 4 --cartao parcelas
```

#### Foto do produto no cartão

No estúdio, com o mosaico, a chave **Foto do produto em cada cartão** põe a
foto de cada aparelho entre o nome e o preço. As fotos vêm do mesmo banco que
a calculadora usa (`/api/product-images`): primeiro o catálogo próprio de
imagens, filtrado pela cor da lista, depois a busca na internet.

- **Trocar:** toque no cartão da prévia, ou em *Alterar* na lista "Fotos dos
  produtos". Dá para escolher outra foto da busca, mudar o termo, buscar mais
  na internet, enviar uma foto do aparelho, colar o endereço de uma imagem,
  deixar o cartão sem foto ou voltar à automática.
- **Fica guardado:** a escolha de cada produto (nome + cor) fica no aparelho;
  amanhã a mesma lista abre com as mesmas fotos, sem buscar de novo.
- **Cartão alto** (3×4, 2×3) leva a foto no meio; **cartão largo** (2×6, 1×4)
  leva a foto à esquerda. A letra para de crescer antes de a foto ficar com
  menos de 42% da altura do cartão.
- A foto entra **embutida** (data URL), reduzida a 800 px e recortada nas
  sobras brancas: a exportação PNG não busca arquivo externo, e foto grande
  deixaria o produto miúdo no meio de uma moldura branca. Fica numa placa
  branca, para não virar um retângulo solto em tema escuro.

O renderizador de linha de comando não busca fotos.

### O estúdio

- Depois da primeira geração, **mudar qualquer opção já atualiza as prévias**.
  O tema sorteado se mantém; só sorteia de novo pelo botão *Gerar*, ao ligar o
  sorteio ou ao trocar os tons.
- *Gerar catálogo* fica sempre no pé do painel; no computador, **Ctrl + Enter**.
- O índice no topo do painel leva a cada seção (Listas, Perfil, Visual,
  Textos, Ajustes).

### Perfis de configuração

Quem publica listas diferentes — atacado num visual, varejo em outro — não
precisa refazer as opções a cada lista. Um **perfil** guarda a configuração
inteira com um nome:

- **Criar:** ajuste as opções, dê um nome ("Atacado") e toque em *Salvar como
  perfil*. Com um perfil aberto, *Salvar como novo* cria outro a partir dele.
- **Editar:** escolha o perfil em "Perfis de configuração" — as opções do
  painel passam a ser as dele —, mude o que quiser e toque em *Salvar*. Até
  salvar, aparece "alterações não salvas".
- **Apagar:** com o perfil aberto, *Apagar*. As listas que usavam ele passam
  para a configuração do painel.
- **Aplicar:** cada caixa de lista tem o seu seletor de perfil. Ao gerar, cada
  lista sai com o seu, ao mesmo tempo, e a prévia mostra qual foi usado.

A escolha de cada caixa fica guardada: no dia seguinte a Lista 1 abre em
"Atacado" e a Lista 2 em "Varejo", vazias, esperando o texto do dia. Caixa sem
perfil usa o que está no painel.

### O que fica salvo no aparelho

O estúdio guarda sozinho, a cada mudança, todas as configurações — tema,
layout, colunas e linhas, destaque, margens, alinhamentos, palavras a remover,
assinatura, cor de fundo, marcadores. Recarregar ou fechar a página não perde
nenhuma escolha.

Ficam de fora o texto das listas — cada dia é uma lista nova —, o título e a
data personalizados, que valem para uma lista só e entrariam errados na do dia
seguinte, e a foto de fundo, que o navegador não deixa devolver ao campo de
arquivo. **Restaurar padrão** volta as configurações de fábrica sem mexer nas
listas que estão na tela.

### Salvar a imagem no celular

*Salvar imagem* baixa o arquivo, e só isso — nada de folha de
compartilhamento. Chegou a existir um desvio para `navigator.share` como
contorno do defeito abaixo, mas o defeito era de memória, e a folha nativa só
punha um botão de compartilhar onde se espera salvar.

Três cuidados que vieram desse defeito real — no celular, depois do primeiro
download nenhum outro saía sem recarregar a página:

- **O canvas é liberado na hora** (`width = height = 0`). Um PNG 2160×3840 ocupa
  ~33 MB, e sem liberar explicitamente a segunda exportação encontrava a memória
  ainda tomada pela primeira.
- **O blob URL só é revogado quando o próximo é criado.** Antes havia um
  temporizador de 1 s; no celular o download demora mais que isso, e o arquivo
  chegava vazio.
- **O PNG fica guardado depois da primeira vez**, então tocar de novo salva na
  hora, sem refazer os 33 MB.

E o bloqueio de downloads em sequência do Chrome. Ele deixa passar o primeiro
download da página; do segundo em diante, só com um toque novo desde o
anterior — senão pergunta "baixar vários arquivos?" e, recusado ou ignorado,
trava o site até recarregar. No Samsung S26 isso aparecia como "a primeira
imagem baixa, as outras não". Por isso:

- **No celular, "Salvar todas" é uma imagem por toque** ("Salvar a 1ª de 3",
  "a 2ª de 3"…). No computador continua em sequência, que lá funciona.
- **A página escuta toques**, para o Chrome do Android contar cada toque como
  interação e zerar o bloqueio.
- **Cada prévia tem "Abrir"**: o PNG numa aba nova, onde tocar e segurar dá
  "Baixar imagem" — download do próprio navegador, fora de qualquer bloqueio.
- **Gerar de novo não atropela a fila anterior**: a velha para, e a nova espera
  a imagem em andamento, para nunca haver dois canvas de 33 MB ao mesmo tempo.
- **As URLs antigas saem com um minuto de folga**, para não puxar o arquivo de
  baixo de um download parado na pergunta "substituir?".

### Várias listas de uma vez

Publicar quatro listas por dia não deveria custar quatro rodadas do programa.

No estúdio, **uma caixa por lista**: o botão *Adicionar outra lista* cria mais
caixas, cada uma vira uma imagem, e *Salvar todas as imagens* salva o lote. No
terminal, basta passar vários arquivos:

```bash
node tools/render.mjs celulares.txt tvs.txt acessorios.txt --tema aleatorio
```

As duas formas de agrupar se somam: uma caixa (ou um arquivo) ainda pode conter
várias mensagens coladas, e o parser as separa como sempre fez. A diferença é
que a fronteira entre caixas é **explícita** — não depende de o parser adivinhar
onde uma lista acaba e a outra começa.

Com o sorteio ligado, **cada catálogo ganha o seu tema**. Cada imagem vai para
um post diferente, e sair tudo da mesma cor anularia o motivo de sortear.

Nomes de arquivo repetidos são desambiguados (`smart-tvs.png`,
`smart-tvs-2.png`): duas listas podem ter o mesmo título, e sem isso a segunda
sobrescreveria a primeira em silêncio.

## Como funciona

```
lista.txt ──▶ parser ──▶ Catalogo ──▶ paginação ──▶ páginas HTML ──▶ PNG 4K
              (texto)    (modelo)     (mede no DOM)   (tema)
```

O `Catalogo` no meio é o contrato do projeto. O parser só precisa saber
preenchê-lo; o render só precisa saber desenhá-lo. Formato novo de lista =
mexer no parser, nada mais.

```
src/
  model/schema.js       O modelo: Catalogo, Secao, Produto, Preco, Aviso
  parser/
    normalize.js        Limpa o markup do WhatsApp, guardando onde havia ênfase
    precos.js           Lê os formatos de preço e converte pt-BR para número
    cores.js            Reconhece cor e a separa da especificação técnica
    parse.js            Classifica cada linha e monta o Catalogo
  layout/paginate.js    Mede no DOM, quebra em páginas e ajusta a escala
  render/
    template.js         Modelo -> HTML
    catalogo.css        A folha de estilo; tudo derivado de --escala
    fonte.css           Inter embutida em base64 (+ INTER-LICENSE.txt)
    limpeza.js          Remove do nome as palavras que o usuário escolher
    export.js           PNG no navegador
  themes/
    temas.js            As 17 paletas curadas + o catálogo gerado
    gerador.js          Constrói paletas a partir de matiz, família e estilo
    cor.js              Conversão, composição e contraste
tools/
  render.mjs            Renderizador de linha de comando
  palco.html            Página que o Playwright usa para medir e fotografar
samples/                Listas reais, usadas como teste
tests/                  Testes do parser e do estúdio
```

### O parser

Não existe formato fixo, então nada é assumido por posição. Cada linha é
classificada por evidência: negrito, emoji, presença de `R$`, data entre
parênteses, citação com `>`.

O que ele já aguenta, tirado das listas reais:

- Cabeçalho variável — reconhecido pela data `(07/08/26)`, não pelo texto.
- Várias mensagens coladas viram catálogos separados (`parseVarios`).
- Seções por marca (`_*REALME*_`) ou por categoria (`PREMIUMS/SEMI-NOVOS`).
- Cor depois do negrito, dentro dele, ou solta numa linha órfã.
- Cor no meio da linha: `JBL Boombox 3 - Preta - 180w RMS` separa as duas coisas.
- Preço em seis formatos, inclusive `10 x R$ 99,99 (R$ 999,99)` e
  `10 de R$ 278,00(R$ 2.780)`.
- Erros de digitação reais: `R$ 1. 330`, `(Dinheiro88`, negrito fechado no
  lugar errado.
- `LANÇAMENTO` vira campo próprio (`marcador`), preservando a palavra escrita.
- Observações como `(Bateria 92%, Todo Original)` viram campo próprio.

O que ele não entende sai em `catalogo.avisos`, com nível e número da linha —
o estúdio mostra na lateral e o renderizador imprime no terminal. Nada é
descartado em silêncio.

### A paginação

O requisito de "não pode ter estrutura quebrada" não se resolve chutando quantos
produtos cabem por página: o nome de um produto ocupa uma, duas ou três linhas
conforme o texto. Então mede-se de verdade.

1. Renderiza tudo num medidor fora da tela e lê a altura real de cada linha.
2. Distribui nas páginas conforme o espaço que sobra.
3. Busca binária na escala tipográfica: para N páginas, acha a maior escala que
   ainda cabe em N. Começa com N=1 e sobe.
4. A sobra vertical vira espaçamento entre linhas, até um teto — lista curta não
   fica espremida no topo.

Detalhes que evitam o resultado feio:

- Título de seção sozinho no fim da página desce para a próxima.
- Página que começa no meio de uma seção ganha a faixa "(continuação)", e o
  espaço dela é reservado antes de decidir o corte.
- Coluna sem conteúdo não é desenhada: lista sem cor vira três colunas, não
  quatro com um buraco.

O mesmo código roda no navegador e no Playwright — os dois têm DOM.

### Os temas

São **209**: 17 desenhadas à mão e 192 geradas.

| Família | Curados |
|---|---|
| Escuros | `noite`, `neon`, `grafite`, `oceano`, `ultravioleta` |
| Claros | `limpo`, `rose`, `menta`, `coral`, `verao` |
| Clássicos | `marinho`, `esmeralda`, `vinho`, `sepia`, `luxo` |
| Sazonais | `natal`, `blackfriday` |

Um tema é um conjunto de variáveis CSS. Para criar outro à mão, copie um objeto
em `src/themes/temas.js` e troque as cores; `--fundo` aceita cor sólida,
gradiente ou `url(...)` com imagem em base64.

Duas tintas separadas de propósito: `--tinta` é a da página, `--linha-tinta` é a
de dentro da linha. Temas com linha escura sobre fundo claro (o `natal`) precisam
disso — sem separar, o texto some.

#### O gerador

Escrever cem paletas à mão daria cem chances de errar contraste. As 104 geradas
são **construídas**: o fundo sai de uma receita por família, e cada tinta é
calculada por `tintaSobre`, que caminha a luminosidade até fechar a razão
exigida. Quando a tinta não pode ceder — a faixa de seção já é branca —, a busca
inverte e é o fundo que escurece (`luminosidadeDeFundo`). Em matiz amarela ou
verde, branco sobre o acento "bonito" não fecha 4.5, e essa é a única saída.

Seis eixos de variação:

| Eixo | Valores | O que muda |
|---|---|---|
| **matiz** | 48 posições no círculo | A cor |
| **família** | `escuro`, `claro`, `classico`, `vibrante` | O clima |
| **estilo** | `capsula`, `plano`, `contorno`, `bloco` | Raio, preenchimento e borda da linha |
| **geometria** | `diagonal`, `vertical`, `radial`, `malha`, `conico`, `canto` | O desenho do gradiente de fundo |
| **textura** | `limpa`, `brilho`, `pontos`, `listras`, `grade`, `aurora` | A camada decorativa sobre o fundo |
| **cabeçalho** | `simples`, `faixa`, `sublinhado`, `moldura` | O tratamento do bloco de título |

A geometria muda **só o arranjo** das paradas de cor, nunca a luminosidade
delas. É isso que permite variar o desenho sem refazer a conta de contraste: a
parada mais difícil continua sendo a mesma.

A textura fica com alfa baixo por construção. Ela é decorativa e fica atrás do
conteúdo; acima de ~0.08 começaria a competir com o texto.

Cada eixo anda num ciclo de tamanho diferente. Como os períodos não coincidem,
dois temas vizinhos na lista nunca são o mesmo desenho em outra cor.

#### Tema aleatório

Marque **Tema aleatório a cada geração** no estúdio, ou use `--tema aleatorio`
no terminal. Serve para quem publica várias listas por dia e não quer escolher
paleta toda vez.

A matiz avança pelo **ângulo áureo** (137,5°) a partir de um contador guardado
no navegador, não por sorteio uniforme: assim dois catálogos seguidos ficam
sempre a 137° um do outro no círculo de cores, enquanto sortear ao acaso
repetiria vizinhança com frequência incômoda. Família e estilo rodam em ciclos
de tamanhos diferentes, então as 16 combinações aparecem antes de repetir.

O sorteio varia **todos os seis eixos**, cada um com período próprio: a
combinação exata só se repete depois de centenas de sorteios. O tema sorteado
aparece no resumo, e `--semente N` reproduz um sorteio específico.

#### A garantia de legibilidade

`tests/temas.test.mjs` mede cada par que aparece na página pela fórmula da WCAG,
com o piso escolhido pelo tamanho real do elemento: 3.0 para preço e título, que
são grandes, e 4.5 para selo, pílula, nome e faixa de seção. Gradientes são
avaliados parada a parada e vale a pior.

O teste cobre os 209 temas do catálogo **e** varre o gerador em 36 matizes × 4
famílias × 4 estilos — 576 paletas. Isso importa porque o sorteio pode produzir
qualquer matiz, não só as 26 da lista fixa.

Não é zelo excessivo: na primeira execução o teste reprovou sete das paletas
curadas, incluindo o preço do `noite`, que estava em 2.77 e já tinha sido
entregue.

### O cabeçalho

Cada linha é substituível e some quando fica vazia: `--titulo`, `--sobretitulo`,
`--data`, `--sem-data`, `--sem-subtitulo`. O que o parser leu da lista é ponto
de partida, não imposição. Cabeçalho totalmente vazio não reserva altura — a
tabela ocupa a página inteira.

Quando uma entrada gera vários catálogos (a lista da Apple gera dois),
`--titulo` renomeia todos. Para títulos diferentes, rode um de cada vez.

### O marcador de lançamento

Por padrão o catálogo **reproduz a palavra como você escreveu** — quem digitou
`LANÇAMENTO - Redmi 15C` vê `LANÇAMENTO Redmi 15C`, só com realce de cor.
Inventar um rótulo que o autor não escreveu é decisão dele, não do código.

- `--selo NOVO` troca a palavra por uma cápsula destacada com esse texto.
- `--remover "LANÇAMENTO"` faz sumir de vez.

### Layout do corpo

Quatro arranjos para a mesma informação. Os três últimos põem **dois produtos
por faixa**:

| Layout | Desenho | Serve para |
|---|---|---|
| `tabela` | Uma linha por produto, largura inteira | Nome longo; observação longa |
| `duplo` | A mesma linha, duas por faixa | Nome curto, lista grande |
| `grade` | Cartão: nome, cor, dois preços embaixo | Nome curto, lista média |
| `vitrine` | Cartão com o preço à vista em destaque | Lista curta, apelo comercial |

**Duas colunas só compensam quando o nome é curto.** Medindo as listas reais:

| Lista | Produtos | Mediana do nome | Melhor |
|---|---|---|---|
| Smartphones | 42 | 24 caracteres | `duplo` |
| Apple (importados) | 5 | 19 | `vitrine` |
| iPhones semi-novos | 21 | 19 | `tabela` (observação longa) |
| Smart TVs | 14 | 86 | `tabela` |
| Acessórios | 28 | 57 | `tabela` |

O ganho na lista de celulares é grande: em `tabela`, 42 produtos numa página só
cabem na escala 0.34; em `duplo`, na **0.69** — o dobro do tamanho de letra, na
mesma página única.

Nas TVs acontece o contrário. Com nome de 86 caracteres na mediana, metade da
largura faz o texto quebrar em cinco linhas, e a página passa a render menos.

#### Como isso não quebrou a paginação

Os produtos são emparelhados em `montarItens`, e o par vira **um bloco só**.
A paginação continua medindo e empilhando blocos numa coluna, sem precisar saber
que existem duas — todo o cuidado com órfãos, continuação e escala segue valendo
sem alteração.

O pareamento não atravessa seção: o último produto de REALME nunca fica ao lado
do primeiro da SAMSUNG. Seção com número ímpar deixa a vaga vazia em vez de
esticar o produto solitário para a largura toda.

### Ajustes de apresentação

Três opções que não mudam o que foi lido, só como aparece:

- **`--remover`** tira palavras do nome. Serve para o que se repete em toda
  linha e o título já diz: `--remover "Smart TV"` limpa as 14 linhas da lista de
  TVs. Ignora acento e caixa, casa palavra inteira (`TV` não come o `TV` de
  `TVS`), aceita frase (`Tomada/Carregador`) e costura o que sobra. Se remover
  tudo, o nome original volta — linha sem identificação seria pior.
- **`--alinhar-*`** controla cada coluna. O padrão é nome à esquerda, cor e
  preço centralizados. Com nomes curtos a coluna de nome sobra e o texto fica
  longe do preço; `--alinhar-nome direita` encosta os dois.
- **`--margens stories`** reserva a faixa que o Instagram e o WhatsApp cobrem
  com a própria interface — foto de perfil no topo, campo de resposta embaixo.
  Custa ~30% da altura, e é a diferença entre o catálogo ser lido e sair
  cortado. As margens são px absolutos, não multiplicados por `--escala`: o
  recorte acontece em pixels da imagem final, então uma margem que encolhesse
  junto com a tabela deixaria de proteger justamente nas listas maiores.

## Decisões tomadas

1. **Preço nunca é arredondado.** `999,99` sai como `999,99`.

2. **A foto compõe o fundo da página**, não é imagem de produto. Cada tema traz
   um véu (`--foto-veu`) aplicado por cima — sem ele o texto some sobre a foto.
   No terminal é `--fundo-imagem`; no estúdio, um seletor de arquivo.

3. **Produto com um preço só repete o valor** nas duas colunas, em vez de deixar
   uma com um traço. Vale para fone, carregador e afins.

4. **Um catálogo é sempre uma imagem só.** Os 42 celulares cabem numa página,
   comprimindo a tabela até caber. Se quiser dividir, use `--paginas-max 2`.

Duas coisas foram necessárias para o item 4 não ficar estranho:

- **O cabeçalho tem escala própria** (`escalaCabecalho`, em `template.js`). A
  tabela comprime até 0,36; o título para em 0,78. Sem isso o catálogo perderia
  a chamada e viraria planilha.
- **A sublinha "10x 76,00" só aparece quando o produto foge do parcelamento
  dominante.** O cabeçalho da coluna já diz "em até 10x", então repetir em toda
  linha é redundante — e custava ~11 px cada, o que na lista de celulares era
  exatamente a diferença entre uma página e duas.

Fonte, tamanho de coluna e preço têm **piso em pixels**: numa lista longa a
escala cai muito, e sem piso o preço encolheria junto com a linha. A paginação
já contabiliza a altura resultante do piso.

### A tipografia

Inter vem **embutida em base64** (`src/render/fonte.css`, 48 KB de woff2, subset
latino, variável 100–900). Não é preciosismo: a fonte precisa estar embutida
porque a exportação PNG do navegador embrulha a página num SVG, e SVG não busca
arquivo externo — fonte referenciada por URL sairia sem estilo na imagem. De
quebra, o catálogo fica idêntico em qualquer máquina, em vez de virar Segoe UI
no Windows e outra coisa no celular.

Dois detalhes que custaram:

- **A fonte é carregada antes de paginar.** A paginação mede texto no DOM; medir
  com a fonte de reserva daria altura errada e página estourada. Por isso
  `palco.html` só publica `window.__gc` depois do `document.fonts.ready`, e o
  estúdio espera a mesma promessa antes de gerar.
- **`font-feature-settings: 'calt' 0`.** Ligadas, as alternativas contextuais da
  Inter trocam o "x" entre dígitos pelo sinal de multiplicação, e
  "Realme Note 60x" saía como "Note 60×". Em nome de modelo isso é erro.

Emoji fica fora do subset de propósito: o `unicode-range` deixa os emojis caírem
para a fonte do sistema, que é quem sabe desenhá-los.

### A ordem dos produtos

Fica **como você escreveu**, e isso é decisão, não omissão. A sua ordem carrega
informação que uma ordenação automática destruiria: a lista de TVs sobe por
polegada (32", 40", 43", 50"...), a de celulares agrupa por marca e progride por
geração. Ordenar por preço embaralharia as duas.

## Testes

```bash
npm test
```

`tests/parse.test.mjs` roda o parser contra as quatro listas reais de `samples/`
— conta produtos, confere preços e cores caso a caso.

`tests/estudio.test.mjs` abre o `index.html` num Chromium, gera o catálogo e
verifica quatro coisas: que os 42 celulares cabem em **uma** página, que os 42
produtos continuam desenhados (caber não pode virar cortar), que **nenhuma linha
vaza da página** e que a **Inter embutida está mesmo em uso** — se cair na fonte
de reserva, as medidas mudam e o catálogo sai diferente em cada máquina. É o
teste que pega regressão de CSS.
