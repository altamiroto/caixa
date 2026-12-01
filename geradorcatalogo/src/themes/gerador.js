/**
 * Gerador de paletas.
 *
 * Escrever cem temas à mão daria cem chances de errar contraste. Aqui a paleta
 * é *construída*: as cores de fundo saem de uma receita por família, e cada
 * tinta é calculada com `tintaSobre`, que caminha a luminosidade até fechar a
 * razão de contraste exigida. Um tema gerado nasce legível — o teste de
 * contraste só confirma.
 *
 * Três eixos de variação:
 *   - matiz (0-360), que dá a cor;
 *   - família, que dá o clima (escuro, claro, clássico, vibrante);
 *   - estilo, que dá a forma da linha (cápsula, plano, contorno, bloco).
 */

import {
  hsl,
  hslParaRgb,
  compor,
  tintaSobre,
  luminancia,
  luminosidadeDeFundo,
} from './cor.js';

/*
 * Alvos um pouco acima do que o teste cobra (4.5 e 3.0). A folga absorve o
 * arredondamento da conversão e evita paleta que passa raspando.
 */
const FORTE = 5.0;
const SUAVE = 3.4;

export const FAMILIAS = ['escuro', 'claro', 'classico', 'vibrante'];
export const ESTILOS = ['capsula', 'plano', 'contorno', 'bloco'];

/*
 * Geometria do fundo. Muda só *como* as paradas de cor são arranjadas, nunca
 * a luminosidade delas — é isso que permite variar a aparência sem refazer a
 * conta de contraste: a parada mais difícil continua a mesma.
 */
export const GEOMETRIAS = ['diagonal', 'vertical', 'radial', 'malha', 'conico', 'canto'];

/** Camada decorativa por cima do fundo. Alfa baixo de propósito. */
export const TEXTURAS = ['limpa', 'brilho', 'pontos', 'listras', 'grade', 'aurora'];

/** Tratamento do bloco de título. */
export const CABECALHOS = ['simples', 'faixa', 'sublinhado', 'moldura'];

/** Forma da linha. Não mexe em cor — só em raio, preenchimento e borda. */
const RECEITA_ESTILO = {
  capsula: { raio: 1.7, alfaA: 0.1, alfaB: 0.04, borda: 0.08, deltaClaro: 6 },
  plano: { raio: 0.2, alfaA: 0.085, alfaB: 0.03, borda: 0.14, deltaClaro: 5 },
  contorno: { raio: 1.0, alfaA: 0.035, alfaB: 0.015, borda: 0.34, deltaClaro: 2 },
  bloco: { raio: 0.45, alfaA: 0.13, alfaB: 0.055, borda: 0.05, deltaClaro: 8 },
};

/** Nomes de matiz em português, para o tema ter rótulo legível. */
const NOMES_MATIZ = [
  [0, 'Vermelho'], [18, 'Coral'], [32, 'Laranja'], [45, 'Âmbar'], [55, 'Dourado'],
  [65, 'Amarelo'], [82, 'Lima'], [100, 'Verde-limão'], [120, 'Verde'], [145, 'Esmeralda'],
  [165, 'Turquesa'], [182, 'Ciano'], [196, 'Azul-piscina'], [210, 'Azul-céu'],
  [224, 'Azul'], [240, 'Anil'], [255, 'Índigo'], [270, 'Violeta'], [285, 'Roxo'],
  [303, 'Púrpura'], [318, 'Magenta'], [332, 'Rosa'], [345, 'Framboesa'], [355, 'Carmim'],
];

const NOME_FAMILIA = {
  escuro: 'escuro',
  claro: 'claro',
  classico: 'clássico',
  vibrante: 'vibrante',
};

export function nomeDaMatiz(h) {
  const matiz = ((h % 360) + 360) % 360;
  let melhor = NOMES_MATIZ[0];
  let menor = 360;
  for (const entrada of NOMES_MATIZ) {
    const d = Math.min(Math.abs(matiz - entrada[0]), 360 - Math.abs(matiz - entrada[0]));
    if (d < menor) {
      menor = d;
      melhor = entrada;
    }
  }
  return melhor[1];
}

