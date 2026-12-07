import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import handler from "../api/product-images.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAIXA_ROOT = path.resolve(__dirname, "..");

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  let ended = false;
  return {
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = v;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      ended = true;
      return this;
    },
    send(payload) {
      body = payload;
      ended = true;
      return this;
    },
    end() {
      ended = true;
      return this;
    },
    get result() {
      return { statusCode, headers, body, ended };
    },
  };
}

function makeCatalogItems(count, prefix = "https://catalog.example.com/catalog/files/prod") {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    url: `${prefix}/img_${i + 1}.webp`,
    width: 1000,
    height: 1000,
    mimeType: "image/webp",
    mediaType: "image",
    isPrimary: i === 0,
    originType: i === 0 ? "own_store" : "google_browser",
  }));
}

function makeLivePreview(urls) {
  return {
    title: "Resultado ao vivo",
    provider: "searxng",
    latencyMs: 420,
    images: urls.map((url) => ({
      url,
      width: 800,
      height: 800,
      role: "searxng-image",
      type: "image/jpeg",
    })),
  };
}

async function withMockEnvAndFetch(envPatch, fetchImpl, fn) {
  const origEnv = { ...process.env };
  const origFetch = globalThis.fetch;
  try {
    for (const [k, v] of Object.entries(envPatch)) {
      if (v === undefined || v === null) delete process.env[k];
      else process.env[k] = String(v);
    }
    globalThis.fetch = fetchImpl;
    return await fn();
  } finally {
    globalThis.fetch = origFetch;
    for (const k of Object.keys(envPatch)) {
      if (Object.prototype.hasOwnProperty.call(origEnv, k)) process.env[k] = origEnv[k];
      else delete process.env[k];
    }
  }
}

test("Fase 3: Sem CATALOG_API_URL funciona 100% no Plano B (api-ponte) como antes", async () => {
  let liveCalls = 0;
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: undefined,
      CATALOG_TOKEN: undefined,
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url) => {
      assert.equal(String(url), "https://ponte.example.com/preview");
      liveCalls += 1;
      return new Response(
        JSON.stringify(makeLivePreview(["https://cdn.example.com/live1.jpg", "https://cdn.example.com/live2.jpg"])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", body: { query: "Xiaomi Redmi Note 17", source: "all" } }, res);
      assert.equal(res.result.statusCode, 200);
      assert.equal(liveCalls, 1);
      assert.equal(res.result.body.ok, true);
      assert.equal(res.result.body.totalFound, 2);
      assert.equal(res.result.body.canEnrichLive, false);
      assert.equal(res.result.body.provider, "searxng");
    }
  );
});

