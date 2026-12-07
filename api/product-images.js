import dns from "node:dns/promises";
import net from "node:net";

const MAX_PROXY_BYTES = 4 * 1024 * 1024; // 4 MB (margem segura abaixo do limite de 4.5 MB da Vercel)
const MAX_REDIRECTS = 3;
const IMAGE_PROXY_TIMEOUT_MS = 9000;
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const APP_UA = "CalculadoraCaixa/1.0 (https://calculadoracaixa.netlify.app)";

function selectProxyUserAgent(hostname, forceAppUa = false) {
  const host = String(hostname || "").toLowerCase();
  if (
    forceAppUa ||
    host === "wikimedia.org" ||
    host.endsWith(".wikimedia.org") ||
    host === "wikipedia.org" ||
    host.endsWith(".wikipedia.org")
  ) {
    return APP_UA;
  }
  return CHROME_UA;
}

function buildWikimediaHdThumbUrl(urlStr) {
  try {
    const u = new URL(String(urlStr || "").trim());
    if (u.hostname.toLowerCase() !== "thumb.wikimedia.org") return "";
    const match = u.pathname.match(/\/(\d+)px-/);
    if (!match) return "";
    const px = Number.parseInt(match[1], 10);
    if (!Number.isFinite(px) || px >= 1200) return "";
    u.pathname = u.pathname.replace(/\/\d+px-/, "/1200px-");
    return u.toString();
  } catch {
    return "";
  }
}

const MIME_TO_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

/**
 * Normaliza a URL base do api-ponte garantindo esquema HTTP(S) e removendo barras finais.
 * @param {string | undefined | null} rawUrl
 * @returns {string}
 */
export function normalizeApiBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}

function parseRequestBody(rawBody) {
  if (!rawBody) return {};
  if (typeof rawBody === "string") {
    return JSON.parse(rawBody);
  }
  return typeof rawBody === "object" ? rawBody : {};
}

/**
 * Verifica se um endereço IPv4 ou IPv6 pertence a faixas privadas, loopback ou reservadas.
 * @param {string} rawIp
 * @returns {boolean}
 */
export function isPrivateIp(rawIp) {
  const ip = String(rawIp || "").trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (!ip) return true;

  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateIp(mapped);
    }
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateIp(v4);
    }
  }

  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map((n) => Number.parseInt(n, 10));
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast / reservado
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (/^(fc|fd)/i.test(ip)) return true; // ULA fc00::/7
    if (/^fe[89ab]/i.test(ip)) return true; // link-local fe80::/10
    if (ip.startsWith("ff")) return true; // multicast
    return false;
  }

  return true;
}

/**
 * Valida se uma URL externa de imagem é pública e segura contra SSRF.
 * @param {string} rawUrl
 * @returns {Promise<{ ok: boolean, url?: URL, error?: string }>}
 */
export async function validatePublicImageUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return { ok: false, error: "URL da imagem inválida." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Apenas URLs HTTP/HTTPS são permitidas." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Credenciais na URL não são permitidas." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { ok: false, error: "Host local ou interno não permitido." };
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      return { ok: false, error: "Endereço IP privado não permitido." };
    }
    return { ok: true, url: parsed };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false, error: "Domínio da imagem não pôde ser resolvido." };
    }
    if (records.some((r) => isPrivateIp(r.address))) {
      return { ok: false, error: "Domínio resolve para IP não público." };
    }
  } catch {
    return { ok: false, error: "Falha ao resolver domínio da imagem." };
  }

  return { ok: true, url: parsed };
}

/**
 * Identifica o MIME type real pelos magic bytes do buffer (apenas formatos raster seguros).
 * @param {Buffer} buffer
 * @returns {string | null}
 */
export function detectImageMimeFromMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  const gifSig = buffer.subarray(0, 6).toString("ascii");
  if (gifSig === "GIF87a" || gifSig === "GIF89a") {
    return "image/gif";
  }
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (brand === "avif" || brand === "avis") {
      return "image/avif";
    }
  }
  return null;
}

async function readResponseBufferWithLimit(response, maxBytes) {
  const contentLength = Number.parseInt(response.headers.get("content-length") || "0", 10);
  if (contentLength > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error("Imagem excede o tamanho máximo suportado.");
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw new Error("Imagem excede o tamanho máximo suportado.");
    return buf;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("Imagem excede o tamanho máximo suportado.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignora caso já liberado
    }
  }
  return Buffer.concat(chunks, total);
}

async function fetchPublicImageBinary(rawUrl, { includeReferer = false, forceAppUa = false } = {}) {
  let currentUrl = String(rawUrl || "").trim();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = await validatePublicImageUrl(currentUrl);
    if (!check.ok) {
      throw new Error(check.error || "URL não permitida.");
    }

    const headers = {
      "User-Agent": selectProxyUserAgent(check.url.hostname, forceAppUa),
      Accept: "image/webp,image/png,image/jpeg,image/*;q=0.8",
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    };
    if (includeReferer) {
      headers.Referer = `${check.url.origin}/`;
    }

    const res = await fetch(check.url.toString(), {
      method: "GET",
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(IMAGE_PROXY_TIMEOUT_MS),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel?.().catch(() => {});
      if (!location) {
        throw new Error("Redirecionamento sem destino.");
      }
      currentUrl = new URL(location, check.url).toString();
      continue;
    }

    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      const err = new Error(`HTTP ${res.status}`);
      err.httpStatus = res.status;
      throw err;
    }

    const buffer = await readResponseBufferWithLimit(res, MAX_PROXY_BYTES);
    const mimeType = detectImageMimeFromMagicBytes(buffer);
    if (!mimeType) {
      throw new Error("Conteúdo retornado não é uma imagem raster válida.");
    }

    return { buffer, mimeType };
  }

  throw new Error("Excesso de redirecionamentos ao buscar imagem.");
}

async function fetchImageWithRetry(rawUrl) {
  try {
    return await fetchPublicImageBinary(rawUrl, { includeReferer: false, forceAppUa: false });
  } catch (err) {
    if (err?.httpStatus === 403) {
      return await fetchPublicImageBinary(rawUrl, { includeReferer: true, forceAppUa: false });
    }
    if (err?.httpStatus === 429) {
      return await fetchPublicImageBinary(rawUrl, { includeReferer: false, forceAppUa: true });
    }
    throw err;
  }
}

/**
 * Consolida e remove duplicatas entre `searxng-image` e `searxng-thumbnail` pareados,
 * preservando a thumbnail como `fallbackUrl` caso a imagem principal falhe por hotlink/WAF.
 * @param {object} data
 */
