/**
 * Teste de fumaça do estúdio (index.html).
 *
 * Confere o caminho completo dentro do navegador: colar texto -> parse ->
 * paginação -> pré-visualização -> exportação PNG. É o teste que pega
 * regressões de CSS e de módulo que o teste do parser não enxerga.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'http://gerador.local';
const TIPOS = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function acharChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const raizes = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!raizes || !existsSync(raizes)) return undefined;
  for (const n of readdirSync(raizes).filter((x) => x.startsWith('chromium-')).sort().reverse()) {
    const alvo = join(raizes, n, 'chrome-linux', 'chrome');
    if (existsSync(alvo)) return alvo;
  }
  return undefined;
}

const ANDROID = 'Mozilla/5.0 (Linux; Android 16; SM-S948B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

async function abrirEstudio({ celular = false } = {}) {
  const navegador = await chromium.launch({ executablePath: acharChromium() });
  const pagina = celular
    ? await (await navegador.newContext({
        viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: ANDROID, acceptDownloads: true,
      })).newPage()
    : await navegador.newPage({ viewport: { width: 1600, height: 1000 } });

  await pagina.route(`${HOST}/**`, async (rota) => {
    const url = new URL(rota.request().url());
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\.]+)/, '') || 'index.html';
    const caminho = join(RAIZ, rel);
    if (!caminho.startsWith(RAIZ)) return rota.abort();
    try {
      const corpo = await readFile(caminho);
      await rota.fulfill({
        body: corpo,
        contentType: TIPOS[rel.slice(rel.lastIndexOf('.'))] ?? 'application/octet-stream',
      });
    } catch {
      await rota.fulfill({ status: 404, body: 'não encontrado' });
    }
  });

  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  pagina.on('console', (m) => m.type() === 'error' && erros.push(m.text()));

  await pagina.goto(`${HOST}/index.html`, { waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');
  return { navegador, pagina, erros };
}

/**
 * Preenche as caixas de lista, criando as que faltarem.
 * As caixas são dinâmicas, então o teste não pode assumir um id fixo.
 */
async function preencher(pagina, textos) {
  const lista = [].concat(textos);
  for (let i = 1; i < lista.length; i += 1) await pagina.click('#adicionar');
  const campos = pagina.locator('#listas textarea');
  for (const [i, texto] of lista.entries()) await campos.nth(i).fill(texto);
}

/**
 * Espera as imagens ficarem prontas.
 *
 * O PNG é rasterizado junto com a prévia, não no clique — é o que faz o botão
 * funcionar no celular, onde um download só é aceito dentro do toque. Até lá o
 * botão fica desabilitado, e clicar nele não faria nada.
 */
async function esperarPreparadas(pagina) {
  await pagina.waitForSelector('.previa__acoes button');
  await pagina.waitForFunction(
    () =>
      [...document.querySelectorAll('.previa__acoes button')].every((b) => !b.disabled) &&
      !document.querySelector('#baixar-todas')?.disabled,
    undefined,
    { timeout: 60000 },
  );
}

test('estúdio gera pré-visualização e exporta PNG em 4K', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  const lista = await readFile(join(RAIZ, 'samples/smartphones.txt'), 'utf8');
  await preencher(pagina, lista);
  await pagina.selectOption('#tema', 'noite');
  await pagina.fill('#marca', '@sualoja');
  await pagina.click('#gerar');

  await pagina.waitForSelector('.moldura .pagina', { timeout: 15000 });

  // A lista maior (42 produtos + 3 seções) tem que caber numa imagem só —
  // é o requisito explícito para o catálogo de celulares.
  const paginas = await pagina.locator('.moldura .pagina').count();
  assert.equal(paginas, 1, 'a lista de celulares tem que caber em uma página');

  const resumo = await pagina.textContent('#resumo');
  assert.match(resumo, /42 produtos/);
  assert.match(resumo, /2160×3840/);

  // Todos os 45 blocos (42 produtos + 3 seções) precisam estar desenhados:
  // caber numa página não pode significar cortar produto.
  const blocos = await pagina.locator('.moldura .pagina .linha').count();
  assert.equal(blocos, 42, 'produto sumiu ao comprimir para uma página');

  // Nenhuma linha pode vazar da área útil da página.
  const vazamentos = await pagina.evaluate(() => {
    const fora = [];
    for (const p of document.querySelectorAll('.moldura .pagina')) {
      const limite = p.getBoundingClientRect();
      for (const linha of p.querySelectorAll('.linha, .secao')) {
        const r = linha.getBoundingClientRect();
        if (r.bottom > limite.bottom + 0.5 || r.top < limite.top - 0.5) {
          fora.push(linha.textContent.slice(0, 40));
        }
      }
    }
    return fora;
  });
  assert.deepEqual(vazamentos, [], 'linhas fora da página');

  // A fonte embutida precisa estar realmente em uso. Se cair na fonte de
  // reserva, a paginação mede alturas erradas e o catálogo sai diferente em
  // cada máquina — que é exatamente o que embutir a fonte deveria evitar.
  const fonte = await pagina.evaluate(() => ({
    carregada: document.fonts.check('900 62px Inter'),
    aplicada: getComputedStyle(document.querySelector('.moldura .pagina')).fontFamily,
    embutida: [...document.fonts].some((f) => f.family === 'Inter' && f.status === 'loaded'),
  }));
  assert.ok(fonte.carregada, 'Inter não carregou');
  assert.ok(fonte.embutida, 'Inter não veio do arquivo embutido');
  assert.match(fonte.aplicada, /^"?Inter"?,/, `família aplicada: ${fonte.aplicada}`);

  // Exportação: o PNG precisa sair com 2160 px de largura.
  const dimensoes = await pagina.evaluate(async () => {
    const { paraPng } = await import('./src/render/export.js');
    const alvo = document.querySelector('.moldura .pagina');
    alvo.style.transform = 'none';
    const blob = await paraPng(alvo);
    alvo.style.transform = '';
    const bitmap = await createImageBitmap(blob);
    return { largura: bitmap.width, altura: bitmap.height, bytes: blob.size };
  });

  assert.equal(dimensoes.largura, 2160);
  assert.equal(dimensoes.altura, 3840);
  assert.ok(dimensoes.bytes > 20000, `PNG suspeito de estar vazio (${dimensoes.bytes} bytes)`);

  assert.deepEqual(erros, [], 'erros no console do navegador');
});

test('estúdio separa mensagens coladas em catálogos distintos', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  const lista = await readFile(join(RAIZ, 'samples/apple.txt'), 'utf8');
  await preencher(pagina, lista);
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina', { timeout: 15000 });

  const resumo = await pagina.textContent('#resumo');
  assert.match(resumo, /2 catálogo\(s\)/);
  assert.deepEqual(erros, []);
});

test('o checkbox de tema aleatório troca a paleta a cada geração', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await pagina.evaluate(() => localStorage.removeItem('gc:sorteio'));
  await preencher(pagina, await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'));

  // Sem o sorteio, duas gerações seguidas dão exatamente o mesmo fundo.
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');
  const fundoDe = () =>
    pagina.$eval('.moldura .pagina', (el) => getComputedStyle(el).backgroundImage);
  const fixo1 = await fundoDe();
  await pagina.click('#gerar');
  assert.equal(await fixo1, await fundoDe(), 'sem sorteio o tema tem que ser estável');

  // Ligado, cada geração traz uma paleta diferente da anterior.
  await pagina.check('#tema-aleatorio');
  await pagina.waitForSelector('.moldura .pagina');
  assert.ok(await pagina.isDisabled('#tema'), 'o seletor de tema deve ficar inerte');

  const fundos = [await fundoDe()];
  for (let i = 0; i < 3; i += 1) {
    await pagina.click('#gerar');
    await pagina.waitForSelector('.moldura .pagina');
    fundos.push(await fundoDe());
  }
  assert.equal(new Set(fundos).size, fundos.length, `paleta repetida: ${fundos.length} gerações`);

  // O nome do tema sorteado precisa aparecer, senão não dá para repetir depois.
  assert.match(await pagina.textContent('#resumo'), /temas: .+/);
  assert.deepEqual(erros, []);
});

