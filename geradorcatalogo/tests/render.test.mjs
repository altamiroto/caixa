/**
 * Testes das opções de apresentação: remoção de palavras, alinhamento por
 * coluna e margens da página.
 *
 * São opções que o usuário escolhe na hora, então erram silenciosamente: um
 * alinhamento inválido viraria o padrão sem avisar, uma margem fora de faixa
 * empurraria o conteúdo para fora da imagem.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { removerTermos, listaDeTermos } from '../src/render/limpeza.js';
import {
  normalizarAlinhamento,
  normalizarMargens,
  MARGENS,
  ALINHAMENTO_PADRAO,
  htmlPagina,
  htmlProduto,
  htmlCabecalho,
  htmlPar,
  definirColunas,
  ehDuasColunas,
  htmlRotulos,
  normalizarMosaico,
  MOSAICO_PADRAO,
  normalizarLayout,
  normalizarOrdemPrecos,
  normalizarCaixaPreco,
  CAIXA_PRECO_PADRAO,
  varsCaixaPreco,
  htmlValor,
} from '../src/render/template.js';
import { piorRazao, baseOpaca } from './contraste.mjs';
import { TEMAS, sortearTema } from '../src/themes/temas.js';

const catalogoFalso = {
  titulo: 'Teste',
  subtitulo: '',
  data: '07/08/26',
  emoji: '',
  secoes: [],
  avisos: [],
  resumo: { totalProdutos: 0, temCores: true, temObservacao: false, temAvista: true, temParcelado: true },
};

test('listaDeTermos aceita vírgula, quebra de linha e array', () => {
  assert.deepEqual(listaDeTermos('Smart TV, LANÇAMENTO'), ['Smart TV', 'LANÇAMENTO']);
  assert.deepEqual(listaDeTermos('a\nb'), ['a', 'b']);
  assert.deepEqual(listaDeTermos([' x ', '', 'y']), ['x', 'y']);
  assert.deepEqual(listaDeTermos(''), []);
  assert.deepEqual(listaDeTermos(undefined), []);
});

test('removerTermos ignora acento e caixa', () => {
  assert.equal(removerTermos('LANÇAMENTO - Redmi 15C', 'lancamento'), 'Redmi 15C');
  assert.equal(removerTermos('Lançamento Redmi', 'LANÇAMENTO'), 'Redmi');
  assert.equal(removerTermos('Relógio Xiaomi', 'relogio'), 'Xiaomi');
});

test('removerTermos casa palavra inteira, não pedaço', () => {
  // "TV" não pode comer o "TV" de dentro de "TVS" nem de "Smart".
  assert.equal(removerTermos('TVS e TV Box', 'TV'), 'TVS e Box');
  assert.equal(removerTermos('Notebook', 'note'), 'Notebook');
});

test('removerTermos aceita frase e tolera espaçamento', () => {
  assert.equal(
    removerTermos('Smart TV 32" Philco Roku TV', 'Smart TV'),
    '32" Philco Roku TV',
  );
  assert.equal(removerTermos('Smart   TV 40"', 'Smart TV'), '40"');
});

test('removerTermos costura o que sobra', () => {
  assert.equal(removerTermos('Tomada/Carregador Turbo 45w', 'Tomada/Carregador'), 'Turbo 45w');
  assert.equal(removerTermos('Fone Bluetooth M10', 'Fone Bluetooth'), 'M10');
  // Não sobra separador solto nem espaço duplo.
  assert.equal(removerTermos('A - LANÇAMENTO - B', 'LANÇAMENTO'), 'A - B');
  assert.equal(removerTermos('X (LANÇAMENTO) Y', 'LANÇAMENTO'), 'X Y');
});

test('removerTermos não estraga o nome quando nada casa', () => {
  const nome = 'Xiaomi POCO X7 PRO 5G 8/256GB';
  assert.equal(removerTermos(nome, 'Samsung'), nome);
  assert.equal(removerTermos(nome, ''), nome);
});

test('removerTermos com vários termos e ocorrências repetidas', () => {
  assert.equal(
    removerTermos('Smart TV Samsung Smart TV 43"', 'Smart TV'),
    'Samsung 43"',
  );
  assert.equal(removerTermos('Fone Bluetooth Xiaomi Buds', 'Fone,Bluetooth'), 'Xiaomi Buds');
});

test('normalizarAlinhamento recusa valor inválido em vez de aceitar calado', () => {
  assert.deepEqual(normalizarAlinhamento({}), ALINHAMENTO_PADRAO);
  assert.deepEqual(normalizarAlinhamento(), ALINHAMENTO_PADRAO);
  assert.equal(normalizarAlinhamento({ nome: 'direita' }).nome, 'direita');
  assert.equal(normalizarAlinhamento({ nome: 'meio' }).nome, ALINHAMENTO_PADRAO.nome);
  assert.equal(normalizarAlinhamento({ preco: 'esquerda' }).preco, 'esquerda');
});

test('normalizarMargens aplica preset, sobrescrita e limite', () => {
  assert.deepEqual(normalizarMargens(), MARGENS.padrao);
  assert.deepEqual(normalizarMargens({ preset: 'stories' }), MARGENS.stories);

  // Sobrescrita pontual sobre o preset.
  const m = normalizarMargens({ preset: 'stories', lateral: 100 });
  assert.equal(m.lateral, 100);
  assert.equal(m.topo, MARGENS.stories.topo);

  // Valor absurdo ou inválido cai no do preset.
  assert.equal(normalizarMargens({ topo: 9999 }).topo, MARGENS.padrao.topo);
  assert.equal(normalizarMargens({ topo: -10 }).topo, MARGENS.padrao.topo);
  assert.equal(normalizarMargens({ topo: 'abc' }).topo, MARGENS.padrao.topo);
  assert.equal(normalizarMargens({ topo: 0 }).topo, 0);
});

test('a margem de stories reserva bem mais que o padrão', () => {
  const gasto = (m) => m.topo + m.base;
  assert.ok(
    gasto(MARGENS.stories) > gasto(MARGENS.padrao) * 4,
    'o preset de stories precisa reservar a faixa da interface do app',
  );
});

test('htmlPagina publica alinhamento e margens no HTML', () => {
  const colunas = definirColunas(catalogoFalso);
  const html = htmlPagina({
    catalogo: catalogoFalso,
    colunas,
    blocos: [],
    numero: 1,
    total: 1,
    escala: 1,
    opcoes: { alinhar: { nome: 'direita' }, margens: { preset: 'stories' } },
  });

  assert.match(html, /data-alinha-nome="direita"/);
  assert.match(html, /data-alinha-cor="centro"/);
  assert.match(html, new RegExp(`--margem-topo:${MARGENS.stories.topo}px`));
  assert.match(html, new RegExp(`--margem-base:${MARGENS.stories.base}px`));
});

test('htmlProduto aplica a remoção sem tocar no modelo', () => {
  const produto = {
    nome: 'Smart TV 32" Philco',
    cores: [],
    observacao: '',
    lancamento: false,
    emoji: '',
    avista: { valor: 885, tipo: 'avista', parcelas: null, valorParcela: null, rotulo: '', bruto: '' },
    parcelado: null,
    bruto: [],
    avisos: [],
  };
  const colunas = definirColunas(catalogoFalso);

  const html = htmlProduto(produto, colunas, { remover: 'Smart TV' });
  assert.match(html, /32&quot; Philco/, 'o nome escapado tem que sobreviver à remoção');
  assert.doesNotMatch(html, /Smart TV/);

  // O modelo continua íntegro: a remoção é só de apresentação.
  assert.equal(produto.nome, 'Smart TV 32" Philco');
});

test('o preço repetido na coluna Dinheiro não leva o parcelamento junto', () => {
  const produto = {
    nome: 'Fone Bluetooth M10',
    cores: [],
    observacao: '',
    lancamento: false,
    emoji: '',
    avista: null,
    parcelado: {
      valor: 34.99,
      tipo: 'parcelado',
      parcelas: 3,
      valorParcela: 11.66,
      rotulo: 'cartão',
      bruto: '',
    },
    bruto: [],
    avisos: [],
  };
  const colunas = definirColunas(catalogoFalso);

  /*
   * Só existe preço de cartão, então ele é repetido do lado do dinheiro em vez
   * de deixar um traço. Mas "3x 11,66" embaixo de "Dinheiro / Pix" anuncia um
   * parcelamento que não existe — a sublinha fica só na coluna do cartão.
   */
  const html = htmlProduto(produto, colunas, { mostrarParcela: true });
  const avista = html.match(/linha__preco--avista[^>]*>(.*?)<\/div>/s)?.[1] ?? '';
  const parcelado = html.match(/linha__preco--parcelado[^>]*>(.*?)<\/div>/s)?.[1] ?? '';

  assert.match(parcelado, /3x 11,66/, 'a coluna do cartão perdeu a parcela');
  assert.match(avista, /34,99/);
  assert.doesNotMatch(avista, /3x/, 'parcelamento anunciado na coluna do dinheiro');
});