export function deduplicateCandidateImages(data) {
  const rawList = Array.isArray(data?.images) ? data.images : [];
  const merged = [];
  const seenUrls = new Set();

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    const url = typeof item?.url === "string" ? item.url.trim() : "";
    if (!/^https?:\/\//i.test(url) || /\.(?:svg|ico)(?:\?|$)/i.test(url)) {
      continue;
    }

    let fallbackUrl = null;
    const next = rawList[i + 1];
    const dimsCompatible =
      item?.width == null ||
      next?.width == null ||
      (Number(item.width) === Number(next.width) && Number(item.height) === Number(next.height));
    if (
      item?.role === "searxng-image" &&
      next?.role === "searxng-thumbnail" &&
      dimsCompatible &&
      typeof next?.url === "string" &&
      /^https?:\/\//i.test(next.url.trim())
    ) {
      fallbackUrl = next.url.trim();
      i += 1; // pula o par thumbnail duplicado na grade
    }

    if (seenUrls.has(url)) continue;
    seenUrls.add(url);

    let domain = null;
    try {
      domain = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      domain = null;
    }

    merged.push({
      url,
      fallbackUrl: fallbackUrl && fallbackUrl !== url ? fallbackUrl : null,
      width: Number.isFinite(Number(item?.width)) && Number(item.width) > 0 ? Number(item.width) : null,
      height: Number.isFinite(Number(item?.height)) && Number(item.height) > 0 ? Number(item.height) : null,
      role: item?.role || "candidate",
      domain,
      base64: null,
      mimeType: item?.type || null,
    });
  }

  const primaryUrl = typeof data?.imageUrl === "string" ? data.imageUrl.trim() : "";
  if (/^https?:\/\//i.test(primaryUrl) && !seenUrls.has(primaryUrl)) {
    let domain = null;
    try {
      domain = new URL(primaryUrl).hostname.replace(/^www\./, "");
    } catch {
      domain = null;
    }
    merged.unshift({
      url: primaryUrl,
      fallbackUrl: null,
      width: Number.isFinite(Number(data?.imageWidth)) ? Number(data.imageWidth) : null,
      height: Number.isFinite(Number(data?.imageHeight)) ? Number(data.imageHeight) : null,
      role: "primary",
      domain,
      base64: null,
      mimeType: data?.mimeType || null,
    });
  }

  if (typeof data?.imageBase64 === "string" && data.imageBase64.trim()) {
    const cleanB64 = data.imageBase64.trim().replace(/^data:[^;]+;base64,/i, "");
    const target = merged.find((c) => c.url === primaryUrl) || merged[0];
    if (target) {
      target.base64 = cleanB64;
      target.mimeType = data?.mimeType || target.mimeType || "image/jpeg";
    }
  }

  return merged.slice(0, 20);
}

function sanitizeDownloadFilename(rawName, mimeType) {
  const ext = MIME_TO_EXT[mimeType] || "jpg";
  const base = String(rawName || "produto")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "produto"}.${ext}`;
}

function extractHostname(rawUrlOrDomain) {
  const str = String(rawUrlOrDomain || "").trim().toLowerCase();
  if (!str) return "";
  if (/^https?:\/\//i.test(str)) {
    try {
      return new URL(str).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return "";
    }
  }
  return str.replace(/^www\./, "");
}

/**
 * Verifica se a URL ou domínio pertence à rede de classificados da OLX.
 * @param {string | undefined | null} rawUrlOrDomain
 * @returns {boolean}
 */
export function isOlxImageDomain(rawUrlOrDomain) {
  const host = extractHostname(rawUrlOrDomain);
  if (!host) return false;
  return /(?:^|\.)(?:olx\.com(?:\.[a-z]{2})?|olx\.co\.[a-z]{2}|olxcdn\.com)$/i.test(host);
}

/**
 * Verifica se a URL ou domínio pertence especificamente à OLX Brasil.
 * @param {string | undefined | null} rawUrlOrDomain
 * @returns {boolean}
 */
export function isOlxBrazilImage(rawUrlOrDomain) {
  const host = extractHostname(rawUrlOrDomain);
  if (!host) return false;
  return /(?:^|\.)olx\.com\.br$/i.test(host);
}

/**
 * Filtra apenas imagens da OLX e prioriza domínios `.olx.com.br` preservando ordem relativa.
 * @param {Array<object>} images
 * @returns {Array<object>}
 */
export function filterAndSortOlxImages(images) {
  const list = Array.isArray(images) ? images : [];
  const olxOnly = list.filter((img) => isOlxImageDomain(img?.url) || isOlxImageDomain(img?.domain));
  const br = [];
  const others = [];
  for (const img of olxOnly) {
    if (isOlxBrazilImage(img?.url) || isOlxBrazilImage(img?.domain)) {
      br.push(img);
    } else {
      others.push(img);
    }
  }
  return [...br, ...others];
}

const ECOMMERCE_STOCK_DOMAINS = [
  "susercontent.com",
  "mlstatic.com",
  "kabum.com.br",
  "magazineluiza.com.br",
  "mlcdn.com.br",
  "m.media-amazon.com",
  "images-na.ssl-images-amazon.com",
  "vtexassets.com",
  "vteximg.com.br",
  "casasbahia.com.br",
  "alicdn.com",
  "appmifile.com",
];

function isEcommerceStockHost(host) {
  return ECOMMERCE_STOCK_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

const AI_QUERY_SYSTEM_PROMPT = `Você transforma nomes brutos de produtos de listas de fornecedores em termos ideais para busca de fotos de produto (Google/SearXNG/OLX).
Responda APENAS JSON válido no formato:
{"searchQuery":"Marca Modelo","colors":["Cor1","Cor2"]}
Regras:
- Sempre inclua a marca correta quando estiver implícita em modelos de smartphones/eletrônicos (ex: "A37 5G" -> "Samsung Galaxy A37 5G", "A27 5G" -> "Samsung Galaxy A27 5G", "A57 5G" -> "Samsung Galaxy A57 5G", "S26 Ultra" -> "Samsung Galaxy S26 Ultra", "Note 17" -> "Xiaomi Redmi Note 17", "Redmi 15c" -> "Xiaomi Redmi 15C", "Poco X8 Pro Max" -> "Xiaomi Poco X8 Pro Max", "Moto G85" -> "Motorola Moto G85", "Realme C71" -> "Realme C71").
- Só infira marca quando o modelo pertencer claramente a uma marca conhecida (não invente marca em acessórios genéricos como capas, películas, cabos ou carregadores se a marca não foi citada).
- Remova preços, memória/RAM (4/256gb, 8/128GB, 256GB), palavras de anúncio (lacrado, global, anatel, dual sim, vitrine, seminovo) e a lista de cores de searchQuery.
- Mantenha "5G" quando ajudar a identificar o modelo exato (ex: "Samsung Galaxy A37 5G"), evitando "4G" desnecessário.
- Extraia TODAS as cores mencionadas em "colors" em português com inicial maiúscula, preservando nomes compostos quando houver (ex: "Preto/Azul/Verde" -> ["Preto","Azul","Verde"], "Titânio Deserto" -> ["Titânio Deserto"]). Se não houver cor, retorne [].`;

// Abaixo disso, a busca ao vivo pelo nome exato ganha o reforço da forma sugerida pela IA.
const LIVE_MIN_EXACT = 8;

const AI_GROQ_MODELS = [
  "openai/gpt-oss-20b",
  "qwen/qwen3.6-27b",
  "openai/gpt-oss-120b",
  "allam-2-7b",
];

function extractJsonObjectFromText(rawText) {
  const cleaned = String(rawText || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    // tenta isolar bloco {...}
  }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function sanitizeAiOptimizedResult(rawObj, fallbackQuery) {
  const searchQuery = String(rawObj?.searchQuery || "")
    .replace(/[*_`~|>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

  const rawColors = Array.isArray(rawObj?.colors) ? rawObj.colors : [];
  const seenColors = new Set();
  const colors = [];
  for (const c of rawColors) {
    const cleanColor = String(c || "")
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 32);
    const key = cleanColor.toLowerCase();
    if (!cleanColor || seenColors.has(key)) continue;
    seenColors.add(key);
    colors.push(cleanColor);
    if (colors.length >= 6) break;
  }

  return {
    searchQuery: searchQuery.length >= 2 ? searchQuery : fallbackQuery,
    colors,
  };
}

