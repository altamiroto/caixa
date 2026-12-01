/*
 * Consulta de estoque por nome de produto — para a calculadora.
 *
 * Responde "esse produto que entrou na calculadora tem no estoque?" a partir
 * do nome como ele chega: colado da lista ("Moto G17 4/128gb - Roxo"),
 * processado pela IA ("MOTOROLA MOTOG17 (4/128GB / ROXO)") ou digitado.
 *
 * Como funciona:
 * - Baixa o catálogo inteiro da loja uma vez (16 páginas em paralelo, ~3 s)
 *   e casa tudo no aparelho. Antes eram 2 a 4 buscas na API por produto,
 *   duas de cada vez: uma lista de 25 aparelhos levava quase um minuto.
 * - O casamento compara peça por peça: modelo (G17, C71, A17, X8...),
 *   memória (4/128), rede (4G/5G), variante (Pro, Plus, Max, Ultra...) e cor.
 *   A busca por texto da API não servia para o texto da IA, que gruda o nome
 *   ("MOTOG17") e põe memória e cor entre parênteses.
 * - Linha com várias cores ("Preto/Dourado", "PRETO, DOURADO") é consultada
 *   cor por cor: cada cor é um produto diferente no sistema.
 * - Os vínculos ensinados na página de Estoque ("este texto é aquele
 *   produto") continuam valendo: mesmo localStorage e mesma planilha.
 *
 * Só lê. Nunca grava nada no sistema da loja nem na planilha.
 */
