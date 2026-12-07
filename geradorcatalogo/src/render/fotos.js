/**
 * Fotos dos produtos para o mosaico.
 *
 * As fotos vêm do mesmo banco que a calculadora usa (`/api/product-images`):
 * primeiro o catálogo próprio de imagens, depois a busca ao vivo. Cada
 * produto ganha a primeira foto que abrir; a pessoa troca a de qualquer um
 * pelo estúdio ("Alterar"), envia uma do aparelho ou tira a foto do cartão.
 *
 * Duas coisas que a exportação exige e que moldam este módulo:
 *
 * - A foto entra no cartão como data URL. O PNG sai de um SVG com
 *   `<foreignObject>`, e SVG desenhado em canvas não busca arquivo externo:
 *   uma foto por URL sairia em branco na imagem final.
 * - A foto é reduzida (lado maior 800 px) e recortada nas sobras brancas.
 *   São até 24 cartões por imagem; com a foto original, o SVG passaria de
 *   dezenas de MB, e o produto ficaria pequeno no meio de uma moldura branca.
 *
 * Fica guardado no aparelho só o endereço escolhido para cada produto (e a
 * foto enviada, já reduzida). Amanhã a mesma lista abre com as mesmas fotos,
 * sem buscar de novo.
 */

export const API_FOTOS = 'https://caixa-kal3.vercel.app/api/product-images';

const CHAVE_ARMAZENAMENTO = 'gc:fotos';
const MAX_REGISTROS = 800;
const LADO_MAX = 800;
const BUSCAS_SIMULTANEAS = 3;
const TEMPO_DOWNLOAD_MS = 9000;
const MAX_CANDIDATAS_AUTO = 10;
const ORCAMENTO_CANDIDATAS_MS = 20000;
const TENTATIVAS_BUSCA = 2;
const ATRASO_RETRY_MS = 750;
const STATUS_TRANSITORIOS = new Set([429, 502, 503, 504]);

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function ehErroTransitorio(erro) {
  if (!erro) return false;
  if (typeof erro.status === 'number') return STATUS_TRANSITORIOS.has(erro.status);
  // Falha de rede ou timeout do fetch não traz status HTTP.
  return true;
}