test('layout de duas colunas pareia sem atravessar seção nem vazar da página', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, await readFile(join(RAIZ, 'samples/smartphones.txt'), 'utf8'));
  await pagina.selectOption('#layout', 'duplo');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');

  // Realme 10, Samsung 6, Xiaomi 26 produtos: 5 + 3 + 13 pares, nenhum vazio,
  // porque o pareamento respeita a fronteira de seção.
  assert.equal(await pagina.locator('.moldura .par').count(), 21);
  assert.equal(await pagina.locator('.moldura .par__vazio').count(), 0);
  assert.equal(await pagina.locator('.moldura .linha').count(), 42, 'produto sumiu no pareamento');

  // Duas colunas têm que render mais: mesma página única, escala bem maior.
  const escala = await pagina.$eval('.moldura .pagina', (el) =>
    Number(getComputedStyle(el).getPropertyValue('--escala')),
  );
  assert.equal(await pagina.locator('.moldura .pagina').count(), 1);
  assert.ok(escala > 0.6, `esperava escala bem acima da tabela (0.34), veio ${escala}`);

  const vazamentos = await pagina.evaluate(() => {
    const p = document.querySelector('.moldura .pagina');
    const limite = p.getBoundingClientRect();
    return [...p.querySelectorAll('.par, .secao')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.bottom > limite.bottom + 0.5 || r.top < limite.top - 0.5;
      })
      .map((el) => el.textContent.slice(0, 40));
  });
  assert.deepEqual(vazamentos, [], 'bloco fora da página');
  assert.deepEqual(erros, []);
});

test('seção com número ímpar de produtos deixa uma vaga vazia, não um cartão largo', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  // A lista de acessórios tem uma seção só, com 28 produtos... e a de iPhones
  // semi-novos tem 21, que é ímpar.
  await preencher(pagina, await readFile(join(RAIZ, 'samples/apple.txt'), 'utf8'));
  await pagina.selectOption('#layout', 'grade');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');

  // 5 produtos (ímpar) + 21 produtos (ímpar) = duas vagas vazias.
  assert.equal(await pagina.locator('.moldura .par__vazio').count(), 2);
  assert.equal(await pagina.locator('.moldura .cartao').count(), 26);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------ várias listas

test('várias caixas geram todos os catálogos de uma vez', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  // Começa com uma caixa só; as outras vêm do botão.
  assert.equal(await pagina.locator('#listas textarea').count(), 1);

  await preencher(pagina, [
    await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/smartphones.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/apple.txt'), 'utf8'),
  ]);
  assert.equal(await pagina.locator('#listas textarea').count(), 3);

  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');

  // TVs (1) + smartphones (1) + Apple, que sozinha rende dois catálogos = 4.
  const resumo = await pagina.textContent('#resumo');
  assert.match(resumo, /4 catálogo\(s\)/);
  assert.equal(await pagina.locator('.moldura .pagina').count(), 4);

  // 14 + 42 + 5 + 21
  assert.match(resumo, /82 produtos/);

  // Cada prévia tem o seu botão, e existe um para baixar tudo de uma vez.
  assert.equal(await pagina.locator('.previa__acoes button').count(), 4);
  assert.equal(await pagina.locator('#baixar-todas').count(), 1);
  assert.deepEqual(erros, []);
});

test('a prévia não estica além do que ela mostra', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  /*
   * Regressão real: a prévia se chamava `.cartao`, o mesmo nome do cartão de
   * produto em catalogo.css, e herdava dali `height: 100%`. Cada prévia
   * esticava até a altura do palco e abria um vão de mais de 1400px até a
   * seguinte. Em tela estreita, onde cada uma fica na sua linha, o defeito
   * aparecia inteiro — daí a janela de celular aqui.
   */
  await pagina.setViewportSize({ width: 390, height: 900 });
  await preencher(pagina, [
    await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/smartphones.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/acessorios.txt'), 'utf8'),
  ]);

  await pagina.click('#gerar');
  await pagina.waitForSelector('.previa');

  const medidas = await pagina.evaluate(() => {
    const previas = [...document.querySelectorAll('.previa')];
    const caixas = previas.map((p) => ({
      previa: p.getBoundingClientRect(),
      soma:
        p.querySelector('.moldura').getBoundingClientRect().height +
        p.querySelector('.previa__acoes').getBoundingClientRect().height,
    }));
    return {
      // Quanto cada prévia passa da altura do que ela de fato mostra.
      sobras: caixas.map((c) => Math.round(c.previa.height - c.soma)),
      vaos: caixas
        .slice(1)
        .map((c, i) => Math.round(c.previa.top - caixas[i].previa.bottom)),
    };
  });

  // O gap de 8px entre a moldura e a linha de ações é a única folga esperada.
  for (const sobra of medidas.sobras) assert.ok(sobra <= 10, `sobra de ${sobra}px na prévia`);
  // E entre uma prévia e a próxima, só o gap do palco.
  for (const vao of medidas.vaos) assert.ok(vao <= 30, `vão de ${vao}px entre prévias`);
  assert.deepEqual(erros, []);
});

test('o botão de cada prévia salva, não compartilha', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8')]);
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  const rotulos = await pagina.locator('.previa__acoes button').allTextContents();
  for (const r of rotulos) assert.equal(r, 'Salvar imagem');

  // Mesmo num aparelho que oferece a folha nativa, o caminho é o download.
  await pagina.evaluate(() => {
    window.__compartilhou = false;
    navigator.share = async () => {
      window.__compartilhou = true;
    };
    navigator.canShare = () => true;
  });

  const baixado = pagina.waitForEvent('download');
  await pagina.locator('.previa__acoes button').first().click();
  await baixado;

  assert.equal(await pagina.evaluate(() => window.__compartilhou), false);
  assert.deepEqual(erros, []);
});

test('caixa vazia é ignorada e remover uma não derruba as outras', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [
    await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'),
    '   ',
    await readFile(join(RAIZ, 'samples/smartphones.txt'), 'utf8'),
  ]);

  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');
  assert.match(await pagina.textContent('#resumo'), /2 catálogo\(s\)/);

  // Remove a do meio (a vazia); as outras duas continuam.
  await pagina.locator('.lista__remover').nth(1).click();
  assert.equal(await pagina.locator('#listas textarea').count(), 2);

  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');
  assert.match(await pagina.textContent('#resumo'), /2 catálogo\(s\)/);
  assert.deepEqual(erros, []);
});

test('com uma lista só o botão de remover fica escondido', async (t) => {
  const { navegador, pagina } = await abrirEstudio();
  t.after(() => navegador.close());

  assert.equal(await pagina.locator('.lista__remover').first().isVisible(), false);
  await pagina.click('#adicionar');
  assert.equal(await pagina.locator('.lista__remover').first().isVisible(), true);

  // Voltando a uma, some de novo — a tela nunca fica sem entrada nenhuma.
  await pagina.locator('.lista__remover').nth(1).click();
  assert.equal(await pagina.locator('.lista__remover').first().isVisible(), false);
});