test('remover tudo do nome não deixa a linha sem identificação', () => {
  const produto = {
    nome: 'Smart TV',
    cores: [],
    observacao: '',
    lancamento: false,
    emoji: '',
    avista: { valor: 10, tipo: 'avista', parcelas: null, valorParcela: null, rotulo: '', bruto: '' },
    parcelado: null,
    bruto: [],
    avisos: [],
  };
  const html = htmlProduto(produto, definirColunas(catalogoFalso), { remover: 'Smart TV' });
  assert.match(html, /Smart TV/, 'sobrando vazio, o nome original tem que voltar');
});

// ---------------------------------------------------------------- cabeçalho e selo

const produtoLancamento = () => ({
  nome: 'Redmi 15C 4/128GB',
  cores: [],
  observacao: '',
  lancamento: true,
  marcador: 'LANÇAMENTO',
  emoji: '',
  avista: { valor: 830, tipo: 'avista', parcelas: null, valorParcela: null, rotulo: '', bruto: '' },
  parcelado: null,
  bruto: [],
  avisos: [],
});

test('por padrão o marcador sai como o autor escreveu', () => {
  const html = htmlProduto(produtoLancamento(), definirColunas(catalogoFalso), {});
  assert.match(html, /LANÇAMENTO/);
  assert.doesNotMatch(html, /NOVO/, 'o código não pode inventar um rótulo');
  assert.doesNotMatch(html, /linha__selo/, 'sem --selo não existe cápsula');
});

