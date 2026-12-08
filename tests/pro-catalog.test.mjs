import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import http from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { parseVarios } from "../geradorcatalogo/src/parser/parse.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAIXA_ROOT = path.resolve(__dirname, "..");

const require = createRequire(path.join(CAIXA_ROOT, "geradorcatalogo", "package.json"));
const ProCatalog = require(path.join(CAIXA_ROOT, "shared", "pro-catalog.js"));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json",
};

async function startStaticServer(rootDir) {
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, "http://127.0.0.1");
      let rel = decodeURIComponent(u.pathname);
      if (rel.endsWith("/")) rel += "index.html";
      const filePath = path.resolve(rootDir, "." + rel);
      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403).end();
        return;
      }
      const stat = await fs.stat(filePath).catch(() => null);
      const target = stat && stat.isDirectory() ? path.join(filePath, "index.html") : filePath;
      const buf = await fs.readFile(target);
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(buf);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

test("ProCatalog.normalizeItem extrai nome, cor, dinheiro e parcelas de dados estruturados e texto bruto", () => {
  const estruturado = ProCatalog.normalizeItem({
    name: "🍎 *iPhone 13 128GB* - Verde (Bateria 85%)",
    cashPrice: 1480,
    cardPrice: 1690,
    installmentCount: 10,
    installmentValue: 169,
  });
  assert.equal(estruturado.name, "iPhone 13 128GB");
  assert.equal(estruturado.color, "Verde");
  assert.equal(estruturado.note, "Bateria 85%");
  assert.equal(estruturado.cashPrice, 1480);
  assert.equal(estruturado.cardPrice, 1690);
  assert.equal(estruturado.installmentCount, 10);
  assert.equal(estruturado.installmentValue, 169);

  const textoBruto = ProCatalog.normalizeItem({
    name: "📱 Realme C71 4/128gb - Branco",
    rawText: "📱 *Realme C71 4/128gb* - Branco\n💵 Dinheiro/Pix: R$ 965,00\n💳 10x de R$ 108,90 (R$ 1.089,00)",
  });
  assert.equal(textoBruto.name, "Realme C71 4/128gb");
  assert.equal(textoBruto.color, "Branco");
  assert.equal(textoBruto.cashPrice, 965);
  assert.equal(textoBruto.installmentCount, 10);
  assert.equal(textoBruto.installmentValue, 108.9);
  assert.equal(textoBruto.cardPrice, 1089);

  const semPreco = ProCatalog.normalizeItem({ name: "Cabo USB-C Turbo" });
  assert.equal(semPreco.name, "Cabo USB-C Turbo");
  assert.equal(semPreco.cashPrice, null);
  assert.equal(semPreco.cardPrice, null);

  const multiParc = ProCatalog.normalizeItem({
    name: "📱 iPhone 15 128GB - Preto",
    rawText: [
      "📱 *iPhone 15 128GB* - Preto",
      "💵 Dinheiro/Pix: R$ 3.500,00",
      "💳 6x de R$ 630,00 (R$ 3.780,00) no cartão",
      "💳 10x de R$ 390,00 (R$ 3.900,00) no cartão",
      "💳 12x de R$ 335,00 (R$ 4.020,00) no cartão",
    ].join("\n"),
  });
  assert.equal(multiParc.cashPrice, 3500);
  assert.deepEqual(
    multiParc.installments.map((r) => r.count),
    [6, 10, 12],
    "deve extrair todas as linhas de parcelamento do texto"
  );
  assert.equal(multiParc.lineSuffix, "no cartão", "deve capturar texto no final da linha");
  assert.deepEqual(
    ProCatalog.resolveItemInstallments(multiParc, [6, 12]).map((r) => r.count),
    [6, 12]
  );
  assert.deepEqual(ProCatalog.resolveItemInstallments(multiParc, []), []);
});