test('listas de mesmo título não se sobrescrevem no download', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  const tvs = await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8');
  await preencher(pagina, [tvs, tvs]);
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  assert.equal(await pagina.locator('.moldura .pagina').count(), 2);

  // Os dois catálogos têm o mesmo título; o nome do arquivo precisa diferir,
  // senão o segundo download sobrescreve o primeiro.
  // Espera o evento de cada download, não um intervalo fixo: sob carga o
  // tempo fixo às vezes não bastava e o teste falhava sem haver defeito.
  const nomes = [];
  for (const b of await pagina.locator('.previa__acoes button').all()) {
    const [download] = await Promise.all([pagina.waitForEvent('download'), b.click()]);
    nomes.push(download.suggestedFilename());
  }

  assert.equal(nomes.length, 2, `esperava 2 downloads, veio ${nomes.length}`);
  assert.notEqual(nomes[0], nomes[1], `os dois vieram como "${nomes[0]}"`);
  assert.deepEqual(erros, []);
});

test('baixar várias vezes seguidas continua funcionando', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  // O relato veio do celular: depois do primeiro download, nenhum outro saía
  // sem recarregar a página. Aqui o mesmo botão é acionado várias vezes e
  // depois os dos outros catálogos, sem recarregar nada no meio.
  await preencher(pagina, [
    await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/apple.txt'), 'utf8'),
  ]);
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  const botoes = await pagina.locator('.previa__acoes button').all();
  assert.equal(botoes.length, 3);

  const baixar = async (botao) => {
    const [download] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 20000 }),
      botao.click(),
    ]);
    return download.suggestedFilename();
  };

  // Três vezes o mesmo botão: a partir da segunda o PNG vem do cache.
  for (let i = 0; i < 3; i += 1) {
    assert.match(await baixar(botoes[0]), /\.png$/, `repetição ${i + 1} falhou`);
  }

  // E os outros continuam respondendo depois disso.
  for (const botao of botoes.slice(1)) {
    assert.match(await baixar(botao), /\.png$/);
  }

  assert.deepEqual(erros, []);
});

test('a prévia volta ao tamanho normal mesmo se a exportação falhar', async (t) => {
  const { navegador, pagina } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'));

  /*
   * A sabotagem entra antes de gerar: a rasterização acontece junto com a
   * prévia, não no clique do botão. Quebrar o canvas depois não provaria nada,
   * porque o PNG já estaria pronto e guardado.
   */
  await pagina.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = () => {
      throw new Error('memória insuficiente (simulado)');
    };
  });

  await pagina.click('#gerar');
  await pagina.waitForFunction(() => document.querySelector('#avisos li'));

  // A prévia não pode sair da falha com outra escala — a exportação trabalha
  // numa cópia e não deve tocar nela.
  const inline = await pagina.$eval('.moldura .pagina', (el) => el.style.transform);
  assert.equal(inline, '', 'a prévia ficou com a escala da exportação');
  const escala = await pagina.$eval('.moldura .pagina', (el) => getComputedStyle(el).transform);
  assert.match(escala, /^matrix\(0\.33/, `escala inesperada: ${escala}`);

  // E o erro precisa ficar visível, não sumir em silêncio.
  assert.match(await pagina.textContent('#avisos'), /memória insuficiente/);
});

test('celular: "Salvar todas" salva uma imagem por toque, sem sequência automática', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio({ celular: true });
  t.after(() => navegador.close());

  /*
   * O relato: no Chrome do Android a primeira imagem baixava e as seguintes
   * não, até recarregar. Downloads em sequência sem toque novo caem no
   * bloqueio de "vários arquivos"; aqui cada toque dispara exatamente um.
   */
  await preencher(pagina, [
    await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/smartphones.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/acessorios.txt'), 'utf8'),
  ]);
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  const barra = pagina.locator('#baixar-todas');
  assert.equal(await barra.textContent(), 'Salvar a 1ª de 3');
  assert.match(await pagina.textContent('.palco__dica'), /uma imagem por toque/);

  const baixados = [];
  pagina.on('download', (d) => baixados.push(d.suggestedFilename()));
  for (let i = 0; i < 3; i += 1) {
    await Promise.all([pagina.waitForEvent('download'), barra.click()]);
    // Nenhum download extra sai sozinho depois do toque.
    await pagina.waitForTimeout(900);
    assert.equal(baixados.length, i + 1, `toque ${i + 1} gerou ${baixados.length} downloads`);
  }
  assert.equal(new Set(baixados).size, 3, baixados.join(', '));
  assert.match(await barra.textContent(), /3 imagens salvas/);

  // Gerar de novo na mesma tela volta a oferecer o salvamento.
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);
  assert.equal(await barra.textContent(), 'Salvar a 1ª de 3');
  await Promise.all([pagina.waitForEvent('download'), pagina.locator('.previa__acoes button').first().click()]);
  assert.deepEqual(erros, []);
});

test('cada prévia tem "Abrir", que leva ao PNG numa aba nova', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8')]);
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  const abrir = pagina.locator('.previa__abrir').first();
  assert.equal(await abrir.isVisible(), true);
  assert.equal(await abrir.getAttribute('target'), '_blank');
  const href = await abrir.getAttribute('href');
  assert.match(href, /^blob:/);
  const tipo = await pagina.evaluate(async (u) => (await fetch(u)).headers.get('content-type'), href);
  assert.equal(tipo, 'image/png');

  // Salvar reaproveita a mesma URL, sem criar uma nova a cada toque.
  await Promise.all([pagina.waitForEvent('download'), pagina.locator('.previa__acoes button').first().click()]);
  assert.equal(await abrir.getAttribute('href'), href);
  assert.deepEqual(erros, []);
});

test('gerar de novo no meio da preparação para a fila antiga', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [
    await readFile(join(RAIZ, 'samples/smartphones.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/apple.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/acessorios.txt'), 'utf8'),
  ]);

  // Conta quantas rasterizações acontecem ao mesmo tempo.
  await pagina.evaluate(() => {
    window.__simultaneas = 0;
    window.__pico = 0;
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...resto) {
      window.__simultaneas += 1;
      window.__pico = Math.max(window.__pico, window.__simultaneas);
      return original.call(this, (b) => { window.__simultaneas -= 1; cb(b); }, ...resto);
    };
  });

  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  assert.equal(await pagina.evaluate(() => window.__pico), 1, 'duas imagens sendo geradas ao mesmo tempo');
  assert.deepEqual(erros, []);
});

test('mosaico: grade fixa, o que não cabe vai para a imagem seguinte, sem cartão estourado', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/acessorios-varejo.txt'), 'utf8')]);
  await pagina.selectOption('#layout', 'mosaico');
  assert.equal(await pagina.isVisible('#painel-mosaico'), true);
  await pagina.click('[data-grade="3x4"]');
  assert.match(await pagina.textContent('#mos-conta'), /12 cartões por imagem/);
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');

  // 34 produtos em 3×4 = 12 por imagem → 3 imagens.
  assert.equal(await pagina.locator('.moldura .pagina').count(), 3);
  assert.equal(await pagina.locator('.moldura .mcard:not(.mcard--vazio)').count(), 34);

  const medidas = await pagina.evaluate(() => {
    const paginas = [...document.querySelectorAll('.moldura .pagina')];
    return paginas.map((p) => {
      const cartoes = [...p.querySelectorAll('.mcard')];
      const linhas = p.querySelectorAll('.mosaico__linha').length;
      const estouro = cartoes.filter((c) => !c.classList.contains('mcard--vazio'))
        .filter((c) => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1).length;
      // offsetWidth, não getBoundingClientRect: a prévia que está virando PNG
      // perde a redução por um instante, e o tamanho visual mudaria.
      return { linhas, estouro, largura: cartoes[0].offsetWidth, altura: cartoes[0].offsetHeight };
    });
  });
  for (const m of medidas) {
    assert.equal(m.linhas, 4, 'quatro linhas em toda imagem, inclusive a última');
    assert.equal(m.estouro, 0, 'cartão com texto estourado');
  }
  // Cartão do mesmo tamanho em todas as imagens.
  assert.equal(new Set(medidas.map((m) => `${m.largura}x${m.altura}`)).size, 1, JSON.stringify(medidas));

  // Mais linhas, menos imagens.
  await pagina.click('[data-grade="4x6"]');
  await pagina.click('#gerar');
  await pagina.waitForFunction(() => document.querySelectorAll('.moldura .pagina').length === 2);
  assert.deepEqual(erros, []);
});