/** Fundo, linhas e acento de cada família. O resto é derivado disso. */
function receitaFamilia(familia, h, estilo) {
  const e = RECEITA_ESTILO[estilo];

  if (familia === 'claro') {
    return {
      paradas: [hsl(h, 55, 97), hsl(h, 45, 93), hsl(h, 50, 96)],
      // A parada mais escura é a que aperta o texto escuro.
      base: hslParaRgb(h, 45, 93),
      linhaA: hsl(h, 40, 99),
      linhaB: hsl(h, 34, 100 - e.deltaClaro - 1),
      borda: `rgba(0,0,0,${(e.borda * 0.55).toFixed(3)})`,
      acento: (h + 8) % 360,
      escura: false,
      veu: 'linear-gradient(180deg, rgba(255,255,255,.92) 0%, rgba(255,255,255,.84) 50%, rgba(255,255,255,.94) 100%)',
    };
  }

  if (familia === 'classico') {
    // Fundo profundo e pouco saturado, com acento metálico dourado — a
    // combinação que os temas clássicos curados já usavam.
    return {
      paradas: [hsl(h, 32, 11), hsl(h, 34, 18), hsl(h, 30, 9)],
      base: hslParaRgb(h, 34, 18),
      linhaA: `rgba(255,255,255,${e.alfaA.toFixed(3)})`,
      linhaB: `rgba(255,255,255,${e.alfaB.toFixed(3)})`,
      borda: `rgba(212,175,55,${(e.borda * 1.6).toFixed(3)})`,
      acento: 43,
      escura: true,
      veu: 'linear-gradient(180deg, rgba(8,8,12,.88) 0%, rgba(8,8,12,.76) 50%, rgba(8,8,12,.92) 100%)',
    };
  }

  if (familia === 'vibrante') {
    return {
      paradas: [hsl(h, 62, 13), hsl(h, 58, 22), hsl(h, 65, 11)],
      base: hslParaRgb(h, 58, 22),
      linhaA: `rgba(255,255,255,${e.alfaA.toFixed(3)})`,
      linhaB: `rgba(255,255,255,${e.alfaB.toFixed(3)})`,
      borda: `rgba(255,255,255,${(e.borda * 1.3).toFixed(3)})`,
      acento: (h + 165) % 360,
      escura: true,
      veu: 'linear-gradient(180deg, rgba(6,8,16,.88) 0%, rgba(6,8,16,.76) 50%, rgba(6,8,16,.92) 100%)',
    };
  }

  // escuro (padrão)
  return {
    paradas: [hsl(h, 44, 10), hsl(h + 14, 40, 18), hsl(h, 46, 8)],
    base: hslParaRgb(h + 14, 40, 18),
    linhaA: `rgba(255,255,255,${e.alfaA.toFixed(3)})`,
    linhaB: `rgba(255,255,255,${e.alfaB.toFixed(3)})`,
    borda: `rgba(255,255,255,${e.borda.toFixed(3)})`,
    acento: (h + 22) % 360,
    escura: true,
    veu: 'linear-gradient(180deg, rgba(6,10,20,.88) 0%, rgba(6,10,20,.76) 50%, rgba(6,10,20,.92) 100%)',
  };
}

/**
 * Monta o fundo arranjando as mesmas paradas de cor de formas diferentes.
 *
 * As luminosidades vêm prontas da receita da família e não são tocadas aqui:
 * a geometria muda o desenho, não o contraste.
 */