test('--selo troca o marcador por uma cápsula com o texto pedido', () => {
  const html = htmlProduto(produtoLancamento(), definirColunas(catalogoFalso), { selo: 'NOVO' });
  assert.match(html, /<span class="linha__selo">NOVO<\/span>/);
  assert.doesNotMatch(html, /LANÇAMENTO/);
});

test('produto sem marcador não ganha nada', () => {
  const p = { ...produtoLancamento(), lancamento: false, marcador: '' };
  const html = htmlProduto(p, definirColunas(catalogoFalso), { selo: 'NOVO' });
  assert.doesNotMatch(html, /linha__selo|linha__marcador/);
});

test('o marcador pode ser removido junto com as outras palavras', () => {
  const html = htmlProduto(produtoLancamento(), definirColunas(catalogoFalso), {
    remover: 'LANÇAMENTO',
  });
  assert.doesNotMatch(html, /LANÇAMENTO/);
  assert.match(html, /Redmi 15C/);
});

test('título e data do cabeçalho podem ser substituídos', () => {
  const semOpcoes = htmlCabecalho(catalogoFalso, {});
  assert.match(semOpcoes, /Teste/);
  assert.match(semOpcoes, /07\/08\/26/);

  const trocado = htmlCabecalho(catalogoFalso, { titulo: 'CELULARES', data: 'HOJE' });
  assert.match(trocado, /CELULARES/);
  assert.match(trocado, /HOJE/);
  assert.doesNotMatch(trocado, /Teste/);
  assert.doesNotMatch(trocado, /07\/08\/26/);
});

test('cada linha do cabeçalho pode ser escondida', () => {
  const semData = htmlCabecalho(catalogoFalso, { mostrarData: false });
  assert.doesNotMatch(semData, /cabecalho__data/);
  assert.match(semData, /Teste/, 'esconder a data não pode levar o título junto');

  const semSobretitulo = htmlCabecalho(catalogoFalso, { sobretitulo: '' });
  assert.doesNotMatch(semSobretitulo, /cabecalho__sobretitulo/);

  const comSubtitulo = { ...catalogoFalso, subtitulo: 'Samsung, Xiaomi' };
  assert.match(htmlCabecalho(comSubtitulo, {}), /Samsung, Xiaomi/);
  assert.doesNotMatch(htmlCabecalho(comSubtitulo, { mostrarSubtitulo: false }), /Samsung, Xiaomi/);
});

test('cabeçalho totalmente vazio não reserva espaço', () => {
  const html = htmlCabecalho(catalogoFalso, {
    titulo: '',
    sobretitulo: '',
    mostrarData: false,
    mostrarSubtitulo: false,
  });
  assert.match(html, /cabecalho--vazio/);
  assert.doesNotMatch(html, /cabecalho__/);
});

// ------------------------------------------------------------------ layouts

test('cada layout desenha um arranjo diferente da mesma informação', () => {
  const colunas = definirColunas(catalogoFalso);
  const p = produtoLancamento();

  const tabela = htmlProduto(p, colunas, { layout: 'tabela' });
  assert.match(tabela, /class="linha grade"/);
  assert.doesNotMatch(tabela, /cartao/);

  const grade = htmlProduto(p, colunas, { layout: 'grade' });
  assert.match(grade, /class="cartao"/);
  assert.match(grade, /cartao__precos/);

  const vitrine = htmlProduto(p, colunas, { layout: 'vitrine' });
  assert.match(vitrine, /cartao--vitrine/);
  assert.match(vitrine, /cartao__heroi/);

  // `duplo` reaproveita o desenho da linha; quem muda a largura é o CSS.
  assert.equal(htmlProduto(p, colunas, { layout: 'duplo' }), tabela);

  // Layout inexistente cai no padrão em vez de gerar HTML vazio.
  assert.equal(htmlProduto(p, colunas, { layout: 'inventado' }), tabela);

  // O nome e o preço sobrevivem em todos.
  for (const html of [tabela, grade, vitrine]) {
    assert.match(html, /Redmi 15C/);
    assert.match(html, /830/);
  }
});