test('configurações ficam salvas ao recarregar, o texto das listas não, e "Restaurar padrão" volta tudo', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  // Rascunho deixado por uma versão anterior: some ao abrir.
  await pagina.evaluate(() => localStorage.setItem('gc:listas', JSON.stringify(['lista velha'])));

  const lista = await readFile(join(RAIZ, 'samples/atacado-celulares.txt'), 'utf8');
  await preencher(pagina, [lista, 'segunda lista']);
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.click('[data-grade="2x4"]');
  await pagina.selectOption('#mos-enfase', 'cartao');
  await pagina.selectOption('#mos-cartao', 'parcelas');
  await pagina.selectOption('#tema', 'menta');
  await pagina.fill('#marca', '@minhaloja');
  await pagina.fill('#remover', 'LANÇAMENTO');
  await pagina.uncheck('#mostrar-data');
  await pagina.fill('#titulo', 'Título só de hoje');
  await pagina.waitForTimeout(500);

  await pagina.reload({ waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');

  assert.equal(await pagina.inputValue('#layout'), 'mosaico');
  assert.equal(await pagina.isVisible('#painel-mosaico'), true);
  assert.equal(await pagina.inputValue('#mos-colunas'), '2');
  assert.equal(await pagina.inputValue('#mos-linhas'), '4');
  assert.equal(await pagina.inputValue('#mos-enfase'), 'cartao');
  assert.equal(await pagina.inputValue('#mos-cartao'), 'parcelas');
  assert.equal(await pagina.inputValue('#tema'), 'menta');
  assert.equal(await pagina.inputValue('#marca'), '@minhaloja');
  assert.equal(await pagina.inputValue('#remover'), 'LANÇAMENTO');
  assert.equal(await pagina.isChecked('#mostrar-data'), false);
  // Título personalizado vale para uma lista só: não volta.
  assert.equal(await pagina.inputValue('#titulo'), '');
  // O texto das listas não fica guardado: volta uma caixa vazia.
  const caixas = await pagina.locator('#listas textarea').evaluateAll((els) => els.map((e) => e.value));
  assert.deepEqual(caixas, ['']);
  const guardado = await pagina.evaluate(() => JSON.stringify({ ...localStorage }));
  assert.doesNotMatch(guardado, /LISTA EXCLUSIVA|segunda lista|lista velha/, 'texto de lista no armazenamento');
  assert.equal(await pagina.evaluate(() => localStorage.getItem('gc:listas')), null);

  await preencher(pagina, [lista, 'segunda lista']);

  await pagina.click('#restaurar');
  assert.equal(await pagina.inputValue('#layout'), 'tabela');
  assert.equal(await pagina.isVisible('#painel-mosaico'), false);
  assert.equal(await pagina.inputValue('#mos-colunas'), '3');
  assert.equal(await pagina.inputValue('#marca'), '');
  assert.equal(await pagina.isChecked('#mostrar-data'), true);
  // Restaurar mexe nas configurações, não nas listas.
  assert.equal(await pagina.locator('#listas textarea').count(), 2);

  await pagina.reload({ waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');
  assert.equal(await pagina.inputValue('#layout'), 'tabela', 'o padrão restaurado também fica salvo');
  assert.deepEqual(erros, []);
});

test('a prévia não aparece ampliada enquanto a imagem é preparada', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/acessorios-varejo.txt'), 'utf8')]);
  await pagina.selectOption('#layout', 'mosaico');

  // Registra qualquer mudança de estilo nas prévias durante a preparação.
  await pagina.evaluate(() => {
    window.__ampliou = 0;
    new MutationObserver((mudancas) => {
      for (const m of mudancas) {
        if (m.target.classList?.contains('pagina') && m.target.closest('.moldura') && m.target.style.transform) {
          window.__ampliou += 1;
        }
      }
    }).observe(document.getElementById('palco'), { subtree: true, attributes: true, attributeFilter: ['style'] });
  });

  await pagina.click('#gerar');
  await esperarPreparadas(pagina);
  assert.equal(await pagina.evaluate(() => window.__ampliou), 0);

  // E o PNG continua saindo em tamanho real.
  const [download] = await Promise.all([
    pagina.waitForEvent('download'),
    pagina.locator('.previa__acoes button').first().click(),
  ]);
  const { createReadStream } = await import('node:fs');
  const caminho = await download.path();
  const cabecalho = await new Promise((resolve) => {
    createReadStream(caminho, { start: 16, end: 23 }).on('data', resolve);
  });
  assert.equal(cabecalho.readUInt32BE(0), 2160, 'largura do PNG');
  assert.equal(cabecalho.readUInt32BE(4), 3840, 'altura do PNG');
  assert.deepEqual(erros, []);
});

test('tons: a lista de temas e o sorteio seguem a escolha, e ela fica salva', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8')]);

  // Lista de temas filtrada.
  await pagina.selectOption('#tom', 'claro');
  const tons = await pagina.evaluate(async () => {
    const { tomDoTema, TEMAS } = await import('./src/themes/temas.js');
    return [...document.querySelectorAll('#tema option')].map((o) => tomDoTema(TEMAS[o.value]));
  });
  assert.ok(tons.length > 0);
  assert.deepEqual([...new Set(tons)], ['claro']);

  // Sorteio só de claros, várias vezes.
  await pagina.check('#tema-aleatorio');
  for (let i = 0; i < 4; i += 1) {
    await pagina.click('#gerar');
    await pagina.waitForSelector('.moldura .pagina');
    assert.match(await pagina.textContent('#resumo'), /temas: .* claro$/);
  }

  // Só escuros: nenhum sorteado claro.
  await pagina.selectOption('#tom', 'escuro');
  for (let i = 0; i < 4; i += 1) {
    await pagina.click('#gerar');
    await pagina.waitForSelector('.moldura .pagina');
    assert.doesNotMatch(await pagina.textContent('#resumo'), /claro$/);
  }

  // Justificado no nome, e as duas escolhas sobrevivem à recarga.
  await pagina.selectOption('#al-nome', 'justificado');
  await pagina.waitForTimeout(500);
  await pagina.reload({ waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');
  assert.equal(await pagina.inputValue('#tom'), 'escuro');
  assert.equal(await pagina.inputValue('#al-nome'), 'justificado');
  // O texto da lista não volta com a recarga; cola de novo.
  await preencher(pagina, [await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8')]);
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');
  assert.equal(await pagina.getAttribute('.moldura .pagina', 'data-alinha-nome'), 'justificado');
  const alinhamento = await pagina.$eval('.moldura .linha__nome', (el) => getComputedStyle(el).textAlign);
  assert.equal(alinhamento, 'justify');
  assert.deepEqual(erros, []);
});

test('mosaico: centralizar linha incompleta, conteúdo no centro e contorno — e tudo fica salvo', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/atacado-celulares.txt'), 'utf8')]);
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.fill('#mos-colunas', '5');
  await pagina.fill('#mos-linhas', '8');
  await pagina.check('#mos-centralizar');
  await pagina.check('#mos-contorno');
  await pagina.selectOption('#mos-disposicao', 'centro');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');

  const g = await pagina.evaluate(() => {
    const p = document.querySelector('.moldura .pagina');
    // MOTOROLA tem um aparelho só: a primeira linha é incompleta.
    const linha = p.querySelector('.mosaico__linha');
    const cartao = linha.querySelector('.mcard');
    const cheia = [...p.querySelectorAll('.mosaico__linha')].find((l) => l.querySelectorAll('.mcard').length === 5);
    const esquerda = cartao.offsetLeft - linha.offsetLeft;
    const direita = linha.offsetLeft + linha.offsetWidth - (cartao.offsetLeft + cartao.offsetWidth);
    // Conteúdo no centro: o vão de cima e o de baixo dentro do cartão quase iguais.
    const topo = cartao.querySelector('.mcard__topo');
    const precos = cartao.querySelector('.mcard__precos');
    const vaoCima = topo.offsetTop - cartao.offsetTop;
    const vaoBaixo = cartao.offsetTop + cartao.offsetHeight - (precos.offsetTop + precos.offsetHeight);
    return {
      centro: linha.classList.contains('mosaico__linha--centro'),
      esquerda, direita,
      larguraCartao: cartao.offsetWidth,
      larguraNaCheia: cheia.querySelector('.mcard').offsetWidth,
      vaoCima, vaoBaixo,
      borda: parseFloat(getComputedStyle(cartao).borderTopWidth),
    };
  });
  assert.equal(g.centro, true);
  assert.ok(Math.abs(g.esquerda - g.direita) <= 2, `cartão fora do centro: ${g.esquerda} x ${g.direita}`);
  assert.ok(Math.abs(g.larguraCartao - g.larguraNaCheia) <= 1, 'cartão centralizado mudou de tamanho');
  assert.ok(Math.abs(g.vaoCima - g.vaoBaixo) <= 3, `conteúdo fora do centro: ${g.vaoCima} x ${g.vaoBaixo}`);
  assert.ok(g.borda >= 2, `sem contorno: ${g.borda}px`);

  await pagina.waitForTimeout(500);
  await pagina.reload({ waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');
  assert.equal(await pagina.isChecked('#mos-centralizar'), true);
  assert.equal(await pagina.isChecked('#mos-contorno'), true);
  assert.equal(await pagina.inputValue('#mos-disposicao'), 'centro');
  assert.equal(await pagina.inputValue('#mos-colunas'), '5');
  assert.deepEqual(erros, []);
});

test('perfis: criar, aplicar por lista, editar, voltar no dia seguinte e apagar', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());
  pagina.on('dialog', (d) => d.accept());

  // Sem nome não salva.
  await pagina.click('#perfil-salvar');
  assert.match(await pagina.textContent('#perfil-estado'), /Dê um nome/);

  // Perfil "Atacado": mosaico 3×5.
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.click('[data-grade="3x5"]');
  await pagina.selectOption('#tema', 'noite');
  await pagina.fill('#perfil-nome', 'Atacado');
  await pagina.click('#perfil-salvar');
  assert.match(await pagina.textContent('#perfil-estado'), /Editando "Atacado" · salvo/);

  // Perfil "Varejo": tabela com outro tema, a partir do Atacado, com outro nome.
  await pagina.selectOption('#layout', 'tabela');
  await pagina.selectOption('#tema', 'menta');
  assert.match(await pagina.textContent('#perfil-estado'), /alterações não salvas/);
  await pagina.fill('#perfil-nome', 'Varejo');
  await pagina.click('#perfil-novo');
  assert.match(await pagina.textContent('#perfil-estado'), /Editando "Varejo" · salvo/);

  // Nome repetido é recusado.
  await pagina.fill('#perfil-nome', 'atacado');
  await pagina.click('#perfil-novo');
  assert.match(await pagina.textContent('#perfil-estado'), /Já existe um perfil "atacado"/);
  await pagina.fill('#perfil-nome', 'Varejo');

  // Duas listas, cada uma com o seu perfil.
  await preencher(pagina, [
    await readFile(join(RAIZ, 'samples/atacado-celulares.txt'), 'utf8'),
    await readFile(join(RAIZ, 'samples/tvs.txt'), 'utf8'),
  ]);
  const seletores = pagina.locator('#listas .lista__perfil');
  const idDe = async (nome) => pagina.$eval('#perfil-edicao', (s, n) => [...s.options].find((o) => o.text === n).value, nome);
  await seletores.nth(0).selectOption(await idDe('Atacado'));
  await seletores.nth(1).selectOption(await idDe('Varejo'));
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');

  const geradas = async () => pagina.$$eval('.previa', (ps) => ps.map((p) => ({
    layout: p.querySelector('.pagina').dataset.layout,
    rotulo: p.querySelector('.previa__acoes span').textContent,
    cartoesPorLinha: p.querySelector('.mosaico__linha')?.querySelectorAll('.mcard').length ?? 0,
  })));
  let r = await geradas();
  assert.equal(r[0].layout, 'mosaico');
  assert.match(r[0].rotulo, /· Atacado$/);
  assert.equal(r.at(-1).layout, 'tabela');
  assert.match(r.at(-1).rotulo, /· Varejo$/);

  // Editar o Atacado (4 colunas) e salvar muda a próxima geração dele.
  await pagina.selectOption('#perfil-edicao', await idDe('Atacado'));
  assert.equal(await pagina.inputValue('#layout'), 'mosaico', 'abrir o perfil traz as opções dele');
  assert.equal(await pagina.inputValue('#mos-colunas'), '3');
  await pagina.fill('#mos-colunas', '4');
  await pagina.click('#perfil-salvar');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina');
  r = await geradas();
  assert.equal(r[0].cartoesPorLinha, 4);

  // Dia seguinte: perfis e a escolha de cada caixa voltam; o texto, não.
  await pagina.waitForTimeout(400);
  await pagina.reload({ waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');
  const caixas = await pagina.$$eval('#listas .lista', (ls) => ls.map((l) => ({
    texto: l.querySelector('textarea').value,
    perfil: l.querySelector('.lista__perfil').selectedOptions[0].text,
  })));
  assert.deepEqual(caixas, [{ texto: '', perfil: 'Atacado' }, { texto: '', perfil: 'Varejo' }]);
  const opcoesEditor = await pagina.$$eval('#perfil-edicao option', (os) => os.map((o) => o.text));
  assert.deepEqual(opcoesEditor.slice(1), ['Atacado', 'Varejo']);

  // Apagar o Varejo: a lista que usava ele passa para a configuração do painel.
  await pagina.selectOption('#perfil-edicao', await idDe('Varejo'));
  await pagina.click('#perfil-apagar');
  assert.equal(await pagina.locator('#perfil-edicao option').count(), 2);
  assert.equal(await seletores.nth(1).inputValue(), '');
  assert.equal(await seletores.nth(0).evaluate((s) => s.selectedOptions[0].text), 'Atacado');
  assert.deepEqual(erros, []);
});

test('mosaico com foto: cada cartão ganha a foto, e "Alterar" troca a de um produto só', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  // Duas fotos de mentira, feitas no próprio navegador: vermelha e azul.
  const [vermelha, azul] = await pagina.evaluate(() => ['#d11', '#13c'].map((cor) => {
    const c = document.createElement('canvas');
    c.width = 60;
    c.height = 90;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 60, 90);
    ctx.fillStyle = cor;
    ctx.fillRect(15, 10, 30, 70);
    return c.toDataURL('image/png').split(',')[1];
  }));
  const fotos = { 'a.png': Buffer.from(vermelha, 'base64'), 'b.png': Buffer.from(azul, 'base64') };
  await pagina.route('https://fotos.teste/**', (rota) => rota.fulfill({
    body: fotos[new URL(rota.request().url()).pathname.slice(1)],
    contentType: 'image/png',
    headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  let buscas = 0;
  await pagina.route('https://caixa-kal3.vercel.app/api/product-images**', (rota) => {
    if (rota.request().method() === 'OPTIONS') {
      return rota.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' } });
    }
    // As fotos de sites sem CORS passam pelo proxy da própria API.
    const proxy = new URL(rota.request().url()).searchParams.get('proxyUrl');
    if (proxy) {
      return rota.fulfill({
        body: fotos[new URL(proxy).pathname.slice(1)],
        contentType: 'image/png',
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }
    buscas += 1;
    return rota.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ ok: true, images: [{ url: 'https://fotos.teste/a.png' }, { url: 'https://fotos.teste/b.png' }] }),
    });
  });

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/apple.txt'), 'utf8')]);
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.check('#mos-foto');
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  const cartoes = await pagina.$$eval('.moldura .mcard:not(.mcard--vazio)', (cs) => cs.map((c) => ({
    chave: c.dataset.chave,
    foto: c.querySelector('.mcard__foto img')?.getAttribute('src') ?? '',
    alturaFoto: c.querySelector('.mcard__foto')?.offsetHeight ?? 0,
    alturaCartao: c.offsetHeight,
    estourou: c.scrollHeight > c.clientHeight + 1,
  })));
  assert.ok(cartoes.length > 5);
  for (const c of cartoes) {
    assert.ok(c.chave, 'cartão sem chave');
    assert.match(c.foto, /^data:image\/jpeg;base64,/, 'a foto precisa ir embutida, senão some do PNG');
    assert.ok(c.alturaFoto >= c.alturaCartao * 0.4, `foto espremida: ${c.alturaFoto} de ${c.alturaCartao}`);
    assert.equal(c.estourou, false);
  }
  assert.match(await pagina.textContent('.fotos__conta'), /^(\d+) de \1 com foto$/);

  // Tocar no primeiro cartão abre a troca daquele produto.
  const antes = buscas;
  const primeiro = cartoes[0];
  await pagina.locator('.moldura .mcard[data-chave]').first().click();
  await pagina.waitForSelector('#foto-dialogo[open] .candidata img');
  assert.equal(await pagina.locator('.candidata').count(), 2);
  assert.equal(await pagina.getAttribute('.candidata >> nth=0', 'aria-current'), 'true', 'a foto em uso aparece marcada');
  await pagina.locator('.candidata').nth(1).click();
  await pagina.waitForSelector('#foto-dialogo:not([open])', { state: 'attached' });
  await esperarPreparadas(pagina);

  const depois = await pagina.$$eval('.moldura .mcard:not(.mcard--vazio)', (cs) => cs.map((c) => ({
    chave: c.dataset.chave,
    foto: c.querySelector('.mcard__foto img')?.getAttribute('src') ?? '',
  })));
  assert.notEqual(depois[0].foto, primeiro.foto, 'a foto do cartão tocado não mudou');
  assert.equal(depois.filter((c) => c.foto === depois[0].foto).length, 1, 'a troca vazou para outros cartões');
  assert.equal(buscas - antes, 1, 'só a busca do diálogo: as outras fotos já estavam guardadas');

  const guardado = await pagina.evaluate((chave) => JSON.parse(localStorage.getItem('gc:fotos'))[chave], primeiro.chave);
  assert.equal(guardado.estado, 'escolhida');
  assert.equal(guardado.url, 'https://fotos.teste/b.png');

  // "Cartão sem foto" tira só a deste produto.
  await pagina.locator('.foto-item button').first().click();
  await pagina.click('#dlg-sem');
  await pagina.waitForSelector('#foto-dialogo:not([open])', { state: 'attached' });
  await pagina.waitForSelector('.foto-item[data-estado="nenhuma"]');
  assert.deepEqual(erros, []);
});

test('caixa de destaque no preço fora do aleatório: ativa, escolhe dinheiro ou cartão, formato e cor', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/acessorios-varejo.txt'), 'utf8')]);
  // No profissional sempre há uma caixa; aqui interessa ligar e desligar.
  await pagina.selectOption('#acabamento', 'classico');
  await pagina.selectOption('#tema', 'limpo');
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .mcard');

  const estilosPrecos = () =>
    pagina.evaluate(() => {
      // Escolhe um cartão que tenha os dois preços.
      const card = [...document.querySelectorAll('.moldura .mcard')].find(
        (c) => c.querySelector('.mcard__preco--avista') && c.querySelector('.mcard__preco--parcelado'),
      );
      const a = card.querySelector('.mcard__preco--avista');
      const p = card.querySelector('.mcard__preco--parcelado');
      const ca = getComputedStyle(a);
      const cp = getComputedStyle(p);
      return {
        avistaBg: ca.backgroundColor,
        avistaRaio: parseFloat(ca.borderTopLeftRadius),
        cartaoBg: cp.backgroundColor,
        cartaoRaio: parseFloat(cp.borderTopLeftRadius),
        cartaoCorTexto: cp.color,
        avistaTop: a.offsetTop,
        cartaoTop: p.offsetTop,
        estourou: card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1,
      };
    });

  // No tema claro "limpo" sem a caixa ligada, os dois preços são transparentes.
  let e = await estilosPrecos();
  assert.equal(e.avistaBg, 'rgba(0, 0, 0, 0)');
  assert.equal(e.cartaoBg, 'rgba(0, 0, 0, 0)');
  assert.ok(e.avistaTop < e.cartaoTop, 'padrão: dinheiro em cima, cartão embaixo');

  // Ativa a caixa no dinheiro (padrão) com cor do tema.
  await pagina.check('#caixa-ativa');
  assert.equal(await pagina.isVisible('#painel-caixa'), true);
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina[data-caixa-preco="avista"]');
  e = await estilosPrecos();
  assert.notEqual(e.avistaBg, 'rgba(0, 0, 0, 0)', 'dinheiro deveria ganhar caixa colorida');
  assert.equal(e.cartaoBg, 'rgba(0, 0, 0, 0)', 'cartão deve continuar discreto');
  assert.equal(e.estourou, false);

  // Move a caixa para o cartão, quinas vivas, cor verde, e põe cartão em cima.
  await pagina.selectOption('#caixa-alvo', 'cartao');
  await pagina.selectOption('#caixa-formato', 'reto');
  await pagina.selectOption('#caixa-cor-modo', '#15803d');
  await pagina.selectOption('#ordem-precos', 'cartao');
  await pagina.selectOption('#mos-enfase', 'cartao');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina[data-caixa-preco="cartao"][data-ordem-precos="cartao"]');

  e = await estilosPrecos();
  assert.equal(e.cartaoBg, 'rgb(21, 128, 61)', 'cartão deveria receber a cor verde');
  assert.equal(e.avistaBg, 'rgba(0, 0, 0, 0)', 'dinheiro deveria perder a caixa');
  assert.equal(e.cartaoRaio, 0, 'quinas vivas = raio 0');
  assert.ok(e.cartaoTop < e.avistaTop, 'cartão deveria ficar acima do dinheiro');
  assert.equal(e.estourou, false);

  // Formato cápsula + cor personalizada amarela (texto escuro para contraste).
  await pagina.selectOption('#caixa-formato', 'capsula');
  await pagina.selectOption('#caixa-cor-modo', 'personalizada');
  assert.equal(await pagina.isVisible('#caixa-cor'), true);
  await pagina.fill('#caixa-cor', '#eab308');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina[data-caixa-formato="capsula"]');

  e = await estilosPrecos();
  assert.equal(e.cartaoBg, 'rgb(234, 179, 8)');
  assert.ok(e.cartaoRaio > 8, `esperava raio arredondado na cápsula, veio ${e.cartaoRaio}`);
  assert.equal(e.cartaoCorTexto, 'rgb(17, 17, 17)', 'amarelo precisa de texto escuro');
  assert.equal(e.estourou, false);

  // Persistência ao recarregar e volta ao padrão em "Restaurar padrão".
  await pagina.waitForTimeout(500);
  await pagina.reload({ waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');
  assert.equal(await pagina.isChecked('#caixa-ativa'), true);
  assert.equal(await pagina.inputValue('#caixa-alvo'), 'cartao');
  assert.equal(await pagina.inputValue('#caixa-formato'), 'capsula');
  assert.equal(await pagina.inputValue('#caixa-cor-modo'), 'personalizada');
  assert.equal(await pagina.inputValue('#caixa-cor'), '#eab308');
  assert.equal(await pagina.inputValue('#ordem-precos'), 'cartao');

  await pagina.click('#restaurar');
  assert.equal(await pagina.isChecked('#caixa-ativa'), false);
  assert.equal(await pagina.isVisible('#painel-caixa'), false);
  assert.equal(await pagina.inputValue('#ordem-precos'), 'avista');
  assert.deepEqual(erros, []);
});

test('tema aleatório com caixa no cartão mantém as cores sorteadas no preço de cartão', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await pagina.evaluate(() => localStorage.removeItem('gc:sorteio'));
  await preencher(pagina, [await readFile(join(RAIZ, 'samples/acessorios-varejo.txt'), 'utf8')]);
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.check('#tema-aleatorio');
  await pagina.check('#caixa-ativa');
  await pagina.selectOption('#caixa-alvo', 'cartao');

  const lerFundoCartao = () =>
    pagina.evaluate(() => {
      const card = [...document.querySelectorAll('.moldura .mcard')].find(
        (c) => c.querySelector('.mcard__preco--avista') && c.querySelector('.mcard__preco--parcelado'),
      );
      const p = card.querySelector('.mcard__preco--parcelado');
      const a = card.querySelector('.mcard__preco--avista');
      return {
        cartaoImg: getComputedStyle(p).backgroundImage,
        avistaImg: getComputedStyle(a).backgroundImage,
      };
    });

  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina[data-caixa-preco="cartao"]');
  const g1 = await lerFundoCartao();
  assert.match(g1.cartaoImg, /gradient/, 'cartão deveria receber o gradiente sorteado');
  assert.equal(g1.avistaImg, 'none', 'dinheiro não deveria ficar com o gradiente');

  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina[data-caixa-preco="cartao"]');
  const g2 = await lerFundoCartao();
  assert.match(g2.cartaoImg, /gradient/);
  assert.notEqual(g2.cartaoImg, g1.cartaoImg, 'a cor da caixa sorteada deve mudar a cada geração');
  assert.deepEqual(erros, []);
});

test('centavos menores encolhe a parte decimal no navegador, persiste ao recarregar e volta ao padrão', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await preencher(pagina, [await readFile(join(RAIZ, 'samples/acessorios-varejo.txt'), 'utf8')]);
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.selectOption('#mos-cartao', 'parcelas');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .mcard');

  // Desligado por padrão: nenhum span de centavos.
  assert.equal(await pagina.locator('.moldura .preco__centavos').count(), 0);

  // Ligado: centavos aparecem menores que a parte inteira, sem estourar nenhum cartão.
  await pagina.check('#centavos-menores');
  await pagina.click('#gerar');
  await pagina.waitForSelector('.moldura .pagina[data-centavos-menores="sim"]');

  const medida = await pagina.evaluate(() => {
    const cent = document.querySelector('.moldura .mcard__parcela .preco__centavos');
    const pai = cent?.parentElement;
    const estouros = [...document.querySelectorAll('.moldura .mcard:not(.mcard--vazio)')].filter(
      (c) => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1,
    ).length;
    return {
      texto: cent?.textContent ?? '',
      fonteCent: cent ? parseFloat(getComputedStyle(cent).fontSize) : 0,
      fontePai: pai ? parseFloat(getComputedStyle(pai).fontSize) : 0,
      estouros,
    };
  });
  assert.match(medida.texto, /^,\d{2}$/);
  assert.ok(
    medida.fonteCent > 0 && medida.fonteCent < medida.fontePai * 0.7,
    `centavos deveriam ser menores que os reais: ${medida.fonteCent} vs ${medida.fontePai}`,
  );
  assert.equal(medida.estouros, 0);

  // Salva ao recarregar e desmarca no "Restaurar padrão".
  await pagina.waitForTimeout(500);
  await pagina.reload({ waitUntil: 'networkidle' });
  await pagina.waitForSelector('#listas textarea');
  assert.equal(await pagina.isChecked('#centavos-menores'), true);

  await pagina.click('#restaurar');
  assert.equal(await pagina.isChecked('#centavos-menores'), false);
  assert.deepEqual(erros, []);
});

test('mosaico com foto: recupera automaticamente de 503 e de bloqueio nas 4 primeiras candidatas', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  const pngBase64 = await pagina.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 60;
    c.height = 90;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 60, 90);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(15, 10, 30, 70);
    return c.toDataURL('image/png').split(',')[1];
  });
  const okBuf = Buffer.from(pngBase64, 'base64');

  const tentativasPorQuery = new Map();
  const modelosRecebidos = [];

  await pagina.route('https://caixa-kal3.vercel.app/api/product-images**', (rota) => {
    if (rota.request().method() === 'OPTIONS') {
      return rota.fulfill({
        status: 200,
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' },
      });
    }
    const u = new URL(rota.request().url());
    const proxy = u.searchParams.get('proxyUrl');
    if (proxy) {
      if (proxy.includes('/quebrada-')) {
        return rota.fulfill({
          status: 502,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ ok: false, error: 'HTTP 403' }),
        });
      }
      return rota.fulfill({
        body: okBuf,
        contentType: 'image/png',
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }

    const corpo = rota.request().postDataJSON();
    if (corpo.baseModel) modelosRecebidos.push(corpo.baseModel);
    const n = (tentativasPorQuery.get(corpo.query) ?? 0) + 1;
    tentativasPorQuery.set(corpo.query, n);

    // 1º produto: devolve 503 na 1ª tentativa e responde na 2ª.
    if (corpo.query.includes('Realme C71') && n === 1) {
      return rota.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ ok: false, error: 'Serviço ocupado' }),
      });
    }
    // 2º produto: as 5 primeiras URLs falham no proxy, a 6ª abre.
    if (corpo.query.includes('Redmi 15C')) {
      return rota.fulfill({
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({
          ok: true,
          images: [
            { url: 'https://fotos.teste/quebrada-1.png' },
            { url: 'https://fotos.teste/quebrada-2.png' },
            { url: 'https://fotos.teste/quebrada-3.png' },
            { url: 'https://fotos.teste/quebrada-4.png' },
            { url: 'https://fotos.teste/quebrada-5.png' },
            { url: 'https://fotos.teste/ok-6.png' },
          ],
        }),
      });
    }
    return rota.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ ok: true, images: [{ url: 'https://fotos.teste/ok.png' }] }),
    });
  });

  const lista = `📢 *TESTE (07/12/26)*

📱 *Realme C71 4/128gb* - Branco
R$ 965 (Dinheiro)

📱 *Redmi 15C 4/128gb* - Preto
R$ 830 (Dinheiro)`;

  await preencher(pagina, [lista]);
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.check('#mos-foto');
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  const fotosNosCartoes = await pagina.$$eval('.moldura .mcard:not(.mcard--vazio)', (cs) =>
    cs.map((c) => Boolean(c.querySelector('.mcard__foto img')?.getAttribute('src')?.startsWith('data:image/jpeg;base64,'))),
  );
  assert.deepEqual(fotosNosCartoes, [true, true], 'ambos os cartões devem receber foto automaticamente');
  assert.match(await pagina.textContent('.fotos__conta'), /^2 de 2 com foto$/);
  assert.ok(modelosRecebidos.some((m) => m.includes('Realme C71')), 'baseModel deveria ser enviado na busca');
  // 503/502 simulados no proxy geram log de recurso no console do navegador; só erros de JS importam aqui.
  assert.deepEqual(
    erros.filter((m) => !/status of 50[23]/.test(m)),
    [],
  );
});