test("ProCatalog.computeGrid calcula grades equilibradas e paginação para vários volumes e formatos", () => {
  assert.deepEqual(ProCatalog.computeGrid(2, "stories", "auto"), { cols: 1, rows: 2, perPage: 2, pages: 1 });
  assert.deepEqual(ProCatalog.computeGrid(4, "stories", "auto"), { cols: 2, rows: 2, perPage: 4, pages: 1 });
  assert.deepEqual(ProCatalog.computeGrid(6, "stories", "auto"), { cols: 2, rows: 3, perPage: 6, pages: 1 });
  assert.deepEqual(ProCatalog.computeGrid(12, "stories", "auto"), { cols: 3, rows: 4, perPage: 12, pages: 1 });
  assert.deepEqual(ProCatalog.computeGrid(15, "stories", "auto"), { cols: 3, rows: 4, perPage: 12, pages: 2 });
  assert.deepEqual(ProCatalog.computeGrid(4, "quadrado", "auto"), { cols: 2, rows: 2, perPage: 4, pages: 1 });
  assert.deepEqual(ProCatalog.computeGrid(6, "feed", "auto"), { cols: 2, rows: 3, perPage: 6, pages: 1 });
});

test("ProCatalog.buildGeneratorText gera texto 100% compatível com o parser do geradorcatalogo", () => {
  const itens = [
    ProCatalog.normalizeItem({
      name: "iPhone 13 128GB - Verde",
      cashPrice: 1480,
      cardPrice: 1690,
      installmentCount: 10,
      installmentValue: 169,
    }),
    ProCatalog.normalizeItem({
      name: "Redmi 15C 4/128GB - Preto",
      cashPrice: 830,
      cardPrice: 950,
      installmentCount: 10,
      installmentValue: 95,
    }),
  ];
  const txt = ProCatalog.buildGeneratorText("OFERTAS DA SEMANA", itens);
  const catalogos = parseVarios(txt);
  assert.equal(catalogos.length, 1);
  assert.equal(catalogos[0].titulo, "OFERTAS DA SEMANA");
  assert.equal(catalogos[0].resumo.totalProdutos, 2);
  const prods = catalogos[0].secoes.flatMap((s) => s.produtos);
  assert.equal(prods[0].nome, "iPhone 13 128GB");
  assert.deepEqual(prods[0].cores, ["Verde"]);
  assert.equal(prods[0].avista.valor, 1480);
  assert.equal(prods[0].parcelado.valor, 1690);
  assert.equal(prods[0].parcelado.parcelas, 10);
  assert.equal(prods[0].parcelado.valorParcela, 169);
});