const COLOR_WORDS = {
  preto: "Preto", preta: "Preto", black: "Preto",
  branco: "Branco", branca: "Branco", white: "Branco",
  azul: "Azul", blue: "Azul", verde: "Verde", green: "Verde",
  roxo: "Roxo", roxa: "Roxo", purple: "Roxo", lilas: "Lilás", lavanda: "Lavanda", violeta: "Lilás",
  rosa: "Rosa", pink: "Rosa", vermelho: "Vermelho", vermelha: "Vermelho", red: "Vermelho",
  laranja: "Laranja", orange: "Laranja", amarelo: "Amarelo", amarela: "Amarelo", yellow: "Amarelo",
  dourado: "Dourado", dourada: "Dourado", gold: "Dourado", prata: "Prata", silver: "Prata",
  cinza: "Cinza", gray: "Cinza", grey: "Cinza", grafite: "Grafite", titanio: "Titânio", titanium: "Titânio",
  bege: "Bege", creme: "Creme", estelar: "Estelar", starlight: "Estelar", "meia-noite": "Meia-noite",
  midnight: "Meia-noite", marrom: "Marrom", vinho: "Vinho", menta: "Menta", coral: "Coral", deserto: "Deserto",
};

function _colorKey(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/meia\s+noite/g, "meia-noite")
    .trim();
}

/** "lilas" -> "Lilás", "titanio" -> "Titânio", "azul claro" -> "Azul Claro" */
export function prettyColorName(raw) {
  const key = _colorKey(raw);
  if (!key) return "";
  if (COLOR_WORDS[key]) return COLOR_WORDS[key];
  return key
    .split(/\s+/)
    .map((w) => COLOR_WORDS[w] || (w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

// Palavras que completam uma cor quando vêm logo depois dela ("Azul Claro", "Titânio Natural").
const COLOR_MODIFIERS = new Set([
  "claro", "clara", "escuro", "escura", "bebe", "pastel", "natural", "gelo", "metalico", "metalica",
  "cosmico", "cosmica", "glacial", "polar", "fosco", "fosca", "brilhante", "neon",
]);

function _colorTokens(text) {
  return _colorKey(text).replace(/[^a-z0-9-]+/g, " ").split(/\s+/).filter(Boolean);
}

/** Extrai as cores escritas no nome da lista, sem adivinhar
 *  (ex.: "Redmi 15c 4/256 - Preto/Azul Claro - 1100" -> ["Preto","Azul Claro"]). */
export function extractColorsFromText(text) {
  const out = [];
  const tokens = _colorTokens(text);
  for (let i = 0; i < tokens.length; i++) {
    const c = COLOR_WORDS[tokens[i]];
    if (!c) continue;
    const next = tokens[i + 1];
    const full = next && COLOR_MODIFIERS.has(next) ? prettyColorName(`${c} ${next}`) : c;
    if (!out.includes(full)) out.push(full);
  }
  return out;
}

/** Tira as cores do nome para montar a busca por outra cor (ex.: "Moto G17 4/256 Azul Claro" -> "Moto G17 4/256"). */
export function stripColorsFromText(text) {
  const words = String(text || "").split(/(\s+|\/|,|\|)/);
  const out = [];
  let lastWasColor = false;
  for (const w of words) {
    const k = _colorKey(w).replace(/[^a-z0-9-]+/g, "");
    if (k && COLOR_WORDS[k]) { lastWasColor = true; continue; }
    if (k && lastWasColor && COLOR_MODIFIERS.has(k)) continue;
    if (k) lastWasColor = false;
    out.push(w);
  }
  return out.join("")
    .replace(/(?:\s*[\/,|]\s*)+$/g, "")
    .replace(/\s*[-–—]\s*$/g, "")
    .replace(/\s*\/\s*(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function _networkOf(text) {
  const m = String(text || "").match(/\b([2345])g\b/i);
  return m ? m[1] : "";
}

/**
 * Busca exata: só aceita a foto do banco quando o produto encontrado é o MESMO modelo
 * do nome pesquisado (o banco devolve "exato" ou "parecido") e a rede 4G/5G não conflita.
 * Respostas antigas do banco sem o campo de qualidade continuam aceitas.
 */
export function isExactCatalogMatch(catalogRes, queryText) {
  if (!catalogRes || !catalogRes.ok) return false;
  if (!catalogRes.productId && !(Array.isArray(catalogRes.items) && catalogRes.items.length)) return false;
  if (catalogRes.matchQuality && catalogRes.matchQuality !== "exato") return false;
  const qNet = _networkOf(queryText);
  const pNet = _networkOf(catalogRes.productTitle);
  if (qNet && pNet && qNet !== pNet) return false;
  return true;
}

/** Une as cores do estoque (IA/nome) com as que têm foto no banco, sem duplicar equivalentes ("Preta" = "Preto"). */
export function mergeColorLists(primary = [], extra = []) {
  const out = [];
  const seen = new Set();
  for (const c of [...(primary || []), ...(extra || [])]) {
    const pretty = prettyColorName(c);
    const k = _colorKey(pretty);
    if (!pretty || seen.has(k)) continue;
    seen.add(k);
    out.push(pretty);
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Limpeza do nome da lista para a busca exata: tira emoji, negrito do WhatsApp e preço,
 * sem mexer em modelo, memória, 4G/5G ou cor.
 * @param {string} rawQuery
 * @returns {string}
 */
export function basicSafeQueryCleanup(rawQuery) {
  return String(rawQuery || "")
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, " ")
    .replace(/[*_`~|>]+/g, " ")
    .replace(/\bR\$\s*\d[\d.,]*/gi, " ")
    .replace(/\s*[-–—]\s*\d{3,5}(?:[.,]\d{2})?\s*$/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}


/**
 * IA (Groq com fallback Gemini) usada só como REFORÇO da busca: sugere uma forma alternativa
 * do nome (ex.: marca implícita). Nunca substitui o nome exato nem filtra resultados.
 * @param {string} rawProductName
 * @param {{ groqApiKey?: string, geminiApiKey?: string, groqUrl?: string }} [opts]
 */
export async function optimizeProductQueryWithAI(rawProductName, opts = {}) {
  const fallbackQuery = basicSafeQueryCleanup(rawProductName);
  if (fallbackQuery.length < 2) {
    return { searchQuery: fallbackQuery, colors: [], usedAi: false, provider: "fallback" };
  }

  const groqApiKey = String(opts.groqApiKey ?? process.env.GROQ_API_KEY ?? "").trim();
  const geminiApiKey = String(opts.geminiApiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  const groqUrl = opts.groqUrl || "https://api.groq.com/openai/v1/chat/completions";

  if (groqApiKey) {
    for (const model of AI_GROQ_MODELS) {
      try {
        const payload = {
          model,
          messages: [
            { role: "system", content: AI_QUERY_SYSTEM_PROMPT },
            { role: "user", content: fallbackQuery },
          ],
          temperature: 0.1,
        };
        if (model === "qwen/qwen3.6-27b") {
          payload.reasoning_effort = "none";
        } else if (model.startsWith("openai/gpt-oss")) {
          payload.reasoning_effort = "low";
        }

        const resp = await fetch(groqUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${groqApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5500),
        });
        if (!resp.ok) continue;

        const data = await resp.json().catch(() => null);
        const content = data?.choices?.[0]?.message?.content;
        const parsed = extractJsonObjectFromText(content);
        if (parsed && typeof parsed.searchQuery === "string" && parsed.searchQuery.trim().length >= 2) {
          const clean = sanitizeAiOptimizedResult(parsed, fallbackQuery);
          return { ...clean, usedAi: true, provider: `groq:${model}` };
        }
      } catch {
        // tenta próximo modelo da cadeia
      }
    }
  }

  if (geminiApiKey) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiApiKey}`;
      const resp = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: AI_QUERY_SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: fallbackQuery }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 256 },
        }),
        signal: AbortSignal.timeout(6500),
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => null);
        const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        const parsed = extractJsonObjectFromText(content);
        if (parsed && typeof parsed.searchQuery === "string" && parsed.searchQuery.trim().length >= 2) {
          const clean = sanitizeAiOptimizedResult(parsed, fallbackQuery);
          return { ...clean, usedAi: true, provider: "gemini:2.5-flash" };
        }
      }
    } catch {
      // cai para fallback seguro abaixo
    }
  }

  return { searchQuery: fallbackQuery, colors: [], usedAi: false, provider: "fallback" };
}

// Reforço da IA: termo alternativo com cache (instância quente da Vercel) e limite de tempo,
// para nunca segurar a busca exata.
const _aiAssistCache = new Map();
const AI_ASSIST_TIMEOUT_MS = 5000;

function _normTerm(t) {
  return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function getAiAssistTerm(exactName) {
  const key = _normTerm(exactName);
  if (key.length < 2) return null;
  if (_aiAssistCache.has(key)) return _aiAssistCache.get(key);
  const hasKey = Boolean(String(process.env.GROQ_API_KEY || "").trim() || String(process.env.GEMINI_API_KEY || "").trim());
  if (!hasKey) return null;
  const pending = Promise.race([
    optimizeProductQueryWithAI(exactName).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), AI_ASSIST_TIMEOUT_MS)),
  ]).then((r) => {
    const term = r && r.usedAi && typeof r.searchQuery === "string" ? r.searchQuery.trim() : "";
    // Só vale se acrescentar algo diferente do nome exato
    const out = term.length >= 2 && _normTerm(term) !== key ? term : null;
    if (r) _aiAssistCache.set(key, Promise.resolve(out));
    else _aiAssistCache.delete(key);
    if (_aiAssistCache.size > 500) _aiAssistCache.delete(_aiAssistCache.keys().next().value);
    return out;
  });
  _aiAssistCache.set(key, pending);
  return pending;
}

