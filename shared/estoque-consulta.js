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
        cinza: 'cinza', gray: 'cinza', grey: 'cinza', aurora: 'cinza',
        // iPhone: "Desert Titanium" é uma cor só, não "cinza" + "titanium" (ver juntarTitanio).
        titaniodeserto: 'titanio deserto', desert: 'titanio deserto', deserto: 'titanio deserto',
        titanionatural: 'titanio natural', natural: 'titanio natural',
        titaniobranco: 'titanio branco', titaniopreto: 'titanio preto', titanioazul: 'titanio azul',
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
        'titanio deserto': 'Titânio Deserto', 'titanio natural': 'Titânio Natural', 'titanio branco': 'Titânio Branco',
        'titanio preto': 'Titânio Preto', 'titanio azul': 'Titânio Azul',
    };
    const MODIFICADORES_DE_COR = new Set(['claro', 'clara', 'escuro', 'escura', 'color', 'space']);

    // Palavras que um lado escreve e o outro não, para o mesmo aparelho
    // ("XIAOMI NOTE 15" × "XIAOMI REDMI NOTE 15"; "A17" × "SAMSUNG GALAXY A17").
    // "Realme" e "Poco" ficam de fora de propósito: Realme C75 e Poco C75 são
    // aparelhos diferentes.
    const MARCAS_FLEXIVEIS = new Set(['motorola', 'moto', 'samsung', 'galaxy', 'galay', 'xiaomi', 'xaiomi', 'redmi', 'apple', 'amazon', 'celular', 'smartphone']);
    const PREFIXOS_DE_MARCA = ['motorola', 'moto', 'galaxy', 'redmi'];
    const VARIANTES = new Set(['pro', 'plus', 'max', 'ultra', 'mini', 'lite', 'fe', 'neo', 'air']);
    const PALAVRAS_VAZIAS = new Set(['de', 'do', 'da', 'com', 'e', 'em', 'ou', 'para', 'semi', 'novo', 'nova', 'seminovo', 'seminova', 'usado', 'usada', 'lacrado', 'lacrada', 'nfc', 'dual', 'chip', 'importado', 'importada', 'original', 'modelo']);

    /*
     * Tipo do produto. Fica fora do casamento palavra a palavra (o cadastro
     * escreve "RELÓGIO", a lista "SMARTWATCH"; um põe "AR CONDICIONADO SPLIT",
     * o outro só "AR CONDICIONADO"), mas impede trocar um tipo por outro:
     * "Ventilador Electrolux" nunca casa com "Ar condicionado Electrolux".
     */
    const CATEGORIAS = {
        ventilador: 'ventilador',
        condicionado: 'ar', split: 'ar',
        fone: 'fone', fones: 'fone', earbuds: 'fone', earphone: 'fone', headphone: 'fone', headset: 'fone', tws: 'fone', airpods: 'fone',
        smartwatch: 'relogio', smartwatc: 'relogio', relogio: 'relogio', watch: 'relogio', band: 'relogio',
        caixa: 'som', som: 'som', boombox: 'som', soundbar: 'som', sound: 'som', bar: 'som',
        tablet: 'tablet', tab: 'tablet',
        notebook: 'notebook',
        cabo: 'cabo',
        carregador: 'carregador', powerbank: 'carregador',
        stick: 'stick',
        ssd: 'ssd', sdd: 'ssd',
        perfume: 'perfume',
        capinha: 'capinha', capa: 'capinha', pelicula: 'pelicula', peliculas: 'pelicula',
    };
    function categoriaDe(p) {
        if (CATEGORIAS[p]) return CATEGORIAS[p];
        if (/^buds\d*$/.test(p)) return 'fone'; // "BUDS3", "BUDS"
        return '';
    }

    // Palavras de vitrine: contam pouco na segunda tentativa, porque o
    // cadastro quase nunca as repete ("ECO INVERTER II WIFI", "AI SMART").
    const PALAVRAS_FRACAS = new Set(['inverter', 'eco', 'wifi', 'wi', 'fi', 'ii', 'iii', 'smart', 'ai', 'top', 'hi', 'wall',
        'triple', 'voice', 'digital', 'bt', 'bluetooth', 'rms', 'frio', 'quente', 'portatil', 'edicao', 'controle', 'controles',
        'tela', 'pen', 'extra', 'pulseira', 'compativel', 'iot', 'transforma', 'canais', 'subwoofer', 'integrado', 'dolby',
        'audio', 'silencioso', 'velocidades', 'modos', 'altura', 'pas', 'duoforce', 'adapt', 'zen', 'sata', 'pc']);

    // Medidas e códigos técnicos que não identificam o produto: 200W, 40CM,
    // 30ML, 5000MAH, R32 (gás do ar-condicionado), 12000 BTUs.
    const ehMedida = (p) => /^\d+(w|cm|ml|mah|v|hz|mm|m|btu|btus|k|mil|pol|kg|l|lm)$/.test(p) || /^r\d{2,3}a?$/.test(p) ||
        ['w', 'btu', 'btus', 'v', 'cm', 'ml', 'mah', 'kg', 'mil'].includes(p) || /^\d{4,}$/.test(p);

    function norm(s) {
        return juntarTitanio(String(s || '').toLowerCase()
            .normalize('NFD').replace(/[̀-ͯ]/g, '')
            .replace(/\+/g, ' plus ')
            .replace(/[^a-z0-9\/]+/g, ' ')
            .replace(/\s+/g, ' ').trim());
    }

    /*
     * "DESERT TITANIUM", "TITANIUM DESERT", "PRETO TITANIUM", "TITÂNIO NATURAL":
     * a cor do iPhone Pro é o par. Vira uma palavra só ("titaniodeserto") para
     * não ser lida como duas cores — e "WHITE TITANIUM" não casar com "PRETO TITANIUM".
     */
    const COR_DO_TITANIO = { desert: 'deserto', deserto: 'deserto', natural: 'natural', white: 'branco', branco: 'branco',
        branca: 'branco', black: 'preto', preto: 'preto', preta: 'preto', blue: 'azul', azul: 'azul' };
    function juntarTitanio(n) {
        const cores = Object.keys(COR_DO_TITANIO).join('|');
        return n
            .replace(new RegExp(`\\b(${cores}) titani(?:um|o)\\b`, 'g'), (m, c) => 'titanio' + COR_DO_TITANIO[c])
            .replace(new RegExp(`\\btitani(?:um|o) (${cores})\\b`, 'g'), (m, c) => 'titanio' + COR_DO_TITANIO[c]);
    }

    function ehAcessorio(n) {
        return /\b(pelicula|peliculas|capinha|capa|case|protetor|vidro|anel|suporte|funda|cover)\b/.test(n);
    }

    /** BTU do ar-condicionado em milhares: "12000", "12.000", "12.00", "12k", "12mil" → 12. */
    function btuDe(bruto) {
        const s = String(bruto || '').toLowerCase();
        const m = s.match(/\b(\d{1,2})(?:[.,]?000|[.,]00)\b/) || s.match(/\b(\d{1,2})\s*(?:k|mil)\b/);
        return m ? Number(m[1]) : 0;
    }

    /*
     * TV. O cadastro escreve marca, polegadas e um código curto ("SMART TV SEMP
     * 32" HD TV S42", "SMART TV LG 32" LB65", "SAMSUNG 55“ U8600F"); a lista traz
     * o código do fabricante inteiro ("32S42", "32LB650BPSA", "UN55U8600FGXZD").
     * Casa por polegadas + marca + começo do código.
     */
    const MARCAS_DE_TV = { samsung: 'samsung', lg: 'lg', semp: 'semp', sem: 'semp', tcl: 'tcl', hisense: 'hisense', philco: 'philco',
        philips: 'philips', aoc: 'aoc', toshiba: 'toshiba', multi: 'multilaser', multilaser: 'multilaser', panasonic: 'panasonic', sony: 'sony' };
    const NAO_E_CODIGO = new Set(['4k', '8k', 'hdr10', 'hdr', 'fhd', 'uhd', 'hd', 'hdmi', 'dts', 'r32', '5g', '4g']);

    function dadosDeTv(bruto, n) {
        const sujo = String(bruto || '').toLowerCase();
        let pol = (sujo.match(/\b(\d{2})\s*(?:["“”]|''|pol\b|polegadas?)/) || sujo.match(/\btv\s*(\d{2})\b/) || [])[1] || '';
        // Marca grudada no "TV" ("Smart TVHisense") também vale.
        let marca = '';
        for (const p of n.replace(/\//g, ' ').split(' ')) {
            const limpo = p.replace(/^smart/, '').replace(/^tv/, '');
            if (MARCAS_DE_TV[limpo]) { marca = MARCAS_DE_TV[limpo]; break; }
        }
        // Códigos: letras e números juntos. Tira as polegadas do começo ("32S42" → "S42",
        // "UN55U8600FGXZD" → "U8600FGXZD", "58PUG7019/78" → "PUG7019").
        const codigos = [];
        for (const p of norm(sujo.replace(/\/\d+\b/g, ' ')).split(' ')) {
            if (!/\d/.test(p) || !/[a-z]/.test(p) || NAO_E_CODIGO.has(p) || ehMedida(p)) continue;
            const m = p.match(/^(?:un|qn|lh)?(\d{2})([a-z].*)$/);
            if (m && Number(m[1]) >= 24) {
                if (!pol) pol = m[1];
                if (m[2].length >= 2) codigos.push(m[2]);
                continue;
            }
            codigos.push(p);
        }
        return { pol, marca, codigos };
    }

    /** Nota de uma TV do cadastro para a TV da lista; 0 = não é ela. */
    function notaTv(lista, prod) {
        const a = lista.tv;
        const b = prod.tv;
        if (!a || !b || !a.pol || a.pol !== b.pol) return 0;
        if (a.marca && b.marca && a.marca !== b.marca) return 0;
        let codigoBate = false;
        if (a.codigos.length && b.codigos.length) {
            codigoBate = a.codigos.some(x => b.codigos.some(y => x.startsWith(y) || y.startsWith(x)));
            if (!codigoBate) return 0; // códigos diferentes: outro modelo
        }
        // Desempate: palavras em comum no nome inteiro — a IA põe "4K UHD LED" entre parênteses.
        let comuns = 0;
        for (const p of lista.palavras) if (p.length >= 2 && !/^(smart|tv|de|com|e)$/.test(p) && prod.palavras.has(p)) comuns++;
        return 1 + (codigoBate ? 3 : 0) + (a.marca && a.marca === b.marca ? 1 : 0) + Math.min(comuns, 9) * 0.1;
    }

    /** As peças de um nome, para comparar lista e sistema. */
    function pecas(nome, { doCadastro = false } = {}) {
        const bruto = String(nome || '');
        let n = norm(bruto);
        const memM = n.match(/\b(\d+)\s*(?:gb)?\s*\/\s*(\d+)\s*(?:gb|tb)?\b/);
        const mem = memM ? `${memM[1]}/${memM[2]}` : '';
        const armM = mem ? null : n.match(/\b(\d+)\s*(gb|tb)\b/);
        const armazenamento = armM ? armM[1] : '';
        const redeM = n.match(/\b([45]g)\b/);
        const rede = redeM ? redeM[1] : '';
        const voltM = n.match(/\b(110|127|220)\s*v\b/);
        const volt = voltM ? (voltM[1] === '220' ? '220' : '110') : '';

        // O modelo sai do começo do nome. O que a IA põe entre parênteses é
        // ficha técnica ("(COLUNA OU MESA/3 MODOS DE ALTURA/40CM...)"): dali só
        // vêm memória, cor, voltagem e BTU, lidas acima e abaixo.
        const abre = bruto.indexOf('(');
        const nucleo = norm((abre > 0 ? bruto.slice(0, abre) : bruto).replace(/\d+[.,]\d+/g, ' '))
            .replace(/\b\d+\s*(?:gb)?\s*\/\s*\d+\s*(?:gb|tb)?\b/g, ' ')
            .replace(/\b\d+\s*(gb|tb)\b/g, ' ')
            .replace(/\//g, ' ').replace(/\s+/g, ' ').trim();

        const cores = [];
        let anterior = '';
        const palavrasDeCor = n.replace(/\//g, ' ').split(' ');
        // No cadastro a cor vem no fim; no meio do nome, "GOLD" costuma ser marca
        // ("FONE BLUETOOTH GOLD MODELO FN-BX3"). O fim conta sem o que costuma vir
        // depois da cor: "..., DESERT TITANIUM, 256GB SEMI NOVO, BATERIA 87%".
        const RUIDO_DO_FIM = /^(\d+(gb|tb)?|semi|novo|nova|seminovo|bateria|importado|importdo|nacional|lacrado|original|todo|detalhes|na|tela|nf)$/;
        const fimDoNome = palavrasDeCor.filter(p => !RUIDO_DO_FIM.test(p)).slice(-3);
        for (const p of doCadastro ? fimDoNome : palavrasDeCor) {
            // "PULSEIRA EXTRA AZUL": cor de acessório que vem junto, não do produto.
            if (CORES_CANONICAS[p] && !['pulseira', 'extra'].includes(anterior) && !cores.includes(CORES_CANONICAS[p])) cores.push(CORES_CANONICAS[p]);
            if (!MODIFICADORES_DE_COR.has(p)) anterior = p;
        }

        const categorias = new Set();
        for (const p of n.replace(/\//g, ' ').split(' ')) { const c = categoriaDe(p); if (c) categorias.add(c); }
        if (/\bar\s+condicionado\b/.test(n)) categorias.add('ar');
        // TV: "SMART TV", ou polegadas ('50"', "43“") — nunca casa com ar-condicionado da mesma marca.
        if (/\bsmart\s*tv/.test(n) || /\b\d{2}\s*["“”]/.test(bruto) || /\bpolegadas?\b/.test(n)) categorias.add('tv');
        // "Fire TV Stick (transforma TV em smart TV)" não é TV.
        if (categorias.has('stick') || categorias.has('acessorio')) categorias.delete('tv');
        const tv = categorias.has('tv') ? dadosDeTv(bruto, n) : null;

        const variantes = [];
        const modelo = [];   // 1ª tentativa: todas têm de estar no produto
        const soltas = [];   // 2ª tentativa: { p, peso }
        for (const p of nucleo.split(' ').filter(Boolean)) {
            if (CORES_CANONICAS[p] || MODIFICADORES_DE_COR.has(p) || /^[45]g$/.test(p)) continue;
            if (VARIANTES.has(p)) { variantes.push(p); continue; }
            if (PALAVRAS_VAZIAS.has(p) || ehMedida(p) || p === 'ar') continue;
            if (categoriaDe(p) && !/\d/.test(p)) continue; // "BUDS3" fica: o 3 é o modelo
            const marcaGrudada = /^[a-z]+$/.test(p) && PREFIXOS_DE_MARCA.some(m => p.startsWith(m));
            if (MARCAS_FLEXIVEIS.has(p) || marcaGrudada) { soltas.push({ p, peso: 0.5 }); continue; }
            if (!PALAVRAS_FRACAS.has(p)) modelo.push(p);
            const temDigito = /\d/.test(p);
            const codigoLongo = temDigito && /[a-z]/.test(p) && p.length >= 6; // "AWSBBS01B": o cadastro raramente tem
            soltas.push({
                p,
                peso: PALAVRAS_FRACAS.has(p) ? 0.3 : codigoLongo ? 0.5 : temDigito ? (/^\d{3,}$/.test(p) ? 1 : 2) : 1,
            });
        }
        // Números de modelo do produto ("BIP 5", "BAND 7", "BOOMBOX 3"): na 2ª
        // tentativa, um número que a lista não tem é outro produto.
        const digitos = [...new Set(nucleo.split(' ').filter(p => /\d/.test(p) && !ehMedida(p) && !/^[45]g$/.test(p)))];

        const todas = n.replace(/\//g, ' ').split(' ').filter(Boolean);
        const pares = new Set();
        for (let i = 0; i + 1 < todas.length; i++) pares.add(todas[i] + todas[i + 1]);
        return {
            mem, armazenamento, rede, volt, cores, modelo, soltas, digitos,
            btu: categorias.has('ar') ? btuDe(bruto) : 0,
            categorias, tv,
            variantes: [...new Set(variantes)].sort().join('+'),
            palavras: new Set(todas), pares,
            acessorio: ehAcessorio(n),
            // Lista de seminovos diz a bateria ("BATERIA 89%"), não "semi novo".
            seminovo: /\b(semi\s*nov[oa]|seminov[oa]|usad[oa])\b/.test(n) || /\bbateria\s*\d{2,3}\b/.test(n),
            bateria: Number((n.match(/\bbateria\s*(\d{2,3})\b/) || [])[1] || 0),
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

    /** Na 2ª tentativa vale também "AGOLD"≈"GOLD", "HWB400F"≈"B400F", "SMART"≈"SMARTWATC". */
    function temPalavraSolta(p, prod) {
        if (temPalavra(p, prod)) return true;
        for (const q of prod.palavras) {
            if (p.length >= 4 && q.length >= 4 && (p.endsWith(q) || q.endsWith(p))) return true;
            if (p.length >= 5 && q.length >= 5 && (p.startsWith(q) || q.startsWith(p))) return true;
        }
        return false;
    }

    function tiposCompativeis(lista, prod) {
        if (!lista.categorias.size || !prod.categorias.size) return true;
        for (const c of lista.categorias) if (prod.categorias.has(c)) return true;
        return false;
    }

    /** Ficha técnica que, quando os dois lados dizem, precisa bater. */
    function fichaCompativel(lista, prod) {
        if (lista.rede && prod.rede && lista.rede !== prod.rede) return false;
        if (lista.btu && prod.btu && lista.btu !== prod.btu) return false;
        if (lista.volt && prod.volt && lista.volt !== prod.volt) return false;
        if (lista.mem && prod.mem && lista.mem !== prod.mem) return false;
        const armLista = lista.armazenamento || (lista.mem ? lista.mem.split('/')[1] : '');
        const armProd = prod.armazenamento || (prod.mem ? prod.mem.split('/')[1] : '');
        if (armLista && armProd && armLista !== armProd) return false;
        return true;
    }

    /** 1ª tentativa, a de celular: toda palavra de modelo da lista está no produto. */
    function casaModelo(lista, prod) {
        if (!lista.modelo.length) return false;
        if (prod.acessorio !== lista.acessorio) return false;
        if (!tiposCompativeis(lista, prod)) return false;
        if (!lista.modelo.every(p => temPalavra(p, prod))) return false;
        if (lista.variantes !== prod.variantes) return false;
        // Modelo só de número ("PLAYSTATION 5" sem a palavra): precisa do mesmo tipo.
        if (lista.modelo.every(p => /^\d+$/.test(p)) && ![...lista.categorias].some(c => prod.categorias.has(c))) return false;
        return fichaCompativel(lista, prod);
    }

    /*
     * 2ª tentativa, para o que não é celular: o cadastro tem nome curto
     * ("AR CONDICIONADO ELGIN 12000 BTU 220V") e a lista, nome de vitrine
     * ("... ELGIN ECO INVERTER II WIFI (12000 BTUS/FRIO/220V)"). Pontua as
     * palavras em comum — marca e número de modelo valem mais, palavra de
     * vitrine vale pouco — e exige metade do peso. Devolve a nota, ou 0.
     */
    function notaSolta(lista, prod) {
        if (!lista.soltas.length) return 0;
        if (prod.acessorio !== lista.acessorio) return 0;
        if (!tiposCompativeis(lista, prod) || !fichaCompativel(lista, prod)) return 0;
        // Com tipo na lista, o produto precisa ser do mesmo tipo.
        if (lista.categorias.size && ![...lista.categorias].some(c => prod.categorias.has(c))) return 0;
        // Celular e tablet (têm memória): Pro, Max, Lite... mudam o aparelho.
        const comMemoria = lista.mem || lista.armazenamento || prod.mem || prod.armazenamento;
        if (comMemoria && lista.variantes !== prod.variantes) return 0;
        // Número de modelo que só o produto tem: é outro produto (Bip 5 × Bip 6).
        if (prod.digitos.some(d => !lista.soltas.some(s => s.p === d || temPalavraSolta(s.p, { palavras: new Set([d]), pares: new Set() })))) return 0;
        let total = 0;
        let achado = 0;
        let forte = false;
        for (const s of lista.soltas) {
            total += s.peso;
            if (temPalavraSolta(s.p, prod)) {
                achado += s.peso;
                if (s.peso >= 1 || /\d/.test(s.p)) forte = true;
            }
        }
        if (lista.btu && prod.btu) { total += 1; achado += 1; }
        if (!forte) return 0; // só palavra de vitrine em comum não basta
        const nota = achado / total;
        return nota >= 0.5 ? nota : 0;
    }

    /** Ordem de preferência entre produtos que casam: o mais parecido primeiro. */
    /** Quanto da lista aparece no produto, contando também as palavras de vitrine. */
    function afinidade(lista, prod) {
        return lista.soltas.reduce((t, s) => t + (temPalavraSolta(s.p, prod) ? s.peso : 0), 0);
    }

    function pesoDaDiferenca(lista, prod) {
        // Só número que sobra conta ("ECHO DOT 5" quando a lista diz "ECHO DOT");
        // palavra a mais no cadastro ("PC NOTEBOOK XBOX") não muda o produto.
        const sobra = prod.digitos.filter(p => !lista.modelo.some(l => l === p || temPalavra(l, { palavras: new Set([p]), pares: new Set() }))).length;
        const semMemoria = (lista.mem || lista.armazenamento) && !prod.mem && !prod.armazenamento ? 3 : 0;
        return (lista.rede && prod.rede !== lista.rede ? 4 : 0) +
            (prod.seminovo !== lista.seminovo ? 8 : 0) +
            semMemoria + sobra;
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
        return itens.map(x => ({ id: x.id, nome: x.nome, estoque: Math.max(0, Number(x.estoque) || 0), pecas: pecas(x.nome, { doCadastro: true }) }));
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
        if (lista.tv && lista.tv.pol) {
            const notas = catalogo
                .map(p => ({ p, nota: notaTv(lista, p.pecas) }))
                .filter(x => x.nota > 0)
                .sort((a, b) => b.nota - a.nota || b.p.estoque - a.p.estoque);
            const modelo = notas.map(x => x.p);
            // Certeza só quando o código bateu; por marca e polegadas é o mais parecido.
            const aproximado = notas.length > 0 && notas[0].nota < 4;
            const cores = modelo.length
                ? [{ chave: '', rotulo: '', produto: resumo(modelo[0]), candidatos: modelo.slice(0, 4).map(p => resumo(p)) }]
                : [];
            return { nome, modelo: modelo.slice(0, 8).map(p => resumo(p)), cores, corDaLista: false, aproximado };
        }
        let modelo = catalogo
            .filter(p => casaModelo(lista, p.pecas))
            .map(p => ({ p, peso: pesoDaDiferenca(lista, p.pecas) }))
            // Empate: o que tem mais palavras da lista ("PORTÁTIL HISENSE" para
            // "AR CONDICIONADO PORTÁTIL HISENSE"), só então o de mais estoque.
            .sort((a, b) => a.peso - b.peso || afinidade(lista, b.p.pecas) - afinidade(lista, a.p.pecas) || b.p.estoque - a.p.estoque)
            .map(x => x.p);
        let aproximado = false;
        if (!modelo.length) {
            // 2ª tentativa (eletrodoméstico, áudio, relógio...): por pontos.
            modelo = catalogo
                .map(p => ({ p, nota: notaSolta(lista, p.pecas) }))
                .filter(x => x.nota > 0)
                .sort((a, b) => b.nota - a.nota || pesoDaDiferenca(lista, a.p.pecas) - pesoDaDiferenca(lista, b.p.pecas) || b.p.estoque - a.p.estoque)
                .map(x => x.p);
            aproximado = modelo.length > 0;
        }

        // Nome sem modelo ("Capa silicone") que casa com produtos de modelos
        // diferentes (capinha do iPhone 11, 13, 14...): não dá para dizer qual.
        if (modelo.length > 1 && !lista.modelo.some(p => /\d/.test(p))) {
            const modelos = new Set(modelo.map(p => p.pecas.digitos.slice().sort().join('|')));
            // Se algum serve sem número a mais ("ECHO DOT" para "Echo Dot"), é ele.
            const algumSemNumero = modelo.some(p => !p.pecas.digitos.length);
            if (modelos.size > 1 && !algumSemNumero) {
                return { nome, modelo: modelo.slice(0, 8).map(p => resumo(p)), cores: [], corDaLista: false, aproximado: true, ambiguo: true };
            }
        }

        // Cor só separa quando o cadastro tem cor: "PLAYSTATION 5 (... BRANCO)"
        // casa com "PLAYSTATION 5 (SONY)", que não diz cor nenhuma.
        const cadastroTemCor = modelo.some(p => p.pecas.cores.length);
        const corDaLista = lista.cores.length > 0 && cadastroTemCor;
        const coresAlvo = corDaLista
            ? lista.cores
            : [...new Set(modelo.flatMap(p => p.pecas.cores.slice(0, 1)))].slice(0, 4);

        const cores = coresAlvo.map(cor => {
            const ensinado = vinculoEnsinado(semCor, cor);
            const excluidos = ensinado && Array.isArray(ensinado.excluidos) ? ensinado.excluidos.map(String) : [];
            let daCor = modelo.filter(p => p.pecas.cores.includes(cor) && !excluidos.includes(String(p.id)));
            let produto = daCor[0] ? resumo(daCor[0]) : null;
            // Seminovo: cada aparelho tem cadastro próprio ("... BATERIA 87%"). O
            // estoque da cor é a soma das unidades seminovas; o nome mostrado é o
            // da bateria mais próxima da lista.
            const unidades = lista.seminovo ? daCor.filter(p => p.pecas.seminovo) : [];
            if (unidades.length) {
                const alvo = lista.bateria;
                unidades.sort((a, b) => (b.estoque > 0) - (a.estoque > 0) ||
                    (alvo ? Math.abs(a.pecas.bateria - alvo) - Math.abs(b.pecas.bateria - alvo) : 0));
                daCor = unidades;
                const soma = unidades.reduce((t, p) => t + p.estoque, 0);
                produto = {
                    ...resumo(unidades[0]), estoque: soma,
                    unidades: unidades.filter(p => p.estoque > 0).length,
                    // Os aparelhos que entram na soma, para o detalhe mostrar um por um.
                    lista: unidades.slice(0, 6).map(p => resumo(p)),
                };
            }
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
        return { nome, modelo: modelo.slice(0, 8).map(p => resumo(p)), cores, corDaLista, aproximado };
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
