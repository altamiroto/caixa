/**
 * Montagem do HTML do catálogo.
 *
 * A saída é sempre uma lista de páginas 9:16. Quem decide *quantas* páginas e
 * com que escala é `../layout/paginate.js` — aqui só desenhamos o que mandaram.
 */

import { formatarValor } from '../parser/precos.js';
import { varsCss, obterTema, tomDoTema } from '../themes/temas.js';
import { coresDe, razao, piorRazao, baseOpaca } from '../themes/cor.js';
import { removerTermos } from './limpeza.js';

export const LARGURA = 1080;
export const ALTURA = 1920;

/**
 * Escala do cabeçalho a partir da escala do corpo.
 *
 * Sem isso, uma lista de 42 produtos comprime a tabela *e* o título junto, e o
 * catálogo fica com cara de planilha. O título só acompanha até certo ponto.
 */
export function escalaCabecalho(escala) {
  return Math.min(1.15, Math.max(0.78, escala * 0.45 + 0.5));
}

/**
 * Margens da página, em px do projeto (base 1080x1920).
 *
 * `stories` reserva a área que Instagram e WhatsApp cobrem com a própria
 * interface: foto de perfil e nome no topo, campo de resposta embaixo. Sai
 * caro em espaço — ~30% da altura — mas é a diferença entre o catálogo ser
 * lido e sair cortado.
 */
export const MARGENS = {
  padrao: { topo: 56, lateral: 56, base: 56 },
  stories: { topo: 250, lateral: 72, base: 320 },
};

/** Resolve as margens a partir do preset e das sobrescritas pontuais. */
export function normalizarMargens(margens = {}) {
  const base = MARGENS[margens.preset] ?? MARGENS.padrao;
  const limitar = (v, padrao) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 600 ? n : padrao;
  };
  return {
    topo: limitar(margens.topo, base.topo),
    lateral: limitar(margens.lateral, base.lateral),
    base: limitar(margens.base, base.base),
  };
}

/**
 * Acabamento: o desenho por cima do layout. `classico` é o original;
 * `profissional` é o do Catálogo Pro da calculadora — etiqueta e filete no
 * cabeçalho, cartão com sombra, e um preço só em caixa cheia, com o outro em
 * texto. Vale para todos os layouts e não muda quantas imagens saem.
 */
export const ACABAMENTOS = ['classico', 'profissional'];

export function normalizarAcabamento(valor) {
  return ACABAMENTOS.includes(valor) ? valor : 'classico';
}

/**
 * Em qual preço fica a caixa no acabamento profissional, quando a pessoa não
 * escolheu: naquele que o layout já trata como principal.
 */
function alvoDaCaixa(opcoes) {
  if (opcoes.precos === 'cartao') return 'cartao';
  const layout = normalizarLayout(opcoes.layout);
  if (layout === 'mosaico') return normalizarMosaico(opcoes.mosaico).enfase;
  if (layout === 'vitrine') return normalizarOrdemPrecos(opcoes.ordemPrecos ?? opcoes.mosaico?.ordem);
  return 'avista';
}

/**
 * Nome no automático: à esquerda, como sempre foi — menos no acabamento
 * profissional em cartão, que é centralizado (com a foto ao lado, volta à
 * esquerda, rente a ela).
 */
function alinharNome(opcoes) {
  const pedido = opcoes.alinhar?.nome;
  if (pedido && pedido !== 'auto') return pedido;
  if (normalizarAcabamento(opcoes.acabamento) !== 'profissional') return 'esquerda';
  const layout = normalizarLayout(opcoes.layout);
  if (layout === 'mosaico') return posicaoDaFoto(opcoes.mosaico) === 'lado' ? 'esquerda' : 'centro';
  return layout === 'grade' || layout === 'vitrine' ? 'centro' : 'esquerda';
}

/** Alinhamentos aceitos por coluna, e o padrão de cada uma. */
export const ALINHAMENTOS = ['esquerda', 'centro', 'direita'];
/*
 * O nome aceita também justificado: com nome longo, que quebra em duas ou
 * três linhas, as duas bordas ficam retas. Em cor e preço, que são uma linha
 * só, justificar não faria diferença nenhuma.
 */
export const ALINHAMENTOS_NOME = [...ALINHAMENTOS, 'justificado'];

/** Alinhamentos aceitos numa coluna. */
export function alinhamentosDe(coluna) {
  return coluna === 'nome' ? ALINHAMENTOS_NOME : ALINHAMENTOS;
}
export const ALINHAMENTO_PADRAO = { nome: 'esquerda', cor: 'centro', preco: 'centro' };

/** Descarta valor inválido em vez de gerar um atributo que o CSS ignora calado. */
export function normalizarAlinhamento(alinhar = {}) {
  const saida = { ...ALINHAMENTO_PADRAO };
  for (const coluna of Object.keys(ALINHAMENTO_PADRAO)) {
    const valor = alinhar[coluna];
    if (valor && alinhamentosDe(coluna).includes(valor)) saida[coluna] = valor;
  }
  return saida;
}

