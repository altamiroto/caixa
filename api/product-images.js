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

const COLOR_WORDS_RE =
  "(?:pret[oa]s?|branc[oa]s?|azu(?:l|is)|verdes?|vermelh[oa]s?|amarel[oa]s?|rox[oa]s?|lil[aá]s|rosas?|laranjas?|cinzas?|pratas?|dourad[oa]s?|grafites?|tit[aâ]nios?|marrom|marrons|beges?|cremes?|vinhos?|turquesas?|violetas?|cianos?|chumbos?|black|white|blue|green|red|yellow|purple|pink|orange|gray|grey|silver|gold|titanium|graphite|midnight|starlight|lavender|mint|coral|bronze|cobalt|obsidian|titanium)";

const SINGLE_COLOR_TOKEN_RE = new RegExp(`^${COLOR_WORDS_RE}$`, "i");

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

/**
 * Limpa termos vindos de listas de fornecedores (ex: "Redmi 15c 4/256gb - Preto/Azul/Verde",
 * "Note 17 8/256gb - Preto/Azul/Roxo", "REALME C71 (4/128GB / BRANCO)") para melhorar
 * drasticamente a precisão em buscas de imagens (especialmente OLX e Hands-on).
 *
 * @param {string} rawQuery
 * @param {{ stripSingleColor?: boolean, stripStorage?: boolean }} [opts]
 * @returns {string}
 */