(function (global) {
    'use strict';

    const API_PRODUTOS = 'https://caixa-three.vercel.app/api/produtos';
    const LOJA_ID = '361408';
    const ALIAS_KEY = 'jeta_aliases_v1';
    const SHEET_URL_KEY = 'jeta_sheet_url_v1';
    const DEFAULT_SHEET_URL = 'https://script.google.com/macros/s/AKfycbzZMptQSTJYROyynSdlEPOqHQ4oF68EncnPMp4IfhImQsxXEPAzxhvQky03by3JqQlj/exec';
    const CATALOGO_KEY = 'calc_estoque_catalogo_v1';
    const VALIDADE_MS = 2 * 60 * 1000; // o catálogo baixado vale 2 minutos
    const PAGINAS_SIMULTANEAS = 4;

    // ── Cores ──────────────────────────────────────────────────────────────
    // Mesma tabela da página de Estoque, mais lilás e rosa/pink.
    const CORES_CANONICAS = {
        preto: 'preto', preta: 'preto', black: 'preto', midnight: 'preto', grafite: 'preto', graphite: 'preto',
        branco: 'branco', branca: 'branco', white: 'branco', starlight: 'branco', estelar: 'branco',
        prata: 'prata', silver: 'prata',
        azul: 'azul', blue: 'azul', pacific: 'azul', sierra: 'azul',
        verde: 'verde', green: 'verde', alpine: 'verde',
        roxo: 'roxo', roxa: 'roxo', purple: 'roxo', violeta: 'roxo',
        lilas: 'lilas', lilac: 'lilas',
        rosa: 'rosa', pink: 'rosa', rose: 'rosa',
        dourado: 'dourado', dourada: 'dourado', gold: 'dourado', golden: 'dourado',
        vermelho: 'vermelho', vermelha: 'vermelho', red: 'vermelho',
        cinza: 'cinza', gray: 'cinza', grey: 'cinza', natural: 'cinza', desert: 'cinza', aurora: 'cinza',
        // Titânio não é cinza: na loja são produtos diferentes (ver página de Estoque).
        titanium: 'titanium', titanio: 'titanium',
        bege: 'bege', creme: 'bege',
        amarelo: 'amarelo', amarela: 'amarelo',
        marrom: 'marrom',
        laranja: 'laranja',
        vinho: 'vinho',
        transparente: 'transparente'
    };
    const NOME_DA_COR = {
        preto: 'Preto', branco: 'Branco', prata: 'Prata', azul: 'Azul', verde: 'Verde', roxo: 'Roxo', lilas: 'Lilás',
        rosa: 'Rosa', dourado: 'Dourado', vermelho: 'Vermelho', cinza: 'Cinza', titanium: 'Titanium', bege: 'Bege',
        amarelo: 'Amarelo', marrom: 'Marrom', laranja: 'Laranja', vinho: 'Vinho', transparente: 'Transparente',
    };
    const MODIFICADORES_DE_COR = new Set(['claro', 'clara', 'escuro', 'escura', 'color', 'space']);

    // Palavras que um lado escreve e o outro não, para o mesmo aparelho
    // ("XIAOMI NOTE 15" × "XIAOMI REDMI NOTE 15"; "A17" × "SAMSUNG GALAXY A17").
    // "Realme" e "Poco" ficam de fora de propósito: Realme C75 e Poco C75 são
    // aparelhos diferentes.
    const MARCAS_FLEXIVEIS = new Set(['motorola', 'moto', 'samsung', 'galaxy', 'xiaomi', 'xaiomi', 'redmi', 'apple', 'celular', 'smartphone']);
    const PREFIXOS_DE_MARCA = ['motorola', 'moto', 'galaxy', 'redmi'];
    const VARIANTES = new Set(['pro', 'plus', 'max', 'ultra', 'mini', 'lite', 'fe', 'neo', 'air']);
    const PALAVRAS_VAZIAS = new Set(['de', 'do', 'da', 'com', 'e', 'para', 'semi', 'novo', 'nova', 'seminovo', 'seminova', 'usado', 'usada', 'lacrado', 'lacrada', 'nfc', 'dual', 'chip']);

    function norm(s) {
        return String(s || '').toLowerCase()
            .normalize('NFD').replace(/[̀-ͯ]/g, '')
            .replace(/\+/g, ' plus ')
            .replace(/[^a-z0-9\/]+/g, ' ')
            .replace(/\s+/g, ' ').trim();
    }

    function ehAcessorio(n) {
        return /\b(pelicula|peliculas|capinha|capa|case|protetor|vidro|anel|suporte|cabo|carregador|fone|earphone|headphone|funda|cover)\b/.test(n);
    }

    /** As peças de um nome, para comparar lista e sistema. */
    function pecas(nome) {
        let n = norm(nome);
        const memM = n.match(/\b(\d+)\s*(?:gb)?\s*\/\s*(\d+)\s*(?:gb|tb)?\b/);
        const mem = memM ? `${memM[1]}/${memM[2]}` : '';
        n = n.replace(/\b\d+\s*(?:gb)?\s*\/\s*\d+\s*(?:gb|tb)?\b/g, ' ');
        const armM = mem ? null : n.match(/\b(\d+)\s*(gb|tb)\b/);
        const armazenamento = armM ? armM[1] : '';
        n = n.replace(/\b\d+\s*(gb|tb)\b/g, ' ');
        // Fora da memória, a barra só separa cores ("Preto/Dourado") ou sobra
        // do texto da IA ("(4/128GB / ROXO)").
        n = n.replace(/\//g, ' ').replace(/\s+/g, ' ').trim();
        const redeM = n.match(/\b([45]g)\b/);
        const rede = redeM ? redeM[1] : '';
        const palavras = n.split(' ').filter(Boolean);
        const cores = [];
        const variantes = [];
        const modelo = [];
        for (const p of palavras) {
            if (CORES_CANONICAS[p]) { if (!cores.includes(CORES_CANONICAS[p])) cores.push(CORES_CANONICAS[p]); continue; }
            if (MODIFICADORES_DE_COR.has(p) || /^[45]g$/.test(p)) continue;
            if (VARIANTES.has(p)) { variantes.push(p); continue; }
            if (PALAVRAS_VAZIAS.has(p) || MARCAS_FLEXIVEIS.has(p)) continue;
            // "MOTOG" (a IA gruda marca e linha): só marca, não é modelo.
            if (/^[a-z]+$/.test(p) && PREFIXOS_DE_MARCA.some(m => p.startsWith(m))) continue;
            modelo.push(p);
        }
        const todas = norm(nome).replace(/\//g, ' ').split(' ').filter(Boolean);
        const pares = new Set();
        for (let i = 0; i + 1 < todas.length; i++) pares.add(todas[i] + todas[i + 1]);
        const textoNorm = norm(nome);
        return {
            mem, armazenamento, rede, cores, modelo,
            variantes: [...new Set(variantes)].sort().join('+'),
            palavras: new Set(todas), pares,
            acessorio: ehAcessorio(textoNorm),
            seminovo: /\b(semi\s*nov[oa]|seminov[oa]|usad[oa])\b/.test(textoNorm),
        };
    }

    /** Uma palavra de modelo da lista aparece no produto do sistema? */
    function temPalavra(p, prod) {
        if (prod.palavras.has(p) || prod.pares.has(p)) return true;
        // "motog17": tira a marca grudada e procura "g17".
        for (const m of PREFIXOS_DE_MARCA) {
            if (p.startsWith(m) && p.length > m.length && prod.palavras.has(p.slice(m.length))) return true;
        }
        return false;
    }

    function casaModelo(lista, prod) {
        if (!lista.modelo.length) return false;
        if (prod.acessorio && !lista.acessorio) return false;
        if (!lista.modelo.every(p => temPalavra(p, prod))) return false;
        if (lista.variantes !== prod.variantes) return false;
        if (lista.rede && prod.rede && lista.rede !== prod.rede) return false;
        if (lista.mem) {
            if (prod.mem) { if (prod.mem !== lista.mem) return false; }
            else if (!prod.armazenamento || prod.armazenamento !== lista.mem.split('/')[1]) return false;
        } else if (lista.armazenamento) {
            const doProd = prod.armazenamento || (prod.mem ? prod.mem.split('/')[1] : '');
            if (doProd !== lista.armazenamento) return false;
        }
        return true;
    }

    /** Ordem de preferência entre produtos que casam: o mais parecido primeiro. */
    function pesoDaDiferenca(lista, prod) {
        const sobra = prod.modelo.filter(p => !lista.modelo.some(l => l === p || temPalavra(l, { palavras: new Set([p]), pares: new Set() }))).length;
        return (lista.rede && prod.rede !== lista.rede ? 4 : 0) +
            (prod.seminovo !== lista.seminovo ? 8 : 0) +
            sobra;
    }

    // ── Vínculos ensinados na página de Estoque (mesmo esquema de chave) ──

    function normStr(s) {
        return String(s || '').toLowerCase()
            .normalize('NFD').replace(/[̀-ͯ]/g, '')
            .replace(/\bpro\s*\+/g, 'pro plus')
            .replace(/\+/g, ' plus ')
            .replace(/[^a-z0-9\s\/]/g, ' ')
            .replace(/\s+/g, ' ').trim();
    }
    function tokensModelo(label) {
        const stop = new Set(['de', 'do', 'da', 'com', 'para', 'a', 'o', 'e', 'em',
            'smart', 'tv', 'led', 'oled', 'full', 'hd', '4k', 'wi', 'fi',
            'preto', 'branco', 'azul', 'verde', 'roxo', 'cinza', 'dourado', 'rosa',
            'prata', 'bege', 'vermelho', 'amarelo', 'grafite', 'gold', 'creme',
            'titanium', 'aurora', 'marrom', 'laranja', 'vinho', 'preta',
            'silver', 'blue', 'black', 'white', 'purple', 'gray', 'transparente']);
        const n = normStr(label)
            .replace(/\b(preto|branco|azul|verde|roxo|cinza|dourado|rosa|prata|bege|vermelho|amarelo|grafite|gold|creme|titanium|aurora|marrom|laranja|vinho|preta|silver|blue|black|white|purple|gray|transparente)\b/gi, '')
            .replace(/\s+/g, ' ').trim();
        return n.split(/\s+/).filter(t => t.length >= 2 && !stop.has(t));
    }
    function chaveAprendizado(labelBusca, cor) {
        const toks = tokensModelo(labelBusca);
        if (!toks.length) return '';
        const base = toks.slice().sort().join('|');
        return cor ? base + '::' + cor : base;
    }
    function nucleoChave(base) {
        return (base || '').split('|').filter(t => t && !MARCAS_FLEXIVEIS.has(t)).sort().join('|');
    }
    function carregarAliases() {
        try { return JSON.parse(localStorage.getItem(ALIAS_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function vinculoEnsinado(labelBusca, cor) {
        const key = chaveAprendizado(labelBusca, cor);
        if (!key) return null;
        const map = carregarAliases();
        if (map[key]) return map[key];
        const [base, corK] = key.split('::');
        const nucleo = nucleoChave(base);
        if (!nucleo) return null;
        for (const k in map) {
            const [b, c] = k.split('::');
            if ((c || '') === (corK || '') && nucleoChave(b) === nucleo) return map[k];
        }
        return null;
    }

    // ── Catálogo ───────────────────────────────────────────────────────────

    let _catalogo = null;      // [{ id, nome, estoque, pecas }]
    let _catalogoTs = 0;
    let _baixando = null;
    let _aliasesLidos = null;
    let _versao = 0;
    const _resultados = new Map(); // nome -> { versao, resultado }

    function indexar(itens) {
        return itens.map(x => ({ id: x.id, nome: x.nome, estoque: Math.max(0, Number(x.estoque) || 0), pecas: pecas(x.nome) }));
    }

    (function lerDaSessao() {
        try {
            const salvo = JSON.parse(sessionStorage.getItem(CATALOGO_KEY) || 'null');
            if (salvo && Array.isArray(salvo.itens) && Date.now() - salvo.ts < VALIDADE_MS) {
                _catalogo = indexar(salvo.itens);
                _catalogoTs = salvo.ts;
                _versao++;
            }
        } catch (e) { /* sem sessão: baixa */ }
    })();

    async function pagina(n) {
        const url = new URL(API_PRODUTOS);
        url.searchParams.set('loja_id', LOJA_ID);
        url.searchParams.set('limite', '100');
        url.searchParams.set('pagina', String(n));
        let ultimo = null;
        for (let t = 0; t < 3; t++) {
            try {
                const r = await fetch(url.toString());
                if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status);
                const d = await r.json();
                if (d && d.code === 200 && Array.isArray(d.data)) return d;
                throw new Error((d && d.message) || 'resposta inesperada');
            } catch (e) {
                ultimo = e;
                await new Promise(res => setTimeout(res, 700 * (t + 1)));
            }
        }
        throw ultimo || new Error('Falha ao consultar o estoque.');
    }

    /*
     * Baixa o catálogo. Página que falha derruba tudo: catálogo pela metade
     * diria "não achei" para produto que existe — melhor avisar que não deu.
     */
    function carregarCatalogo({ forcar = false } = {}) {
        const idade = Date.now() - _catalogoTs;
        if (_catalogo && idade < (forcar ? 15000 : VALIDADE_MS)) return Promise.resolve(_catalogo);
        if (_baixando) return _baixando;
        _baixando = (async () => {
            const p1 = await pagina(1);
            const total = (p1.meta && p1.meta.total_paginas) || 1;
            let itens = p1.data.slice();
            const fila = [];
            for (let p = 2; p <= total; p++) fila.push(p);
            await Promise.all(Array.from({ length: Math.min(PAGINAS_SIMULTANEAS, fila.length) }, async () => {
                while (fila.length) {
                    const d = await pagina(fila.shift());
                    itens = itens.concat(d.data);
                }
            }));
            const enxutos = itens.filter(x => x && x.nome).map(x => ({ id: x.id, nome: x.nome, estoque: Number(x.estoque) || 0 }));
            _catalogo = indexar(enxutos);
            _catalogoTs = Date.now();
            _versao++;
            try { sessionStorage.setItem(CATALOGO_KEY, JSON.stringify({ ts: _catalogoTs, itens: enxutos })); } catch (e) {}
            return _catalogo;
        })().finally(() => { _baixando = null; });
        return _baixando;
    }

    /*
     * Os vínculos ensinados ficam numa planilha (a mesma da página de
     * Estoque). Lê uma vez por visita, sem atrasar a consulta: se ainda não
     * chegou, vale a cópia local.
     */
    function lerAliasesDaPlanilha() {
        if (_aliasesLidos) return;
        let url = DEFAULT_SHEET_URL;
        try { url = localStorage.getItem(SHEET_URL_KEY) || DEFAULT_SHEET_URL; } catch (e) {}
        _aliasesLidos = fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now())
            .then(r => r.json())
            .then(d => {
                if (d && d.ok && d.aliases) {
                    localStorage.setItem(ALIAS_KEY, JSON.stringify(d.aliases));
                    _resultados.clear();
                }
            })
            .catch(() => {});
    }

    // ── Casamento ──────────────────────────────────────────────────────────

    function resumo(prod, aprendido) {
        return { id: prod.id, nome: prod.nome, estoque: prod.estoque, aprendido: Boolean(aprendido) };
    }

    /** O nome sem as cores: é o que vai na chave dos vínculos ensinados. */
    function textoSemCor(nome) {
        return norm(nome).split(' ').filter(p => !CORES_CANONICAS[p] && !MODIFICADORES_DE_COR.has(p)).join(' ');
    }

    /**
     * Casa um nome com o catálogo.
     * @returns {{ nome, modelo: Array, cores: Array<{chave, rotulo, produto, candidatos}>, corDaLista: boolean }}
     *   `modelo`: todos os produtos do mesmo aparelho (qualquer cor), o mais parecido primeiro.
     *   `cores`: uma entrada por cor da linha; sem cor na linha, uma por cor que o sistema tem.
     */
    function casar(nome, catalogo) {
        const lista = pecas(nome);
        const semCor = textoSemCor(nome);
        const modelo = catalogo
            .filter(p => casaModelo(lista, p.pecas))
            .map(p => ({ p, peso: pesoDaDiferenca(lista, p.pecas) }))
            .sort((a, b) => a.peso - b.peso || b.p.estoque - a.p.estoque)
            .map(x => x.p);

        const corDaLista = lista.cores.length > 0;
        const coresAlvo = corDaLista
            ? lista.cores
            : [...new Set(modelo.flatMap(p => p.pecas.cores.slice(0, 1)))].slice(0, 4);

        const cores = coresAlvo.map(cor => {
            const ensinado = vinculoEnsinado(semCor, cor);
            const excluidos = ensinado && Array.isArray(ensinado.excluidos) ? ensinado.excluidos.map(String) : [];
            const daCor = modelo.filter(p => p.pecas.cores.includes(cor) && !excluidos.includes(String(p.id)));
            let produto = daCor[0] ? resumo(daCor[0]) : null;
            if (ensinado && ensinado.id && !excluidos.includes(String(ensinado.id))) {
                const certo = catalogo.find(p => String(p.id) === String(ensinado.id));
                if (certo) produto = resumo(certo, true);
            }
            return { chave: cor, rotulo: NOME_DA_COR[cor] || cor, produto, candidatos: daCor.slice(0, 4).map(p => resumo(p)) };
        });

        // Sem cor na linha e sem cor no sistema (acessório, TV): o produto vale por si.
        if (!corDaLista && !cores.length && modelo.length) {
            cores.push({ chave: '', rotulo: '', produto: resumo(modelo[0]), candidatos: modelo.slice(0, 4).map(p => resumo(p)) });
        }
        return { nome, modelo: modelo.slice(0, 8).map(p => resumo(p)), cores, corDaLista };
    }

    /** Estoque de um produto pelo nome. */
    async function consultar(nome, { forcar = false } = {}) {
        lerAliasesDaPlanilha();
        const catalogo = await carregarCatalogo({ forcar });
        const guardado = _resultados.get(nome);
        if (guardado && guardado.versao === _versao) return guardado.resultado;
        const resultado = casar(nome, catalogo);
        _resultados.set(nome, { versao: _versao, resultado });
        return resultado;
    }

    global.EstoqueConsulta = {
        consultar,
        /** Começa a baixar o catálogo antes de precisar (ex.: ao processar a lista). */
        preparar: () => { lerAliasesDaPlanilha(); return carregarCatalogo().catch(() => null); },
        // expostas para teste
        _casar: casar,
        _pecas: pecas,
        _indexar: indexar,
    };
})(typeof window !== 'undefined' ? window : globalThis);