const MODEL_TIER_WORDS = new Set([
  "pro", "max", "plus", "ultra", "lite", "mini", "air", "fe", "se", "neo",
  "edge", "fold", "flip", "active", "play", "power", "turbo", "gt", "note",
]);

function _modelTokensOf(text) {
  const clean = _normTerm(
    String(text || "")
      .replace(/\b\d+\s*\/\s*\d+\s*(?:gb|tb)?\b/gi, " ")
      .replace(/\b\d+\s*(?:gb|tb|mb)\b/gi, " ")
      .replace(/\b[2345]g\b/gi, " ")
  );
  const tokens = clean.split(" ").filter(Boolean);
  return {
    ids: tokens.filter((t) => /\d/.test(t)),
    tiers: new Set(tokens.filter((t) => MODEL_TIER_WORDS.has(t))),
  };
}

/** Confere se um produto achado pelo termo da IA é o mesmo modelo do nome exato da lista. */
export function sameModelAsName(exactName, productTitle) {
  if (!productTitle) return false;
  const q = _modelTokensOf(exactName);
  const t = _modelTokensOf(productTitle);
  const joined = _normTerm(productTitle).replace(/ /g, "");
  for (const id of q.ids) {
    if (!t.ids.includes(id) && !joined.includes(id)) return false;
  }
  for (const tier of q.tiers) if (!t.tiers.has(tier)) return false;
  for (const tier of t.tiers) if (!q.tiers.has(tier)) return false;
  const qNet = _networkOf(exactName);
  const pNet = _networkOf(productTitle);
  if (qNet && pNet && qNet !== pNet) return false;
  return true;
}

/**
 * Ordena resultados do modo Hands-on (fotos reais) em 3 faixas:
 * 1) Fotos reais de reviews/comunidades/classificados
 * 2) Fotos de catálogo/marketplace (Shopee, ML, Amazon, KaBuM)
 * 3) Miniaturas do YouTube (`ytimg.com`)
 * @param {Array<object>} images
 * @returns {Array<object>}
 */
export function sortHandsOnImages(images) {
  const list = Array.isArray(images) ? images : [];
  const realPhotos = [];
  const stockPhotos = [];
  const ytThumbs = [];
  for (const img of list) {
    const host = extractHostname(img?.url || img?.domain);
    if (host.endsWith("ytimg.com") || host.endsWith("youtube.com")) {
      ytThumbs.push(img);
    } else if (isEcommerceStockHost(host)) {
      stockPhotos.push(img);
    } else {
      realPhotos.push(img);
    }
  }
  return [...realPhotos, ...stockPhotos, ...ytThumbs];
}