test('mosaico com foto: botão Rebuscar automáticas refaz só as automáticas e preserva as escolhidas', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  const [bufVerde, bufAzul, bufVermelho] = await pagina.evaluate(() => {
    const fazer = (cor) => {
      const c = document.createElement('canvas');
      c.width = 60;
      c.height = 90;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 60, 90);
      ctx.fillStyle = cor;
      ctx.fillRect(15, 10, 30, 70);
      return c.toDataURL('image/png').split(',')[1];
    };
    return [fazer('#15803d'), fazer('#1d4ed8'), fazer('#b91c1c')];
  }).then((arr) => arr.map((b) => Buffer.from(b, 'base64')));

  let rodadaRedmi = 0;

  await pagina.route('https://fotos.teste/**', (rota) => {
    const url = rota.request().url();
    const body = url.includes('vermelha') ? bufVermelho : url.includes('azul') ? bufAzul : bufVerde;
    return rota.fulfill({ body, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } });
  });

  await pagina.route('https://caixa-kal3.vercel.app/api/product-images**', (rota) => {
    if (rota.request().method() === 'OPTIONS') {
      return rota.fulfill({
        status: 200,
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' },
      });
    }
    const u = new URL(rota.request().url());
    const proxy = u.searchParams.get('proxyUrl');
    if (proxy) {
      const body = proxy.includes('vermelha') ? bufVermelho : proxy.includes('azul') ? bufAzul : bufVerde;
      return rota.fulfill({ body, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } });
    }

    const corpo = rota.request().postDataJSON();
    if (corpo.query.includes('Redmi 15C')) {
      rodadaRedmi += 1;
      const url = rodadaRedmi === 1 ? 'https://fotos.teste/verde-v1.png' : 'https://fotos.teste/azul-v2.png';
      return rota.fulfill({
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ ok: true, images: [{ url }] }),
      });
    }
    return rota.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        ok: true,
        images: [
          { url: 'https://fotos.teste/verde-realme.png' },
          { url: 'https://fotos.teste/vermelha-manual.png' },
        ],
      }),
    });
  });

  const lista = `📢 *TESTE (07/12/26)*

📱 *Realme C71 4/128gb* - Branco
R$ 965 (Dinheiro)

📱 *Redmi 15C 4/128gb* - Preto
R$ 830 (Dinheiro)`;

  await preencher(pagina, [lista]);
  await pagina.selectOption('#layout', 'mosaico');
  await pagina.check('#mos-foto');
  await pagina.click('#gerar');
  await esperarPreparadas(pagina);

  // Escolhe manualmente a 2ª foto para o Realme C71.
  await pagina.click('button[aria-label="Alterar a foto de Realme C71 4/128gb"]');
  await pagina.waitForSelector('.candidata[data-url="https://fotos.teste/vermelha-manual.png"]');
  await pagina.click('.candidata[data-url="https://fotos.teste/vermelha-manual.png"]');
  await esperarPreparadas(pagina);

  const antes = await pagina.evaluate(() => JSON.parse(localStorage.getItem('gc:fotos') || '{}'));
  assert.equal(antes['realme c71 4/128gb | branco']?.estado, 'escolhida');
  assert.equal(antes['redmi 15c 4/128gb | preto']?.url, 'https://fotos.teste/verde-v1.png');

  // Clica em Rebuscar automáticas: bandeja continua aberta, Redmi atualiza para v2 e Realme mantém escolhida.
  await pagina.click('#fotos-rebuscar');
  await esperarPreparadas(pagina);

  const bandejaAberta = await pagina.$eval('#fotos details', (el) => el.open);
  assert.equal(bandejaAberta, true, 'clicar no botão não deve fechar a bandeja de fotos');

  const depois = await pagina.evaluate(() => JSON.parse(localStorage.getItem('gc:fotos') || '{}'));
  assert.equal(depois['realme c71 4/128gb | branco']?.estado, 'escolhida');
  assert.equal(depois['realme c71 4/128gb | branco']?.url, 'https://fotos.teste/vermelha-manual.png');
  assert.equal(depois['redmi 15c 4/128gb | preto']?.estado, 'auto');
  assert.equal(depois['redmi 15c 4/128gb | preto']?.url, 'https://fotos.teste/azul-v2.png');
  assert.deepEqual(erros, []);
});