function montarFundo(geometria, [a, b, c]) {
  switch (geometria) {
    case 'vertical':
      return `linear-gradient(180deg, ${a} 0%, ${b} 52%, ${c} 100%)`;
    case 'radial':
      return `radial-gradient(120% 90% at 50% 8%, ${b} 0%, ${a} 55%, ${c} 100%)`;
    case 'malha':
      // Dois gradientes com alfa sobre uma base sólida: o encontro deles cria
      // uma variação que nenhum gradiente único produz.
      return (
        `radial-gradient(80% 60% at 12% 8%, ${b}cc 0%, transparent 60%), ` +
        `radial-gradient(85% 65% at 88% 92%, ${a}cc 0%, transparent 62%), ${c}`
      );
    case 'conico':
      return `conic-gradient(from 210deg at 30% 12%, ${a} 0deg, ${b} 140deg, ${c} 260deg, ${a} 360deg)`;
    case 'canto':
      return `linear-gradient(135deg, ${b} 0%, ${a} 45%, ${c} 100%)`;
    case 'diagonal':
    default:
      return `linear-gradient(165deg, ${a} 0%, ${b} 50%, ${c} 100%)`;
  }
}

/**
 * Camada decorativa sobre o fundo.
 *
 * O alfa é baixo de propósito: a textura fica atrás do conteúdo e não pode
 * mexer no contraste que o resto do gerador provou. Acima de ~0.08 ela já
 * começa a competir com o texto.
 */
function montarTextura(textura, h, acento, escura) {
  const tom = escura ? '255,255,255' : '0,0,0';
  const forte = escura ? 0.05 : 0.035;
  const realce = hsl(acento, escura ? 85 : 65, escura ? 60 : 45);

  switch (textura) {
    case 'pontos':
      return (
        `radial-gradient(rgba(${tom},${forte}) 1.2px, transparent 1.3px) 0 0/22px 22px, ` +
        `radial-gradient(circle at 80% 8%, ${realce}22, transparent 55%)`
      );
    case 'listras':
      return (
        `repeating-linear-gradient(135deg, rgba(${tom},${forte}) 0 2px, transparent 2px 14px), ` +
        `radial-gradient(circle at 18% 88%, ${realce}22, transparent 55%)`
      );
    case 'grade':
      return (
        `repeating-linear-gradient(0deg, rgba(${tom},${forte}) 0 1px, transparent 1px 34px), ` +
        `repeating-linear-gradient(90deg, rgba(${tom},${forte}) 0 1px, transparent 1px 34px)`
      );
    case 'aurora':
      return (
        `radial-gradient(60% 40% at 15% 5%, ${realce}33, transparent 60%), ` +
        `radial-gradient(55% 45% at 85% 95%, ${hsl((acento + 60) % 360, 80, 58)}2b, transparent 62%)`
      );
    case 'limpa':
      return 'none';
    case 'brilho':
    default:
      return `radial-gradient(circle at 80% 10%, ${realce}2e, transparent 55%)`;
  }
}

function comoRgb(valor, base) {
  if (typeof valor === 'string' && valor.startsWith('rgba')) {
    const [r, g, b, a] = valor
      .slice(valor.indexOf('(') + 1, valor.lastIndexOf(')'))
      .split(/[,\s/]+/)
      .filter(Boolean)
      .map(Number);
    return compor({ r, g, b, a }, base);
  }
  if (typeof valor === 'string' && valor.startsWith('#')) {
    const h = valor.slice(1);
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: 1 };
  }
  return base;
}

/**
 * Monta um tema completo.
 *
 * @param {Object} spec
 * @param {number} spec.matiz 0-360
 * @param {'escuro'|'claro'|'classico'|'vibrante'} [spec.familia]
 * @param {'capsula'|'plano'|'contorno'|'bloco'} [spec.estilo]
 * @param {string} [spec.id]
 * @param {string} [spec.nome]
 * @param {string} [spec.grupo]
 * @returns {import('./temas.js').Tema}
 */