export function escapar(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Decide a estrutura de colunas a partir do que o catálogo realmente tem.
 * Coluna sem conteúdo não é desenhada — é o que evita o "buraco" na direita
 * em listas sem cor, como a de TVs.
 */
export function definirColunas(catalogo, opcoes = {}) {
  const { resumo } = catalogo;
  const mostrarCor = opcoes.mostrarCor ?? resumo.temCores;
  let precos = [];
  if (resumo.temParcelado) precos.push('parcelado');
  if (resumo.temAvista) precos.push('avista');
  if (!precos.length) precos.push('avista');
  // "Só dinheiro" / "Só cartão" tira a outra coluna. Lista que só tem um
  // tipo de preço fica com ele: sem isso a página sairia sem preço nenhum.
  const mostrarPrecos = normalizarPrecos(opcoes.precos);
  if (mostrarPrecos !== 'ambos' && precos.length > 1) {
    precos = precos.filter((tipo) => tipo === (mostrarPrecos === 'cartao' ? 'parcelado' : 'avista'));
  }
  return {
    mostrarCor,
    precos,
    mostrarPrecos,
    parcelasDominante: parcelasDominante(catalogo),
    rotuloAvista: rotuloAvista(catalogo),
  };
}

/**
 * Quais preços aparecem: os dois (padrão), só o de dinheiro/Pix ou só o de
 * cartão. Vale para todos os layouts. Produto que não tem o preço pedido
 * mostra o que tem, em vez de sair sem valor.
 */
export const PRECOS_MOSTRADOS = ['ambos', 'avista', 'cartao'];

export function normalizarPrecos(valor) {
  return PRECOS_MOSTRADOS.includes(valor) ? valor : 'ambos';
}

/**
 * Ordem vertical dos preços nos layouts empilhados (mosaico e vitrine):
 * dinheiro em cima (padrão) ou cartão em cima.
 */
export const ORDENS_PRECO = ['avista', 'cartao'];

export function normalizarOrdemPrecos(valor) {
  return ORDENS_PRECO.includes(valor) ? valor : 'avista';
}

/**
 * Caixa colorida de destaque no preço: pode ser ativada mesmo fora do tema
 * aleatório, escolhida no dinheiro ou no cartão, com formato e cor próprios.
 */
export const CAIXA_PRECO_ALVOS = ['avista', 'cartao'];
export const CAIXA_PRECO_FORMATOS = ['tema', 'reto', 'suave', 'arredondado', 'capsula'];
export const CAIXA_PRECO_PADRAO = {
  ativa: false,
  alvo: 'avista',
  formato: 'tema',
  cor: '',
};

const COR_HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const BRANCO_RGB = { r: 255, g: 255, b: 255 };
const ESCURO_RGB = { r: 17, g: 17, b: 17 };
const PRETO_RGB = { r: 0, g: 0, b: 0 };

const RAIO_CAIXA_FORMATO = {
  reto: '0px',
  suave: 'calc(5px * var(--escala))',
  arredondado: 'calc(12px * var(--escala))',
  capsula: 'calc(22px * var(--escala))',
};

export function normalizarCaixaPreco(c = {}) {
  if (!c || typeof c !== 'object') return { ...CAIXA_PRECO_PADRAO };
  const corBruta = typeof c.cor === 'string' ? c.cor.trim() : '';
  return {
    ativa: c.ativa === true,
    alvo: CAIXA_PRECO_ALVOS.includes(c.alvo) ? c.alvo : CAIXA_PRECO_PADRAO.alvo,
    formato: CAIXA_PRECO_FORMATOS.includes(c.formato) ? c.formato : CAIXA_PRECO_PADRAO.formato,
    cor: COR_HEX.test(corBruta) ? corBruta.toLowerCase() : '',
  };
}

/** Tinta de alto contraste sobre uma cor sólida (garante razão >= 4.5). */
function tintaContraste(corCss) {
  const rgb = coresDe(corCss)[0];
  if (!rgb) return '#ffffff';
  const rBranco = razao(BRANCO_RGB, rgb);
  const rPreto = razao(PRETO_RGB, rgb);
  if (rBranco >= rPreto) return '#ffffff';
  return razao(ESCURO_RGB, rgb) >= 4.5 ? '#111111' : '#000000';
}

/**
 * Variáveis CSS que ativam/movem a caixa colorida de destaque no preço.
 * Desligada, não sobrescreve nada — preserva integralmente o tema atual.
 */
export function varsCaixaPreco(temaOuId, caixaPreco) {
  const cfg = normalizarCaixaPreco(caixaPreco);
  if (!cfg.ativa) return {};

  const tema = obterTema(temaOuId);
  const v = tema.vars ?? {};
  const semFundo = (valor) => !valor || /^(transparent|none)$/i.test(String(valor).trim());

  let caixaFundo;
  let caixaTinta;
  if (cfg.cor) {
    caixaFundo = cfg.cor;
    caixaTinta = tintaContraste(cfg.cor);
  } else if (!semFundo(v['--preco-avista-fundo'])) {
    caixaFundo = v['--preco-avista-fundo'];
    caixaTinta = v['--preco-avista-tinta'];
  } else {
    // Temas claros curados (limpo, rose, menta...) têm preço à vista transparente:
    // derivamos a caixa da cor de destaque do próprio tema, com tinta legível.
    caixaFundo = v['--destaque'] || '#2563eb';
    caixaTinta = tintaContraste(caixaFundo);
  }

  // O outro preço fica discreto, usando o par secundário do próprio tema.
  const discretoFundo = v['--preco-parcelado-fundo'] ?? 'transparent';
  const discretoTinta = v['--preco-parcelado-tinta'] ?? v['--linha-tinta'] ?? v['--tinta'];

  const saida =
    cfg.alvo === 'cartao'
      ? {
          '--preco-parcelado-fundo': caixaFundo,
          '--preco-parcelado-tinta': caixaTinta,
          '--preco-avista-fundo': discretoFundo,
          '--preco-avista-tinta': discretoTinta,
        }
      : {
          '--preco-avista-fundo': caixaFundo,
          '--preco-avista-tinta': caixaTinta,
          '--preco-parcelado-fundo': discretoFundo,
          '--preco-parcelado-tinta': discretoTinta,
        };

  if (RAIO_CAIXA_FORMATO[cfg.formato]) {
    saida['--caixa-preco-raio'] = RAIO_CAIXA_FORMATO[cfg.formato];
  }
  return saida;
}

/**
 * Cor do "LANÇAMENTO" dentro da linha. É a de destaque do tema, mas em tema de
 * linha escura sobre página clara (Natal) ela sumia: aí vale a tinta da linha.
 */
function varsMarcador(temaOuId) {
  const v = obterTema(temaOuId).vars;
  const base = baseOpaca(v['--fundo']);
  const legivel = ['--linha-a', '--linha-b'].every((l) => piorRazao(v['--destaque'], v[l], base) >= 2);
  return legivel ? {} : { '--marcador': v['--linha-tinta'] };
}

/**
 * Título da coluna do preço sem parcelamento.
 *
 * "Dinheiro / Pix" só quando a lista diz isso em algum lugar — ou tem preço
 * de cartão ao lado, que é o que dá sentido à distinção. Lista de atacado
 * traz um preço só, sem palavra nenhuma ("Moto G06 - Verde - 755"): ali a
 * coluna é só "Preço", em vez de afirmar uma forma de pagamento que o
 * fornecedor não escreveu.
 */
function rotuloAvista(catalogo) {
  const produtos = catalogo.secoes.flatMap((s) => s.produtos);
  const dito = catalogo.resumo?.temParcelado ||
    produtos.some((p) => p.avista && p.avista.explicito !== false);
  return dito ? { titulo: 'Dinheiro', sub: '/ Pix', curto: 'Dinheiro / Pix' } : { titulo: 'Preço', sub: '', curto: 'Preço' };
}

/** Nº de parcelas mais frequente da lista ("10x" na maioria dos casos). */
function parcelasDominante(catalogo) {
  const contagem = new Map();
  for (const secao of catalogo.secoes) {
    for (const p of secao.produtos) {
      const n = p.parcelado?.parcelas;
      if (n) contagem.set(n, (contagem.get(n) ?? 0) + 1);
    }
  }
  if (!contagem.size) return null;
  return [...contagem.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

function rotuloParcelado(colunas) {
  const n = colunas.parcelasDominante;
  return { titulo: 'Cartão', sub: n ? `em até ${n}x` : '' };
}

function htmlPreco(preco, classe, mostrarParcela, centavosMenores = false) {
  if (!preco) return `<div class="linha__preco linha__preco--${classe} linha__preco--vazio">—</div>`;
  const valor = htmlValor(preco.valor, { centavosMenores });
  const parcela =
    mostrarParcela && preco.parcelas && preco.valorParcela
      ? `<span class="linha__parcela">${preco.parcelas}x ${escapar(
          formatarValor(preco.valorParcela, {
            comCentavos: true,
          }),
        )}</span>`
      : '';
  return `<div class="linha__preco linha__preco--${classe}">${valor}${parcela}</div>`;
}

/**
 * Formata um valor em HTML. Quando `centavosMenores` está ligado e há parte
 * decimal (",99", ",00"), envolve os centavos num span próprio para o CSS
 * deixá-los menores que a parte inteira.
 */
export function htmlValor(valor, { comCentavos = 'auto', centavosMenores = false } = {}) {
  const texto = formatarValor(valor, { comCentavos });
  if (!centavosMenores || !texto.includes(',')) return escapar(texto);
  const [inteiro, centavos] = texto.split(',');
  return `${escapar(inteiro)}<span class="preco__centavos">,${escapar(centavos)}</span>`;
}

/**
 * Layouts disponíveis para o corpo do catálogo.
 *
 * `tabela` é o original: uma linha por produto, largura inteira. Os outros três
 * põem dois produtos por linha, o que só compensa quando o nome é curto — numa
 * lista de TVs, com nome de 86 caracteres na mediana, metade da largura faz o
 * texto quebrar em cinco linhas e a página render menos, não mais.
 */
export const LAYOUTS = ['tabela', 'grade', 'vitrine', 'duplo', 'mosaico'];
export const LAYOUT_PADRAO = 'tabela';

/*
 * Mosaico: grade fixa de colunas × linhas por imagem. Ao contrário dos outros
 * layouts, que encolhem tudo até caber, aqui a grade manda — o que não cabe
 * vai para a imagem seguinte — e só a letra se ajusta ao tamanho do cartão.
 *
 * `enfase` diz qual preço sai grande; a ordem não muda (dinheiro em cima,
 * cartão embaixo). `cartao` diz como o preço de cartão aparece: o total, ou
 * as parcelas do próprio produto ("6x de 82,99") com o total embaixo.
 */
export const MOSAICO_PADRAO = {
  colunas: 3,
  linhas: 4,
  enfase: 'avista',
  cartao: 'total',
  // No modo parcelas: mostra o total embaixo, miúdo. Desligado, fica só a
  // parcela — o valor baixo é o que chama a atenção.
  total: true,
  // separado: nome em cima, preço no pé · centro: tudo junto no meio · topo.
  disposicao: 'separado',
  // Linha incompleta com os cartões no meio, em vez de encostados à esquerda.
  centralizar: false,
  contorno: false,
  // Foto do produto no cartão. A imagem vem de `opcoes.fotoDe(produto)`, que
  // quem chama fornece (o estúdio busca no banco de fotos); sem ela, nada muda.
  foto: false,
};
export const DISPOSICOES = ['separado', 'centro', 'topo'];
export const MOSAICO_LIMITES = { colunas: [1, 6], linhas: [1, 10] };

export function normalizarMosaico(m = {}) {
  const inteiro = (v, [min, max], padrao) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : padrao;
  };
  return {
    colunas: inteiro(m.colunas, MOSAICO_LIMITES.colunas, MOSAICO_PADRAO.colunas),
    linhas: inteiro(m.linhas, MOSAICO_LIMITES.linhas, MOSAICO_PADRAO.linhas),
    enfase: m.enfase === 'cartao' ? 'cartao' : 'avista',
    cartao: m.cartao === 'parcelas' ? 'parcelas' : 'total',
    total: m.total !== false,
    disposicao: DISPOSICOES.includes(m.disposicao) ? m.disposicao : MOSAICO_PADRAO.disposicao,
    centralizar: m.centralizar === true,
    contorno: m.contorno === true,
    foto: m.foto === true,
  };
}

/*
 * Onde a foto fica no cartão. Cartão alto (3×4, 2×3) leva a foto no meio, entre
 * nome e preço; cartão largo e baixo (2×6, 1×4) leva a foto à esquerda — em
 * cima ela ficaria uma fatia fina. A proporção sai da grade: a área útil da
 * página é ~2:3, então o cartão tem largura/altura ≈ 0,67 × linhas / colunas.
 */
export function posicaoDaFoto(mosaico) {
  const m = normalizarMosaico(mosaico);
  if (!m.foto) return 'sem';
  return m.linhas / m.colunas >= 2.2 ? 'lado' : 'meio';
}

/** O layout põe dois produtos lado a lado? */
export function ehDuasColunas(layout) {
  return layout === 'grade' || layout === 'vitrine' || layout === 'duplo';
}

export function normalizarLayout(layout) {
  return LAYOUTS.includes(layout) ? layout : LAYOUT_PADRAO;
}

/**
 * As partes de um produto, já limpas e formatadas.
 * Os quatro layouts montam a mesma informação em arranjos diferentes.
 */
function pecasDoProduto(produto, colunas, opcoes) {
  // Por padrão o catálogo reproduz a palavra como ela veio na lista
  // ("LANÇAMENTO - Redmi 15C"). O selo destacado é opt-in, via `opcoes.selo`,
  // porque inventar um rótulo que o autor não escreveu é decisão dele, não do
  // código. Para sumir de vez existe `--remover`.
  const marcadorBruto = produto.marcador || (produto.lancamento ? 'LANÇAMENTO' : '');
  // `--remover` também alcança o marcador: quem pede para tirar "LANÇAMENTO"
  // quer que ele suma da linha, não só do nome. Aqui vazio significa some —
  // ao contrário do nome, que volta ao original para a linha não ficar anônima.
  const marcador = removerTermos(marcadorBruto, opcoes.remover);
  const selo = !marcador
    ? ''
    : opcoes.selo
      ? `<span class="linha__selo">${escapar(opcoes.selo)}</span>`
      : `<span class="linha__marcador">${escapar(marcador)}</span> `;

  const obs = produto.observacao
    ? `<span class="linha__obs">${escapar(produto.observacao)}</span>`
    : '';

  // A remoção é aplicada no desenho, não na leitura: o modelo segue com o
  // nome completo, e trocar a lista de palavras não exige reprocessar a lista.
  const nome = removerTermos(produto.nome, opcoes.remover) || produto.nome;

  // Produto com um preço só (fone, carregador) repete o valor nas duas colunas
  // em vez de deixar uma delas com um traço. O parcelamento não vai junto:
  // "3x 33,00" embaixo de "Dinheiro / Pix" diz uma coisa que não existe.
  const unico = produto.avista ?? produto.parcelado;
  const semParcelas = unico ? { ...unico, parcelas: null, valorParcela: null } : null;

  // A sublinha "10x 76,00" só aparece quando o produto foge do parcelamento
  // dominante — para o resto, o cabeçalho da coluna já diz "em até 10x".
  // Repetir em todas as linhas custa ~11px cada, o que numa lista de 42
  // produtos é a diferença entre uma página e duas.
  const parcelas = produto.parcelado?.parcelas ?? null;
  const mostrarParcela =
    opcoes.mostrarParcela ?? (parcelas !== null && parcelas !== colunas.parcelasDominante);

  return {
    selo,
    obs,
    nome,
    cores: produto.cores.join(' / '),
    precoDe: (tipo) => produto[tipo] ?? (tipo === 'avista' ? semParcelas : unico),
    mostrarParcela,
  };
}

/** Cartão: nome em cima, cor, e os dois preços lado a lado embaixo. */
function htmlCartao(produto, colunas, opcoes, pecas) {
  const cor = pecas.cores
    ? `<div class="cartao__cor">${escapar(pecas.cores)}</div>`
    : '';

  const rotulos = { parcelado: rotuloParcelado(colunas).titulo, avista: (colunas.rotuloAvista ?? { curto: 'Dinheiro / Pix' }).curto };
  const centavosMenores = opcoes.centavosMenores === true;
  const precos = colunas.precos
    .map((tipo) => {
      const preco = pecas.precoDe(tipo);
      if (!preco) return '';
      return `<div class="cartao__preco cartao__preco--${tipo}">
        <span class="cartao__rotulo">${escapar(rotulos[tipo])}</span>
        ${htmlValor(preco.valor, { centavosMenores })}
      </div>`;
    })
    .join('');

  return `<div class="cartao">
    <div class="cartao__nome">${pecas.selo}${escapar(pecas.nome)}${pecas.obs}</div>
    ${cor}
    <div class="cartao__precos">${precos}</div>
  </div>`;
}

/** Vitrine: um preço vira o herói em cima, e o outro desce para nota. */
function htmlVitrine(produto, colunas, opcoes, pecas) {
  const cor = pecas.cores
    ? `<div class="cartao__cor">${escapar(pecas.cores)}</div>`
    : '';

  const n = colunas.parcelasDominante;
  const mostrar = colunas.mostrarPrecos ?? 'ambos';
  const ordem = normalizarOrdemPrecos(opcoes.ordemPrecos ?? opcoes.mosaico?.ordem);
  // "Só cartão" ou ordem "cartão em cima": o herói é o preço de cartão, quando o produto tem um.
  const heroiNoCartao =
    (mostrar === 'cartao' || (mostrar === 'ambos' && ordem === 'cartao')) && Boolean(produto.parcelado);
  const heroi = heroiNoCartao
    ? produto.parcelado
    : pecas.precoDe('avista') ?? pecas.precoDe('parcelado');
  const heroiTipo = heroiNoCartao ? 'parcelado' : produto.avista ? 'avista' : 'parcelado';
  const rotuloHeroi = heroiNoCartao
    ? `em até ${produto.parcelado.parcelas ?? n ?? 10}x`
    : 'à vista';

  let nota = '';
  if (mostrar === 'ambos' && heroi) {
    if (heroiNoCartao) {
      const outro = pecas.precoDe('avista');
      if (outro && outro.valor !== heroi.valor) {
        nota = `<div class="cartao__nota cartao__nota--avista">ou ${escapar(formatarValor(outro.valor))} à vista</div>`;
      }
    } else {
      const outro = pecas.precoDe('parcelado');
      if (outro && outro.valor !== heroi.valor) {
        nota = `<div class="cartao__nota cartao__nota--parcelado">ou ${escapar(formatarValor(outro.valor))} em ${
          outro.parcelas ?? n ?? 10
        }x</div>`;
      }
    }
  }

  const centavosMenores = opcoes.centavosMenores === true;
  return `<div class="cartao cartao--vitrine">
    <div class="cartao__nome">${pecas.selo}${escapar(pecas.nome)}${pecas.obs}</div>
    ${cor}
    <div class="cartao__heroi cartao__heroi--${heroiTipo}">
      ${heroi ? htmlValor(heroi.valor, { centavosMenores }) : '—'}
      <span class="cartao__rotulo">${escapar(rotuloHeroi)}</span>
    </div>
    ${nota}
  </div>`;
}

/**
 * Cartão do mosaico: nome no topo; embaixo o preço de dinheiro e, abaixo dele,
 * o de cartão. Produto com um preço só mostra só esse — num cartão com
 * "Dinheiro" e "Cartão" escritos, repetir o mesmo valor nos dois confunde.
 */
function htmlCartaoMosaico(produto, colunas, opcoes, pecas) {
  const mosaico = normalizarMosaico(opcoes.mosaico);
  // "Só dinheiro" / "Só cartão" esconde o outro — quando o produto tem os dois.
  const mostrar = colunas.mostrarPrecos ?? 'ambos';
  const avista = mostrar === 'cartao' && produto.parcelado ? null : produto.avista;
  const parcelado = mostrar === 'avista' && produto.avista ? null : produto.parcelado;
  const cor = pecas.cores ? `<div class="mcard__cor">${escapar(pecas.cores)}</div>` : '';
  const rotuloAvista = (colunas.rotuloAvista ?? { curto: 'Dinheiro / Pix' }).curto;

  const centavosMenores = opcoes.centavosMenores === true;
  const blocoAvista = avista
    ? `<div class="mcard__preco mcard__preco--avista${mosaico.enfase === 'avista' || !parcelado ? ' mcard__preco--forte' : ''}">
        <span class="mcard__rotulo">${escapar(rotuloAvista)}</span>
        <span class="mcard__valor">${htmlValor(avista.valor, { centavosMenores })}</span>
      </div>`
    : '';

  let blocoCartao = '';
  if (parcelado) {
    const forte = mosaico.enfase === 'cartao' || !avista ? ' mcard__preco--forte' : '';
    const n = parcelado.parcelas;
    const parcela = parcelado.valorParcela ?? (n ? Math.round((parcelado.valor / n) * 100) / 100 : null);
    if (mosaico.cartao === 'parcelas' && n && parcela) {
      // Cada produto com o próprio parcelamento (10x, 6x, 3x). O destaque é o
      // valor da parcela: "10x de" pequeno, "94,90" grande — sem cifrão, como
      // o resto do catálogo. O total vai embaixo, miúdo, só para quem
      // procurar — ou some, se pedido.
      const total = mosaico.total
        ? `<span class="mcard__total">Total ${escapar(formatarValor(parcelado.valor))}</span>`
        : '';
      blocoCartao = `<div class="mcard__preco mcard__preco--parcelado mcard__preco--parcelas${forte}">
        <span class="mcard__rotulo">Cartão</span>
        <span class="mcard__parcelas"><span class="mcard__vezes">${n}x de</span> <span class="mcard__parcela">${htmlValor(parcela, { comCentavos: true, centavosMenores })}</span></span>
        ${total}
      </div>`;
    } else {
      blocoCartao = `<div class="mcard__preco mcard__preco--parcelado${forte}">
        <span class="mcard__rotulo">Cartão${n ? ` · até ${n}x` : ''}</span>
        <span class="mcard__valor">${htmlValor(parcelado.valor, { centavosMenores })}</span>
      </div>`;
    }
  }

  const ordem = normalizarOrdemPrecos(opcoes.ordemPrecos ?? opcoes.mosaico?.ordem);
  const precos = blocoAvista || blocoCartao
    ? ordem === 'cartao'
      ? `${blocoCartao}${blocoAvista}`
      : `${blocoAvista}${blocoCartao}`
    : '<div class="mcard__preco mcard__preco--vazio">—</div>';

  // A chave vai no cartão mesmo sem foto: é por ela que a prévia sabe de qual
  // produto é o cartão tocado, para trocar ou pôr a foto.
  const foto = mosaico.foto && typeof opcoes.fotoDe === 'function' ? opcoes.fotoDe(produto) : null;
  const chave = foto?.chave ? ` data-chave="${escapar(foto.chave)}"` : '';
  const blocoFoto = foto?.src
    ? `<div class="mcard__foto"><img src="${escapar(foto.src)}" alt="" /></div>`
    : '';

  return `<div class="mcard${blocoFoto ? ' mcard--foto' : ''}"${chave}>
    ${blocoFoto}
    <div class="mcard__topo">
      <div class="mcard__nome">${pecas.selo}${escapar(pecas.nome)}${pecas.obs}</div>
      ${cor}
    </div>
    <div class="mcard__precos">${precos}</div>
  </div>`;
}

/**
 * Uma linha do mosaico: sempre `colunas` vagas, as que sobram ficam vazias à
 * direita. Com `centralizar`, a linha incompleta põe os cartões no meio — no
 * mesmo tamanho dos outros, só deslocados.
 */
export function htmlLinhaMosaico(cartoes, colunasGrade, { centralizar = false } = {}) {
  const vagas = Math.max(0, colunasGrade - cartoes.length);
  if (centralizar && vagas > 0) {
    return `<div class="mosaico__linha mosaico__linha--centro">${cartoes.join('')}</div>`;
  }
  return `<div class="mosaico__linha">${cartoes.join('')}${'<div class="mcard mcard--vazio"></div>'.repeat(vagas)}</div>`;
}

/** Linha só de vagas: mantém o cartão do mesmo tamanho na última imagem. */
export function htmlLinhaMosaicoVazia() {
  return '<div class="mosaico__linha mosaico__linha--vazia"></div>';
}

/** HTML de uma linha de produto, no layout pedido. */
export function htmlProduto(produto, colunas, opcoes = {}) {
  // Por padrão o catálogo reproduz a palavra como ela veio na lista
  // ("LANÇAMENTO - Redmi 15C"). O selo destacado é opt-in, via `opcoes.selo`,
  // porque inventar um rótulo que o autor não escreveu é decisão dele, não do
  // código. Para sumir de vez existe `--remover`.
  const layout = normalizarLayout(opcoes.layout);
  const pecas = pecasDoProduto(produto, colunas, opcoes);

  if (layout === 'grade') return htmlCartao(produto, colunas, opcoes, pecas);
  if (layout === 'mosaico') return htmlCartaoMosaico(produto, colunas, opcoes, pecas);
  if (layout === 'vitrine') return htmlVitrine(produto, colunas, opcoes, pecas);

  // `tabela` e `duplo` compartilham o desenho da linha; o que muda é a largura,
  // e disso o CSS cuida pelo data-layout da página.
  const nome = `<div class="linha__nome">${pecas.selo}${escapar(pecas.nome)}${pecas.obs}</div>`;
  const cor = colunas.mostrarCor
    ? pecas.cores
      ? `<div class="linha__cor">${escapar(pecas.cores)}</div>`
      : `<div class="linha__cor linha__cor--vazio"></div>`
    : '';
  const centavosMenores = opcoes.centavosMenores === true;
  const precos = colunas.precos
    .map((tipo) => htmlPreco(pecas.precoDe(tipo), tipo, pecas.mostrarParcela, centavosMenores))
    .join('');

  return `<div class="linha grade">${nome}${cor}${precos}</div>`;
}

/** Envolve dois produtos numa linha só, para a paginação medir o par junto. */
export function htmlPar(a, b = '') {
  return `<div class="par">${a}${b || '<div class="par__vazio"></div>'}</div>`;
}

/** HTML de um título de seção. */
export function htmlSecao(titulo, continuacao = false) {
  const cont = continuacao ? `<span class="secao__cont">(continuação)</span>` : '';
  return `<div class="secao">${escapar(titulo)}${cont}</div>`;
}

/** Cabeçalho da página. */
export function htmlCabecalho(catalogo, opcoes = {}) {
  // Cada linha do cabeçalho é substituível e some quando fica vazia. O que vem
  // da lista é ponto de partida, não imposição.
  const titulo = (opcoes.titulo ?? catalogo.titulo ?? '').trim();
  const sobretitulo = (opcoes.sobretitulo ?? 'Lista de produtos').trim();
  const dataTexto = opcoes.mostrarData === false ? '' : (opcoes.data ?? catalogo.data ?? '').trim();
  const subtituloTexto =
    opcoes.mostrarSubtitulo === false ? '' : (opcoes.subtitulo ?? catalogo.subtitulo ?? '').trim();

  const partes = [
    sobretitulo ? `<div class="cabecalho__sobretitulo">${escapar(sobretitulo)}</div>` : '',
    titulo ? `<h1 class="cabecalho__titulo">${escapar(titulo)}</h1>` : '',
    dataTexto ? `<div class="cabecalho__data">${escapar(dataTexto)}</div>` : '',
    subtituloTexto ? `<div class="cabecalho__subtitulo">${escapar(subtituloTexto)}</div>` : '',
  ].filter(Boolean);

  if (partes.length && normalizarAcabamento(opcoes.acabamento) === 'profissional') {
    // Sobretítulo e data numa etiqueta só, em cima; o filete fecha o título.
    const etiqueta = [
      sobretitulo ? `<span class="cabecalho__sobretitulo">${escapar(sobretitulo)}</span>` : '',
      dataTexto ? `<span class="cabecalho__data">${escapar(dataTexto)}</span>` : '',
    ].filter(Boolean);
    return `<header class="cabecalho">${[
      etiqueta.length ? `<div class="cabecalho__etiqueta">${etiqueta.join('<i>·</i>')}</div>` : '',
      titulo ? `<h1 class="cabecalho__titulo">${escapar(titulo)}</h1>` : '',
      subtituloTexto ? `<div class="cabecalho__subtitulo">${escapar(subtituloTexto)}</div>` : '',
      titulo ? '<div class="cabecalho__filete"></div>' : '',
    ].join('')}</header>`;
  }

  // Cabeçalho totalmente vazio não deve reservar espaço nenhum.
  if (!partes.length) return '<header class="cabecalho cabecalho--vazio"></header>';
  return `<header class="cabecalho">${partes.join('')}</header>`;
}

/** Faixa com os nomes das colunas. */
export function htmlRotulos(catalogo, colunas) {
  const parcelado = rotuloParcelado(colunas);
  const avista = colunas.rotuloAvista ?? { titulo: 'Dinheiro', sub: '/ Pix' };
  const celulas = [`<div>Produto</div>`];
  if (colunas.mostrarCor) celulas.push(`<div class="rotulos__preco">Cor</div>`);
  for (const tipo of colunas.precos) {
    celulas.push(
      tipo === 'parcelado'
        ? `<div class="rotulos__preco">${parcelado.titulo}<small>${escapar(parcelado.sub)}</small></div>`
        : `<div class="rotulos__preco">${escapar(avista.titulo)}${avista.sub ? `<small>${escapar(avista.sub)}</small>` : ''}</div>`,
    );
  }
  return `<div class="rotulos grade">${celulas.join('')}</div>`;
}

/** Rodapé com marca e contador de páginas. */
export function htmlRodape(opcoes, numero, total) {
  const marca = opcoes.marca ? escapar(opcoes.marca) : '';
  const contador = total > 1 ? `${numero}/${total}` : '';
  return `<footer class="rodape">
    <span class="rodape__marca">${marca}</span>
    <span class="rodape__pagina">${contador}</span>
  </footer>`;
}

/**
 * Uma página completa.
 *
 * @param {Object} params
 * @param {import('../model/schema.js').Catalogo} params.catalogo
 * @param {string[]} params.blocos HTML já pronto das linhas/seções
 * @param {number} params.numero
 * @param {number} params.total
 * @param {number} params.escala
 */
export function htmlPagina({ catalogo, colunas, blocos, numero, total, escala, opcoes = {} }) {
  const margens = normalizarMargens(opcoes.margens);
  const profissional = normalizarAcabamento(opcoes.acabamento) === 'profissional';
  const caixaPedida = normalizarCaixaPreco(opcoes.caixaPreco);
  // No profissional sempre há uma caixa: a pedida, ou a do preço principal.
  const caixaAutomatica = profissional && !caixaPedida.ativa;
  const caixa = caixaAutomatica
    ? { ...caixaPedida, ativa: true, alvo: alvoDaCaixa(opcoes), formato: 'tema', cor: '' }
    : caixaPedida;
  const ordemPrecos = normalizarOrdemPrecos(opcoes.ordemPrecos ?? opcoes.mosaico?.ordem);
  const sobrescritas = { ...varsMarcador(opcoes.tema), ...varsCaixaPreco(opcoes.tema, caixa), ...opcoes.varsExtras };
  const estilo = [
    varsCss(opcoes.tema, sobrescritas),
    `--escala:${escala}`,
    // O cabeçalho encolhe bem menos que a tabela: numa lista longa a tabela
    // fica compacta, mas o título continua sendo a chamada do story.
    `--escala-cabecalho:${escalaCabecalho(escala).toFixed(4)}`,
    profissional ? `--sombra-cartao:rgba(0,0,0,${tomDoTema(opcoes.tema) === 'claro' ? 0.1 : 0.34})` : '',
    opcoes.fundo ? `--fundo:${opcoes.fundo}` : '',
    opcoes.veu ? `--foto-veu:${opcoes.veu}` : '',
    `--margem-topo:${margens.topo}px`,
    `--margem-lateral:${margens.lateral}px`,
    `--margem-base:${margens.base}px`,
    normalizarLayout(opcoes.layout) === 'mosaico'
      ? `--mosaico-colunas:${normalizarMosaico(opcoes.mosaico).colunas}`
      : '',
  ]
    .filter(Boolean)
    .join(';');

  // A foto entra como camada de fundo da página inteira, não como imagem de um
  // produto específico. O véu por cima é o que mantém o texto legível.
  const foto = opcoes.fundoImagem
    ? `<div class="pagina__foto" style="background-image:url('${String(opcoes.fundoImagem).replace(
        /'/g,
        "\\'",
      )}')"></div>`
    : '';

  const alinhar = normalizarAlinhamento({ ...opcoes.alinhar, nome: alinharNome(opcoes) });
  // O tratamento do título vem do tema. Seletor CSS não lê custom property,
  // por isso viaja como atributo.
  const cabecalho = profissional ? 'simples' : obterTema(opcoes.tema).cabecalho ?? 'simples';

  return `<article class="pagina" style="${estilo}"
    data-cores="${colunas.mostrarCor ? 'sim' : 'nao'}"
    data-precos="${colunas.precos.length}"
    data-alinha-nome="${alinhar.nome}"
    data-alinha-cor="${alinhar.cor}"
    data-alinha-preco="${alinhar.preco}"
    data-layout="${normalizarLayout(opcoes.layout)}"
    data-mosaico-disposicao="${normalizarMosaico(opcoes.mosaico).disposicao}"
    data-mosaico-contorno="${normalizarMosaico(opcoes.mosaico).contorno ? 'sim' : 'nao'}"
    data-mosaico-foto="${posicaoDaFoto(opcoes.mosaico)}"
    data-acabamento="${profissional ? 'profissional' : 'classico'}"
    data-caixa-auto="${caixaAutomatica ? 'sim' : 'nao'}"
    data-caixa-preco="${caixa.ativa ? caixa.alvo : 'tema'}"
    data-caixa-formato="${caixa.ativa ? caixa.formato : 'tema'}"
    data-ordem-precos="${ordemPrecos}"
    data-centavos-menores="${opcoes.centavosMenores === true ? 'sim' : 'nao'}"
    data-cabecalho="${cabecalho}"
    data-pagina="${numero}">
    ${foto}
    <div class="pagina__brilho"></div>
    ${htmlCabecalho(catalogo, opcoes)}
    ${['grade', 'vitrine', 'mosaico'].includes(normalizarLayout(opcoes.layout))
      ? '' // O cartão traz o rótulo do preço dentro de si.
      : htmlRotulos(catalogo, colunas)}
    <div class="corpo">${blocos.join('')}</div>
    ${htmlRodape(opcoes, numero, total)}
  </article>`;
}