function mergeUniqueImages(listA, listB, limit = 20) {
  const seen = new Set();
  const out = [];
  for (const img of [...(listA || []), ...(listB || [])]) {
    const key = String(img?.url || "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(img);
    if (out.length >= limit) break;
  }
  return out;
}

const CATALOG_QUERY_TIMEOUT_MS = 4500;

/**
 * Consulta o Plano A (servidor catalogo-imagens na VPS) para a variação (modelo + cor + modo).
 * Falhas ou timeouts nunca derrubam a busca — degradam silenciosamente para o Plano B.
 */
export async function queryCatalogPlanA({
  catalogUrl,
  catalogToken = "",
  query,
  queries = [],
  productId = null,
  color = "",
  source = "all",
  includeAllSources = false,
  limit = 20,
  timeoutMs = CATALOG_QUERY_TIMEOUT_MS,
}) {
  const startedAt = Date.now();
  if (!catalogUrl || !query) {
    return {
      ok: false,
      configured: Boolean(catalogUrl),
      found: false,
      items: [],
      variantCount: 0,
      minRequired: 6,
      needsEnrichment: true,
      productTitle: null,
      latencyMs: 0,
    };
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (catalogToken) {
    headers.Authorization = `Bearer ${catalogToken}`;
  }

  try {
    const resp = await fetch(`${catalogUrl}/api/catalog/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        query,
        queries: (Array.isArray(queries) ? queries : []).filter((q) => q && q !== query).slice(0, 5),
        productId: productId || undefined,
        color,
        source,
        mediaType: "image",
        includeOwn: true,
        includeAllSources: Boolean(includeAllSources),
        limit,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const latencyMs = Date.now() - startedAt;
    if (!resp.ok) {
      return {
        ok: false,
        configured: true,
        found: false,
        items: [],
        variantCount: 0,
        minRequired: 6,
        needsEnrichment: true,
        productTitle: null,
        latencyMs,
        status: resp.status,
      };
    }

    const data = await resp.json().catch(() => null);
    if (!data || data.ok === false || !Array.isArray(data.items)) {
      return {
        ok: false,
        configured: true,
        found: false,
        items: [],
        variantCount: 0,
        minRequired: 6,
        needsEnrichment: true,
        productTitle: null,
        latencyMs,
      };
    }

    const mapped = [];
    const seen = new Set();
    for (const item of data.items) {
      const url = typeof item?.url === "string" ? item.url.trim() : "";
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      if (String(item?.mediaType || "image").toLowerCase() === "video") continue;
      seen.add(url);
      mapped.push({
        url,
        fallbackUrl: null,
        width: Number.isFinite(Number(item?.width)) && Number(item.width) > 0 ? Number(item.width) : null,
        height: Number.isFinite(Number(item?.height)) && Number(item.height) > 0 ? Number(item.height) : null,
        role: item?.isPrimary ? "primary" : item?.originType === "own_store" ? "own" : "catalog",
        domain: item?.originType === "own_store" ? "loja" : "catálogo",
        base64: null,
        mimeType: item?.mimeType || "image/webp",
      });
    }

    const minRequired = Number.isFinite(Number(data.minRequired)) && Number(data.minRequired) > 0
      ? Number(data.minRequired)
      : 6;
    const variantCount = Number.isFinite(Number(data.variantCount))
      ? Number(data.variantCount)
      : mapped.length;

    return {
      ok: true,
      configured: true,
      found: Boolean(data.found),
      items: mapped,
      variantCount,
      minRequired,
      needsEnrichment: typeof data.needsEnrichment === "boolean"
        ? data.needsEnrichment
        : variantCount < minRequired,
      productTitle: data.product?.display_name || null,
      productId: data.product?.id || null,
      matchQuality: data.match?.quality || null,
      colorMatch: data.colorMatch || "any",
      matchedColors: Array.isArray(data.matchedColors) ? data.matchedColors : [],
      availableColors: Array.isArray(data.availableColors) ? data.availableColors : [],
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      found: false,
      items: [],
      variantCount: 0,
      minRequired: 6,
      needsEnrichment: true,
      productTitle: null,
      latencyMs: Date.now() - startedAt,
      error: err?.message || "Falha ao consultar catálogo",
    };
  }
}

const API_PONTE_TIMEOUT_RETRY_DELAY_MS = 1400;

function isEmptyApiPonteTimeout(result) {
  if (!result) return false;
  if (result.status === 503 || result.status === 504) return true;
  if (!result.ok || !result.data || typeof result.data !== "object") return false;
  const hasImages =
    (Array.isArray(result.data.images) && result.data.images.length > 0) ||
    Boolean(typeof result.data.imageUrl === "string" && result.data.imageUrl.trim());
  if (hasImages) return false;
  const errText = String(result.data.error || "");
  return /timeout|timed\s*out|esgotad|ocupad/i.test(errText);
}

async function fetchApiPonteOnce({ baseUrl, accessToken, queryText, includeBase64, deadlineMs }) {
  const upstreamRes = await fetch(`${baseUrl}/preview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      productName: queryText,
      query: queryText,
      profile: "raw",
      processImage: false,
      includeBase64,
      deadlineMs,
    }),
    signal: AbortSignal.timeout(deadlineMs + 3000),
  });

  const rawText = await upstreamRes.text();
  let data = null;
  try {
    data = rawText ? JSON.parse(rawText) : null;
  } catch {
    data = null;
  }

  return { ok: upstreamRes.ok, status: upstreamRes.status, data };
}