test('acabamento: configuração salva antes dele entra no profissional, e as paletas trocam o tema', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await pagina.evaluate(() => {
    const antiga = { tema: 'menta', 'al-nome': 'esquerda', layout: 'vitrine' };
    localStorage.setItem('gc:preferencias', JSON.stringify(antiga));
    localStorage.setItem('gc:perfis', JSON.stringify([
      { id: 'p1', nome: 'Atacado', config: { ...antiga, 'al-nome': 'direita', layout: 'tabela' } },
    ]));
  });
  await pagina.reload({ waitUntil: 'networkidle' });
  assert.equal(await pagina.inputValue('#acabamento'), 'profissional');
  assert.equal(await pagina.inputValue('#al-nome'), 'auto');
  assert.equal(await pagina.inputValue('#tema'), 'menta', 'o tema escolhido não muda');
  assert.equal(await pagina.inputValue('#layout'), 'vitrine', 'o layout escolhido não muda');

  await pagina.selectOption('#perfil-edicao', 'p1');
  assert.equal(await pagina.inputValue('#al-nome'), 'direita');
  assert.match(await pagina.textContent('#perfil-estado'), /salvo$/, 'atualizar não pode deixar o perfil "sujo"');

  // Paleta clara com o filtro em "só escuros", e o sorteio ligado: vale o toque.
  await pagina.selectOption('#tom', 'escuro');
  await pagina.check('#tema-aleatorio');
  await pagina.click('[data-tema="pro-vitrine"]');
  assert.equal(await pagina.inputValue('#tema'), 'pro-vitrine');
  assert.equal(await pagina.isChecked('#tema-aleatorio'), false);
  assert.equal(await pagina.getAttribute('[data-tema="pro-vitrine"]', 'aria-pressed'), 'true');
  assert.deepEqual(erros, []);
});

