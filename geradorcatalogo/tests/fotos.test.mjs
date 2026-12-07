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
  identidadeVisual,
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

test('identidadeVisual agrupa capacidades do mesmo modelo+cor e separa modelos/cores diferentes', () => {
  assert.equal(
    identidadeVisual({ nome: 'iPhone 13 128', cores: ['Verde'] }),
    identidadeVisual({ nome: 'iPhone 13 256gb', cores: ['Verde'] }),
  );
  assert.equal(
    identidadeVisual({ nome: 'Redmi 15C 4/128GB', cores: ['Preto'] }),
    identidadeVisual({ nome: 'Redmi 15C 8/256GB', cores: ['Preto'] }),
  );
  assert.notEqual(
    identidadeVisual({ nome: 'iPhone 13 128', cores: ['Verde'] }),
    identidadeVisual({ nome: 'iPhone 13 128', cores: ['Preto'] }),
  );
  assert.notEqual(
    identidadeVisual({ nome: 'iPhone 16 128gb', cores: ['Rosa'] }),
    identidadeVisual({ nome: 'iPhone 13 128gb', cores: ['Rosa'] }),
  );
  assert.match(identidadeVisual({ nome: 'Smart TV 32" HD', cores: [] }), /32/);
});

test('AcervoDeFotos evita repetir a mesma URL em modelos diferentes e permite no mesmo modelo+cor', async (t) => {
  const p1 = { nome: 'iPhone 13 128', cores: ['Verde'] };
  const p2 = { nome: 'iPhone 16 128gb', cores: ['Rosa'] };
  const p3 = { nome: 'iPhone 13 256gb', cores: ['Verde'] };

  comFetchSimulado(async (_url, init) => {
    const corpo = JSON.parse(init.body);
    if (corpo.query.includes('iPhone 16')) {
      return jsonResp(200, {
        ok: true,
        provider: 'api-ponte',
        images: [
          { url: 'https://exemplo.com/generica-roxa.jpg' },
          { url: 'https://exemplo.com/iphone-16-rosa.jpg' },
        ],
      });
    }
    return jsonResp(200, {
      ok: true,
      provider: 'api-ponte',
      images: [
        { url: 'https://exemplo.com/generica-roxa.jpg' },
        { url: 'https://exemplo.com/outra-13.jpg' },
      ],
    });
  }, t);

  const acervo = new AcervoDeFotos({ atrasoRetryMs: 0 });
  acervo.carregar = async (url) => {
    const dataUrl = `data:image/jpeg;base64,${encodeURIComponent(url)}`;
    acervo.imagens.set(url, dataUrl);
    return dataUrl;
  };

  await acervo.garantir([p1, p2, p3]);

  const url1 = acervo.registros[chaveDoProduto(p1)]?.url;
  const url2 = acervo.registros[chaveDoProduto(p2)]?.url;
  const url3 = acervo.registros[chaveDoProduto(p3)]?.url;

  assert.equal(url1, 'https://exemplo.com/generica-roxa.jpg');
  assert.equal(url2, 'https://exemplo.com/iphone-16-rosa.jpg', 'modelo diferente deve pular URL já usada e pegar a próxima candidata');
  assert.equal(url3, 'https://exemplo.com/generica-roxa.jpg', 'mesmo modelo+cor em outra capacidade pode reutilizar a foto');
});

test('AcervoDeFotos usa URL repetida apenas como último recurso quando nenhuma outra abre', async (t) => {
  const p1 = { nome: 'iPhone 13 128', cores: ['Verde'] };
  const p2 = { nome: 'iPhone 16e 128gb', cores: ['Branco'] };

  comFetchSimulado(async () => jsonResp(200, {
    ok: true,
    provider: 'api-ponte',
    images: [{ url: 'https://exemplo.com/unica.jpg' }],
  }), t);

  const acervo = new AcervoDeFotos({ atrasoRetryMs: 0 });
  acervo.carregar = async (url) => {
    acervo.imagens.set(url, 'data:image/jpeg;base64,UNICA');
    return 'data:image/jpeg;base64,UNICA';
  };

  await acervo.garantir([p1, p2]);

  assert.equal(acervo.estado(chaveDoProduto(p1)), 'auto');
  assert.equal(acervo.estado(chaveDoProduto(p2)), 'auto', 'não deve deixar sem foto quando só existe uma candidata válida');
  assert.equal(acervo.registros[chaveDoProduto(p2)]?.url, 'https://exemplo.com/unica.jpg');
});

test('AcervoDeFotos.limparAutomaticas limpa só auto/falhas da lista atual e preserva escolhas manuais', async () => {
  const acervo = new AcervoDeFotos({ atrasoRetryMs: 0 });
  acervo.carregar = async (url) => {
    acervo.imagens.set(url, `data:image/jpeg;base64,${encodeURIComponent(url)}`);
    return acervo.imagens.get(url);
  };

  acervo.registros['auto-lista | azul'] = { estado: 'auto', url: 'https://exemplo.com/auto.jpg' };
  acervo.registros['auto-outra-lista | verde'] = { estado: 'auto', url: 'https://exemplo.com/outra.jpg' };
  await acervo.escolher('escolhida | preto', { url: 'https://exemplo.com/manual.jpg' });
  acervo.semFoto('sem-foto | branco');
  acervo.semResultado.add('nao-achou | cinza');
  acervo.falhaBusca.add('erro-busca | roxo');

  const liberadas = acervo.limparAutomaticas([
    'auto-lista | azul',
    'escolhida | preto',
    'sem-foto | branco',
    'nao-achou | cinza',
    'erro-busca | roxo',
  ]);

  assert.equal(liberadas, 3);
  assert.equal(acervo.registros['auto-lista | azul'], undefined, 'foto auto da lista atual deve ser limpa');
  assert.equal(acervo.estado('nao-achou | cinza'), 'pendente');
  assert.equal(acervo.estado('erro-busca | roxo'), 'pendente');
  assert.equal(acervo.registros['escolhida | preto']?.estado, 'escolhida', 'foto escolhida deve permanecer');
  assert.equal(acervo.registros['sem-foto | branco']?.estado, 'nenhuma', 'cartão sem foto deve permanecer');
  assert.equal(acervo.registros['auto-outra-lista | verde']?.estado, 'auto', 'foto de outra lista não deve ser apagada');
});

test('buscarCandidatas trata HTTP 200 vazio com erro de Timeout como transitório e repete automaticamente', async (t) => {
  let chamadas = 0;
  comFetchSimulado(async () => {
    chamadas += 1;
    if (chamadas === 1) {
      return jsonResp(200, { ok: false, images: [], error: 'Timeout após 4500ms' });
    }
    return jsonResp(200, {
      ok: true,
      provider: 'api-ponte',
      images: [{ url: 'https://exemplo.com/cache-hit.jpg' }],
    });
  }, t);

  const r = await buscarCandidatas('iPhone 13 128 Verde', { tentativas: 2, atrasoRetryMs: 0 });
  assert.equal(chamadas, 2, 'deveria repetir após HTTP 200 vazio com Timeout');
  assert.equal(r.imagens.length, 1);
  assert.equal(r.imagens[0].url, 'https://exemplo.com/cache-hit.jpg');
});