export function gerarTema({
  matiz,
  familia = 'escuro',
  estilo = 'capsula',
  geometria = 'diagonal',
  textura = 'brilho',
  cabecalho = 'simples',
  id,
  nome,
  grupo,
}) {
  const h = ((Math.round(matiz) % 360) + 360) % 360;
  const fam = FAMILIAS.includes(familia) ? familia : 'escuro';
  const est = ESTILOS.includes(estilo) ? estilo : 'capsula';
  const geo = GEOMETRIAS.includes(geometria) ? geometria : 'diagonal';
  const tex = TEXTURAS.includes(textura) ? textura : 'brilho';
  const cab = CABECALHOS.includes(cabecalho) ? cabecalho : 'simples';
  const r = receitaFamilia(fam, h, est);
  const acc = r.acento;
  const escura = r.escura;

  // Fundos efetivos das duas faixas de linha, já compostos sobre a página.
  const fundoA = comoRgb(r.linhaA, r.base);
  const fundoB = comoRgb(r.linhaB, r.base);
  // A faixa mais difícil é a de luminância mais próxima da tinta que virá.
  const faixaDificil = escura
    ? (luminancia(fundoA) > luminancia(fundoB) ? fundoA : fundoB)
    : (luminancia(fundoA) < luminancia(fundoB) ? fundoA : fundoB);

  const rumo = escura ? 'claro' : 'escuro';
  const lTinta = escura ? 95 : 20;
  const lSuave = escura ? 72 : 42;

  const linhaTinta = tintaSobre(h, 16, lTinta, faixaDificil, FORTE, rumo);
  const linhaTintaSuave = tintaSobre(h, 20, lSuave, faixaDificil, SUAVE, rumo);
  const tinta = tintaSobre(h, 14, lTinta, r.base, FORTE, rumo);
  const tintaSuave = tintaSobre(h, 22, lSuave, r.base, SUAVE, rumo);
  const titulo = tintaSobre(h, escura ? 8 : 62, escura ? 99 : 30, r.base, SUAVE, rumo);

  /*
   * Faixa de seção, preço à vista e selo são cápsulas de acento com texto
   * claro por cima. Aqui a tinta não pode ceder — já é branca —, então quem
   * se ajusta é o fundo: em matiz amarela ou verde, branco sobre o acento na
   * luminosidade "bonita" não fecha 4.5, e escurecer o fundo é a única saída.
   */
  const BRANCO = { r: 255, g: 255, b: 255 };

  const secaoSat = escura ? 62 : 56;
  const secaoLClara = luminosidadeDeFundo(acc, secaoSat, escura ? 42 : 38, BRANCO, FORTE, 'escuro');
  const secaoFundo = `linear-gradient(90deg, ${hsl(acc, secaoSat - 4, secaoLClara - 8)}, ${hsl(acc, secaoSat, secaoLClara)})`;
  const secaoTinta = tintaSobre(acc, 16, 98, hslParaRgb(acc, secaoSat, secaoLClara), FORTE, 'claro');

  // Preço à vista: o elemento mais visível do catálogo, sempre em cápsula cheia.
  const avistaSat = escura ? 70 : 60;
  const avistaLClara = luminosidadeDeFundo(acc, avistaSat, escura ? 50 : 42, BRANCO, SUAVE, 'escuro');
  const precoAvistaFundo = `linear-gradient(180deg, ${hsl(acc, avistaSat, avistaLClara)}, ${hsl(acc, avistaSat + 4, avistaLClara - 12)})`;
  const precoAvistaTinta = tintaSobre(acc, 12, 98, hslParaRgb(acc, avistaSat, avistaLClara), SUAVE, 'claro');

  // Preço parcelado: discreto, sobre a própria linha.
  const parceladoFundo = escura ? 'rgba(255,255,255,.08)' : 'transparent';
  const parceladoBase = escura ? comoRgb(parceladoFundo, r.base) : r.base;
  const precoParceladoTinta = tintaSobre(h, 16, lTinta, parceladoBase, SUAVE, rumo);

  const pilulaFundoRgb = hslParaRgb(h, escura ? 42 : 40, escura ? 26 : 88);
  const pilulaFundo = hsl(h, escura ? 42 : 40, escura ? 26 : 88);
  const pilulaTinta = tintaSobre(h, 26, escura ? 92 : 22, pilulaFundoRgb, FORTE, rumo);

  const seloMatiz = (acc + 180) % 360;
  const seloL = luminosidadeDeFundo(seloMatiz, 62, escura ? 46 : 40, BRANCO, FORTE, 'escuro');
  const seloFundo = hsl(seloMatiz, 62, seloL);
  const seloTinta = tintaSobre(seloMatiz, 14, 98, hslParaRgb(seloMatiz, 62, seloL), FORTE, 'claro');

  const identificador = id ?? `${fam}-${h}-${est}-${geo}-${tex}`;
  const rotulo = nome ?? `${nomeDaMatiz(h)} ${NOME_FAMILIA[fam]}`;

  return {
    id: identificador,
    nome: rotulo,
    grupo: grupo ?? `Gerados · ${NOME_FAMILIA[fam][0].toUpperCase()}${NOME_FAMILIA[fam].slice(1)}s`,
    origem: 'gerado',
    matiz: h,
    familia: fam,
    estilo: est,
    geometria: geo,
    textura: tex,
    cabecalho: cab,
    vars: {
      '--fundo': montarFundo(geo, r.paradas),
      '--fundo-brilho': montarTextura(tex, h, acc, escura),
      '--foto-veu': r.veu,
      '--tinta': tinta,
      '--tinta-suave': tintaSuave,
      '--destaque': hsl(acc, escura ? 80 : 62, escura ? 62 : 42),
      '--titulo': titulo,
      '--titulo-realce': hsl(acc, escura ? 82 : 60, escura ? 66 : 40),
      '--secao-fundo': secaoFundo,
      '--secao-tinta': secaoTinta,
      '--linha-tinta': linhaTinta,
      '--linha-tinta-suave': linhaTintaSuave,
      '--linha-a': r.linhaA,
      '--linha-b': r.linhaB,
      '--linha-borda': r.borda,
      '--pilula-fundo': pilulaFundo,
      '--pilula-tinta': pilulaTinta,
      '--preco-parcelado-fundo': parceladoFundo,
      '--preco-parcelado-tinta': precoParceladoTinta,
      '--preco-avista-fundo': precoAvistaFundo,
      '--preco-avista-tinta': precoAvistaTinta,
      '--selo-fundo': seloFundo,
      '--selo-tinta': seloTinta,
      '--rodape-tinta': escura ? 'rgba(255,255,255,.5)' : tintaSuave,
      '--raio-mult': String(RECEITA_ESTILO[est].raio),
      '--cabecalho-estilo': cab,
    },
  };
}