test("Fase 3: Plano A com fotos (>= 1) responde APENAS do banco (0 chamadas ao SearXNG) + includeAllSources no Geral", async () => {
  let catalogCalls = 0;
  let liveCalls = 0;

  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: "https://catalogo.example.com",
      CATALOG_TOKEN: "tok_cat_seguro",
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url, opts) => {
      if (String(url).startsWith("https://catalogo.example.com/api/catalog/query")) {
        catalogCalls += 1;
        assert.equal(opts.headers.Authorization, "Bearer tok_cat_seguro");
        const sent = JSON.parse(opts.body);
        assert.equal(sent.query, "Xiaomi Redmi Note 17");
        assert.equal(sent.color, "Preto");
        assert.equal(sent.source, "all");
        assert.equal(sent.includeAllSources, true, "Aba Geral deve consultar todas as fontes curadas do banco");
        return new Response(
          JSON.stringify({
            ok: true,
            found: true,
            product: { display_name: "Xiaomi Redmi Note 17" },
            variantCount: 3,
            minRequired: 6,
            needsEnrichment: true,
            items: makeCatalogItems(3),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      liveCalls += 1;
      throw new Error("Não deveria chamar SearXNG/api-ponte quando o banco já retornou fotos!");
    },
    async () => {
      const res = createMockRes();
      await handler(
        {
          method: "POST",
          body: {
            query: "Xiaomi Redmi Note 17 Preto",
            baseModel: "Xiaomi Redmi Note 17",
            color: "Preto",
            source: "all",
          },
        },
        res
      );
      assert.equal(res.result.statusCode, 200);
      assert.equal(catalogCalls, 1);
      assert.equal(liveCalls, 0);
      assert.equal(res.result.body.ok, true);
      assert.equal(res.result.body.provider, "catalog");
      assert.equal(res.result.body.totalFound, 3);
      assert.equal(res.result.body.catalogCount, 3);
      assert.equal(res.result.body.liveCount, 0);
      assert.equal(res.result.body.canEnrichLive, true);
      assert.equal(res.result.body.images[0].domain, "loja");
      assert.equal(res.result.body.images[1].domain, "catálogo");
    }
  );
});

test("Fase 3: SearXNG (Plano B) só entra automaticamente em último caso (0 fotos no banco) ou quando CATALOG_MIN_IMAGES exigir mais", async () => {
  // Caso 1: banco retorna 0 fotos -> cai pro SearXNG como último recurso
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: "https://catalogo.example.com",
      CATALOG_TOKEN: "tok_cat",
      CATALOG_MIN_IMAGES: undefined,
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url, opts) => {
      if (String(url).includes("/api/catalog/query")) {
        const sent = JSON.parse(opts.body);
        assert.equal(sent.includeAllSources, false, "Aba OLX deve consultar apenas fotos OLX no banco");
        return new Response(
          JSON.stringify({
            ok: true,
            found: false,
            variantCount: 0,
            minRequired: 6,
            needsEnrichment: true,
            items: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify(
          makeLivePreview([
            "https://img.olx.com.br/images/live-1.jpg",
            "https://img.olx.com.br/images/live-2.jpg",
          ])
        ),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", body: { query: "Produto Novo Sem Banco", source: "olx" } }, res);
      assert.equal(res.result.statusCode, 200);
      assert.equal(res.result.body.provider, "searxng");
      assert.equal(res.result.body.totalFound, 2);
      assert.equal(res.result.body.catalogCount, 0);
      assert.equal(res.result.body.liveCount, 2);
      assert.equal(res.result.body.canEnrichLive, false);
    }
  );

  // Caso 2: com CATALOG_MIN_IMAGES=6 explícito e banco com 3 fotos -> mescla Plano A no topo + Plano B embaixo
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: "https://catalogo.example.com",
      CATALOG_TOKEN: "tok_cat",
      CATALOG_MIN_IMAGES: "6",
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url) => {
      if (String(url).includes("/api/catalog/query")) {
        return new Response(
          JSON.stringify({
            ok: true,
            found: true,
            product: { display_name: "Fone Agold FN-BX3" },
            variantCount: 3,
            minRequired: 6,
            needsEnrichment: true,
            items: makeCatalogItems(3, "https://catalogo.example.com/catalog/files/fn-bx3"),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify(
          makeLivePreview([
            "https://catalogo.example.com/catalog/files/fn-bx3/img_1.webp",
            "https://loja-externa.example.com/live-1.jpg",
            "https://loja-externa.example.com/live-2.jpg",
          ])
        ),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", body: { query: "Fone Agold FN-BX3", source: "all" } }, res);
      assert.equal(res.result.statusCode, 200);
      assert.equal(res.result.body.provider, "catalog+api-ponte");
      assert.equal(res.result.body.totalFound, 5);
      assert.equal(res.result.body.catalogCount, 3);
      assert.equal(res.result.body.liveCount, 2);
      assert.match(res.result.body.images[0].url, /catalogo\.example\.com/);
      assert.match(res.result.body.images[3].url, /loja-externa\.example\.com/);
    }
  );
});

test("Fase 3: Botão '+ Buscar mais ao vivo' (forceLive=true) enriquece abaixo mesmo quando Plano A tem >= 6 fotos", async () => {
  let liveCalls = 0;
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: "https://catalogo.example.com",
      CATALOG_TOKEN: "tok_cat",
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url) => {
      if (String(url).includes("/api/catalog/query")) {
        return new Response(
          JSON.stringify({
            ok: true,
            found: true,
            variantCount: 6,
            minRequired: 6,
            needsEnrichment: false,
            items: makeCatalogItems(6),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      liveCalls += 1;
      return new Response(
        JSON.stringify(makeLivePreview(["https://live.example.com/extra1.jpg", "https://live.example.com/extra2.jpg"])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
    async () => {
      const res = createMockRes();
      await handler(
        { method: "POST", body: { query: "Samsung Tab S10 Lite", source: "all", forceLive: true } },
        res
      );
      assert.equal(res.result.statusCode, 200);
      assert.equal(liveCalls, 1);
      assert.equal(res.result.body.totalFound, 8);
      assert.equal(res.result.body.catalogCount, 6);
      assert.equal(res.result.body.liveCount, 2);
      assert.equal(res.result.body.canEnrichLive, false);
      assert.equal(res.result.body.images[6].url, "https://live.example.com/extra1.jpg");
    }
  );
});

test("Fase 3: Resiliência bidirecional — falha do Plano A cai pro Plano B e falha do Plano B preserva Plano A", async () => {
  // Cenário A: Plano A indisponível -> Plano B responde normalmente
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: "https://catalogo-off.example.com",
      CATALOG_TOKEN: "tok_cat",
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url) => {
      if (String(url).includes("catalogo-off")) throw new Error("ECONNREFUSED");
      return new Response(
        JSON.stringify(makeLivePreview(["https://live.example.com/ok1.jpg"])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", body: { query: "iPhone 17", source: "all" } }, res);
      assert.equal(res.result.statusCode, 200);
      assert.equal(res.result.body.ok, true);
      assert.equal(res.result.body.images[0].url, "https://live.example.com/ok1.jpg");
    }
  );

  // Cenário B: Plano B retorna 503 mas Plano A tinha 3 fotos -> entrega HTTP 200 com as 3 do Plano A!
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: "https://catalogo.example.com",
      CATALOG_TOKEN: "tok_cat",
      APIPONTVPSORC_URL: "https://ponte-off.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url) => {
      if (String(url).includes("/api/catalog/query")) {
        return new Response(
          JSON.stringify({
            ok: true,
            found: true,
            variantCount: 3,
            minRequired: 6,
            needsEnrichment: true,
            items: makeCatalogItems(3),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ error: "Busy" }), { status: 503 });
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", body: { query: "iPhone 17", source: "all" } }, res);
      assert.equal(res.result.statusCode, 200);
      assert.equal(res.result.body.ok, true);
      assert.equal(res.result.body.totalFound, 3);
      assert.equal(res.result.body.provider, "catalog");
    }
  );
});

test("Fase 3: GET ?health=1 reporta catálogo + api-ponte e sintaxe JS dos modais (shared + index.html) é válida", async () => {
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: "https://catalogo.example.com",
      CATALOG_TOKEN: "tok_cat",
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
    },
    async (url) => {
      if (String(url).includes("catalogo.example.com/health")) {
        return new Response(JSON.stringify({ ok: true, service: "catalogo-imagens" }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "GET", query: { health: "1" } }, res);
      assert.equal(res.result.statusCode, 200);
      assert.equal(res.result.body.ok, true);
      assert.equal(res.result.body.catalog.configured, true);
      assert.equal(res.result.body.catalog.ok, true);
    }
  );

  // Valida sintaxe JS de shared/product-image-modal.js
  const modalJs = await fs.readFile(path.join(CAIXA_ROOT, "shared", "product-image-modal.js"), "utf8");
  assert.doesNotThrow(() => new vm.Script(modalJs, { filename: "shared/product-image-modal.js" }));
  assert.match(modalJs, /pimEnrichLiveBtn/);
  assert.match(modalJs, /forceLive/);

  // Valida sintaxe JS de todos os blocos <script> inline de index.html
  const indexHtml = await fs.readFile(path.join(CAIXA_ROOT, "index.html"), "utf8");
  const scripts = [...indexHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, "index.html deve conter scripts inline");
  for (let i = 0; i < scripts.length; i++) {
    const code = scripts[i][1];
    assert.doesNotThrow(() => new vm.Script(code, { filename: `index.html#script-${i + 1}` }));
  }
  assert.match(indexHtml, /imgModalEnrichLiveBtn/);
  assert.match(indexHtml, /forceLive/);
});

test("Busca exata: optimizeQuery mantém o nome da lista, sem chamar IA, e separa base e cores escritas", async () => {
  let aiCalls = 0;
  let catalogBody = null;
  await withMockEnvAndFetch(
    { CATALOG_API_URL: "https://catalog.example.com", CATALOG_TOKEN: "t", GROQ_API_KEY: "g", GEMINI_API_KEY: undefined },
    async (url, init) => {
      if (String(url).includes("/api/catalog/query")) {
        catalogBody = JSON.parse(init.body);
        return new Response(JSON.stringify({
          ok: true, found: true, product: { id: 92, display_name: "Moto G17" },
          match: { quality: "exato" }, colorMatch: "any",
          availableColors: [{ color: "roxo", count: 20 }], items: makeCatalogItems(1), variantCount: 1, minRequired: 6,
        }), { status: 200 });
      }
      if (String(url).includes("groq.com")) {
        aiCalls += 1;
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"searchQuery":"Celular Motorola Moto G17","colors":[]}' } }] }), { status: 200 });
      }
      throw new Error("fetch inesperado " + url);
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", query: {}, body: { action: "optimizeQuery", productName: "📱 *Moto G17 4/128 Azul Claro/Preto* - 899" } }, res);
      const { body } = res.result;
      assert.equal(body.ok, true);
      assert.equal(body.searchQuery, "Moto G17 4/128 Azul Claro/Preto", "o termo é o nome exato da lista");
      assert.equal(body.baseModel, "Moto G17 4/128");
      assert.deepEqual(body.nameColors, ["Azul Claro", "Preto"]);
      assert.deepEqual(body.colors, ["Azul Claro", "Preto", "Roxo"], "cores escritas + cores com foto no banco");
      assert.equal(body.provider, "exato");
      assert.equal(body.catalog.productId, 92);
      assert.ok(catalogBody.queries.includes("Moto G17 4/128"));
    }
  );
  assert.equal(aiCalls, 0, "abrir o produto não chama IA");
});

test("Busca exata: banco 'parecido' não entra; a IA reforça com outro nome, mas só aceita o MESMO modelo", async () => {
  const catalogQueries = [];
  await withMockEnvAndFetch(
    { CATALOG_API_URL: "https://catalog.example.com", CATALOG_TOKEN: "t", GROQ_API_KEY: "g", GEMINI_API_KEY: undefined, APIPONTVPSORC_URL: undefined, APIPONTVPSORC_ACESS: undefined },
    async (url, init) => {
      if (String(url).includes("/api/catalog/query")) {
        const sent = JSON.parse(init.body);
        catalogQueries.push(sent.query);
        if (sent.query === "Xiaomi Redmi Note 15 Pro 5G") {
          return new Response(JSON.stringify({
            ok: true, found: true, product: { id: 7, display_name: "Xiaomi Redmi Note 15 Pro 5G" }, match: { quality: "exato" },
            items: makeCatalogItems(5), variantCount: 5, minRequired: 6,
          }), { status: 200 });
        }
        // Pelo nome exato o banco só acha um modelo vizinho
        return new Response(JSON.stringify({
          ok: true, found: true, product: { id: 6, display_name: "Xiaomi Redmi Note 15 5G" }, match: { quality: "parecido" },
          items: makeCatalogItems(9), variantCount: 9, minRequired: 6,
        }), { status: 200 });
      }
      if (String(url).includes("groq.com")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"searchQuery":"Xiaomi Redmi Note 15 Pro 5G","colors":["Roxo"]}' } }] }), { status: 200 });
      }
      throw new Error("fetch inesperado " + url);
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", query: {}, body: { query: "Note 15 Pro 5G 8/256 Roxo", rawName: "Note 15 Pro 5G 8/256 Roxo" } }, res);
      const { body } = res.result;
      assert.equal(body.ok, true);
      assert.equal(body.images.length, 5, "fotos do Note 15 Pro (via IA), nunca as 9 do Note 15");
      assert.equal(body.catalog.productId, 7);
      assert.deepEqual(body.aiAssist.usedFor, ["banco"]);
      assert.notEqual(catalogQueries[0], "Xiaomi Redmi Note 15 Pro 5G", "o nome exato vem primeiro");
    }
  );
});

test("Busca exata: sugestão da IA de outro modelo (5G no lugar de 4G) é descartada", async () => {
  await withMockEnvAndFetch(
    { CATALOG_API_URL: "https://catalog.example.com", CATALOG_TOKEN: "t", GROQ_API_KEY: "g2", GEMINI_API_KEY: undefined, APIPONTVPSORC_URL: undefined, APIPONTVPSORC_ACESS: undefined },
    async (url, init) => {
      if (String(url).includes("/api/catalog/query")) {
        const sent = JSON.parse(init.body);
        if (sent.query.includes("Samsung")) {
          return new Response(JSON.stringify({
            ok: true, found: true, product: { id: 11, display_name: "Samsung Galaxy A17 5G" }, match: { quality: "exato" },
            items: makeCatalogItems(4), variantCount: 4, minRequired: 6,
          }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true, found: false, items: [] }), { status: 200 });
      }
      if (String(url).includes("groq.com")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"searchQuery":"Samsung Galaxy A17 5G","colors":[]}' } }] }), { status: 200 });
      }
      throw new Error("fetch inesperado " + url);
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", query: {}, body: { query: "Galaxy A17 4G 4/128 Cinza", rawName: "Galaxy A17 4G 4/128 Cinza" } }, res);
      const { body } = res.result;
      assert.equal((body.images || []).length, 0, "não mostra fotos do A17 5G para quem pediu 4G");
      assert.deepEqual(body.aiAssist.usedFor, []);
    }
  );
});

test("Busca exata: ao vivo, o nome exato vem primeiro e a IA só soma fotos depois quando veio pouco", async () => {
  const liveQueries = [];
  await withMockEnvAndFetch(
    { CATALOG_API_URL: undefined, CATALOG_TOKEN: undefined, GROQ_API_KEY: "g3", GEMINI_API_KEY: undefined, APIPONTVPSORC_URL: "https://ponte.example.com", APIPONTVPSORC_ACESS: "x" },
    async (url, init) => {
      if (String(url).includes("groq.com")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"searchQuery":"Motorola Moto G17","colors":[]}' } }] }), { status: 200 });
      }
      if (String(url).startsWith("https://ponte.example.com")) {
        const q = JSON.parse(init.body).query || "";
        liveQueries.push(q);
        const urls = q.includes("Motorola")
          ? ["https://ia.example.com/1.jpg", "https://ia.example.com/2.jpg"]
          : ["https://exato.example.com/1.jpg", "https://exato.example.com/2.jpg"];
        return new Response(JSON.stringify(makeLivePreview(urls)), { status: 200 });
      }
      throw new Error("fetch inesperado " + url);
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", query: {}, body: { query: "Moto G17 4/256 Azul", rawName: "Moto G17 4/256 Azul" } }, res);
      const { body } = res.result;
      assert.equal(body.ok, true);
      assert.equal(liveQueries[0], "Moto G17 4/256 Azul", "primeira busca é o nome exato");
      assert.ok(body.images[0].url.includes("exato.example.com"), "fotos do nome exato na frente");
      assert.ok(body.images.some((i) => i.url.includes("ia.example.com")), "IA acrescenta no final");
      assert.deepEqual(body.aiAssist.usedFor, ["ao vivo"]);
    }
  );
});

test("Busca assertiva: busca envia nome bruto + productId ao banco e devolve metadados de cor", async () => {
  let catalogBody = null;
  await withMockEnvAndFetch(
    { CATALOG_API_URL: "https://catalog.example.com", CATALOG_TOKEN: "t", APIPONTVPSORC_URL: "https://ponte.example.com", APIPONTVPSORC_ACESS: "x" },
    async (url, init) => {
      if (String(url).includes("/api/catalog/query")) {
        catalogBody = JSON.parse(init.body);
        return new Response(JSON.stringify({
          ok: true, found: true, product: { id: 92, display_name: "Moto G17" }, match: { quality: "exato" },
          colorMatch: "none", matchedColors: [], availableColors: [{ color: "roxo", count: 4 }],
          items: makeCatalogItems(4), variantCount: 0, minRequired: 6,
        }), { status: 200 });
      }
      throw new Error("não deveria chamar o SearXNG quando o banco tem fotos: " + url);
    },
    async () => {
      const res = createMockRes();
      await handler({
        method: "POST", query: {},
        body: { query: "Motorola Moto G17 Azul", baseModel: "Motorola Moto G17", color: "Azul", rawName: "Moto G17 4/128 Azul - 899", catalogProductId: 92 },
      }, res);
      const { body } = res.result;
      assert.equal(body.ok, true);
      assert.equal(body.images.length, 4);
      assert.equal(body.catalog.colorMatch, "none");
      assert.equal(body.catalog.requestedColor, "Azul");
      assert.deepEqual(body.catalog.availableColors, [{ color: "roxo", count: 4 }]);
      assert.equal(catalogBody.productId, 92);
      assert.ok(catalogBody.queries.some((q) => q.includes("Moto G17 4/128")), "nome bruto vai junto para o banco");
    }
  );
});

test("Resiliência a timeout 4500ms: repete automaticamente quando api-ponte devolve HTTP 200 vazio com Timeout", async () => {
  let ponteCalls = 0;
  await withMockEnvAndFetch(
    {
      CATALOG_API_URL: undefined,
      CATALOG_TOKEN: undefined,
      GROQ_API_KEY: undefined,
      GEMINI_API_KEY: undefined,
      APIPONTVPSORC_URL: "https://ponte.example.com",
      APIPONTVPSORC_ACESS: "tok_ponte",
      API_PONTE_RETRY_DELAY_MS: "0",
    },
    async (url) => {
      assert.equal(String(url), "https://ponte.example.com/preview");
      ponteCalls += 1;
      if (ponteCalls === 1) {
        return new Response(
          JSON.stringify({
            ok: false,
            provider: "api-ponte",
            images: [],
            error: "Timeout após 4500ms",
            latencyMs: 4500,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify(makeLivePreview(["https://cdn.example.com/cached-1.jpg", "https://cdn.example.com/cached-2.jpg"])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
    async () => {
      const res = createMockRes();
      await handler({ method: "POST", body: { query: "iPhone 13 128 Verde", source: "all" } }, res);
      assert.equal(res.result.statusCode, 200);
      assert.equal(ponteCalls, 2, "deve repetir automaticamente após Timeout após 4500ms");
      assert.equal(res.result.body.ok, true);
      assert.equal(res.result.body.totalFound, 2);
      assert.equal(res.result.body.images[0].url, "https://cdn.example.com/cached-1.jpg");
    }
  );

  // Valida também sintaxe JS de shared/share-queue.js
  const shareQueueJs = await fs.readFile(path.join(CAIXA_ROOT, "shared", "share-queue.js"), "utf8");
  assert.doesNotThrow(() => new vm.Script(shareQueueJs, { filename: "shared/share-queue.js" }));
});