export function simplifyProductSearchQuery(rawQuery, opts = {}) {
  const { stripSingleColor = false, stripStorage = false } = opts;
  let q = String(rawQuery || "")
    .replace(/[*_`~|>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!q) return "";

  // Remove parênteses com specs/cores (ex: "(4/128GB / BRANCO)", "(8/256GB / PRETO, AZUL)")
  q = q.replace(/\(([^)]*)\)/g, (full, inner) => {
    const looksLikeSpecOrColor =
      /\b\d+\s*(?:\/\s*\d+\s*)?(?:gb|tb|ram)\b/i.test(inner) ||
      new RegExp(`\\b${COLOR_WORDS_RE}\\b`, "i").test(inner) ||
      /\b(?:4g|5g|nfc|global|lacrado|anatel|dual\s*sim|vitrine|seminovo|novo)\b/i.test(inner);
    return looksLikeSpecOrColor ? " " : ` ${inner} `;
  });

  // Remove preços soltos no final (ex: "- 1100", "R$ 1.190,00")
  q = q.replace(/\bR\$\s*\d[\d.,]*/gi, " ");
  q = q.replace(/\s*[-–—]\s*\d{3,5}(?:[.,]\d{2})?\s*$/g, " ");

  // Remove pares RAM/Armazenamento (ex: "4/256gb", "8/256gb", "12/512 gb")
  q = q.replace(/\b\d{1,2}\s*\/\s*\d{2,4}\s*(?:gb|tb)?\b/gi, " ");

  // Remove blocos com múltiplas cores separadas por / ou , (ex: "- Preto/Azul/Verde", "Azul/Laranja")
  const multiColorRe = new RegExp(
    `(?:[-–—,:]\\s*)?\\b${COLOR_WORDS_RE}\\b(?:\\s*(?:\\/|\\||,|\\be\\b)\\s*\\b${COLOR_WORDS_RE}\\b)+`,
    "gi"
  );
  q = q.replace(multiColorRe, " ");

  // Remove tags técnicas de anúncio/fornecedor que poluem busca de imagem
  q = q.replace(/\b(?:4g|5g|nfc|dual\s*sim|global|vers[aã]o\s*global|lacrado|anatel|vitrine)\b/gi, " ");

  if (stripStorage) {
    q = q.replace(/\b(?:32|64|128|256|512|1024)\s*(?:gb|tb)\b/gi, " ");
    q = q.replace(/\b\d+\s*(?:gb|tb)\b/gi, " ");
  }

  // Remove hífens/barras sobrando
  q = q.replace(/(?:^|\s)[-–—/|,:]+(?:\s|$)/g, " ").replace(/[-–—/|,:]+$/g, " ");

  if (stripSingleColor) {
    const tokens = q.split(/\s+/).filter(Boolean);
    // Só remove cor única se houver pelo menos 2 tokens antes (não destrói queries curtas)
    while (tokens.length > 2 && SINGLE_COLOR_TOKEN_RE.test(tokens[tokens.length - 1])) {
      tokens.pop();
    }
    q = tokens.join(" ");
  }

  q = q.replace(/\s+/g, " ").trim();

  // Infere marca para modelos "Note 1x" sem marca (muito comum em listas Xiaomi/Redmi)
  if (
    /^note\s+(?:[89]|1\d)\b/i.test(q) &&
    !/\b(?:redmi|xiaomi|samsung|galaxy|infinix|tecno|motorola|moto|realme)\b/i.test(q)
  ) {
    q = `Redmi ${q}`;
  }

  return q.slice(0, 140);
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

async function queryApiPontePreview({ baseUrl, accessToken, queryText, includeBase64, deadlineMs }) {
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

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const baseUrl = normalizeApiBaseUrl(process.env.APIPONTVPSORC_URL);
  const accessToken = String(process.env.APIPONTVPSORC_ACESS || "").trim();

  if (req.method === "GET") {
    const q = req.query || {};

    if (q.health === "1") {
      if (!baseUrl) {
        return res.status(500).json({
          ok: false,
          configured: { url: false, token: Boolean(accessToken) },
          error: "APIPONTVPSORC_URL não configurada no servidor.",
        });
      }
      try {
        const healthRes = await fetch(`${baseUrl}/health`, {
          method: "GET",
          signal: AbortSignal.timeout(4000),
        });
        const healthData = await healthRes.json().catch(() => ({}));
        return res.status(200).json({
          ok: healthRes.ok && healthData?.status === "ok",
          configured: { url: Boolean(baseUrl), token: Boolean(accessToken) },
          upstreamStatus: healthData?.status || (healthRes.ok ? "ok" : `http_${healthRes.status}`),
        });
      } catch {
        return res.status(502).json({
          ok: false,
          configured: { url: Boolean(baseUrl), token: Boolean(accessToken) },
          upstreamStatus: "unreachable",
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

  if (!baseUrl) {
    return res.status(500).json({ ok: false, error: "APIPONTVPSORC_URL não configurada no servidor." });
  }
  if (!accessToken) {
    return res.status(500).json({ ok: false, error: "APIPONTVPSORC_ACESS não configurada no servidor." });
  }

  let body;
  try {
    body = parseRequestBody(req.body);
  } catch {
    return res.status(400).json({ ok: false, error: "Corpo JSON inválido." });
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

    const rawDeadline = Number(body.deadlineMs);
    const deadlineMs =
      Number.isFinite(rawDeadline) && rawDeadline >= 3000
        ? Math.min(20000, Math.round(rawDeadline))
        : 12000;

    const includeBase64 = body.includeBase64 === true;
    const rawSource = String(body.source || "").trim().toLowerCase();
    const onlyOlx = body.onlyOlx === true || rawSource === "olx";
    const isHandsOn = !onlyOlx && (body.handsOn === true || rawSource === "real" || rawSource === "handson" || rawSource === "hands-on");

    const mapUpstreamFailure = (upstream) => {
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

    const baseSimplified = simplifyProductSearchQuery(cleanQuery, {
      stripSingleColor: false,
      stripStorage: false,
    }) || cleanQuery;
    const coreModelQuery = simplifyProductSearchQuery(cleanQuery, {
      stripSingleColor: true,
      stripStorage: true,
    }) || baseSimplified;

    if (onlyOlx) {
      const olxSearchBase = baseSimplified;
      const olxBrQuery = /\bolx\b/i.test(olxSearchBase) ? olxSearchBase : `olx.com.br ${olxSearchBase}`;
      const primaryUpstream = await queryApiPontePreview({
        baseUrl,
        accessToken,
        queryText: olxBrQuery,
        includeBase64,
        deadlineMs,
      });

      if (!primaryUpstream.ok || !primaryUpstream.data || typeof primaryUpstream.data !== "object") {
        return mapUpstreamFailure(primaryUpstream);
      }

      let finalData = primaryUpstream.data;
      let images = filterAndSortOlxImages(deduplicateCandidateImages(finalData));

      // Fallback 1: simplifica para o modelo base sem cor/armazenamento (ex: "Redmi 15c", "Redmi A7 Pro")
      if (images.length < 3 && coreModelQuery.length >= 2 && coreModelQuery.toLowerCase() !== olxSearchBase.toLowerCase()) {
        const fbCore = await queryApiPontePreview({
          baseUrl,
          accessToken,
          queryText: /\bolx\b/i.test(coreModelQuery) ? coreModelQuery : `olx.com.br ${coreModelQuery}`,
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

      // Fallback 2: na OLX Brasil muitos anúncios de Redmi Note são cadastrados como "Xiaomi Note ..."
      if (images.length < 3 && /^redmi\s+/i.test(coreModelQuery)) {
        const xiaomiAlias = coreModelQuery.replace(/^redmi\s+/i, "Xiaomi ");
        const fbXiaomi = await queryApiPontePreview({
          baseUrl,
          accessToken,
          queryText: `olx.com.br ${xiaomiAlias}`,
          includeBase64,
          deadlineMs,
        });
        if (fbXiaomi.ok && fbXiaomi.data && typeof fbXiaomi.data === "object") {
          const fbImages = filterAndSortOlxImages(deduplicateCandidateImages(fbXiaomi.data));
          if (fbImages.length > 0) {
            if (images.length === 0) finalData = fbXiaomi.data;
            images = filterAndSortOlxImages(mergeUniqueImages(images, fbImages));
          }
        }
      }

      // Fallback 3: tenta prefixo amplo "olx <modelo>"
      if (images.length === 0) {
        const fbBroad = await queryApiPontePreview({
          baseUrl,
          accessToken,
          queryText: `olx ${coreModelQuery}`,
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

      return res.status(200).json({
        ok: images.length > 0,
        source: "olx",
        query: cleanQuery,
        normalizedQuery: coreModelQuery,
        title: finalData.title || null,
        imageUrl: images[0]?.url || null,
        imageBase64: images[0]?.base64 || null,
        mimeType: images[0]?.mimeType || null,
        totalFound: images.length,
        images,
        provider: finalData.provider || "api-ponte",
        latencyMs: finalData.latencyMs ?? null,
        error:
          images.length > 0
            ? null
            : "Nenhuma foto real encontrada na OLX para este produto. Tente simplificar o termo ou troque para Hands-on / Geral.",
      });
    }

    if (isHandsOn) {
      const handsOnBase = coreModelQuery.length >= 2 ? coreModelQuery : baseSimplified;
      const handsOnQuery = /\bhands\s*-?\s*on\b/i.test(handsOnBase)
        ? handsOnBase
        : `${handsOnBase} hands on`;

      const primaryUpstream = await queryApiPontePreview({
        baseUrl,
        accessToken,
        queryText: handsOnQuery,
        includeBase64,
        deadlineMs,
      });

      if (!primaryUpstream.ok || !primaryUpstream.data || typeof primaryUpstream.data !== "object") {
        return mapUpstreamFailure(primaryUpstream);
      }

      let finalData = primaryUpstream.data;
      let images = sortHandsOnImages(deduplicateCandidateImages(finalData));

      // Se vier vazio ou com poucas fotos reais fora de catálogo/YouTube, complementa com "<modelo> review"
      const realTierCount = images.filter((img) => {
        const host = extractHostname(img?.url || img?.domain);
        return !host.endsWith("ytimg.com") && !host.endsWith("youtube.com") && !isEcommerceStockHost(host);
      }).length;

      if (images.length === 0 || realTierCount < 2) {
        const fallbackQuery =
          handsOnBase.length >= 2 ? `${handsOnBase} review` : `${cleanQuery} foto real`;

        const fbUpstream = await queryApiPontePreview({
          baseUrl,
          accessToken,
          queryText: fallbackQuery,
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

      return res.status(200).json({
        ok: images.length > 0,
        source: "real",
        query: cleanQuery,
        normalizedQuery: handsOnBase,
        title: finalData.title || null,
        imageUrl: images[0]?.url || null,
        imageBase64: images[0]?.base64 || null,
        mimeType: images[0]?.mimeType || null,
        totalFound: images.length,
        images,
        provider: finalData.provider || "api-ponte",
        latencyMs: finalData.latencyMs ?? null,
        error:
          images.length > 0
            ? null
            : "Nenhuma foto hands-on encontrada agora. Tente simplificar o nome ou usar OLX / Geral.",
      });
    }

    const upstream = await queryApiPontePreview({
      baseUrl,
      accessToken,
      queryText: baseSimplified,
      includeBase64,
      deadlineMs,
    });

    if (!upstream.ok || !upstream.data || typeof upstream.data !== "object") {
      return mapUpstreamFailure(upstream);
    }

    const data = upstream.data;
    const images = deduplicateCandidateImages(data);
    return res.status(200).json({
      ok: images.length > 0,
      source: "all",
      query: cleanQuery,
      normalizedQuery: baseSimplified,
      title: data.title || null,
      imageUrl: data.imageUrl || images[0]?.url || null,
      imageBase64: data.imageBase64 || null,
      mimeType: data.mimeType || null,
      totalFound: images.length,
      images,
      provider: data.provider || "api-ponte",
      latencyMs: data.latencyMs ?? null,
      error: images.length > 0 ? null : data.error || "Nenhuma imagem encontrada para este produto.",
    });
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return res.status(isTimeout ? 504 : 500).json({
      ok: false,
      error: isTimeout
        ? "Tempo esgotado ao buscar imagens. Tente refinar o nome do produto."
        : "Erro interno ao buscar imagens do produto.",
    });
  }
}