/**
 * Catálogo fixo de temas gerados.
 *
 * 26 matizes espaçadas de ~13.8° cobrem o círculo sem repetir cor perceptível;
 * cruzadas com as quatro famílias dão 104 temas. O estilo alterna para que
 * vizinhos na lista não pareçam o mesmo tema em outra cor.
 */
export function catalogoGerado({ matizes = 48 } = {}) {
  const temas = [];
  for (let i = 0; i < matizes; i += 1) {
    const h = Math.round((i * 360) / matizes);
    FAMILIAS.forEach((familia, j) => {
      const n = i * FAMILIAS.length + j;
      /*
       * Cada eixo anda num ciclo de tamanho diferente (4, 6, 6, 4). Como os
       * períodos não coincidem, dois temas vizinhos na lista nunca são o mesmo
       * desenho em outra cor — que era a queixa da versão anterior, em que só
       * a matiz mudava de verdade.
       */
      temas.push(
        gerarTema({
          matiz: h,
          familia,
          estilo: ESTILOS[n % ESTILOS.length],
          geometria: GEOMETRIAS[n % GEOMETRIAS.length],
          textura: TEXTURAS[(n + 2) % TEXTURAS.length],
          cabecalho: CABECALHOS[n % CABECALHOS.length],
        }),
      );
    });
  }
  return temas;
}

/*
 * Ângulo áureo: passos sucessivos nunca caem perto de uma matiz já usada, o que
 * dá a sensação de "sempre diferente" que uma matiz puramente aleatória não
 * garante — sorteio uniforme repete vizinhança com frequência incômoda.
 */
const ANGULO_AUREO = 137.508;

