/*
 * Consulta de estoque por nome de produto — para a calculadora.
 *
 * Responde "esse produto que entrou na calculadora tem no estoque?" a partir
 * do nome como ele foi digitado ou colado ("Moto G17 4/256gb Azul Claro").
 *
 * O casamento nome da lista ↔ produto do sistema é o MESMO da página de
 * Estoque (gestaoclick/index.html, "Busca em lote"): as funções puras abaixo
 * (normStr, extratores de memória/rede/polegadas, tokensModelo, scoreNome,
 * filtroTecnico, gerarQueries, cores e chave de aprendizado) são cópia de lá.
 * Ao mudar uma, mude a outra. Os vínculos que a pessoa ensinou na página de
 * Estoque ("este texto é aquele produto") valem aqui também: ficam no mesmo
 * localStorage (mesmo site) e na mesma planilha, que é lida ao abrir.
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
    const VALIDADE_MS = 90 * 1000; // quanto tempo uma resposta vale antes de consultar de novo

    // ── Funções puras: cópia de gestaoclick/index.html ─────────────────────

    const CORES_CANONICAS = {
        preto: 'preto', preta: 'preto', black: 'preto', midnight: 'preto', grafite: 'preto', graphite: 'preto', 'space gray': 'preto',
        branco: 'branco', branca: 'branco', white: 'branco', starlight: 'branco', estelar: 'branco',
        prata: 'prata', silver: 'prata',
        azul: 'azul', blue: 'azul', pacific: 'azul', sierra: 'azul',
        verde: 'verde', green: 'verde', alpine: 'verde',
        roxo: 'roxo', roxa: 'roxo', purple: 'roxo', violeta: 'roxo',
        rosa: 'rosa', pink: 'rosa', rose: 'rosa',
        dourado: 'dourado', dourada: 'dourado', gold: 'dourado', golden: 'dourado',
        vermelho: 'vermelho', vermelha: 'vermelho', red: 'vermelho',
        cinza: 'cinza', gray: 'cinza', grey: 'cinza', natural: 'cinza', desert: 'cinza', aurora: 'cinza',
        titanium: 'titanium', titanio: 'titanium',
        bege: 'bege', creme: 'bege',
        amarelo: 'amarelo', amarela: 'amarelo',
        marrom: 'marrom',
        laranja: 'laranja',
        vinho: 'vinho',
        transparente: 'transparente'
    };
    const CORES_PARA_CHAVE = Object.keys(CORES_CANONICAS).sort(function (a, b) { return b.length - a.length; });
    const TOKENS_MARCA_FLEXIVEIS = new Set(['redmi', 'galaxy', 'xiaomi', 'samsung', 'apple', 'moto', 'motorola']);

    function normStr(s) {
        return String(s || '').toLowerCase()
            .normalize('NFD').replace(/[̀-ͯ]/g, '')
            .replace(/\bpro\s*\+/g, 'pro plus')
            .replace(/\+/g, ' plus ')
            .replace(/[^a-z0-9\s\/]/g, ' ')
            .replace(/\s+/g, ' ').trim();
    }

    function extrairMem(s) {
        const matches = s.match(/(\d+)\s*\/\s*(\d+)\s*(gb|tb)?/gi) || [];
        return matches.map(m => m.replace(/\s/g, '').toLowerCase().replace(/gb|tb/gi, ''));
    }

    function extrairStorage(s) {
        if (/\d+\s*\/\s*\d+/i.test(s)) return [];
        return (s.match(/\b(\d+)\s*(gb|tb)\b/gi) || []).map(m => m.replace(/\s/g, '').toLowerCase());
    }

    function extrairRede(s) {
        const m = s.match(/\b(4g|5g)\b/gi);
        return m ? m.map(x => x.toLowerCase()) : [];
    }

    function extrairPolegadas(s) {
        const m = s.match(/\b(\d{2})\s*(?:"|pol|polegadas?|inches?)/gi) ||
            s.match(/\b(\d{2})\s+(?:hd|fhd|4k|full|led|oled)/gi);
        return m ? m.map(x => x.match(/\d+/)[0]) : [];
    }

    function ehAcessorio(nome) {
        return /\b(pelicula|película|peliculas|películas|capinha|capa\b|case\b|protetor|vidro temperado|anel|suporte|cabo|carregador|fone|earphone|headphone|funda|cover|película|notebook|chromebook|dell|hp\b|lenovo\b)\b/i.test(nome);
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
            .replace(/\/\s*(preto|branco|azul|verde|roxo|cinza|dourado|rosa|prata|bege|vermelho|amarelo|grafite|gold|creme|marrom)\b/gi, '')
            .replace(/\s+/g, ' ').trim();
        return n.split(/\s+/).filter(t => t.length >= 2 && !stop.has(t));
    }

    function filtroTecnico(label, nomeAPI) {
        const lMem = extrairMem(label), pMem = extrairMem(nomeAPI);
        const lRede = extrairRede(label), pRede = extrairRede(nomeAPI);
        const lPol = extrairPolegadas(label), pPol = extrairPolegadas(nomeAPI);
        const lStor = extrairStorage(label);
        if (lMem.length && pMem.length && !lMem.some(m => pMem.includes(m))) return false;
        const ehSmartphoneFT = /\b(redmi|note|poco|galaxy|iphone|moto|realme)\b/i.test(label);
        if (lRede.length && pRede.length && !lRede.some(r => pRede.includes(r))) return false;
        if (!lRede.length && pRede.length && ehSmartphoneFT) return false;
        if (lPol.length && pPol.length && !lPol.some(p => pPol.includes(p))) return false;
        if (lStor.length) {
            const pMem2 = extrairMem(nomeAPI);
            const lStorNum = lStor.map(s => s.replace(/[^\d]/g, ''));
            const pStorNums = [...extrairStorage(nomeAPI).map(s => s.replace(/[^\d]/g, '')), ...pMem2.map(m => m.split('/')[1]).filter(Boolean)];
            if (pStorNums.length && !lStorNum.some(n => pStorNums.includes(n))) return false;
        }
        return true;
    }

    function scoreNome(label, nomeAPI) {
        const tokens = tokensModelo(label);
        if (!tokens.length) return 0;
        const pn = normStr(nomeAPI);
        const modelTok = tokens.filter(t =>
            /^[a-z]+\d+$|^\d+[a-z]+$|^[a-z]\d+[a-z]*$/.test(t) &&
            !/^(4g|5g|gb|tb|pro|max|plus|ultra|mini)$/i.test(t));
        const restTok = tokens.filter(t => !modelTok.includes(t));
        const mScore = modelTok.length
            ? modelTok.filter(t => new RegExp('\\b' + t + '\\b').test(pn)).length / modelTok.length : 1;
        const rScore = restTok.length
            ? restTok.filter(t => pn.includes(t)).length / restTok.length : 1;
        return mScore * 0.7 + rScore * 0.3;
    }

    function gerarQueries(label) {
        const queries = [];
        let limpo = label
            .replace(/,\s*[^,]{10,}/g, '')
            .replace(/\b(gaming hub|hdr10?|hdmi|usb|dolby|wi-fi|wifi|bluetooth|alexa|google|android tv|vidaa|tizen|webos|roku|processador|command[o]? de voz|ultra hd|crystal|super upscaling|otimizador|controle|bixby|qled|amoled|oled|ips|va\b)\b.*/gi, '')
            .replace(/\s+/g, ' ').trim();
        limpo = limpo
            .replace(/\s*[-–]\s*(preto|branco|azul|verde|roxo|cinza|dourado|rosa|prata|bege|vermelho|amarelo|titanium|grafite|gold|creme|marrom|laranja|vinho|aurora|black|white|blue|silver|purple|gray|grey|azul|rosa)[\w/]*/gi, '')
            .replace(/\s+/g, ' ').trim();
        const comMem = limpo.replace(/\s*[-–]\s*\S+.*$/, '').trim();
        if (comMem.length > 3) queries.push(comMem);
        const semMem = comMem
            .replace(/\s+\d+\/\d+\s*(gb|tb)?/gi, '')
            .replace(/\s+\d+(gb|tb)/gi, '')
            .replace(/\s+/g, ' ').trim();
        if (semMem && semMem !== comMem && semMem.length > 3) queries.push(semMem);
        const semRede = semMem.replace(/\s+\d+g\b/gi, '').replace(/\s+/g, ' ').trim();
        if (semRede && semRede !== semMem && semRede.length > 3) queries.push(semRede);
        const tvMatch = label.match(/\b(\w+(?:\s+\w+)?)\s+(\d{2})[""']\s*(.{2,20})/i);
        if (tvMatch) {
            const marca = tvMatch[1].trim();
            const pol = tvMatch[2];
            const codMatch = label.match(/\b([A-Z0-9]{4,12}F?\b)/);
            const cod = codMatch ? codMatch[1] : '';
            const qTV = [marca, pol + '"', cod].filter(Boolean).join(' ').trim();
            if (qTV.length > 3) queries.push(qTV);
            queries.push((marca + ' ' + pol + '"').trim());
        }
        const codModelo = label.match(/\b([A-Z]{1,5}\d{1,5}[A-Z0-9]{0,6})\b/g);
        if (codModelo) codModelo.forEach(cod => { if (cod.length >= 4) queries.push(cod); });
        const marcaPol = label.match(/\b(samsung|philips|lg\b|tcl|aoc|semp|hisense|panasonic|sony)\b.{0,10}(\d{2})["]/i);
        if (marcaPol) queries.push(marcaPol[1] + ' ' + marcaPol[2] + '"');
        if (/\bipad\b/i.test(label)) {
            const gen = label.match(/\bipad\s+(\d+)\b/i);
            const mem = label.match(/\b(\d+)\s*gb\b/i);
            if (gen && mem) queries.push(`ipad ${gen[1]} ${mem[1]}gb`);
            if (gen) queries.push(`ipad ${gen[1]}`);
            queries.push('ipad');
        }
        if (!queries.length) queries.push(label.split(/\s+/).slice(0, 4).join(' '));
        return [...new Set(queries.filter(q => q.length > 2))];
    }

    function extrairCorParaChave(label) {
        const n = normStr(label);
        const achadas = CORES_PARA_CHAVE.filter(c => new RegExp('\\b' + c + '\\b').test(n)).map(c => CORES_CANONICAS[c]);
        return [...new Set(achadas)].sort().join('+');
    }

    function chaveAprendizado(labelBusca, labelOriginal) {
        labelBusca = (labelBusca || '').trim();
        if (!labelBusca) return '';
        const toks = tokensModelo(labelBusca);
        const base = toks.length ? toks.slice().sort().join('|') : normStr(labelBusca);
        const cor = extrairCorParaChave((labelOriginal || '').trim() || labelBusca);
        return cor ? base + '::' + cor : base;
    }

    function nucleoChave(baseTokensStr) {
        return (baseTokensStr || '').split('|').filter(t => t && !TOKENS_MARCA_FLEXIVEIS.has(t)).sort().join('|');
    }

    function carregarAliases() {
        try { return JSON.parse(localStorage.getItem(ALIAS_KEY) || '{}') || {}; }
        catch (e) { return {}; }
    }

    function buscarAliasTolerante(labelBusca, labelOriginal) {
        const key = chaveAprendizado(labelBusca, labelOriginal);
        if (!key) return null;
        const map = carregarAliases();
        if (map[key]) return map[key];
        const [baseAtual, corAtual] = key.split('::');
        const nucleoAtual = nucleoChave(baseAtual);
        if (!nucleoAtual) return null;
        for (const k in map) {
            const [baseK, corK] = k.split('::');
            if ((corK || '') !== (corAtual || '')) continue;
            if (nucleoChave(baseK) === nucleoAtual) return map[k];
        }
        return null;
    }

    // ── Próprio da calculadora ─────────────────────────────────────────────

    /*
     * Variante do modelo. "iPhone 13" não é "iPhone 13 Pro Max", e "Note 15
     * Pro" não é "Note 15 Pro+": sem esta regra o casamento por tokens aceita
     * o modelo maior, porque todos os tokens do menor estão nele.
     */
    const VARIANTES = ['pro', 'plus', 'max', 'ultra', 'mini', 'lite', 'fe', 'neo', 'air'];
    function variantes(nome) {
        const n = ' ' + normStr(nome) + ' ';
        return VARIANTES.filter(v => n.includes(' ' + v + ' ')).sort().join('+');
    }

    /*
     * O texto da busca sai sem a cor — a cor só serve para escolher entre os
     * candidatos. Na calculadora o nome chega sem o hífen ("... 4/256gb Azul
     * Claro"), então a cor não sai pelo gerarQueries; sai aqui.
     */
    function textoDeBusca(nome) {
        let s = String(nome || '');
        for (const cor of CORES_PARA_CHAVE) {
            s = s.replace(new RegExp('(^|[\\s/(-])' + cor.replace(' ', '\\s+') + '(?=$|[\\s/),-])', 'gi'), '$1');
        }
        return s.replace(/\b(claro|clara|escuro|escura)\b/gi, '').replace(/\s*[-–]\s*$/, '').replace(/\s+/g, ' ').trim();
    }

    async function apiGet(nome) {
        const url = new URL(API_PRODUTOS);
        url.searchParams.set('loja_id', LOJA_ID);
        url.searchParams.set('limite', '100');
        url.searchParams.set('pagina', '1');
        url.searchParams.set('nome', nome);
        let ultimo = null;
        // A API da loja limita o ritmo (429): tenta de novo, com folga crescente.
        for (let t = 0; t < 3; t++) {
            try {
                const r = await fetch(url.toString());
                if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status);
                const d = await r.json();
                if (d && d.code === 200) return Array.isArray(d.data) ? d.data : [];
                throw new Error((d && d.message) || 'resposta inesperada');
            } catch (e) {
                ultimo = e;
                await new Promise(res => setTimeout(res, 700 * (t + 1)));
            }
        }
        throw ultimo || new Error('Falha ao consultar o estoque.');
    }

    function paraCandidato(p, aprendido) {
        return { id: p.id, nome: p.nome, estoque: Number(p.estoque ?? 0), aprendido: Boolean(aprendido) };
    }

    /** Casa um nome com os produtos do sistema. Mesma regra da Busca em lote. */
    async function casar(nome) {
        const labelOriginal = String(nome || '').trim();
        const label = textoDeBusca(labelOriginal) || labelOriginal;
        const alias = buscarAliasTolerante(label, labelOriginal);

        const candidatos = [];
        // "Pro+" na lista e "PRO + 5G" no sistema não casam na busca da API:
        // tenta também sem o "+" (a variante confere depois).
        const buscas = gerarQueries(label);
        for (const q of [...buscas]) if (q.includes('+')) buscas.push(q.replace(/\s*\+/g, '').trim());
        for (const q of [...new Set(buscas)]) {
            const achados = await apiGet(q);
            achados.forEach(p => { if (p && p.nome && !candidatos.find(c => c.id === p.id)) candidatos.push(p); });
            if (candidatos.length >= 10) break;
        }

        const ehTV = /\bsmart\s*tv\b|\btelevision\b|\bipad\b|\btablet\b/i.test(label);
        const minimo = ehTV ? 0.20 : 0.55;
        // Acessório só sai da disputa quando o que se procura não é acessório.
        const procuraAcessorio = ehAcessorio(label);
        let resultado = candidatos
            .filter(p => procuraAcessorio || !ehAcessorio(p.nome))
            .filter(p => filtroTecnico(label, p.nome))
            .filter(p => variantes(p.nome) === variantes(label))
            .map(p => ({ p, score: scoreNome(label, p.nome) }))
            .filter(({ score }) => score >= minimo)
            .sort((a, b) => b.score - a.score)
            .slice(0, 8)
            .map(({ p }) => paraCandidato(p, false));

        const corAlvo = extrairCorParaChave(labelOriginal);
        let corConfirmada = !corAlvo;
        if (corAlvo && resultado.length > 1) {
            const porCor = resultado.filter(r => extrairCorParaChave(r.nome) === corAlvo);
            if (porCor.length) { resultado = porCor; corConfirmada = true; }
        } else if (corAlvo && resultado.length === 1) {
            corConfirmada = extrairCorParaChave(resultado[0].nome) === corAlvo;
        }

        const excluidos = (alias && Array.isArray(alias.excluidos)) ? alias.excluidos.map(String) : [];
        if (excluidos.length) resultado = resultado.filter(r => !excluidos.includes(String(r.id)));

        if (alias && alias.id && !excluidos.includes(String(alias.id))) {
            const jaNoResultado = resultado.find(r => String(r.id) === String(alias.id));
            if (jaNoResultado) {
                jaNoResultado.aprendido = true;
                resultado = [jaNoResultado, ...resultado.filter(r => r !== jaNoResultado)];
            } else {
                const ensinado = candidatos.find(p => String(p.id) === String(alias.id));
                if (ensinado) resultado = [paraCandidato(ensinado, true), ...resultado];
            }
        }

        const confiavel = resultado.length > 0 && (corConfirmada || resultado[0].aprendido);
        return { nome: labelOriginal, candidatos: resultado, produto: resultado[0] || null, confiavel };
    }

    // ── Cache, fila e leitura da planilha de vínculos ──────────────────────

    const _cache = new Map(); // nome normalizado -> { ts, promessa }
    let _fila = Promise.resolve();
    let _emAndamento = 0;
    let _aliasesLidos = null;

    /*
     * Os vínculos ensinados ficam numa planilha (a mesma da página de
     * Estoque). Lê uma vez por visita, em segundo plano, para que um vínculo
     * ensinado em outro aparelho valha aqui. Sem rede, segue com a cópia local.
     */
    function lerAliasesDaPlanilha() {
        if (_aliasesLidos) return _aliasesLidos;
        let url = DEFAULT_SHEET_URL;
        try { url = localStorage.getItem(SHEET_URL_KEY) || DEFAULT_SHEET_URL; } catch (e) {}
        _aliasesLidos = fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now())
            .then(r => r.json())
            .then(d => { if (d && d.ok && d.aliases) localStorage.setItem(ALIAS_KEY, JSON.stringify(d.aliases)); })
            .catch(() => {});
        return _aliasesLidos;
    }

    // No máximo 2 consultas ao mesmo tempo: a API da loja corta rajadas.
    function naFila(tarefa) {
        const rodar = async () => { _emAndamento++; try { return await tarefa(); } finally { _emAndamento--; } };
        if (_emAndamento < 2) return rodar();
        const p = _fila.then(rodar, rodar);
        _fila = p.catch(() => {});
        return p;
    }

    /**
     * Estoque de um produto pelo nome.
     * @returns {Promise<{nome, produto: {id,nome,estoque,aprendido}|null, candidatos: Array, confiavel: boolean}>}
     */
    function consultar(nome, { forcar = false } = {}) {
        const chave = normStr(nome);
        if (!chave) return Promise.resolve({ nome, produto: null, candidatos: [], confiavel: false });
        const guardado = _cache.get(chave);
        if (!forcar && guardado && Date.now() - guardado.ts < VALIDADE_MS) return guardado.promessa;
        const promessa = lerAliasesDaPlanilha().then(() => naFila(() => casar(nome)));
        _cache.set(chave, { ts: Date.now(), promessa });
        promessa.catch(() => _cache.delete(chave)); // erro não fica guardado
        return promessa;
    }

    global.EstoqueConsulta = {
        consultar,
        textoDeBusca,
        // expostas para teste
        _casar: casar,
        _gerarQueries: gerarQueries,
        _scoreNome: scoreNome,
        _filtroTecnico: filtroTecnico,
        _extrairCorParaChave: extrairCorParaChave,
    };
})(typeof window !== 'undefined' ? window : globalThis);