test('vindo da calculadora: mesma cor, acabamento profissional e grade para a quantidade', async (t) => {
  const { navegador, pagina, erros } = await abrirEstudio();
  t.after(() => navegador.close());

  await pagina.evaluate(() => {
    const item = (n) => `📱 *Produto ${n}*\n💳 12 parcelas de R$ 10,00 (R$ 120,00)\nR$ 100,00 (Dinheiro)`;
    localStorage.setItem('pro_catalog_prefs_v1', JSON.stringify({ theme: 'ouro' }));
    localStorage.setItem('gc:handoff_v1', JSON.stringify({
      text: `📢 *OFERTAS (23/12/26)*\n\n${[1, 2, 3, 4, 5, 6].map(item).join('\n\n')}`,
      showPhotos: false, cardMode: 'parcelas', boxTarget: 'avista', createdAt: Date.now(),
    }));
  });
  await pagina.goto(`${pagina.url().split('?')[0]}?handoff=1`, { waitUntil: 'networkidle' });
  await pagina.waitForSelector('.moldura .pagina[data-acabamento="profissional"]');
  assert.equal(await pagina.inputValue('#tema'), 'pro-ouro');
  assert.equal(await pagina.inputValue('#mos-colunas'), '2');
  assert.equal(await pagina.inputValue('#mos-linhas'), '3');
  assert.equal(await pagina.locator('.moldura .pagina').count(), 1);
  assert.deepEqual(erros, []);
});
