/**
 * Acabamento profissional: o desenho do Catálogo Pro da calculadora aplicado
 * aos layouts daqui.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseVarios } from '../src/parser/parse.js';
import { definirColunas, htmlPagina, htmlProduto, normalizarAcabamento } from '../src/render/template.js';
import { obterTema, TEMAS } from '../src/themes/temas.js';
import { TEMAS_PROFISSIONAIS, TEMA_DA_CALCULADORA } from '../src/themes/profissionais.js';
import { piorRazao, baseOpaca } from './contraste.mjs';

const LISTA = `📢 *OFERTAS (23/12/26)*

📱 *iPhone 13* - Azul
💳 12 parcelas de R$ 334,00 (R$ 4.008,00)
R$ 3.500,00 (Dinheiro)`;

function pagina(opcoes = {}) {
  const [catalogo] = parseVarios(LISTA);
  const colunas = definirColunas(catalogo, opcoes);
  const blocos = catalogo.secoes.flatMap((s) => s.produtos).map((p) => htmlProduto(p, colunas, opcoes));
  return htmlPagina({ catalogo, colunas, blocos, numero: 1, total: 1, escala: 1, opcoes });
}
const atributo = (html, nome) => new RegExp(`data-${nome}="([^"]*)"`).exec(html)?.[1];

test('sem pedir acabamento, a página sai no clássico', () => {
  assert.equal(normalizarAcabamento('invalido'), 'classico');
  const html = pagina();
  assert.equal(atributo(html, 'acabamento'), 'classico');
  assert.equal(atributo(html, 'caixa-preco'), 'tema');
  assert.ok(!html.includes('cabecalho__etiqueta'));
});

test('profissional: sobretítulo e data numa etiqueta, e o filete só com título', () => {
  const html = pagina({ acabamento: 'profissional' });
  assert.match(html, /cabecalho__etiqueta"><span[^>]*>Lista de produtos<\/span><i>·<\/i><span[^>]*>23\/12\/26</);
  assert.ok(html.includes('cabecalho__filete'));
  const semNada = pagina({ acabamento: 'profissional', titulo: '', sobretitulo: '', mostrarData: false });
  assert.ok(semNada.includes('cabecalho--vazio'));
});

test('profissional: a caixa vai para o preço principal, e a escolha da pessoa ganha', () => {
  const caixa = (o) => atributo(pagina({ acabamento: 'profissional', ...o }), 'caixa-preco');
  assert.equal(caixa({}), 'avista');
  assert.equal(caixa({ precos: 'cartao' }), 'cartao');
  assert.equal(caixa({ layout: 'mosaico', mosaico: { enfase: 'cartao' } }), 'cartao');
  assert.equal(caixa({ layout: 'vitrine', ordemPrecos: 'cartao' }), 'cartao');
  assert.equal(caixa({ precos: 'cartao', caixaPreco: { ativa: true, alvo: 'avista' } }), 'avista');
});

test('nome automático: centro no cartão profissional, esquerda no resto', () => {
  const nome = (o) => atributo(pagina({ alinhar: { nome: 'auto' }, ...o }), 'alinha-nome');
  const pro = { acabamento: 'profissional' };
  assert.equal(nome({ layout: 'mosaico' }), 'esquerda');
  assert.equal(nome({ ...pro, layout: 'tabela' }), 'esquerda');
  assert.equal(nome({ ...pro, layout: 'vitrine' }), 'centro');
  assert.equal(nome({ ...pro, layout: 'mosaico', mosaico: { foto: true, colunas: 1, linhas: 3 } }), 'esquerda');
  assert.equal(nome({ ...pro, layout: 'vitrine', alinhar: { nome: 'direita' } }), 'direita');
});

test('as oito paletas da calculadora existem aqui, e cada tema de lá leva a uma', () => {
  assert.equal(Object.keys(TEMAS_PROFISSIONAIS).length, 8);
  assert.deepEqual(Object.values(TEMA_DA_CALCULADORA).sort(), Object.keys(TEMAS_PROFISSIONAIS).sort());
});

test('"LANÇAMENTO" fica legível na linha de qualquer tema', () => {
  for (const id of Object.keys(TEMAS)) {
    const v = obterTema(id).vars;
    const cor = /--marcador:([^;"]+)/.exec(pagina({ tema: id }))?.[1] ?? v['--destaque'];
    for (const l of ['--linha-a', '--linha-b']) {
      assert.ok(piorRazao(cor, v[l], baseOpaca(v['--fundo'])) >= 2, `${id}: marcador some em ${l}`);
    }
  }
});