test('ehDuasColunas separa os layouts pareados dos de largura inteira', () => {
  assert.equal(ehDuasColunas('tabela'), false);
  for (const l of ['grade', 'vitrine', 'duplo']) {
    assert.ok(ehDuasColunas(l), `${l} deveria ser de duas colunas`);
  }
  assert.equal(normalizarLayout('nada'), 'tabela');
  assert.equal(normalizarLayout(undefined), 'tabela');
});

test('nos cartões o rótulo do preço vai dentro, já que não há faixa de colunas', () => {
  const colunas = definirColunas(catalogoFalso);
  const grade = htmlProduto(produtoLancamento(), colunas, { layout: 'grade' });
  assert.match(grade, /cartao__rotulo/);
  assert.match(grade, /Dinheiro \/ Pix/);

  const pagina = htmlPagina({
    catalogo: catalogoFalso,
    colunas,
    blocos: [],
    numero: 1,
    total: 1,
    escala: 1,
    opcoes: { layout: 'grade' },
  });
  assert.match(pagina, /data-layout="grade"/);
  assert.doesNotMatch(pagina, /class="rotulos/, 'a faixa de colunas não cabe no layout de cartão');
});

test('htmlPar preenche a vaga que sobra em vez de esticar o solitário', () => {
  assert.match(htmlPar('<i>a</i>', '<i>b</i>'), /<div class="par"><i>a<\/i><i>b<\/i><\/div>/);
  assert.match(htmlPar('<i>a</i>'), /par__vazio/);
});

test('coluna de preço sem forma de pagamento escrita se chama "Preço", não "Dinheiro / Pix"', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const ler = (nome) => parseVarios(readFileSync(new URL(`../samples/${nome}`, import.meta.url), 'utf8'))[0];

  // Atacado: um preço só, sem "dinheiro" nem "cartão" em lugar nenhum.
  const atacado = ler('atacado-celulares.txt');
  const faixaAtacado = htmlRotulos(atacado, definirColunas(atacado));
  assert.match(faixaAtacado, />Preço</);
  assert.doesNotMatch(faixaAtacado, /Dinheiro|Cartão/);

  // Varejo: a lista diz "Dinheiro/pix" e tem cartão ao lado.
  const varejo = ler('acessorios-varejo.txt');
  const faixaVarejo = htmlRotulos(varejo, definirColunas(varejo));
  assert.match(faixaVarejo, /Dinheiro<small>\/ Pix<\/small>/);
  assert.match(faixaVarejo, /Cartão/);
});

// ------------------------------------------------------------------ mosaico

test('normalizarMosaico recusa valores fora da faixa em vez de aceitar calado', () => {
  assert.deepEqual(normalizarMosaico(), MOSAICO_PADRAO);
  assert.deepEqual(normalizarMosaico({ colunas: 9, linhas: 0, enfase: 'x', cartao: 'y' }), MOSAICO_PADRAO);
  assert.deepEqual(normalizarMosaico({ colunas: 9, linhas: 0, disposicao: 'meio', centralizar: 'sim' }), MOSAICO_PADRAO);
  assert.deepEqual(
    normalizarMosaico({
      colunas: '2', linhas: 5, enfase: 'cartao', cartao: 'parcelas',
      total: false, disposicao: 'centro', centralizar: true, contorno: true,
    }),
    {
      colunas: 2, linhas: 5, enfase: 'cartao', cartao: 'parcelas',
      total: false, disposicao: 'centro', centralizar: true, contorno: true, foto: false,
    },
  );
});

test('mosaico: dinheiro em cima, cartão embaixo, e o destaque troca de lado', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const cat = parseVarios(readFileSync(new URL('../samples/acessorios-varejo.txt', import.meta.url), 'utf8'))[0];
  const colunas = definirColunas(cat);
  const aiwa = cat.secoes[0].produtos.find((p) => p.nome.startsWith('Caixa de Som Boombox Plus AIWA'));

  const padrao = htmlProduto(aiwa, colunas, { layout: 'mosaico' });
  assert.ok(padrao.indexOf('mcard__preco--avista') < padrao.indexOf('mcard__preco--parcelado'), 'dinheiro antes do cartão');
  assert.match(padrao, /mcard__preco--avista mcard__preco--forte/);
  assert.match(padrao, />1\.169</);
  assert.match(padrao, /Cartão · até 10x/);
  assert.match(padrao, />1\.320</);

  const cartaoForte = htmlProduto(aiwa, colunas, { layout: 'mosaico', mosaico: { enfase: 'cartao' } });
  assert.match(cartaoForte, /mcard__preco--parcelado mcard__preco--forte/);
  assert.doesNotMatch(cartaoForte, /mcard__preco--avista mcard__preco--forte/);
  assert.ok(cartaoForte.indexOf('mcard__preco--avista') < cartaoForte.indexOf('mcard__preco--parcelado'), 'a ordem não muda');
});