/** Embaralha um inteiro (hash de 32 bits): o mesmo número dá sempre o mesmo resultado. */
function misturar(n, sal) {
  let x = (Math.imul(n | 0, 0x9e3779b1) ^ Math.imul(sal + 1, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

/*
 * Valor de um eixo (estilo, família, geometria...) no sorteio número `contador`.
 *
 * Um passeio: cada sorteio anda 1 a n-1 casas a partir do anterior, num passo
 * embaralhado. Nunca repete o valor do sorteio anterior, e — o que importa —
 * não entra em compasso com o número de listas. Com ciclo fixo (`contador % 4`)
 * quem gera 4 listas por vez via a Lista 1 sempre com o mesmo formato, e com 2
 * listas só metade dos formatos aparecia em cada uma.
 */
function passeio(contador, n, sal) {
  if (n <= 1) return 0;
  const ate = Math.abs(Math.trunc(Number(contador) || 0)) % 100000;
  let v = misturar(0, sal) % n;
  for (let i = 1; i <= ate; i += 1) v = (v + 1 + (misturar(i, sal) % (n - 1))) % n;
  return v;
}

/** Distância entre duas matizes no círculo, de 0 a 180 graus. */
export function distanciaDeMatiz(a, b) {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

/**
 * Sorteia um tema inédito.
 *
 * `contador` faz a matiz avançar pelo ângulo áureo; guarde-o entre execuções
 * para que cada catálogo do dia saia com cor claramente distinta do anterior.
 *
 * @param {Object} [opcoes]
 * @param {number} [opcoes.contador] Quantos sorteios já houve
 * @param {number[]} [opcoes.evitar] Matizes recentes a manter distância
 * @param {string[]} [opcoes.familias] Restringe as famílias sorteadas
 * @returns {import('./temas.js').Tema}
 */
export function sortearTema({ contador = 0, evitar = [], familias = FAMILIAS } = {}) {
  const disponiveis = familias.filter((f) => FAMILIAS.includes(f));
  const lista = disponiveis.length ? disponiveis : FAMILIAS;

  /*
   * O ângulo áureo já garante o que mais importa: sorteios consecutivos ficam
   * a 137° um do outro. `evitar` é ajuste fino sobre isso, não substituto —
   * exigir 40° de folga de seis matizes seria pedir 480° num círculo de 360, e
   * a busca degenerava justamente aproximando cores vizinhas.
   */
  const ultima = evitar.length ? evitar[evitar.length - 1] : null;
  let matiz = (contador * ANGULO_AUREO) % 360;

  for (let i = 0; i < 6; i += 1) {
    if (!evitar.some((m) => distanciaDeMatiz(matiz, m) < 25)) break;
    const tentativa = (matiz + ANGULO_AUREO) % 360;
    // Desviar para perto da cor imediatamente anterior é pior que a colisão
    // antiga que estávamos tentando evitar.
    if (ultima !== null && distanciaDeMatiz(tentativa, ultima) < 40) break;
    matiz = tentativa;
  }

  // Cada eixo no seu passeio: o formato das caixas (cápsula, plano, contorno,
  // bloco), a família, o desenho do fundo, a textura e o cabeçalho mudam a
  // cada sorteio, sem repetir o anterior, tenha a pessoa uma lista ou quatro.
  const estilo = ESTILOS[passeio(contador, ESTILOS.length, 1)];
  const familia = lista[passeio(contador, lista.length, 2)];
  const geometria = GEOMETRIAS[passeio(contador, GEOMETRIAS.length, 3)];
  const textura = TEXTURAS[passeio(contador, TEXTURAS.length, 4)];
  const cabecalho = CABECALHOS[passeio(contador, CABECALHOS.length, 5)];

  const tema = gerarTema({
    matiz,
    familia,
    estilo,
    geometria,
    textura,
    cabecalho,
    id: `sorteado-${Math.round(matiz)}-${familia}-${estilo}-${geometria}-${textura}`,
    grupo: 'Sorteado',
  });
  tema.origem = 'sorteado';
  return tema;
}