/** Identifica o produto: nome + cor, sem acento, caixa ou espaço sobrando. */
export function chaveDoProduto(produto) {
  const cores = (produto?.cores ?? []).join('/');
  return `${produto?.nome ?? ''} | ${cores}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Identidade visual do produto: mesmo modelo e mesma cor, ignorando só
 * memória/armazenamento (ex.: 128gb vs 256gb, 4/128 vs 8/256).
 * Evita que modelos ou cores diferentes recebam a mesma URL repetida no lote,
 * mantendo permitido o reuso entre capacidades do mesmo aparelho e cor.
 */
export function identidadeVisual(produto) {
  const nomeSemMemoria = String(produto?.nome ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b\d+\s*\/\s*\d+\s*(?:gb|tb)?\b/g, ' ')
    .replace(/\b\d+\s*(?:gb|tb)\b/g, ' ')
    .replace(/\b(?:64|128|256|512|1024)\b/g, ' ')
    .replace(/[-–—/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cor = (produto?.cores ?? [])
    .join('/')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return `${nomeSemMemoria} | ${cor}`.trim();
}

/** O que se digita na busca: o nome e a primeira cor. */
export function termoDoProduto(produto) {
  return [produto?.nome, produto?.cores?.[0]].filter(Boolean).join(' ').trim();
}

export function urlViaProxy(url, fallbackUrl = '') {
  const p = new URLSearchParams({ proxyUrl: url });
  if (fallbackUrl) p.set('fallbackUrl', fallbackUrl);
  return `${API_FOTOS}?${p}`;
}

/**
 * Busca fotos para um termo.
 * @returns {Promise<{ imagens: Array<{url: string, fallbackUrl?: string}>, podeAoVivo: boolean }>}
 */
export async function buscarCandidatas(
  termo,
  { cor = '', aoVivo = false, modeloBase = '', tentativas = TENTATIVAS_BUSCA, atrasoRetryMs = ATRASO_RETRY_MS } = {},
) {
  const payload = {
    productName: termo,
    query: termo,
    color: cor,
    includeBase64: false,
    source: 'all',
    forceLive: aoVivo,
  };
  if (modeloBase) payload.baseModel = modeloBase;

  let ultimoErro;
  for (let tentativa = 0; tentativa <= tentativas; tentativa += 1) {
    try {
      const resp = await fetch(API_FOTOS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const dados = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const erro = new Error(dados.error || `A busca de fotos respondeu com erro ${resp.status}.`);
        erro.status = resp.status;
        throw erro;
      }
      const provedor = String(dados.provider ?? '').toLowerCase();
      const ehBuscaAoVivo = Boolean(provedor && provedor !== 'catalog');
      const imagens = (Array.isArray(dados.images) ? dados.images : [])
        .filter((i) => i && typeof i.url === 'string' && /^https?:/i.test(i.url))
        .map((i) => ({
          url: i.url,
          fallbackUrl: i.fallbackUrl || '',
          externa: ehBuscaAoVivo && i.domain !== 'catálogo' && i.domain !== 'loja',
        }));
      // O api-ponte pode responder HTTP 200 com 0 imagens e erro de timeout (ex.: "Timeout após 4500ms")
      // enquanto o ms-searxng ainda está gravando o resultado em cache: tratar como erro transitório
      // aciona retry/repescagem automática em vez de marcar o item como "não achou".
      if (
        imagens.length === 0 &&
        dados.ok === false &&
        /timeout|timed\s*out|esgotad|ocupad/i.test(String(dados.error || ''))
      ) {
        const erro = new Error(dados.error || 'Tempo esgotado na busca de fotos.');
        erro.status = 504;
        throw erro;
      }
      return { imagens, podeAoVivo: Boolean(dados.canEnrichLive) };
    } catch (erro) {
      ultimoErro = erro;
      if (tentativa >= tentativas || !ehErroTransitorio(erro)) throw erro;
      if (atrasoRetryMs > 0) await esperar(atrasoRetryMs * (tentativa + 1));
    }
  }
  throw ultimoErro;
}

async function baixarDireto(url) {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), TEMPO_DOWNLOAD_MS);
  try {
    const resp = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: controle.signal });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return blob.size > 0 && blob.type.startsWith('image/') ? blob : null;
  } catch {
    return null; // CORS ou rede: tenta pelo proxy
  } finally {
    clearTimeout(timer);
  }
}

/*
 * Sites que liberam CORS: baixar direto poupa a ida ao proxy. Os outros vão
 * direto ao proxy — tentar antes deixaria um erro de CORS no console a cada
 * foto, sem ganho nenhum.
 */
const LIBERA_CORS = [/(^|\.)easypanel\.host$/i];
const liberaCors = (url) => {
  try {
    return LIBERA_CORS.some((r) => r.test(new URL(url).hostname));
  } catch {
    return false;
  }
};

/** Baixa a imagem: direto quando o site permite, senão pelo proxy da API. */
export async function baixarImagem(url, fallbackUrl = '') {
  const direto = url.startsWith('data:') || liberaCors(url) ? await baixarDireto(url) : null;
  if (direto) return direto;
  const viaProxy = await baixarDireto(urlViaProxy(url, fallbackUrl));
  if (viaProxy) return viaProxy;
  if (fallbackUrl) {
    const reserva = await baixarDireto(fallbackUrl);
    if (reserva) return reserva;
  }
  throw new Error('A imagem não abriu.');
}

async function decodificar(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // formato que o createImageBitmap não lê: tenta pelo <img>
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Caixa do conteúdo: onde a imagem deixa de ser fundo branco (ou
 * transparente, já achatado em branco). Devolve null se não há o que cortar.
 */
function caixaDoConteudo(ctx, largura, altura) {
  const { data } = ctx.getImageData(0, 0, largura, altura);
  let x0 = largura;
  let y0 = altura;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < altura; y += 1) {
    for (let x = 0; x < largura; x += 1) {
      const i = (y * largura + x) * 4;
      if (data[i] < 236 || data[i + 1] < 236 || data[i + 2] < 236) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  // Quase nada cortado não compensa; conteúdo minúsculo é ruído, não produto.
  if (w * h > largura * altura * 0.92 || w * h < largura * altura * 0.02) return null;
  const folga = Math.round(Math.max(w, h) * 0.04);
  const ax = Math.max(0, x0 - folga);
  const ay = Math.max(0, y0 - folga);
  return { x: ax, y: ay, w: Math.min(largura, x1 + folga + 1) - ax, h: Math.min(altura, y1 + folga + 1) - ay };
}

/** Reduz, achata em branco, corta a sobra branca e devolve um JPEG em data URL. */
export async function imagemParaDataUrl(blob) {
  const imagem = await decodificar(blob);
  const larguraOriginal = imagem.width || imagem.naturalWidth;
  const alturaOriginal = imagem.height || imagem.naturalHeight;
  if (!larguraOriginal || !alturaOriginal) throw new Error('Imagem vazia.');

  const fator = Math.min(1, LADO_MAX / Math.max(larguraOriginal, alturaOriginal));
  const largura = Math.max(1, Math.round(larguraOriginal * fator));
  const altura = Math.max(1, Math.round(alturaOriginal * fator));

  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const recorte = document.createElement('canvas');
  try {
    const ctx = tela.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(imagem, 0, 0, largura, altura);
    imagem.close?.();

    const caixa = caixaDoConteudo(ctx, largura, altura);
    if (!caixa) return tela.toDataURL('image/jpeg', 0.86);

    recorte.width = caixa.w;
    recorte.height = caixa.h;
    recorte.getContext('2d').drawImage(tela, caixa.x, caixa.y, caixa.w, caixa.h, 0, 0, caixa.w, caixa.h);
    return recorte.toDataURL('image/jpeg', 0.86);
  } finally {
    tela.width = tela.height = 0;
    recorte.width = recorte.height = 0;
  }
}

function lerArmazenado() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_ARMAZENAMENTO) ?? '{}');
    return dados && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};
  } catch {
    return {};
  }
}

/**
 * O acervo: qual foto cada produto usa.
 *
 * Estado de um produto:
 * - `auto`: a primeira foto que a busca achou e abriu;
 * - `escolhida`: trocada pela pessoa (da busca ou por endereço);
 * - `enviada`: arquivo do aparelho;
 * - `nenhuma`: a pessoa tirou a foto deste produto;
 * - `naoachou`: a busca não trouxe nada que abrisse (só nesta visita);
 * - `errobusca`: falha temporária na API (ex.: 503/timeout); tenta de novo ao gerar.
 */
export class AcervoDeFotos {
  constructor({ atrasoRetryMs = ATRASO_RETRY_MS } = {}) {
    this.registros = lerArmazenado();
    this.imagens = new Map(); // url -> data URL, só em memória
    this.baixando = new Map(); // url -> Promise<data URL>
    this.semResultado = new Set();
    this.falhaBusca = new Set();
    this.semEspaco = false;
    this.atrasoRetryMs = atrasoRetryMs;
  }

  estado(chave) {
    const r = this.registros[chave];
    if (r?.estado === 'nenhuma') return 'nenhuma';
    if (this.src(chave)) return r.estado;
    if (this.falhaBusca.has(chave)) return 'errobusca';
    if (this.semResultado.has(chave)) return 'naoachou';
    return r?.estado === 'escolhida' ? 'falhou' : 'pendente';
  }

  /** Limpa falhas temporárias para que uma nova geração tente buscá-las outra vez. */
  limparFalhas() {
    this.falhaBusca.clear();
  }

  /**
   * Esquece apenas as fotos automáticas (e falhas/sem resultado) das chaves
   * informadas para buscar de novo, preservando escolhidas, enviadas e sem foto.
   */
  limparAutomaticas(chaves) {
    let liberadas = 0;
    let alterouRegistros = false;
    for (const chave of chaves) {
      let tocou = false;
      if (this.registros[chave]?.estado === 'auto') {
        delete this.registros[chave];
        alterouRegistros = true;
        tocou = true;
      }
      if (this.semResultado.delete(chave)) tocou = true;
      if (this.falhaBusca.delete(chave)) tocou = true;
      if (tocou) liberadas += 1;
    }
    if (alterouRegistros) this.#salvar();
    return liberadas;
  }

  /** A foto pronta para o cartão, ou '' se não há (ainda). */
  src(chave) {
    const r = this.registros[chave];
    if (!r || r.estado === 'nenhuma') return '';
    if (r.dataUrl) return r.dataUrl;
    return (r.url && this.imagens.get(r.url)) || '';
  }

  /**
   * Garante a foto de cada produto.
   *
   * Faz primeiro em paralelo (rápido para o banco próprio) e, se algum item
   * esbarrar em falha temporária do api-ponte (ex.: 503 por concorrência),
   * faz uma repescagem 1 por vez ao final — sem disputar fila.
   */
  async garantir(produtos, aoProgredir = () => {}) {
    const unicos = new Map();
    for (const p of produtos) unicos.set(chaveDoProduto(p), p);
    const fila = [...unicos.entries()];
    const repescagem = [];
    const urlsUsadas = new Map(); // url -> identidadeVisual que já usa esta URL no lote

    for (const [chave, produto] of fila) {
      const r = this.registros[chave];
      if (r?.url && r.estado !== 'nenhuma' && !urlsUsadas.has(r.url)) {
        urlsUsadas.set(r.url, identidadeVisual(produto));
      }
    }

    let feitos = 0;
    aoProgredir(0, fila.length);

    const trabalhador = async () => {
      while (fila.length) {
        const [chave, produto] = fila.shift();
        const situacao = await this.#garantirUm(chave, produto, { tentativas: 1, urlsUsadas });
        if (situacao === 'transitorio') {
          repescagem.push([chave, produto]);
        } else {
          feitos += 1;
          aoProgredir(feitos, unicos.size);
        }
      }
    };
    await Promise.all(Array.from({ length: BUSCAS_SIMULTANEAS }, trabalhador));

    // Repescagem sequencial (1 por vez): elimina disputa no api-ponte.
    for (const [chave, produto] of repescagem) {
      if (this.atrasoRetryMs > 0) await esperar(this.atrasoRetryMs);
      const situacao = await this.#garantirUm(chave, produto, { tentativas: TENTATIVAS_BUSCA, urlsUsadas });
      if (situacao === 'transitorio') this.falhaBusca.add(chave);
      feitos += 1;
      aoProgredir(feitos, unicos.size);
    }
  }

  async #tentarAbrirCandidatas(chave, imagens, { identidade = '', urlsUsadas = null, apenasIneditas = false } = {}) {
    const inicio = Date.now();
    for (const img of imagens.slice(0, MAX_CANDIDATAS_AUTO)) {
      const dona = urlsUsadas?.get(img.url);
      const duplicada = Boolean(img.externa && dona && identidade && dona !== identidade);
      if (apenasIneditas && duplicada) continue;

      let reservou = false;
      if (img.externa && urlsUsadas && identidade && !dona) {
        urlsUsadas.set(img.url, identidade);
        reservou = true;
      }
      try {
        await this.carregar(img.url, img.fallbackUrl);
        this.falhaBusca.delete(chave);
        this.semResultado.delete(chave);
        this.#gravar(chave, { estado: 'auto', url: img.url, fallbackUrl: img.fallbackUrl });
        return true;
      } catch {
        if (reservou && urlsUsadas.get(img.url) === identidade) {
          urlsUsadas.delete(img.url);
        }
        // essa não abriu: tenta a próxima, respeitando o orçamento de tempo
        if (Date.now() - inicio >= ORCAMENTO_CANDIDATAS_MS) break;
      }
    }
    return false;
  }

  async #garantirUm(chave, produto, { tentativas = TENTATIVAS_BUSCA, urlsUsadas = null } = {}) {
    const r = this.registros[chave];
    if (r?.estado === 'nenhuma' || this.src(chave)) return 'ok';
    if (r?.url) {
      try {
        await this.carregar(r.url, r.fallbackUrl);
        return 'ok';
      } catch {
        // Foto escolhida que deixou de abrir: fica sem, e a lista mostra.
        if (r.estado === 'escolhida') return 'ok';
      }
    }
    if (this.semResultado.has(chave)) return 'ok';

    const termo = termoDoProduto(produto);
    const cor = produto.cores?.[0] ?? '';
    const modeloBase = String(produto?.nome ?? '').trim();
    const opBusca = { cor, modeloBase, tentativas, atrasoRetryMs: this.atrasoRetryMs };
    const identidade = identidadeVisual(produto);

    let resultado;
    try {
      resultado = await buscarCandidatas(termo, opBusca);
    } catch (erro) {
      if (ehErroTransitorio(erro)) return 'transitorio';
      this.semResultado.add(chave);
      return 'ok';
    }

    // 1º: prioriza fotos ainda não usadas por outro modelo/cor neste lote.
    if (await this.#tentarAbrirCandidatas(chave, resultado.imagens, { identidade, urlsUsadas, apenasIneditas: true })) {
      return 'ok';
    }

    // Se o banco próprio devolveu fotos mas nenhuma abriu (ou só repetidas), tenta uma vez ao vivo (api-ponte).
    let imagensAoVivo = [];
    if (resultado.podeAoVivo) {
      try {
        const aoVivo = await buscarCandidatas(termo, { ...opBusca, aoVivo: true });
        imagensAoVivo = aoVivo.imagens;
        if (await this.#tentarAbrirCandidatas(chave, imagensAoVivo, { identidade, urlsUsadas, apenasIneditas: true })) {
          return 'ok';
        }
      } catch (erro) {
        if (ehErroTransitorio(erro)) return 'transitorio';
      }
    }

    // Último recurso: se só restaram URLs já usadas por outro produto, tenta abrir
    // para não deixar o cartão vazio quando essa for a única foto válida.
    const vistas = new Set();
    const repetidas = [];
    for (const img of [...resultado.imagens, ...imagensAoVivo]) {
      if (!img.externa || vistas.has(img.url)) continue;
      vistas.add(img.url);
      const dona = urlsUsadas?.get(img.url);
      if (dona && identidade && dona !== identidade) repetidas.push(img);
    }
    if (repetidas.length && await this.#tentarAbrirCandidatas(chave, repetidas, { identidade, urlsUsadas, apenasIneditas: false })) {
      return 'ok';
    }

    this.falhaBusca.delete(chave);
    this.semResultado.add(chave);
    return 'ok';
  }

  /** Baixa e prepara uma foto; a mesma URL nunca é baixada duas vezes. */
  carregar(url, fallbackUrl = '') {
    if (this.imagens.has(url)) return Promise.resolve(this.imagens.get(url));
    if (!this.baixando.has(url)) {
      const tarefa = baixarImagem(url, fallbackUrl)
        .then(imagemParaDataUrl)
        .then((dataUrl) => {
          this.imagens.set(url, dataUrl);
          return dataUrl;
        })
        .finally(() => this.baixando.delete(url));
      this.baixando.set(url, tarefa);
    }
    return this.baixando.get(url);
  }

  async escolher(chave, { url, fallbackUrl = '' }) {
    await this.carregar(url, fallbackUrl);
    this.semResultado.delete(chave);
    this.falhaBusca.delete(chave);
    this.#gravar(chave, { estado: 'escolhida', url, fallbackUrl });
  }

  async enviar(chave, arquivo) {
    const dataUrl = await imagemParaDataUrl(arquivo);
    this.semResultado.delete(chave);
    this.falhaBusca.delete(chave);
    this.#gravar(chave, { estado: 'enviada', dataUrl });
  }

  semFoto(chave) {
    this.falhaBusca.delete(chave);
    this.#gravar(chave, { estado: 'nenhuma' });
  }

  /** Volta à foto automática: esquece a escolha e busca de novo. */
  automatica(chave) {
    delete this.registros[chave];
    this.semResultado.delete(chave);
    this.falhaBusca.delete(chave);
    this.#salvar();
  }

  #gravar(chave, registro) {
    const limpo = Object.fromEntries(Object.entries(registro).filter(([, v]) => v !== '' && v != null));
    this.registros[chave] = { ...limpo, t: Date.now() };
    this.#salvar();
  }

  #salvar() {
    const entradas = Object.entries(this.registros);
    if (entradas.length > MAX_REGISTROS) {
      entradas.sort((a, b) => (b[1].t ?? 0) - (a[1].t ?? 0));
      this.registros = Object.fromEntries(entradas.slice(0, MAX_REGISTROS));
    }
    try {
      localStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(this.registros));
      this.semEspaco = false;
    } catch {
      // Cota cheia: as fotos enviadas são o que pesa. Seguem valendo nesta
      // visita, mas não voltam amanhã — o estúdio avisa.
      this.semEspaco = true;
    }
  }
}