test("Sintaxe JS válida em shared/pro-catalog.js, index.html, gestaoclick/index.html e listas/index.html", async () => {
  const proJs = await fs.readFile(path.join(CAIXA_ROOT, "shared", "pro-catalog.js"), "utf8");
  assert.doesNotThrow(() => new vm.Script(proJs, { filename: "shared/pro-catalog.js" }));

  for (const rel of ["index.html", "gestaoclick/index.html", "listas/index.html"]) {
    const html = await fs.readFile(path.join(CAIXA_ROOT, rel), "utf8");
    const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type=["']module["'])[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length > 0, `${rel} deve ter scripts inline`);
    for (let i = 0; i < scripts.length; i++) {
      assert.doesNotThrow(() => new vm.Script(scripts[i][1], { filename: `${rel}#script-${i + 1}` }));
    }
    assert.match(html, /pro-catalog\.js/, `${rel} deve importar shared/pro-catalog.js`);
  }
});

test("E2E Playwright: Modo Profissional funciona na Calculadora, em Listas, no Estoque e no handoff para o Gerador", async (t) => {
  const { chromium } = require("playwright");
  const { server, baseUrl } = await startStaticServer(CAIXA_ROOT);
  t.after(() => server.close());

  const executablePath = process.env.CHROMIUM_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath, headless: true });
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // Cria uma imagem PNG sintética para o mock da API de fotos
  const pngBuf = await (async () => {
    const p = await browser.newPage();
    const b64 = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 120;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 80, 120);
      ctx.fillStyle = "#15803d";
      ctx.fillRect(18, 12, 44, 96);
      return c.toDataURL("image/png").split(",")[1];
    });
    await p.close();
    return Buffer.from(b64, "base64");
  })();

  await page.route("https://fotos.teste/**", (rota) =>
    rota.fulfill({ body: pngBuf, contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" } })
  );
  await page.route("https://caixa-kal3.vercel.app/api/product-images**", (rota) => {
    if (rota.request().method() === "OPTIONS") {
      return rota.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" } });
    }
    const u = new URL(rota.request().url());
    if (u.searchParams.get("proxyUrl")) {
      return rota.fulfill({ body: pngBuf, contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" } });
    }
    const body = rota.request().postDataJSON() || {};
    const slug = String(body.query || "item").replace(/[^a-z0-9]/gi, "").toLowerCase();
    return rota.fulfill({
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({
        ok: true,
        provider: "api-ponte",
        images: [
          { url: `https://fotos.teste/${slug}-1.png` },
          { url: `https://fotos.teste/${slug}-2.png` },
        ],
      }),
    });
  });

  // 1) CALCULADORA: botão só aparece com 2+ produtos e gera catálogo + handoff
  await page.goto(`${baseUrl}/index.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#btnCatalogoPro", { state: "attached" });
  assert.equal(await page.isVisible("#btnCatalogoPro"), false, "com 0 produtos o botão Catálogo Pro fica oculto");

  await page.check("#toggleProductList");
  await page.fill("#textoAdicionalLinha", "no cartão");
  await page.fill("#productList", [
    "iPhone 13 128GB - Verde R$ 1.480",
    "Redmi 15C 4/128GB - Preto R$ 830",
    "Poco X7 Pro 12/512GB - Azul R$ 2.150",
  ].join("\n"));
  await page.evaluate(() => processList());
  await page.waitForSelector("#btnCatalogoPro", { state: "visible" });
  assert.match(await page.textContent("#btnCatalogoPro"), /Catálogo Pro \(3\)/);

  await page.click("#btnCatalogoPro");
  await page.waitForSelector("#pcOverlay.open");
  await page.waitForSelector("#pcStage canvas");
  await page.waitForTimeout(500);

  // Confere herança do texto no final da linha e escolha de múltiplas parcelas (ex.: 3x, 6x, 10x, 12x)
  assert.equal(await page.inputValue("#pcLineSuffix"), "no cartão", "deve herdar textoAdicionalLinha da calculadora");
  const totalChips = await page.$$eval(".pc-inst-chip", (els) => els.length);
  assert.equal(totalChips, 18, "calculadora deve oferecer chips de 1x até 18x");
  await page.click("#pcInstNoneBtn");
  assert.equal(await page.$$eval(".pc-inst-chip.active", (els) => els.length), 0);
  await page.click('.pc-inst-chip[data-inst="3"]');
  await page.click('.pc-inst-chip[data-inst="6"]');
  await page.click('.pc-inst-chip[data-inst="10"]');
  await page.click('.pc-inst-chip[data-inst="12"]');
  assert.equal(await page.$$eval(".pc-inst-chip.active", (els) => els.length), 4, "deve permitir 4 linhas de parcelamento simultâneas");
  await page.fill("#pcLineSuffix", "sem juros");
  await page.uncheck("#pcShowTotal");
  await page.check("#pcShowTotal");

  // Troca formato, tema, ordem e verifica que renderiza sem erro
  await page.selectOption("#pcFormat", "feed");
  await page.selectOption("#pcOrder", "cartao");
  await page.selectOption("#pcBox", "cartao");
  await page.click("#pcShuffleBtn");
  const canvasDims = await page.$eval("#pcStage canvas", (c) => ({ w: c.width, h: c.height }));
  assert.deepEqual(canvasDims, { w: 1080, h: 1350 });

  // Clica diretamente sobre o 1º produto na prévia para abrir o seletor profissional de imagem
  const hitCount = await page.$$eval(".pc-card-hit", (els) => els.length);
  assert.equal(hitCount, 3, "cada produto da prévia deve ser clicável para trocar a imagem");
  await page.click('.pc-card-hit[data-item-idx="0"]');
  await page.waitForSelector("#pcPhotoOverlay.open");
  await page.waitForSelector("#pcPhotoGrid .pc-photo-opt");
  const optCount = await page.$$eval("#pcPhotoGrid .pc-photo-opt", (els) => els.length);
  assert.ok(optCount >= 2, "deve listar as opções de imagem para escolher");
  assert.equal(
    await page.getAttribute("#pcPhotoGrid .pc-photo-opt >> nth=0", "aria-current"),
    "true",
    "a imagem atual deve aparecer marcada"
  );

  // Escolhe a 2ª imagem -> fecha só o seletor de foto e mantém o catálogo aberto
  await page.locator("#pcPhotoGrid .pc-photo-opt").nth(1).click();
  await page.waitForSelector("#pcPhotoOverlay:not(.open)", { state: "attached" });
  assert.equal(await page.isVisible("#pcOverlay.open"), true);

  // Abre novamente no 2º produto, busca um termo customizado e fecha com Escape sem fechar o catálogo
  await page.click('.pc-card-hit[data-item-idx="1"]');
  await page.waitForSelector("#pcPhotoOverlay.open");
  await page.fill("#pcPhotoQuery", "Redmi 15C Oficial");
  await page.click('#pcPhotoSearchForm button[type="submit"]');
  await page.waitForSelector('#pcPhotoGrid .pc-photo-opt[data-url*="redmi15coficial-1.png"]');
  await page.keyboard.press("Escape");
  await page.waitForSelector("#pcPhotoOverlay:not(.open)", { state: "attached" });
  assert.equal(await page.isVisible("#pcOverlay.open"), true, "Esc no seletor de foto não deve fechar o catálogo");

  // Testa "Cartão sem foto" no 3º produto
  await page.click('.pc-card-hit[data-item-idx="2"]');
  await page.waitForSelector("#pcPhotoOverlay.open");
  await page.click("#pcPhotoNoneBtn");
  await page.waitForSelector("#pcPhotoOverlay:not(.open)", { state: "attached" });
  assert.match(await page.textContent("#pcStatus"), /2\/3 fotos/);

  // Testa o handoff para o Gerador Completo (/geradorcatalogo/?handoff=1)
  await page.evaluate(() => {
    window.__openedUrl = "";
    window.open = (u) => { window.__openedUrl = u; return null; };
  });
  await page.click("#pcOpenFullBtn");
  const openedUrl = await page.evaluate(() => window.__openedUrl);
  assert.match(openedUrl, /geradorcatalogo\/.*handoff=1/);

  // Abre o geradorcatalogo com o handoff gravado no localStorage
  await page.goto(`${baseUrl}/geradorcatalogo/?handoff=1`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".moldura .mcard", { timeout: 15000 });
  const cardsCount = await page.$$eval(".moldura .mcard:not(.mcard--vazio)", (els) => els.length);
  assert.equal(cardsCount, 3, "handoff deve preencher e gerar os 3 cartões automaticamente");

  // 2) LISTAS: botão aparece ao marcar 2+ itens e abre o modal ProCatalog
  await page.goto(`${baseUrl}/listas/index.html`, { waitUntil: "domcontentloaded" });
  await page.fill("#productList", [
    "📱 *iPhone 14 128gb* - Branco\nR$ 2.100 (Dinheiro)\n10x de R$ 245,00 (R$ 2.450,00)",
    "",
    "📱 *Redmi 15C 4/128gb* - Preto\nR$ 830 (Dinheiro)\n10x de R$ 95,00 (R$ 950,00)",
  ].join("\n"));
  await page.click("#processButton");
  await page.waitForSelector(".product-checkbox");
  const cbs = await page.$$(".product-checkbox");
  assert.ok(cbs.length >= 2);
  await cbs[0].check();
  assert.equal(await page.isVisible("#proCatalogButton"), false, "com apenas 1 marcado não exibe Catálogo Pro");
  await cbs[1].check();
  assert.equal(await page.isVisible("#proCatalogButton"), true, "com 2 marcados exibe Catálogo Pro");
  await page.click("#proCatalogButton");
  await page.waitForSelector("#pcOverlay.open");
  await page.waitForSelector("#pcStage canvas");

  // 3) ESTOQUE (gestaoclick): botão aparece no carrinho com 2+ itens e abre o modal
  await page.goto(`${baseUrl}/gestaoclick/index.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#btn-catalogo-pro", { state: "attached" });
  assert.equal(await page.isVisible("#btn-catalogo-pro"), false);
  await page.evaluate(() => {
    carrinho["1"] = { produto: { id: "1", nome: "iPhone 14 128GB Branco", valor_venda: 2100 }, qty: 1 };
    carrinho["2"] = { produto: { id: "2", nome: "Redmi 15C 4/128GB Preto", valor_venda: 830 }, qty: 1 };
    atualizarCarrinho();
    document.getElementById("carrinho-painel").classList.remove("minimizado");
  });
  await page.waitForSelector("#btn-catalogo-pro", { state: "visible" });
  await page.click("#btn-catalogo-pro");
  await page.waitForSelector("#pcOverlay.open");
  await page.waitForSelector("#pcStage canvas");

  assert.deepEqual(pageErrors, [], `Não deve haver erros de JS em nenhuma página: ${pageErrors.join(" | ")}`);
});

test("Responsividade E2E: iPhone SE (375×667), Tablet (768×1024) e Desktop reduzido (960×640) sem overflow nem perda de funções", async (t) => {
  const { chromium } = require("playwright");
  const { server, baseUrl } = await startStaticServer(CAIXA_ROOT);
  t.after(() => server.close());

  const executablePath = process.env.CHROMIUM_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath, headless: true });
  t.after(() => browser.close());

  const pngBuf = await (async () => {
    const p = await browser.newPage();
    const b64 = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 120;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 80, 120);
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(16, 12, 48, 96);
      return c.toDataURL("image/png").split(",")[1];
    });
    await p.close();
    return Buffer.from(b64, "base64");
  })();

  const viewports = [
    { name: "iPhone SE", width: 375, height: 667, isMobile: true, hasTouch: true, expectTabs: true },
    { name: "Tablet", width: 768, height: 1024, isMobile: false, hasTouch: true, expectTabs: true },
    { name: "Desktop reduzido", width: 960, height: 640, isMobile: false, hasTouch: false, expectTabs: false },
  ];

  for (const vp of viewports) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));

    await page.route("https://fotos.teste/**", (r) =>
      r.fulfill({ body: pngBuf, contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" } })
    );
    await page.route("https://caixa-kal3.vercel.app/api/product-images**", (r) => {
      if (r.request().method() === "OPTIONS") {
        return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" } });
      }
      const u = new URL(r.request().url());
      if (u.searchParams.get("proxyUrl")) {
        return r.fulfill({ body: pngBuf, contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" } });
      }
      const slug = String((r.request().postDataJSON() || {}).query || "p").replace(/[^a-z0-9]/gi, "").toLowerCase();
      return r.fulfill({
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({
          ok: true,
          provider: "api-ponte",
          images: [
            { url: `https://fotos.teste/${slug}-1.png` },
            { url: `https://fotos.teste/${slug}-2.png` },
          ],
        }),
      });
    });

    await page.goto(`${baseUrl}/index.html`, { waitUntil: "domcontentloaded" });
    await page.check("#toggleProductList");
    await page.fill("#productList", "iPhone 14 128gb - Branco R$ 2.100\nRedmi 15C 4/128gb - Preto R$ 830");
    await page.evaluate(() => processList());
    await page.click("#btnCatalogoPro");
    await page.waitForSelector("#pcOverlay.open");
    await page.waitForSelector("#pcStage canvas");

    const metrics = await page.evaluate(() => {
      const modal = document.getElementById("pcModal");
      const body = modal.querySelector(".pc-body");
      const canvas = document.querySelector("#pcStage canvas");
      const rC = canvas.getBoundingClientRect();
      const tabsVisible = getComputedStyle(document.getElementById("pcMobileTabs")).display !== "none";
      return {
        modalOverflowX: modal.scrollWidth > modal.clientWidth + 1,
        bodyOverflowX: body.scrollWidth > body.clientWidth + 1,
        canvasVisible: rC.width > 80 && rC.height > 120 && rC.top < window.innerHeight - 60,
        tabsVisible,
      };
    });

    assert.equal(metrics.modalOverflowX, false, `${vp.name}: modal não deve estourar na horizontal`);
    assert.equal(metrics.bodyOverflowX, false, `${vp.name}: corpo não deve estourar na horizontal`);
    assert.equal(metrics.canvasVisible, true, `${vp.name}: prévia deve aparecer imediatamente na tela`);
    assert.equal(metrics.tabsVisible, vp.expectTabs, `${vp.name}: abas mobile/tablet conforme esperado`);

    if (vp.expectTabs) {
      // Testa troca para Personalizar, verifica fonte >= 16px (sem zoom no iPhone) e zero overflow
      await page.click("#pcTabConfig");
      const cfg = await page.evaluate(() => {
        const sb = document.querySelector("#pcModal .pc-sidebar");
        const smallInputs = [...sb.querySelectorAll('input[type="text"], select')].filter(
          (el) => parseFloat(getComputedStyle(el).fontSize) < 16
        ).length;
        return { overflowX: sb.scrollWidth > sb.clientWidth + 1, smallInputs };
      });
      assert.equal(cfg.overflowX, false, `${vp.name}: aba Personalizar sem overflow horizontal`);
      assert.equal(cfg.smallInputs, 0, `${vp.name}: inputs >= 16px para evitar auto-zoom no iOS Safari`);
      await page.click("#pcShuffleBtn");
      await page.click("#pcTabPreview");
    }

    // Toca/clica no cartão do produto e escolhe a 2ª foto
    await page.click('.pc-card-hit[data-item-idx="0"]');
    await page.waitForSelector("#pcPhotoOverlay.open");
    await page.waitForSelector("#pcPhotoGrid .pc-photo-opt");
    const photoOk = await page.evaluate(() => {
      const m = document.getElementById("pcPhotoModal");
      const foot = m.querySelector(".pc-photo-foot");
      return {
        overflowX: m.scrollWidth > m.clientWidth + 1,
        footVisible: foot.getBoundingClientRect().bottom <= window.innerHeight + 1,
      };
    });
    assert.equal(photoOk.overflowX, false, `${vp.name}: seletor de foto sem overflow horizontal`);
    assert.equal(photoOk.footVisible, true, `${vp.name}: rodapé do seletor de foto visível`);
    await page.locator("#pcPhotoGrid .pc-photo-opt").nth(1).click();
    await page.waitForSelector("#pcPhotoOverlay:not(.open)", { state: "attached" });

    assert.deepEqual(errs, [], `${vp.name}: sem erros de JS`);
    await ctx.close();
  }
});

test("normalizeItem: formatos reais com pontuação, markdown, ponto decimal e Pixel sem falso positivo", () => {
  const f1 = ProCatalog.normalizeItem({
    name: "Fogão de Piso 6 Bocas Itatiaia Star New Mesa de Inox",
    cashPrice: "1.090,0",
  });
  assert.equal(f1.cashPrice, 1090);

  const f2 = ProCatalog.normalizeItem({
    name: "Fogão Itatiaia",
    rawText: "*Fogão Itatiaia - R$ 1.090.00.*",
  });
  assert.equal(f2.cashPrice, 1090);

  const f3 = ProCatalog.normalizeItem({
    name: "Fogão US Format",
    cashPrice: "1,299.90",
  });
  assert.equal(f3.cashPrice, 1299.9);

  const pixel = ProCatalog.normalizeItem({
    name: "Google Pixel 9 128gb",
    rawText: "Google Pixel 9 128gb\n💰 Dinheiro/Pix: *R$ 3.500,00*\n💳 12x de *R$ 350,00* (R$ 4.200,00)",
  });
  assert.equal(pixel.cashPrice, 3500);
  assert.equal(pixel.installments.length, 1);
  assert.equal(pixel.installments[0].count, 12);
  assert.equal(pixel.installments[0].value, 350);
  assert.equal(pixel.installments[0].total, 4200);
});

test("E2E Calculadora: parseProducts + Catálogo Pro nunca deixam cartão sem preço em formatos reais e entrada > valor", async (t) => {
  const { chromium } = require("playwright");
  const { server, baseUrl } = await startStaticServer(CAIXA_ROOT);
  t.after(() => server.close());
  const executablePath = process.env.CHROMIUM_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath, headless: true });
  t.after(() => browser.close());

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route("https://caixa-kal3.vercel.app/api/product-images**", (r) =>
    r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, images: [] }) })
  );

  await page.goto(`${baseUrl}/index.html`, { waitUntil: "domcontentloaded" });
  await page.check("#toggleProductList");

  const listaReal = [
    "Fogao 6 Bocas Consul Branco CFS6NABUNA - R$ 1.970,00",
    "Fogão Consul 6 bocas Branco – R$ 2.240,0",
    "Fogão de Piso 6 Bocas Itatiaia Star New Mesa de Inox - R$ 1.090.00 ou 10x de R$ 109,00",
    "*Fogão de Piso 5 Bocas CFS5VAR - R$ 2.270,00 (frete R$ 0,00).*",
    "Fogão a Gás de Piso 6 Bocas GLP Clarice Delicato Preta - de R$ 1.690,00 por R$ 1.480,00 (Bivolt)",
  ].join("\n");
  await page.fill("#productList", listaReal);
  await page.click("button[onclick='processList()']");
  await page.waitForSelector("#selectAllProducts");
  await page.check("#selectAllProducts");

  // Verifica que todos os 5 fogões foram parseados com preços corretos (> 0)
  const parsedPrices = await page.evaluate(() => products.map((p) => p.preco));
  assert.deepEqual(parsedPrices, [1970, 2240, 1090, 2270, 1480]);

  // Verifica que arredondarParaMultiplo(0, 5) nunca gera "-0,00"
  const zeroFmt = await page.evaluate(() => {
    const v = arredondarParaMultiplo(0, 5);
    return { isNegZero: Object.is(v, -0), str: v.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) };
  });
  assert.equal(zeroFmt.isNegZero, false, "arredondarParaMultiplo(0) nunca deve retornar -0");
  assert.equal(zeroFmt.str, "0,00", "zero formatado sem sinal negativo");

  // Testa também entrada maior que o item mais barato (R$ 1.300 > R$ 1.090):
  // o cartão do Itatiaia ainda deve exibir preço à vista em vez de ficar em branco!
  await page.fill("#valorEntrada", "1300");
  await page.dispatchEvent("#valorEntrada", "input");

  await page.click("#btnCatalogoPro");
  await page.waitForSelector("#pcOverlay.open");
  await page.waitForSelector("#pcStage canvas");

  const warnCount = await page.locator(".pc-no-price-badge").count();
  assert.equal(warnCount, 0, "nenhum dos 5 produtos deve ficar sem valor mesmo com entrada > 1090");
  assert.deepEqual(errs, [], "zero erros na página");
  await ctx.close();
});