async function queryApiPontePreview({ baseUrl, accessToken, queryText, includeBase64, deadlineMs }) {
  const startedAt = Date.now();
  const first = await fetchApiPonteOnce({ baseUrl, accessToken, queryText, includeBase64, deadlineMs });
  if (!isEmptyApiPonteTimeout(first)) {
    return first;
  }

  // O api-ponte pode cortar o ms-searxng em ~4,5s antes de os motores externos
  // terminarem, mas o ms-searxng conclui em seguida e grava em cache. Uma breve
  // pausa + repetição recupera esse cache na própria primeira busca.
  const elapsed = Date.now() - startedAt;
  if (elapsed >= Math.max(8500, deadlineMs - 1500)) {
    return first;
  }

  const rawDelay = Number.parseInt(process.env.API_PONTE_RETRY_DELAY_MS ?? "", 10);
  const retryDelayMs = Number.isFinite(rawDelay) && rawDelay >= 0 ? Math.min(3000, rawDelay) : API_PONTE_TIMEOUT_RETRY_DELAY_MS;
  if (retryDelayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }

  try {
    return await fetchApiPonteOnce({ baseUrl, accessToken, queryText, includeBase64, deadlineMs });
  } catch {
    return first;
  }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const baseUrl = normalizeApiBaseUrl(process.env.APIPONTVPSORC_URL);
  const accessToken = String(process.env.APIPONTVPSORC_ACESS || "").trim();
  const catalogUrl = normalizeApiBaseUrl(process.env.CATALOG_API_URL);
  const catalogToken = String(process.env.CATALOG_TOKEN || "").trim();

  if (req.method === "GET") {
    const q = req.query || {};

    if (q.health === "1") {
      let catalogHealth = {
        configured: Boolean(catalogUrl),
        ok: false,
        upstreamStatus: catalogUrl ? "unknown" : "not_configured",
      };
      if (catalogUrl) {
        try {
          const catHeaders = catalogToken ? { Authorization: `Bearer ${catalogToken}` } : {};
          const catRes = await fetch(`${catalogUrl}/health`, {
            method: "GET",
            headers: catHeaders,
            signal: AbortSignal.timeout(4000),
          });
          const catData = await catRes.json().catch(() => ({}));
          catalogHealth = {
            configured: true,
            ok: catRes.ok && catData?.ok === true,
            upstreamStatus: catData?.ok ? "ok" : `http_${catRes.status}`,
          };
        } catch {
          catalogHealth = {
            configured: true,
            ok: false,
            upstreamStatus: "unreachable",
          };
        }
      }

      if (!baseUrl) {
        if (catalogUrl) {
          return res.status(catalogHealth.ok ? 200 : 502).json({
            ok: catalogHealth.ok,
            configured: { url: false, token: Boolean(accessToken), catalog: true },
            upstreamStatus: "not_configured",
            catalog: catalogHealth,
          });
        }
        return res.status(500).json({
          ok: false,
          configured: { url: false, token: Boolean(accessToken), catalog: false },
          error: "APIPONTVPSORC_URL não configurada no servidor.",
          catalog: catalogHealth,
        });
      }
      try {
        const healthRes = await fetch(`${baseUrl}/health`, {
          method: "GET",
          signal: AbortSignal.timeout(4000),
        });
        const healthData = await healthRes.json().catch(() => ({}));
        const liveOk = healthRes.ok && healthData?.status === "ok";
        return res.status(200).json({
          ok: liveOk || catalogHealth.ok,
          configured: { url: Boolean(baseUrl), token: Boolean(accessToken), catalog: Boolean(catalogUrl) },
          upstreamStatus: healthData?.status || (healthRes.ok ? "ok" : `http_${healthRes.status}`),
          catalog: catalogHealth,
        });
      } catch {
        return res.status(catalogHealth.ok ? 200 : 502).json({
          ok: catalogHealth.ok,
          configured: { url: Boolean(baseUrl), token: Boolean(accessToken), catalog: Boolean(catalogUrl) },
          upstreamStatus: "unreachable",
          catalog: catalogHealth,
        });
      }
    }

    const proxyUrl = typeof q.proxyUrl === "string" ? q.proxyUrl.trim() : typeof q.url === "string" ? q.url.trim() : "";
    const fallbackUrl = typeof q.fallbackUrl === "string" ? q.fallbackUrl.trim() : "";

    if (!proxyUrl) {
      return res.status(400).json({ ok: false, error: "Parâmetro proxyUrl é obrigatório." });
    }

    try {
      const hdThumbFallback = fallbackUrl ? buildWikimediaHdThumbUrl(fallbackUrl) : "";
      const candidates = [...new Set([proxyUrl, hdThumbFallback, fallbackUrl].filter(Boolean))];
      let result = null;
      let lastErr = null;

      for (const candidateUrl of candidates) {
        try {
          result = await fetchImageWithRetry(candidateUrl);
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!result) {
        throw lastErr || new Error("Não foi possível obter a imagem externa.");
      }

      res.setHeader("Content-Type", result.mimeType);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (q.download === "1") {
        const fname = sanitizeDownloadFilename(q.filename, result.mimeType);
        res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);
      }
      return res.status(200).send(result.buffer);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err?.message || "Não foi possível obter a imagem externa.",
      });
    }
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método não permitido." });
  }

  let body;
  try {
    body = parseRequestBody(req.body);
  } catch {
    return res.status(400).json({ ok: false, error: "Corpo JSON inválido." });
  }

  // Preparação da busca, SEM IA: o termo é o nome exato da lista (só sem emoji/negrito/preço),
  // as cores são as escritas no nome e o banco só entra se achar o mesmo modelo.
  // (O nome da ação ficou "optimizeQuery" por compatibilidade com páginas já abertas.)
  if (body.action === "optimizeQuery") {
    const rawName = String(body.productName || body.query || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    const exactQuery = basicSafeQueryCleanup(rawName);
    if (exactQuery.length < 2) {
      return res.status(400).json({ ok: false, error: "Informe o nome do produto." });
    }
    const nameColors = extractColorsFromText(exactQuery);
    const baseModel = stripColorsFromText(exactQuery) || exactQuery;
    const catalogLookup = catalogUrl
      ? await queryCatalogPlanA({
          catalogUrl,
          catalogToken,
          query: exactQuery,
          queries: [...new Set([exactQuery, baseModel])],
          source: "all",
          includeAllSources: true,
          limit: 1,
          timeoutMs: 3500,
        }).catch(() => null)
      : null;
    const catalogHit = isExactCatalogMatch(catalogLookup, exactQuery) ? catalogLookup : null;

    const catalogColors = (catalogHit?.availableColors || [])
      .filter((c) => c && c.color)
      .map((c) => ({ color: prettyColorName(c.color), count: Number(c.count || 0) }));

    return res.status(200).json({
      ok: true,
      rawProductName: rawName,
      searchQuery: exactQuery,
      baseModel,
      colors: mergeColorLists(nameColors, catalogColors.map((c) => c.color)),
      nameColors,
      usedAi: false,
      provider: "exato",
      catalog: catalogHit
        ? {
            found: true,
            productId: catalogHit.productId,
            productName: catalogHit.productTitle,
            matchQuality: catalogHit.matchQuality,
            availableColors: catalogColors,
          }
        : { found: false, productId: null, availableColors: [] },
    });
  }

  const hasLiveConfig = Boolean(baseUrl && accessToken);
  if (!hasLiveConfig && !catalogUrl) {
    if (!baseUrl) {
      return res.status(500).json({ ok: false, error: "APIPONTVPSORC_URL não configurada no servidor." });
    }
    return res.status(500).json({ ok: false, error: "APIPONTVPSORC_ACESS não configurada no servidor." });
  }

  try {
    const cleanQuery = String(body.query || body.productName || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);

    if (cleanQuery.length < 2) {
      return res.status(400).json({
        ok: false,
        error: "Informe o nome do produto com pelo menos 2 caracteres.",
      });
    }

    const baseModel = String(body.baseModel || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140);

    const color = String(body.color || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40);

    const forceLive = body.forceLive === true;

    const rawDeadline = Number(body.deadlineMs);
    const deadlineMs =
      Number.isFinite(rawDeadline) && rawDeadline >= 3000
        ? Math.min(20000, Math.round(rawDeadline))
        : 12000;

    const includeBase64 = body.includeBase64 === true;
    const rawSource = String(body.source || "").trim().toLowerCase();
    const onlyOlx = body.onlyOlx === true || rawSource === "olx";
    const isHandsOn = !onlyOlx && (body.handsOn === true || rawSource === "real" || rawSource === "handson" || rawSource === "hands-on");
    const sourceMode = onlyOlx ? "olx" : isHandsOn ? "real" : "all";

    // ── Plano A: consulta instantânea ao catálogo próprio (catalogo-imagens) ──
    const catalogQuery = baseModel.length >= 2 && color ? baseModel : cleanQuery;
    // Nome original da lista/estoque: o catálogo testa todas as formas e fica com a que casar melhor.
    const rawName = basicSafeQueryCleanup(String(body.rawName || "")).slice(0, 200);
    const catalogProductId = Number.isInteger(Number(body.catalogProductId)) && Number(body.catalogProductId) > 0
      ? Number(body.catalogProductId)
      : null;
    const catalogQueries = [...new Set([cleanQuery, baseModel, rawName].filter((q) => q && q.length >= 2))];
    let catalogRes = catalogUrl
      ? await queryCatalogPlanA({
          catalogUrl,
          catalogToken,
          query: catalogQuery,
          queries: catalogQueries,
          productId: catalogProductId,
          color,
          source: sourceMode,
          includeAllSources: sourceMode === "all",
          limit: 20,
        })
      : { ok: false, items: [], variantCount: 0, minRequired: 6, needsEnrichment: true, productTitle: null, latencyMs: 0 };

    // Busca exata: se o banco achou outro modelo ("parecido"), as fotos dele não entram.
    const exactName = rawName || cleanQuery;
    let catalogIsExact = isExactCatalogMatch(catalogRes, exactName);

    // Reforço da IA em segundo plano: começa já, em paralelo; só é usada se a busca exata
    // trouxer pouco, e o que ela achar entra DEPOIS das fotos exatas.
    const aiAssist = { term: null, usedFor: [] };
    // Só chama a IA quando precisa (banco sem o produto ou busca ao vivo); a primeira chamada fica guardada.
    let _aiTermPending = null;
    const aiTermLazy = () => (_aiTermPending ||= getAiAssistTerm(exactName).catch(() => null));

    if (catalogUrl && (!catalogIsExact || !(catalogRes.items || []).length)) {
      const aiTerm = await aiTermLazy();
      if (aiTerm) {
        aiAssist.term = aiTerm;
        const viaAi = await queryCatalogPlanA({
          catalogUrl,
          catalogToken,
          query: aiTerm,
          queries: [aiTerm],
          color,
          source: sourceMode,
          includeAllSources: sourceMode === "all",
          limit: 20,
        }).catch(() => null);
        if (viaAi && isExactCatalogMatch(viaAi, aiTerm) && sameModelAsName(exactName, viaAi.productTitle) && (viaAi.items || []).length) {
          catalogRes = viaAi;
          catalogIsExact = true;
          aiAssist.usedFor.push("banco");
        }
      }
    }
    const catalogImages = catalogIsExact && Array.isArray(catalogRes.items) ? catalogRes.items : [];

    // Metadados do banco anexados a TODA resposta desta busca (o modal usa para os botões de cor e avisos)
    const catalogMeta = catalogIsExact
      ? {
          found: true,
          productId: catalogRes.productId,
          productName: catalogRes.productTitle || null,
          matchQuality: catalogRes.matchQuality || null,
          colorMatch: catalogRes.colorMatch || "any",
          requestedColor: color || "",
          matchedColors: catalogRes.matchedColors || [],
          availableColors: catalogRes.availableColors || [],
        }
      : { found: false, productId: null, availableColors: [] };
    const sendJson = res.json.bind(res);
    res.json = (payload) =>
      sendJson(payload && typeof payload === "object" && !Array.isArray(payload) ? { ...payload, catalog: catalogMeta, aiAssist } : payload);
    const envMinImages = Number.parseInt(process.env.CATALOG_MIN_IMAGES || "", 10);
    // Por padrão, se o banco de dados já tiver qualquer foto (>= 1), exibe SOMENTE o banco de dados
    // (evitando misturar resultados ruins do SearXNG automaticamente). SearXNG entra só em último caso (0 fotos no banco)
    // ou quando o usuário clicar manualmente em "+ Buscar mais ao vivo" (forceLive=true).
    const minRequired = Number.isFinite(envMinImages) && envMinImages >= 1 ? envMinImages : 1;

    const satisfiedByCatalog = catalogRes.ok && catalogImages.length >= minRequired;

    // Se o Plano A já possui fotos suficientes e o usuário não pediu busca ao vivo,
    // devolve instantaneamente APENAS do banco + sinaliza canEnrichLive para o botão "+ Buscar mais ao vivo".
    if (!forceLive && satisfiedByCatalog) {
      return res.status(200).json({
        ok: true,
        source: sourceMode,
        query: cleanQuery,
        title: catalogRes.productTitle || cleanQuery,
        imageUrl: catalogImages[0]?.url || null,
        imageBase64: null,
        mimeType: catalogImages[0]?.mimeType || null,
        totalFound: catalogImages.length,
        images: catalogImages,
        provider: "catalog",
        catalogCount: catalogImages.length,
        liveCount: 0,
        canEnrichLive: hasLiveConfig,
        minRequired,
        latencyMs: catalogRes.latencyMs,
        error: null,
      });
    }

    // Se o Plano B (api-ponte) não estiver configurado, entrega o que o Plano A encontrou (ou erro se vazio)
    if (!hasLiveConfig) {
      return res.status(200).json({
        ok: catalogImages.length > 0,
        source: sourceMode,
        query: cleanQuery,
        title: catalogIsExact ? (catalogRes.productTitle || null) : null,
        imageUrl: catalogImages[0]?.url || null,
        imageBase64: null,
        mimeType: catalogImages[0]?.mimeType || null,
        totalFound: catalogImages.length,
        images: catalogImages,
        provider: "catalog",
        catalogCount: catalogImages.length,
        liveCount: 0,
        canEnrichLive: false,
        minRequired,
        latencyMs: catalogRes.latencyMs,
        error: catalogImages.length > 0 ? null : "Nenhuma imagem encontrada para este produto.",
      });
    }

    const respondWithCatalogFallbackOrFailure = (upstream) => {
      if (catalogImages.length > 0) {
        return res.status(200).json({
          ok: true,
          source: sourceMode,
          query: cleanQuery,
          title: catalogRes.productTitle || cleanQuery,
          imageUrl: catalogImages[0]?.url || null,
          imageBase64: null,
          mimeType: catalogImages[0]?.mimeType || null,
          totalFound: catalogImages.length,
          images: catalogImages,
          provider: "catalog",
          catalogCount: catalogImages.length,
          liveCount: 0,
          canEnrichLive: true,
          minRequired,
          latencyMs: catalogRes.latencyMs,
          error: null,
        });
      }
      if (upstream.status === 401 || upstream.status === 403) {
        return res.status(502).json({
          ok: false,
          error: "Falha de autenticação ao consultar o serviço de busca de imagens.",
        });
      }
      if (upstream.status === 503) {
        return res.status(503).json({
          ok: false,
          error: "Serviço de busca de imagens ocupado no momento. Tente novamente em instantes.",
        });
      }
      return res.status(502).json({
        ok: false,
        error: upstream.data?.error || `Serviço de imagens retornou HTTP ${upstream.status}.`,
      });
    };

    const mergeLimit = catalogImages.length > 0 ? Math.min(30, Math.max(20, catalogImages.length + 12)) : 20;

    const respondMerged = ({ liveImages, finalData, emptyError }) => {
      const merged = mergeUniqueImages(catalogImages, liveImages, mergeLimit);
      const liveAdded = Math.max(0, merged.length - catalogImages.length);
      return res.status(200).json({
        ok: merged.length > 0,
        source: sourceMode,
        query: cleanQuery,
        title: (catalogIsExact ? catalogRes.productTitle : null) || finalData?.title || null,
        imageUrl: merged[0]?.url || null,
        imageBase64: merged[0]?.base64 || null,
        mimeType: merged[0]?.mimeType || null,
        totalFound: merged.length,
        images: merged,
        provider: catalogImages.length > 0
          ? (liveAdded > 0 ? "catalog+api-ponte" : "catalog")
          : (finalData?.provider || "api-ponte"),
        catalogCount: catalogImages.length,
        liveCount: liveAdded,
        canEnrichLive: false,
        minRequired,
        latencyMs: finalData?.latencyMs ?? catalogRes.latencyMs ?? null,
        error: merged.length > 0 ? null : emptyError,
      });
    };

    // ── Plano B: busca ao vivo (api-ponte) mesclada abaixo do Plano A ──
    // A IA já começa em paralelo com a busca ao vivo pelo nome exato (só é usada se vier pouco).
    aiTermLazy();
    try {
      if (onlyOlx) {
        const olxBrQuery = /\bolx\b/i.test(cleanQuery) ? cleanQuery : `olx.com.br ${cleanQuery}`;
        const primaryUpstream = await queryApiPontePreview({
          baseUrl,
          accessToken,
          queryText: olxBrQuery,
          includeBase64,
          deadlineMs,
        });

        if (!primaryUpstream.ok || !primaryUpstream.data || typeof primaryUpstream.data !== "object") {
          return respondWithCatalogFallbackOrFailure(primaryUpstream);
        }

        let finalData = primaryUpstream.data;
        let images = filterAndSortOlxImages(deduplicateCandidateImages(finalData));

        // Fallback 1: se a busca com cor específica trouxer menos de 3 fotos na OLX, complementa com o modelo base da IA
        const fallbackModel = baseModel.length >= 2 ? baseModel : cleanQuery;
        if (images.length < 3 && fallbackModel.toLowerCase() !== cleanQuery.toLowerCase()) {
          const fbCore = await queryApiPontePreview({
            baseUrl,
            accessToken,
            queryText: /\bolx\b/i.test(fallbackModel) ? fallbackModel : `olx.com.br ${fallbackModel}`,
            includeBase64,
            deadlineMs,
          });
          if (fbCore.ok && fbCore.data && typeof fbCore.data === "object") {
            const fbImages = filterAndSortOlxImages(deduplicateCandidateImages(fbCore.data));
            if (fbImages.length > 0) {
              if (images.length === 0) finalData = fbCore.data;
              images = filterAndSortOlxImages(mergeUniqueImages(images, fbImages));
            }
          }
        }

        // Fallback 2: na OLX Brasil muitos anúncios de "Xiaomi Redmi ..." usam só "Xiaomi ..." ou "Redmi ..."
        if (images.length < 3 && /^(?:xiaomi\s+redmi|redmi)\s+/i.test(fallbackModel)) {
          const aliases = [];
          if (/^xiaomi\s+redmi\s+/i.test(fallbackModel)) {
            aliases.push(fallbackModel.replace(/^xiaomi\s+redmi\s+/i, "Xiaomi "));
            aliases.push(fallbackModel.replace(/^xiaomi\s+/i, ""));
          } else {
            aliases.push(fallbackModel.replace(/^redmi\s+/i, "Xiaomi "));
          }
          for (const alias of aliases) {
            if (images.length >= 3) break;
            const fbAlias = await queryApiPontePreview({
              baseUrl,
              accessToken,
              queryText: `olx.com.br ${alias}`,
              includeBase64,
              deadlineMs,
            });
            if (fbAlias.ok && fbAlias.data && typeof fbAlias.data === "object") {
              const fbImages = filterAndSortOlxImages(deduplicateCandidateImages(fbAlias.data));
              if (fbImages.length > 0) {
                if (images.length === 0) finalData = fbAlias.data;
                images = filterAndSortOlxImages(mergeUniqueImages(images, fbImages));
              }
            }
          }
        }

        // Reforço da IA: forma alternativa do nome, só se o nome exato trouxe pouco
        if (images.length < 3) {
          const aiTerm = await aiTermLazy();
          if (aiTerm) {
            aiAssist.term = aiTerm;
            const fbAi = await queryApiPontePreview({
              baseUrl,
              accessToken,
              queryText: `olx.com.br ${aiTerm}`,
              includeBase64,
              deadlineMs,
            }).catch(() => null);
            if (fbAi && fbAi.ok && fbAi.data && typeof fbAi.data === "object") {
              const fbImages = filterAndSortOlxImages(deduplicateCandidateImages(fbAi.data));
              if (fbImages.length > 0) {
                if (images.length === 0) finalData = fbAi.data;
                images = filterAndSortOlxImages(mergeUniqueImages(images, fbImages));
                aiAssist.usedFor.push("olx");
              }
            }
          }
        }

        // Fallback 3: tenta prefixo amplo "olx <modelo>"
        if (images.length === 0) {
          const fbBroad = await queryApiPontePreview({
            baseUrl,
            accessToken,
            queryText: `olx ${fallbackModel}`,
            includeBase64,
            deadlineMs,
          });
          if (fbBroad.ok && fbBroad.data && typeof fbBroad.data === "object") {
            const fbImages = filterAndSortOlxImages(deduplicateCandidateImages(fbBroad.data));
            if (fbImages.length > 0) {
              finalData = fbBroad.data;
              images = fbImages;
            }
          }
        }

        return respondMerged({
          liveImages: images,
          finalData,
          emptyError:
            "Nenhuma foto real encontrada na OLX para este produto. Tente ajustar o termo acima ou troque para Hands-on / Geral.",
        });
      }

      if (isHandsOn) {
        const handsOnQuery = /\bhands\s*-?\s*on\b/i.test(cleanQuery)
          ? cleanQuery
          : `${cleanQuery} hands on`;

        const primaryUpstream = await queryApiPontePreview({
          baseUrl,
          accessToken,
          queryText: handsOnQuery,
          includeBase64,
          deadlineMs,
        });

        if (!primaryUpstream.ok || !primaryUpstream.data || typeof primaryUpstream.data !== "object") {
          return respondWithCatalogFallbackOrFailure(primaryUpstream);
        }

        let finalData = primaryUpstream.data;
        let images = sortHandsOnImages(deduplicateCandidateImages(finalData));

        // Se vier vazio ou com poucas fotos reais fora de catálogo/YouTube, complementa com "<modelo> review"
        const realTierCount = images.filter((img) => {
          const host = extractHostname(img?.url || img?.domain);
          return !host.endsWith("ytimg.com") && !host.endsWith("youtube.com") && !isEcommerceStockHost(host);
        }).length;

        if (images.length === 0 || realTierCount < 2) {
          const reviewBase = baseModel.length >= 2 ? baseModel : cleanQuery;
          const fbUpstream = await queryApiPontePreview({
            baseUrl,
            accessToken,
            queryText: `${reviewBase} review`,
            includeBase64,
            deadlineMs,
          });
          if (fbUpstream.ok && fbUpstream.data && typeof fbUpstream.data === "object") {
            const fbImages = deduplicateCandidateImages(fbUpstream.data);
            if (fbImages.length > 0) {
              if (images.length === 0) finalData = fbUpstream.data;
              images = sortHandsOnImages(mergeUniqueImages(images, fbImages));
            }
          }
        }

        if (images.length < 3) {
          const aiTerm = await aiTermLazy();
          if (aiTerm) {
            aiAssist.term = aiTerm;
            const fbAi = await queryApiPontePreview({ baseUrl, accessToken, queryText: `${aiTerm} hands on`, includeBase64, deadlineMs }).catch(() => null);
            if (fbAi && fbAi.ok && fbAi.data && typeof fbAi.data === "object") {
              const fbImages = deduplicateCandidateImages(fbAi.data);
              if (fbImages.length > 0) {
                if (images.length === 0) finalData = fbAi.data;
                images = sortHandsOnImages(mergeUniqueImages(images, fbImages));
                aiAssist.usedFor.push("na mão");
              }
            }
          }
        }

        return respondMerged({
          liveImages: images,
          finalData,
          emptyError:
            "Nenhuma foto hands-on encontrada agora. Tente editar o termo acima ou usar OLX / Geral.",
        });
      }

      const upstream = await queryApiPontePreview({
        baseUrl,
        accessToken,
        queryText: cleanQuery,
        includeBase64,
        deadlineMs,
      });

      if (!upstream.ok || !upstream.data || typeof upstream.data !== "object") {
        return respondWithCatalogFallbackOrFailure(upstream);
      }

      const data = upstream.data;
      let images = deduplicateCandidateImages(data);
      if (images.length < LIVE_MIN_EXACT) {
        const aiTerm = await aiTermLazy();
        if (aiTerm) {
          aiAssist.term = aiTerm;
          const aiQuery = color && !_normTerm(aiTerm).includes(_normTerm(color)) ? `${aiTerm} ${color}` : aiTerm;
          const extra = await queryApiPontePreview({ baseUrl, accessToken, queryText: aiQuery, includeBase64, deadlineMs }).catch(() => null);
          if (extra && extra.ok && extra.data && typeof extra.data === "object") {
            const before = images.length;
            images = mergeUniqueImages(images, deduplicateCandidateImages(extra.data));
            if (images.length > before) aiAssist.usedFor.push("ao vivo");
          }
        }
      }
      return respondMerged({
        liveImages: images,
        finalData: data,
        emptyError: data.error || "Nenhuma imagem encontrada para este produto.",
      });
    } catch (liveErr) {
      if (catalogImages.length > 0) {
        return respondWithCatalogFallbackOrFailure({ status: 502, data: { error: liveErr?.message } });
      }
      throw liveErr;
    }
  } catch (err) {
    if (process.env.DEBUG_PRODUCT_IMAGES) console.error(err);
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return res.status(isTimeout ? 504 : 500).json({
      ok: false,
      error: isTimeout
        ? "Tempo esgotado ao buscar imagens. Tente refinar o nome do produto."
        : "Erro interno ao buscar imagens do produto.",
    });
  }
}