test('mosaico "parcelas": cada produto com o próprio parcelamento, parcela em destaque', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const cat = parseVarios(readFileSync(new URL('../samples/acessorios-varejo.txt', import.meta.url), 'utf8'))[0];
  const colunas = definirColunas(cat);
  const achar = (inicio) => cat.secoes[0].produtos.find((p) => p.nome.startsWith(inicio));
  const op = { layout: 'mosaico', mosaico: { cartao: 'parcelas' } };

  // "6x de" pequeno, separado do valor da parcela, que é o destaque. Sem cifrão.
  const alexa = htmlProduto(achar('Alexa Echo Dot'), colunas, op);
  assert.match(alexa, /<span class="mcard__vezes">6x de<\/span> <span class="mcard__parcela">82,99<\/span>/);
  assert.match(alexa, /<span class="mcard__total">Total 497,94<\/span>/);
  assert.doesNotMatch(alexa, /R\$/);

  const geladeira = htmlProduto(achar('Geladeira Electrolux'), colunas, op);
  assert.match(geladeira, /mcard__vezes">10x de<\/span> <span class="mcard__parcela">399,90</);
  assert.match(geladeira, /Total 3\.999/);

  const kabum = htmlProduto(achar('SmartWatch/Relogio KaBuM'), colunas, op);
  assert.match(kabum, /mcard__vezes">3x de<\/span> <span class="mcard__parcela">30,00</);

  // Sem o total: só a parcela.
  const soParcela = htmlProduto(achar('Alexa Echo Dot'), colunas, { layout: 'mosaico', mosaico: { cartao: 'parcelas', total: false } });
  assert.match(soParcela, /mcard__parcela">82,99/);
  assert.doesNotMatch(soParcela, /mcard__total|497,94/);

  // Só cartão: o bloco do cartão vira o destaque, e não aparece dinheiro inventado.
  assert.match(alexa, /mcard__preco--parcelas mcard__preco--forte/);
  assert.doesNotMatch(alexa, /mcard__preco--avista/);
});

test('mosaico: preço único de atacado aparece uma vez, como "Preço"', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const cat = parseVarios(readFileSync(new URL('../samples/atacado-celulares.txt', import.meta.url), 'utf8'))[0];
  const html = htmlProduto(cat.secoes[0].produtos[0], definirColunas(cat), { layout: 'mosaico' });
  assert.equal((html.match(/class="mcard__preco /g) || []).length, 1, 'um bloco de preço só');
  assert.match(html, />Preço</);
  assert.match(html, />755</);
  assert.doesNotMatch(html, /Cartão|Dinheiro/);
});

test('justificado vale para o nome, não para cor e preço', () => {
  assert.equal(normalizarAlinhamento({ nome: 'justificado' }).nome, 'justificado');
  assert.equal(normalizarAlinhamento({ preco: 'justificado' }).preco, ALINHAMENTO_PADRAO.preco);
  assert.equal(normalizarAlinhamento({ cor: 'justificado' }).cor, ALINHAMENTO_PADRAO.cor);

  const html = htmlPagina({
    catalogo: catalogoFalso,
    colunas: definirColunas(catalogoFalso),
    blocos: [],
    numero: 1,
    total: 1,
    escala: 1,
    opcoes: { alinhar: { nome: 'justificado' }, layout: 'mosaico' },
  });
  assert.match(html, /data-alinha-nome="justificado"/);
});

test('mosaico: linha incompleta centralizada não ganha vagas vazias; contorno e disposição viram atributo', async () => {
  const { htmlLinhaMosaico } = await import('../src/render/template.js');
  const cartoes = ['<div class="mcard">a</div>'];
  assert.equal((htmlLinhaMosaico(cartoes, 3).match(/mcard--vazio/g) || []).length, 2);
  const centro = htmlLinhaMosaico(cartoes, 3, { centralizar: true });
  assert.match(centro, /mosaico__linha--centro/);
  assert.doesNotMatch(centro, /mcard--vazio/);
  // Linha cheia não muda.
  assert.doesNotMatch(htmlLinhaMosaico(['a', 'b', 'c'], 3, { centralizar: true }), /--centro/);

  const pagina = htmlPagina({
    catalogo: catalogoFalso, colunas: definirColunas(catalogoFalso), blocos: [], numero: 1, total: 1, escala: 1,
    opcoes: { layout: 'mosaico', mosaico: { contorno: true, disposicao: 'centro' } },
  });
  assert.match(pagina, /data-mosaico-contorno="sim"/);
  assert.match(pagina, /data-mosaico-disposicao="centro"/);
});

test('mosaico com foto: a imagem entra no cartão, e a chave vai junto mesmo sem foto', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const { posicaoDaFoto } = await import('../src/render/template.js');
  const cat = parseVarios(readFileSync(new URL('../samples/smartphones.txt', import.meta.url), 'utf8'))[0];
  const colunas = definirColunas(cat);
  const produto = cat.secoes[0].produtos[0];
  const src = 'data:image/jpeg;base64,AAAA';

  // Desligada: o cartão é o de sempre, mesmo com fotoDe disponível.
  const sem = htmlProduto(produto, colunas, { layout: 'mosaico', fotoDe: () => ({ chave: 'k', src }) });
  assert.doesNotMatch(sem, /mcard__foto|data-chave/);

  const com = htmlProduto(produto, colunas, {
    layout: 'mosaico', mosaico: { foto: true }, fotoDe: () => ({ chave: 'realme "x"', src }),
  });
  assert.match(com, /class="mcard mcard--foto"/);
  assert.match(com, /data-chave="realme &quot;x&quot;"/);
  assert.match(com, /<div class="mcard__foto"><img src="data:image\/jpeg;base64,AAAA"/);

  // Ligada, mas o produto ainda sem foto: cartão sem imagem, com a chave para trocar.
  const pendente = htmlProduto(produto, colunas, {
    layout: 'mosaico', mosaico: { foto: true }, fotoDe: () => ({ chave: 'k', src: '' }),
  });
  assert.doesNotMatch(pendente, /mcard__foto/);
  assert.match(pendente, /data-chave="k"/);

  // Cartão alto leva a foto no meio; largo e baixo, ao lado.
  assert.equal(posicaoDaFoto({ foto: true, colunas: 3, linhas: 4 }), 'meio');
  assert.equal(posicaoDaFoto({ foto: true, colunas: 2, linhas: 6 }), 'lado');
  assert.equal(posicaoDaFoto({ foto: false, colunas: 2, linhas: 6 }), 'sem');
  assert.equal(normalizarMosaico({ foto: 'sim' }).foto, false, 'só true liga a foto');
});

test('preços: "só dinheiro" e "só cartão" tiram o outro, sem deixar produto sem valor', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const cat = parseVarios(readFileSync(new URL('../samples/acessorios-varejo.txt', import.meta.url), 'utf8'))[0];
  const aiwa = cat.secoes[0].produtos.find((p) => p.nome.startsWith('Caixa de Som Boombox Plus AIWA'));

  assert.deepEqual(definirColunas(cat).precos, ['parcelado', 'avista']);
  assert.deepEqual(definirColunas(cat, { precos: 'avista' }).precos, ['avista']);
  assert.deepEqual(definirColunas(cat, { precos: 'cartao' }).precos, ['parcelado']);
  assert.deepEqual(definirColunas(cat, { precos: 'xyz' }).precos, ['parcelado', 'avista'], 'valor estranho = os dois');

  // Mosaico
  const soDinheiro = htmlProduto(aiwa, definirColunas(cat, { precos: 'avista' }), { layout: 'mosaico' });
  assert.match(soDinheiro, />1\.169</);
  assert.doesNotMatch(soDinheiro, /mcard__preco--parcelado|1\.320/);
  assert.match(soDinheiro, /mcard__preco--avista mcard__preco--forte/, 'o único preço sai grande');
  const soCartao = htmlProduto(aiwa, definirColunas(cat, { precos: 'cartao' }), { layout: 'mosaico' });
  assert.match(soCartao, />1\.320</);
  assert.doesNotMatch(soCartao, /mcard__preco--avista|1\.169/);
  assert.match(soCartao, /mcard__preco--parcelado mcard__preco--forte/);

  // Vitrine: no "só cartão" o herói é o cartão, sem a nota do outro preço.
  const vitrine = htmlProduto(aiwa, definirColunas(cat, { precos: 'cartao' }), { layout: 'vitrine' });
  assert.match(vitrine, /1\.320/);
  assert.match(vitrine, /em até 10x/);
  assert.doesNotMatch(vitrine, /1\.169|cartao__nota/);

  // Atacado tem um preço só: "só cartão" não pode esvaziar a página.
  const atacado = parseVarios(readFileSync(new URL('../samples/atacado-celulares.txt', import.meta.url), 'utf8'))[0];
  assert.equal(definirColunas(atacado, { precos: 'cartao' }).precos.length, 1);
});

// ------------------------------------------------ ordem dos preços e caixa

test('normalizarOrdemPrecos e normalizarCaixaPreco recusam valores inválidos', () => {
  assert.equal(normalizarOrdemPrecos(), 'avista');
  assert.equal(normalizarOrdemPrecos('cartao'), 'cartao');
  assert.equal(normalizarOrdemPrecos('invalido'), 'avista');

  assert.deepEqual(normalizarCaixaPreco(), CAIXA_PRECO_PADRAO);
  assert.deepEqual(
    normalizarCaixaPreco({ ativa: 'sim', alvo: 'outro', formato: 'estrela', cor: 'azul' }),
    CAIXA_PRECO_PADRAO,
  );
  assert.deepEqual(
    normalizarCaixaPreco({ ativa: true, alvo: 'cartao', formato: 'reto', cor: ' #15803D ' }),
    { ativa: true, alvo: 'cartao', formato: 'reto', cor: '#15803d' },
  );
});

test('varsCaixaPreco ativa caixa em temas claros, move para o cartão e garante contraste', () => {
  // Desligada: não altera nada.
  assert.deepEqual(varsCaixaPreco('limpo', { ativa: false, alvo: 'cartao', formato: 'reto', cor: '#15803d' }), {});

  // Todos os temas claros curados (que têm preço transparente) ganham caixa legível.
  for (const id of ['limpo', 'rose', 'menta', 'coral', 'verao', 'sepia']) {
    const base = baseOpaca(TEMAS[id].vars['--fundo']);
    const noDinheiro = varsCaixaPreco(id, { ativa: true, alvo: 'avista' });
    assert.notEqual(noDinheiro['--preco-avista-fundo'], 'transparent', `${id}: caixa não ativou`);
    assert.equal(noDinheiro['--preco-parcelado-fundo'], 'transparent');
    assert.ok(
      piorRazao(noDinheiro['--preco-avista-tinta'], noDinheiro['--preco-avista-fundo'], base) >= 4.5,
      `${id}: contraste baixo na caixa de dinheiro`,
    );

    const noCartao = varsCaixaPreco(id, { ativa: true, alvo: 'cartao' });
    assert.notEqual(noCartao['--preco-parcelado-fundo'], 'transparent', `${id}: caixa não foi para o cartão`);
    assert.equal(noCartao['--preco-avista-fundo'], 'transparent');
    assert.ok(
      piorRazao(noCartao['--preco-parcelado-tinta'], noCartao['--preco-parcelado-fundo'], base) >= 4.5,
      `${id}: contraste baixo na caixa de cartão`,
    );
  }

  // Tema escuro e tema sorteado: mover para o cartão transfere o gradiente e deixa dinheiro discreto.
  for (const tema of ['noite', sortearTema({ contador: 11 })]) {
    const original = typeof tema === 'string' ? TEMAS[tema] : tema;
    const noCartao = varsCaixaPreco(tema, { ativa: true, alvo: 'cartao', formato: 'tema' });
    assert.equal(noCartao['--preco-parcelado-fundo'], original.vars['--preco-avista-fundo']);
    assert.equal(noCartao['--preco-parcelado-tinta'], original.vars['--preco-avista-tinta']);
    assert.equal(noCartao['--preco-avista-fundo'], original.vars['--preco-parcelado-fundo']);
    assert.equal(noCartao['--caixa-preco-raio'], undefined, 'formato "tema" não trava o raio do sorteio');
  }

  // Qualquer cor personalizada fecha contraste >= 4.5.
  for (const cor of ['#eab308', '#15803d', '#1d4ed8', '#ffffff', '#000000', '#22d3ee', '#be185d']) {
    const v = varsCaixaPreco('limpo', { ativa: true, alvo: 'cartao', cor });
    assert.equal(v['--preco-parcelado-fundo'], cor);
    const r = piorRazao(v['--preco-parcelado-tinta'], cor, { r: 255, g: 255, b: 255 });
    assert.ok(r >= 4.5, `cor ${cor} com contraste ${r.toFixed(2)}`);
  }

  // Formatos explícitos publicam --caixa-preco-raio.
  assert.equal(varsCaixaPreco('limpo', { ativa: true, formato: 'reto' })['--caixa-preco-raio'], '0px');
  assert.match(varsCaixaPreco('limpo', { ativa: true, formato: 'suave' })['--caixa-preco-raio'], /5px/);
  assert.match(varsCaixaPreco('limpo', { ativa: true, formato: 'arredondado' })['--caixa-preco-raio'], /12px/);
  assert.match(varsCaixaPreco('limpo', { ativa: true, formato: 'capsula' })['--caixa-preco-raio'], /22px/);
});

test('ordem dos preços: cartão em cima e dinheiro embaixo no mosaico e na vitrine', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const cat = parseVarios(readFileSync(new URL('../samples/acessorios-varejo.txt', import.meta.url), 'utf8'))[0];
  const colunas = definirColunas(cat);
  const aiwa = cat.secoes[0].produtos.find((p) => p.nome.startsWith('Caixa de Som Boombox Plus AIWA'));

  // Mosaico com cartão em cima (total e parcelas).
  const cartaoEmCima = htmlProduto(aiwa, colunas, {
    layout: 'mosaico',
    ordemPrecos: 'cartao',
    mosaico: { enfase: 'cartao', cartao: 'parcelas' },
  });
  assert.ok(
    cartaoEmCima.indexOf('mcard__preco--parcelado') < cartaoEmCima.indexOf('mcard__preco--avista'),
    'cartão deveria vir antes do dinheiro',
  );
  assert.match(cartaoEmCima, /mcard__preco--parcelado mcard__preco--parcelas mcard__preco--forte/);

  // Vitrine com cartão em cima: cartão vira herói e dinheiro vai para a nota.
  const vitrineCartao = htmlProduto(aiwa, colunas, { layout: 'vitrine', ordemPrecos: 'cartao' });
  assert.match(vitrineCartao, /cartao__heroi--parcelado/);
  assert.match(vitrineCartao, /1\.320/);
  assert.match(vitrineCartao, /em até 10x/);
  assert.match(vitrineCartao, /cartao__nota--avista">ou 1\.169 à vista/);

  // htmlPagina publica atributos e variáveis da caixa.
  const pag = htmlPagina({
    catalogo: cat,
    colunas,
    blocos: [],
    numero: 1,
    total: 1,
    escala: 1,
    opcoes: {
      tema: 'limpo',
      layout: 'mosaico',
      ordemPrecos: 'cartao',
      caixaPreco: { ativa: true, alvo: 'cartao', formato: 'reto', cor: '#15803d' },
    },
  });
  assert.match(pag, /data-caixa-preco="cartao"/);
  assert.match(pag, /data-caixa-formato="reto"/);
  assert.match(pag, /data-ordem-precos="cartao"/);
  assert.match(pag, /--preco-parcelado-fundo:#15803d/);
  assert.match(pag, /--caixa-preco-raio:0px/);
});

test('centavos menores envolve a parte decimal nos preços principais sem mexer em inteiros ou sublinhas', async () => {
  assert.equal(htmlValor(172.0, { comCentavos: true }), '172,00');
  assert.equal(
    htmlValor(172.0, { comCentavos: true, centavosMenores: true }),
    '172<span class="preco__centavos">,00</span>',
  );
  assert.equal(htmlValor(1520, { centavosMenores: true }), '1.520');

  const { readFileSync } = await import('node:fs');
  const { parseVarios } = await import('../src/parser/parse.js');
  const cat = parseVarios(readFileSync(new URL('../samples/acessorios-varejo.txt', import.meta.url), 'utf8'))[0];
  const colunas = definirColunas(cat);
  const alexa = cat.secoes[0].produtos.find((p) => p.nome.startsWith('Alexa Echo Dot'));
  const haylou = cat.secoes[0].produtos.find((p) => p.nome.startsWith('SmartWatch/Relógio Xiaomi Haylou Watch S6'));

  // Mosaico (parcelas e à vista com centavos): parcela e valor à vista ganham span; "Total" miúdo não.
  const mos = htmlProduto(haylou, colunas, {
    layout: 'mosaico',
    centavosMenores: true,
    mosaico: { cartao: 'parcelas' },
  });
  assert.match(mos, /179<span class="preco__centavos">,99<\/span>/);
  assert.match(mos, /20<span class="preco__centavos">,40<\/span>/);

  const mosAlexa = htmlProduto(alexa, colunas, {
    layout: 'mosaico',
    centavosMenores: true,
    mosaico: { cartao: 'parcelas' },
  });
  assert.match(mosAlexa, /82<span class="preco__centavos">,99<\/span>/);
  assert.match(mosAlexa, /<span class="mcard__total">Total 497,94<\/span>/, 'total miúdo não encolhe centavos');

  // Tabela, grade e vitrine também aplicam no preço principal.
  const tab = htmlProduto(haylou, colunas, { layout: 'tabela', centavosMenores: true });
  assert.match(tab, /179<span class="preco__centavos">,99<\/span>/);
  const grade = htmlProduto(haylou, colunas, { layout: 'grade', centavosMenores: true });
  assert.match(grade, /179<span class="preco__centavos">,99<\/span>/);
  const vitrine = htmlProduto(haylou, colunas, { layout: 'vitrine', centavosMenores: true });
  assert.match(vitrine, /179<span class="preco__centavos">,99<\/span>/);
});
