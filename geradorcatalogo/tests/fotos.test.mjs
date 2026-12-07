/**
 * Testes da busca automática de fotos (src/render/fotos.js).
 *
 * Cobre o cenário real em que um item falhava no lote paralelo (503 do
 * api-ponte ou bloqueio nas 4 primeiras URLs) mas aparecia ao clicar em Alterar.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buscarCandidatas,
  AcervoDeFotos,
  chaveDoProduto,
} from '../src/render/fotos.js';

function comFetchSimulado(fn, t) {
  const original = globalThis.fetch;
  globalThis.fetch = fn;
  t.after(() => {
    globalThis.fetch = original;
  });
}

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

test('buscarCandidatas repete em 503 e envia baseModel junto com query e cor', async (t) => {
  const chamadas = [];
  comFetchSimulado(async (_url, init) => {
    const corpo = JSON.parse(init.body);
    chamadas.push(corpo);
    if (chamadas.length === 1) return jsonResp(503, { ok: false, error: 'ocupado' });
    return jsonResp(200, {
      ok: true,
      canEnrichLive: true,
      images: [{ url: 'https://exemplo.com/ok.jpg' }],
    });
  }, t);

  const r = await buscarCandidatas('Redmi 15C Preto', {
    cor: 'Preto',
    modeloBase: 'Redmi 15C',
    tentativas: 2,
    atrasoRetryMs: 0,
  });

  assert.equal(chamadas.length, 2, 'deveria tentar de novo após 503');
  assert.equal(chamadas[0].baseModel, 'Redmi 15C');
  assert.equal(chamadas[0].color, 'Preto');
  assert.equal(r.imagens.length, 1);
  assert.equal(r.podeAoVivo, true);
});

test('buscarCandidatas não repete erro 400 e preserva status', async (t) => {
  let chamadas = 0;
  comFetchSimulado(async () => {
    chamadas += 1;
    return jsonResp(400, { ok: false, error: 'termo curto' });
  }, t);

  await assert.rejects(
    () => buscarCandidatas('a', { tentativas: 2, atrasoRetryMs: 0 }),
    (err) => err.status === 400 && /termo curto/.test(err.message),
  );
  assert.equal(chamadas, 1);
});

test('AcervoDeFotos recupera item que deu 503 no lote via repescagem sequencial', async (t) => {
  const produto = { nome: 'Redmi 15C 4/128GB', cores: ['Preto'] };
  const chave = chaveDoProduto(produto);
  let chamadas = 0;

  comFetchSimulado(async () => {
    chamadas += 1;
    // As 2 primeiras tentativas (onda paralela: tentativa 0 + 1) recebem 503.
    if (chamadas <= 2) return jsonResp(503, { ok: false, error: 'ocupado' });
    // Na repescagem sequencial, responde com foto.
    return jsonResp(200, { ok: true, images: [{ url: 'https://exemplo.com/foto.jpg' }] });
  }, t);

  const acervo = new AcervoDeFotos({ atrasoRetryMs: 0 });
  acervo.carregar = async (url) => {
    acervo.imagens.set(url, 'data:image/jpeg;base64,OK');
    return 'data:image/jpeg;base64,OK';
  };

  await acervo.garantir([produto]);

  assert.equal(chamadas, 3, 'deveria insistir na repescagem sequencial');
  assert.equal(acervo.estado(chave), 'auto');
  assert.equal(acervo.src(chave), 'data:image/jpeg;base64,OK');
});

test('AcervoDeFotos testa além das 4 primeiras candidatas quando há bloqueio', async (t) => {
  const produto = { nome: 'Poco X7 Pro', cores: ['Verde'] };
  const chave = chaveDoProduto(produto);
  const candidatas = Array.from({ length: 8 }, (_, i) => ({ url: `https://exemplo.com/${i + 1}.jpg` }));

  comFetchSimulado(async () => jsonResp(200, { ok: true, images: candidatas }), t);

  const acervo = new AcervoDeFotos({ atrasoRetryMs: 0 });
  const tentadas = [];
  acervo.carregar = async (url) => {
    tentadas.push(url);
    if (!url.endsWith('/6.jpg')) throw new Error('HTTP 403');
    acervo.imagens.set(url, 'data:image/jpeg;base64,SEXTA');
    return 'data:image/jpeg;base64,SEXTA';
  };

  await acervo.garantir([produto]);

  assert.equal(tentadas.length, 6, 'deveria avançar até a 6ª candidata');
  assert.equal(acervo.estado(chave), 'auto');
  assert.equal(acervo.src(chave), 'data:image/jpeg;base64,SEXTA');
});

test('AcervoDeFotos cai no ao vivo (api-ponte) se todas as fotos do banco falharem ao abrir', async (t) => {
  const produto = { nome: 'Galaxy A56', cores: ['Azul'] };
  const chave = chaveDoProduto(produto);
  const corpos = [];

  comFetchSimulado(async (_url, init) => {
    const corpo = JSON.parse(init.body);
    corpos.push(corpo);
    if (!corpo.forceLive) {
      return jsonResp(200, {
        ok: true,
        canEnrichLive: true,
        images: [{ url: 'https://banco.teste/quebrada.jpg' }],
      });
    }
    return jsonResp(200, {
      ok: true,
      canEnrichLive: false,
      images: [{ url: 'https://ponte.teste/boa.jpg' }],
    });
  }, t);

  const acervo = new AcervoDeFotos({ atrasoRetryMs: 0 });
  acervo.carregar = async (url) => {
    if (url.includes('quebrada')) throw new Error('HTTP 404');
    acervo.imagens.set(url, 'data:image/jpeg;base64,LIVE');
    return 'data:image/jpeg;base64,LIVE';
  };

  await acervo.garantir([produto]);

  assert.equal(corpos.length, 2);
  assert.equal(corpos[0].forceLive, false);
  assert.equal(corpos[1].forceLive, true);
  assert.equal(acervo.estado(chave), 'auto');
  assert.equal(acervo.src(chave), 'data:image/jpeg;base64,LIVE');
});

test('AcervoDeFotos marca falha persistente como errobusca e limpa para nova geração', async (t) => {
  const produto = { nome: 'JBL Boombox 3', cores: ['Preta'] };
  const chave = chaveDoProduto(produto);
  let responderOk = false;

  comFetchSimulado(async () => {
    if (!responderOk) return jsonResp(503, { ok: false, error: 'ocupado' });
    return jsonResp(200, { ok: true, images: [{ url: 'https://exemplo.com/jbl.jpg' }] });
  }, t);

  const acervo = new AcervoDeFotos({ atrasoRetryMs: 0 });
  acervo.carregar = async (url) => {
    acervo.imagens.set(url, 'data:image/jpeg;base64,JBL');
    return 'data:image/jpeg;base64,JBL';
  };

  await acervo.garantir([produto]);
  assert.equal(acervo.estado(chave), 'errobusca', 'não deve mentir "naoachou" em erro 503');

  // Na geração seguinte, limparFalhas() volta para pendente e consegue buscar.
  responderOk = true;
  acervo.limparFalhas();
  assert.equal(acervo.estado(chave), 'pendente');
  await acervo.garantir([produto]);
  assert.equal(acervo.estado(chave), 'auto');
  assert.equal(acervo.src(chave), 'data:image/jpeg;base64,JBL');
});