test("E2E Zoom em alta resolução e alerta/correção de item sem valor (Desktop e iPhone SE)", async (t) => {
  const { chromium } = require("playwright");
  const { server, baseUrl } = await startStaticServer(CAIXA_ROOT);
  t.after(() => server.close());
  const executablePath = process.env.CHROMIUM_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath, headless: true });
  t.after(() => browser.close());

  const viewports = [
    { name: "Desktop", width: 1280, height: 820, mobile: false },
    { name: "iPhone SE", width: 375, height: 667, mobile: true },
  ];

  for (const vp of viewports) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.mobile,
      isMobile: vp.mobile,
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.route("https://caixa-kal3.vercel.app/api/product-images**", (r) =>
      r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, images: [] }) })
    );

    await page.goto(`${baseUrl}/listas/index.html`, { waitUntil: "domcontentloaded" });
    // Abre diretamente o ProCatalog com 1 item com preço e 1 item sem preço para testar alerta + correção + zoom
    await page.evaluate(async () => {
      await window.ProCatalog.open({
        title: "OFERTAS DE FOGÕES",
        items: [
          { name: "Fogão Consul 6 Bocas Branco", cashPrice: 1970, installments: [{ count: 12, value: 220, total: 2640 }] },
          { name: "Fogão Itatiaia Star New Inox" },
        ],
      });
    });
    await page.waitForSelector("#pcOverlay.open");
    await page.waitForSelector("#pcStage canvas");

    // 1) Alerta de item sem valor deve aparecer claramente
    assert.equal(await page.locator(".pc-status-warn").count(), 1, `${vp.name}: exibe alerta de item sem valor`);
    assert.equal(await page.locator(".pc-no-price-badge").count(), 1, `${vp.name}: marca chip sem valor`);

    // 2) Clica no chip sem valor e aplica preço rápido
    await page.locator("#pcItemsList .pc-item-chip").nth(1).click();
    await page.waitForSelector("#pcPhotoOverlay.open");
    await page.waitForSelector("#pcPriceFixForm.show");
    await page.fill("#pcPriceFixInput", "1.190,00");
    await page.click("#pcPriceFixForm button[type='submit']");
    assert.equal(await page.locator(".pc-no-price-badge").count(), 0, `${vp.name}: remove alerta após aplicar valor`);
    await page.click("#pcPhotoCloseBtn");
    await page.waitForSelector("#pcPhotoOverlay:not(.open)", { state: "attached" });

    // 3) Zoom inline no palco (+ -> 125% com canvas 2x nítido -> reset 100%)
    await page.click("#pcStageZoomIn");
    assert.equal(await page.locator("#pcStageZoomVal").textContent(), "125%");
    const zoomedBackingW = await page.evaluate(() => document.querySelector("#pcStage canvas")?.width || 0);
    assert.equal(zoomedBackingW, 2160, `${vp.name}: zoom inline renderiza em 2x (2160px)`);
    await page.click("#pcStageZoomVal");
    assert.equal(await page.locator("#pcStageZoomVal").textContent(), "100%");

    // 4) Visualizador de Zoom em tela cheia (2x 4K + presets + Esc fecha só o zoom)
    await page.locator(".pc-page-zoom-btn").first().click();
    await page.waitForSelector("#pcZoomOverlay.open");
    const zoomInfo = await page.evaluate(() => {
      const c = document.querySelector("#pcZoomCanvasHost canvas");
      const ov = document.getElementById("pcZoomOverlay");
      return {
        canvasW: c ? c.width : 0,
        canvasH: c ? c.height : 0,
        overlayOverflowX: ov.scrollWidth > ov.clientWidth + 1,
      };
    });
    assert.equal(zoomInfo.canvasW, 2160, `${vp.name}: zoom tela cheia renderiza em 2160px`);
    assert.equal(zoomInfo.canvasH, 3840, `${vp.name}: zoom tela cheia Stories 3840px`);
    assert.equal(zoomInfo.overlayOverflowX, false, `${vp.name}: overlay de zoom sem overflow horizontal`);

    await page.click("#pcZoomOverlay [data-zoom-preset='1.5']");
    assert.equal(await page.locator("#pcZoomPct").textContent(), "150%");
    await page.click("#pcZoomOverlay [data-zoom-preset='2']");
    assert.equal(await page.locator("#pcZoomPct").textContent(), "200%");
    await page.click("#pcZoomOverlay [data-zoom-preset='fit']");
    assert.equal(await page.locator("#pcZoomPct").textContent(), "Ajustar");

    // Esc fecha apenas o Zoom e mantém o Catálogo Pro aberto
    await page.keyboard.press("Escape");
    await page.waitForSelector("#pcZoomOverlay:not(.open)", { state: "attached" });
    assert.equal(await page.locator("#pcOverlay.open").count(), 1, `${vp.name}: Esc fechou só o zoom e manteve o Catálogo Pro aberto`);

    assert.deepEqual(errs, [], `${vp.name}: sem erros de JS`);
    await ctx.close();
  }
});
