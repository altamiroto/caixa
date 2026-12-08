/*
 * Modo Profissional de Catálogo (ProCatalog)
 * ------------------------------------------
 * Cria catálogos visuais em alta resolução (PNG 2x via Canvas 2D) quando há
 * 2 ou mais produtos na Calculadora, no Estoque (GestãoClick) ou em Listas,
 * com busca automática de fotos, preços calculados, temas profissionais,
 * logomarca da loja, paginação automática e atalho para abrir já preenchido
 * no Gerador de Catálogos completo (/geradorcatalogo/).
 */
(function (global) {
    'use strict';

    const API_URL =
        (typeof window !== 'undefined' && window.location && window.location.hostname === 'caixa-kal3.vercel.app')
            ? '/api/product-images'
            : 'https://caixa-kal3.vercel.app/api/product-images';

    const PREFS_KEY = 'pro_catalog_prefs_v1';
    const STUDIO_LOGO_KEY = 'calc_img_studio_v1';
    const HANDOFF_KEY = 'gc:handoff_v1';
    const CONCORRENCIA = 3;
    const MAX_CANDIDATAS = 8;

    const FORMATS = {
        stories: { id: 'stories', label: 'Stories (9:16)', w: 1080, h: 1920 },
        feed: { id: 'feed', label: 'Feed (4:5)', w: 1080, h: 1350 },
        quadrado: { id: 'quadrado', label: 'Quadrado (1:1)', w: 1080, h: 1080 },
    };

    const THEMES = [
        {
            id: 'noite',
            name: 'Noite Executivo',
            dark: true,
            bgTop: '#0b1220',
            bgBottom: '#16233d',
            glow: 'rgba(56, 189, 248, 0.16)',
            cardBg: '#121c30',
            cardBorder: 'rgba(148, 163, 184, 0.22)',
            photoBg: '#ffffff',
            ink: '#f8fafc',
            muted: '#94a3b8',
            accent: '#38bdf8',
            pillBg: 'rgba(56, 189, 248, 0.16)',
            pillInk: '#7dd3fc',
            boxBg: '#16a34a',
            boxInk: '#ffffff',
            cardBoxBg: '#0284c7',
            cardBoxInk: '#ffffff',
            priceInk: '#4ade80',
            subPriceInk: '#cbd5e1',
            headerEyebrowBg: 'rgba(56, 189, 248, 0.18)',
            headerEyebrowInk: '#7dd3fc',
        },
        {
            id: 'limpo',
            name: 'Estúdio Claro',
            dark: false,
            bgTop: '#f5f7fb',
            bgBottom: '#e9eef6',
            glow: 'rgba(21, 128, 61, 0.08)',
            cardBg: '#ffffff',
            cardBorder: 'rgba(15, 23, 42, 0.10)',
            photoBg: '#f8fafc',
            ink: '#0f172a',
            muted: '#64748b',
            accent: '#15803d',
            pillBg: '#e2e8f0',
            pillInk: '#334155',
            boxBg: '#15803d',
            boxInk: '#ffffff',
            cardBoxBg: '#1d4ed8',
            cardBoxInk: '#ffffff',
            priceInk: '#15803d',
            subPriceInk: '#475569',
            headerEyebrowBg: 'rgba(21, 128, 61, 0.12)',
            headerEyebrowInk: '#166534',
        },
        {
            id: 'grafite',
            name: 'Grafite Premium',
            dark: true,
            bgTop: '#111317',
            bgBottom: '#1c2028',
            glow: 'rgba(34, 197, 94, 0.14)',
            cardBg: '#181c23',
            cardBorder: 'rgba(255, 255, 255, 0.12)',
            photoBg: '#ffffff',
            ink: '#f9fafb',
            muted: '#9ca3af',
            accent: '#22c55e',
            pillBg: 'rgba(255, 255, 255, 0.10)',
            pillInk: '#e5e7eb',
            boxBg: '#16a34a',
            boxInk: '#ffffff',
            cardBoxBg: '#2563eb',
            cardBoxInk: '#ffffff',
            priceInk: '#4ade80',
            subPriceInk: '#d1d5db',
            headerEyebrowBg: 'rgba(34, 197, 94, 0.18)',
            headerEyebrowInk: '#86efac',
        },
        {
            id: 'royal',
            name: 'Azul Royal',
            dark: true,
            bgTop: '#0a1c42',
            bgBottom: '#15377d',
            glow: 'rgba(96, 165, 250, 0.22)',
            cardBg: '#ffffff',
            cardBorder: 'rgba(15, 23, 42, 0.08)',
            photoBg: '#f8fafc',
            ink: '#0f172a',
            muted: '#64748b',
            headerInk: '#ffffff',
            headerMuted: '#bfdbfe',
            accent: '#3b82f6',
            pillBg: '#dbeafe',
            pillInk: '#1e40af',
            boxBg: '#1d4ed8',
            boxInk: '#ffffff',
            cardBoxBg: '#0f172a',
            cardBoxInk: '#ffffff',
            priceInk: '#1d4ed8',
            subPriceInk: '#475569',
            headerEyebrowBg: 'rgba(255, 255, 255, 0.16)',
            headerEyebrowInk: '#e0f2fe',
        },
        {
            id: 'esmeralda',
            name: 'Esmeralda',
            dark: true,
            bgTop: '#06261c',
            bgBottom: '#0e4735',
            glow: 'rgba(52, 211, 153, 0.20)',
            cardBg: '#ffffff',
            cardBorder: 'rgba(6, 78, 59, 0.12)',
            photoBg: '#f8fafc',
            ink: '#064e3b',
            muted: '#4b5563',
            headerInk: '#ffffff',
            headerMuted: '#a7f3d0',
            accent: '#10b981',
            pillBg: '#d1fae5',
            pillInk: '#065f46',
            boxBg: '#059669',
            boxInk: '#ffffff',
            cardBoxBg: '#0f172a',
            cardBoxInk: '#ffffff',
            priceInk: '#047857',
            subPriceInk: '#4b5563',
            headerEyebrowBg: 'rgba(255, 255, 255, 0.15)',
            headerEyebrowInk: '#d1fae5',
        },
        {
            id: 'terracota',
            name: 'Vitrine Quente',
            dark: false,
            bgTop: '#fbf6f0',
            bgBottom: '#f2e6d8',
            glow: 'rgba(194, 65, 12, 0.10)',
            cardBg: '#ffffff',
            cardBorder: 'rgba(120, 53, 15, 0.12)',
            photoBg: '#fffaf5',
            ink: '#1c1917',
            muted: '#78716c',
            accent: '#c2410c',
            pillBg: '#ffedd5',
            pillInk: '#9a3412',
            boxBg: '#c2410c',
            boxInk: '#ffffff',
            cardBoxBg: '#1c1917',
            cardBoxInk: '#ffffff',
            priceInk: '#c2410c',
            subPriceInk: '#57534e',
            headerEyebrowBg: 'rgba(194, 65, 12, 0.13)',
            headerEyebrowInk: '#9a3412',
        },
        {
            id: 'roxo',
            name: 'Tech Violet',
            dark: true,
            bgTop: '#150d29',
            bgBottom: '#2b1654',
            glow: 'rgba(192, 132, 252, 0.22)',
            cardBg: '#1e1338',
            cardBorder: 'rgba(192, 132, 252, 0.24)',
            photoBg: '#ffffff',
            ink: '#faf5ff',
            muted: '#c4b5fd',
            accent: '#a855f7',
            pillBg: 'rgba(168, 85, 247, 0.22)',
            pillInk: '#e9d5ff',
            boxBg: '#9333ea',
            boxInk: '#ffffff',
            cardBoxBg: '#db2777',
            cardBoxInk: '#ffffff',
            priceInk: '#e879f9',
            subPriceInk: '#ddd6fe',
            headerEyebrowBg: 'rgba(168, 85, 247, 0.24)',
            headerEyebrowInk: '#f3e8ff',
        },
        {
            id: 'ouro',
            name: 'Black & Gold',
            dark: true,
            bgTop: '#0b0b0d',
            bgBottom: '#191714',
            glow: 'rgba(212, 162, 56, 0.20)',
            cardBg: '#151412',
            cardBorder: 'rgba(212, 162, 56, 0.34)',
            photoBg: '#ffffff',
            ink: '#faf7f0',
            muted: '#b5aa94',
            accent: '#d4a238',
            pillBg: 'rgba(212, 162, 56, 0.18)',
            pillInk: '#f5d78e',
            boxBg: '#d4a238',
            boxInk: '#111111',
            cardBoxBg: '#f5f0e4',
            cardBoxInk: '#111111',
            priceInk: '#f5cb5c',
            subPriceInk: '#d6cbb8',
            headerEyebrowBg: 'rgba(212, 162, 56, 0.20)',
            headerEyebrowInk: '#f5d78e',
        },
    ];

    const COLOR_MAP = {
        preto: 'Preto', preta: 'Preto', black: 'Preto',
        branco: 'Branco', branca: 'Branco', white: 'Branco',
        azul: 'Azul', blue: 'Azul', verde: 'Verde', green: 'Verde',
        roxo: 'Roxo', roxa: 'Roxo', purple: 'Roxo', lilas: 'Lilás', lavanda: 'Lavanda',
        rosa: 'Rosa', pink: 'Rosa', vermelho: 'Vermelho', vermelha: 'Vermelho', red: 'Vermelho',
        laranja: 'Laranja', orange: 'Laranja', amarelo: 'Amarelo', amarela: 'Amarelo',
        dourado: 'Dourado', dourada: 'Dourado', gold: 'Dourado',
        prata: 'Prata', silver: 'Prata', cinza: 'Cinza', gray: 'Cinza', grey: 'Cinza',
        grafite: 'Grafite', titanio: 'Titânio', titanium: 'Titânio',
        deserto: 'Desert Titanium', desert: 'Desert Titanium',
        estelar: 'Estelar', starlight: 'Estelar', 'meia-noite': 'Meia-noite', midnight: 'Meia-noite',
        bege: 'Bege', creme: 'Creme', marrom: 'Marrom', vinho: 'Vinho', coral: 'Coral', menta: 'Menta',
    };

    const BOX_SHAPES = {
        suave: 12,
        reto: 4,
        capsula: 999,
    };

    const DEFAULT_PREFS = {
        theme: 'noite',
        format: 'stories',
        colsPref: 'auto',
        showPhotos: true,
        orderPrices: 'avista', // 'avista' | 'cartao'
        boxTarget: 'avista',   // 'avista' | 'cartao' | 'nenhum'
        boxShape: 'suave',     // 'suave' | 'reto' | 'capsula'
        cardMode: 'parcelas',  // 'parcelas' | 'total'
        showInstallmentTotal: true,
        smallerCents: true,
        showLogo: true,
        showDate: true,
        signature: '',
        subtitle: '',
        lineSuffix: '',
    };

    const _searchCache = new Map();
    const _imgBitmapCache = new Map(); // url -> HTMLCanvasElement (trimmed)

    let _injected = false;
    let _token = 0;
    let _pickerIdx = -1;
    let _photoSearchToken = 0;
    let _stageZoom = 1;
    let _zoomState = { open: false, pageIdx: 0, mode: 'fit', scale: 1, canvas: null, logicalW: 1080, logicalH: 1920 };
    let _state = null;

    // ───────────────────────── utilidades puras ─────────────────────────

    function _esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function _stripEmoji(str) {
        let s = String(str || '').trim();
        try {
            s = s.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ');
        } catch (e) {}
        return s.replace(/[*_`~|>]+/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function _parseBrNumber(raw) {
        if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
        let s = String(raw || '').trim()
            .replace(/R\$/gi, '')
            .replace(/[*_`~()\[\]]+/g, '')
            .replace(/[.,;:\s]+$/g, '')
            .trim();
        if (!s) return null;
        // Remove separador de milhar com espaço ("1 299,00" -> "1299,00")
        s = s.replace(/(\d)\s+(?=\d{3}(?:[.,]\d{1,2})?$)/g, '$1');
        let norm = s;
        if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(norm)) {
            norm = norm.replace(/\./g, '').replace(',', '.');
        } else if (/^\d{1,3}(\.\d{3})+\.\d{1,2}$/.test(norm)) {
            // Ex.: "1.090.00" (ponto no lugar da vírgula dos centavos)
            const lastDot = norm.lastIndexOf('.');
            norm = norm.slice(0, lastDot).replace(/\./g, '') + '.' + norm.slice(lastDot + 1);
        } else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(norm)) {
            // Ex.: "1,090.00" (formato US)
            norm = norm.replace(/,/g, '');
        } else if (/^\d+,\d{1,2}$/.test(norm)) {
            norm = norm.replace(',', '.');
        } else if (/^\d{1,3}(,\d{3})+$/.test(norm)) {
            norm = norm.replace(/,/g, '');
        }
        const n = Number(norm);
        return Number.isFinite(n) && n > 0 ? n : null;
    }

    function _itemHasPrice(item) {
        if (!item) return false;
        return Boolean(item.cashPrice || item.cardPrice || (item.installments && item.installments.length));
    }

    function _extractColorFromName(name) {
        const clean = _stripEmoji(name);
        // 1) Padrão explícito "... - Cor" no final ou antes de parêntese
        const dashMatch = clean.match(/\s[-–—]\s([A-Za-zÀ-ÿ\s/]{2,32}?)(?:\s*\(|$)/);
        if (dashMatch) {
            const cand = dashMatch[1].trim();
            const norm = cand.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            const firstWord = norm.split(/[\s/]+/)[0];
            if (COLOR_MAP[norm] || COLOR_MAP[firstWord]) {
                const stripped = clean.replace(dashMatch[0], dashMatch[0].endsWith('(') ? ' (' : '').replace(/\s+/g, ' ').trim();
                return { cleanName: stripped || clean, color: cand };
            }
        }
        // 2) Cor no final sem hífen (ex.: "iPhone 14 128gb Branco", "iPhone 16 Pro 256gb Desert Titanium")
        const words = clean.split(/\s+/);
        if (words.length >= 2) {
            const normW = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z-]/g, '');
            const last1 = normW(words[words.length - 1]);
            const last2 = words.length >= 3 ? normW(words[words.length - 2]) : '';
            if (last2 && COLOR_MAP[last2] && COLOR_MAP[last1]) {
                return {
                    cleanName: words.slice(0, -2).join(' ').trim(),
                    color: words.slice(-2).join(' ').trim(),
                };
            }
            if (COLOR_MAP[last1]) {
                return {
                    cleanName: words.slice(0, -1).join(' ').trim(),
                    color: words[words.length - 1].trim(),
                };
            }
        }
        return { cleanName: clean, color: '' };
    }

    function normalizeItem(raw) {
        const obj = typeof raw === 'string' ? { name: raw, rawText: raw } : (raw && typeof raw === 'object' ? raw : {});
        const rawText = String(obj.rawText || obj.caption || '').trim();
        let name = _stripEmoji(obj.name || obj.produto || rawText.split('\n')[0] || 'Produto');
        // Remove preço solto no final do nome
        name = name
            .replace(/\bR\$\s*\d[\d.,]*(?:\s*\([^)]*\))?/gi, ' ')
            .replace(/\s*[-–—]\s*\d{3,5}(?:[.,]\d{2})?\s*$/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        let color = String(obj.color || '').trim();
        if (!color) {
            const ext = _extractColorFromName(name);
            name = ext.cleanName;
            color = ext.color;
        }
        // Limpa observações longas entre parênteses só para busca de foto; guarda nota curta separada
        let note = String(obj.note || '').trim();
        const parenMatch = name.match(/\(([^)]{4,80})\)\s*$/);
        if (parenMatch && !note) {
            note = parenMatch[1].trim();
            name = name.slice(0, parenMatch.index).trim();
        }

        let cashPrice = _parseBrNumber(obj.cashPrice);
        let cardPrice = _parseBrNumber(obj.cardPrice);
        let installmentCount = Number.isInteger(Number(obj.installmentCount)) && Number(obj.installmentCount) > 0
            ? Number(obj.installmentCount)
            : null;
        let installmentValue = _parseBrNumber(obj.installmentValue);
        const entryValue = _parseBrNumber(obj.entryValue) || 0;
        let lineSuffix = String(obj.lineSuffix || '').trim();

        const instMap = new Map();
        const addInst = (count, value, total) => {
            const c = Number(count);
            if (!Number.isInteger(c) || c < 1 || c > 24) return;
            const v = _parseBrNumber(value);
            const t = _parseBrNumber(total);
            if (!v && !t) return;
            const finalVal = v || Math.round((Math.max(0, t - entryValue) / c) * 100) / 100;
            const finalTot = t || Math.round((entryValue + finalVal * c) * 100) / 100;
            instMap.set(c, { count: c, value: finalVal, total: finalTot });
        };

        if (Array.isArray(obj.installments)) {
            for (const row of obj.installments) {
                if (row && typeof row === 'object') {
                    addInst(row.count, row.value, row.total);
                }
            }
        }

        // Se vier apenas rawText (ex.: Listas), extrai à vista e TODAS as linhas de parcelamento + texto no final
        if (rawText && !cashPrice && !cardPrice && !installmentValue && instMap.size === 0) {
            const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            for (const rawLine of lines) {
                // Remove formatação WhatsApp (*, _, `, ~) antes de casar valores (ex.: "12x de *R$ 145,00*")
                const line = rawLine.replace(/[*_`~]+/g, '').trim();
                const parcM = line.match(/(\d{1,2})\s*(?:x|parcelas?)\s*(?:de\s*)?(?:R\$\s*)?([\d.,]+)/i);
                if (parcM) {
                    const qtd = Number(parcM[1]);
                    const val = _parseBrNumber(parcM[2]);
                    if (qtd >= 1 && qtd <= 24 && val) {
                        const afterVal = line.slice((parcM.index || 0) + parcM[0].length);
                        const totM = afterVal.match(/^\s*\(\s*(?:R\$\s*)?([\d.,]+)\s*\)/i);
                        const tot = (totM && _parseBrNumber(totM[1])) || Math.round(qtd * val * 100) / 100;
                        addInst(qtd, val, tot);
                        const trailing = (totM ? afterVal.slice(totM[0].length) : afterVal)
                            .replace(/^[\s\-–—·|]+/, '')
                            .trim();
                        if (trailing && !lineSuffix && trailing.length <= 48) {
                            lineSuffix = _stripEmoji(trailing);
                        }
                        continue;
                    }
                }
                const hasCashWord = /\b(?:dinheiro|pix|à\s*vista|a\s*vista|vista)\b/i.test(line);
                if (hasCashWord) {
                    const cashRs = line.match(/R\$\s*([\d.,]+)/i);
                    const cashDirect = line.match(/\b(?:dinheiro|pix|à\s*vista|a\s*vista|vista)\b[^0-9R$]*R?\$?\s*([\d.,]+)/i);
                    const v = _parseBrNumber((cashRs && cashRs[1]) || (cashDirect && cashDirect[1]));
                    if (v) { cashPrice = v; continue; }
                }
                const cartaoTotalM = line.match(/R\$\s*([\d.,]+)\s*\(\s*(\d{1,2})x\s*\)/i);
                if (cartaoTotalM) {
                    const tot = _parseBrNumber(cartaoTotalM[1]);
                    const qtd = Number(cartaoTotalM[2]);
                    if (tot && qtd >= 1) {
                        addInst(qtd, null, tot);
                        continue;
                    }
                }
            }
            if (!cashPrice && !cardPrice && instMap.size === 0) {
                const cleanRaw = rawText.replace(/[*_`~]+/g, '');
                const anyPrice = cleanRaw.match(/R\$\s*([\d.,]+)/i)
                    || cleanRaw.match(/\b(?:valor|pre[çc]o|por)\s*:?\s*(?:R\$\s*)?(\d{1,3}(?:[.\s]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i)
                    || cleanRaw.match(/[-–—:]\s*(\d{1,3}(?:[.\s]\d{3})+(?:[.,]\d{1,2})?|\d{3,6}(?:[.,]\d{1,2})?)\s*[.,;]*$/m);
                if (anyPrice) cashPrice = _parseBrNumber(anyPrice[1]);
            }
        }

        if (installmentCount && (installmentValue || cardPrice)) {
            addInst(installmentCount, installmentValue, cardPrice);
        }

        const installments = Array.from(instMap.values()).sort((a, b) => a.count - b.count);
        if (installments.length) {
            const top = installments[installments.length - 1];
            if (!installmentCount) installmentCount = top.count;
            if (!installmentValue) installmentValue = top.value;
            if (!cardPrice) cardPrice = top.total;
        } else if (installmentCount && installmentValue && !cardPrice) {
            cardPrice = Math.round((entryValue + installmentCount * installmentValue) * 100) / 100;
        } else if (installmentCount && cardPrice && !installmentValue) {
            installmentValue = Math.round((Math.max(0, cardPrice - entryValue) / installmentCount) * 100) / 100;
        }

        const searchQuery = [name, color].filter(Boolean).join(' ').trim();
        const visualId = _visualIdentity(name, color);

        return {
            name: name || 'Produto',
            color,
            note,
            cashPrice,
            cardPrice,
            installmentCount,
            installmentValue,
            installments,
            entryValue,
            lineSuffix,
            rawText,
            searchQuery,
            visualId,
            candidates: [],
            photoIndex: -1,
            photoUrl: '',
            photoCanvas: null,
            photoState: 'pending', // 'pending' | 'ready' | 'none' | 'error'
            customPhoto: false,
        };
    }

    function resolveItemInstallments(item, selectedInstallments) {
        const list = Array.isArray(item && item.installments) ? item.installments : [];
        if (!list.length) return [];
        if (Array.isArray(selectedInstallments)) {
            const selSet = new Set(selectedInstallments.map(Number));
            return list.filter((row) => selSet.has(row.count)).sort((a, b) => a.count - b.count);
        }
        return list.slice().sort((a, b) => a.count - b.count);
    }

    function _visualIdentity(name, color) {
        const base = String(name || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/\b\d+\s*\/\s*\d+\s*(?:gb|tb)?\b/g, ' ')
            .replace(/\b\d+\s*(?:gb|tb)\b/g, ' ')
            .replace(/\b(?:64|128|256|512|1024)\b/g, ' ')
            .replace(/[-–—/]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        const c = String(color || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
        return `${base} | ${c}`.trim();
    }

    function computeGrid(count, formatId, colsPref) {
        const n = Math.max(1, Number(count) || 1);
        const fmt = FORMATS[formatId] || FORMATS.stories;
        const isTall = fmt.h > fmt.w * 1.45;
        const isSquare = fmt.h === fmt.w;

        let cols = 2;
        let rows = 2;

        if (colsPref === '2' || colsPref === '3') {
            cols = Number(colsPref);
            if (isTall) rows = cols === 2 ? Math.min(4, Math.max(2, Math.ceil(n / 2))) : Math.min(4, Math.max(2, Math.ceil(n / 3)));
            else if (isSquare) rows = Math.min(cols === 2 ? 2 : 3, Math.max(1, Math.ceil(n / cols)));
            else rows = Math.min(cols === 2 ? 3 : 3, Math.max(1, Math.ceil(n / cols)));
        } else if (isTall) {
            if (n <= 2) { cols = 1; rows = 2; }
            else if (n === 3) { cols = 1; rows = 3; }
            else if (n === 4) { cols = 2; rows = 2; }
            else if (n <= 6) { cols = 2; rows = 3; }
            else if (n <= 8) { cols = 2; rows = 4; }
            else if (n <= 9) { cols = 3; rows = 3; }
            else { cols = 3; rows = 4; }
        } else if (isSquare) {
            if (n <= 2) { cols = 2; rows = 1; }
            else if (n <= 4) { cols = 2; rows = 2; }
            else if (n <= 6) { cols = 3; rows = 2; }
            else { cols = 3; rows = 3; }
        } else {
            // Feed 4:5
            if (n <= 2) { cols = 2; rows = 1; }
            else if (n <= 4) { cols = 2; rows = 2; }
            else if (n <= 6) { cols = 2; rows = 3; }
            else { cols = 3; rows = 3; }
        }

        const perPage = Math.max(1, cols * rows);
        const pages = Math.max(1, Math.ceil(n / perPage));
        return { cols, rows, perPage, pages };
    }

    function _fmtMoney(val) {
        const num = Number(val);
        if (!Number.isFinite(num)) return { int: '0', dec: '' };
        const fixed = num.toFixed(2);
        const [intPart, decPart] = fixed.split('.');
        const intFmt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        return { int: intFmt, dec: decPart === '00' ? ',00' : `,${decPart}`, full: `${intFmt},${decPart}` };
    }

    function _todayBr() {
        const d = new Date();
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yy = String(d.getFullYear());
        return `${dd}/${mm}/${yy}`;
    }

    function buildGeneratorText(title, items, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const selectedInstallments = Array.isArray(opts.selectedInstallments) ? opts.selectedInstallments : null;
        const safeTitle = String(title || 'CATÁLOGO DE PRODUTOS').trim();
        const d = new Date();
        const dataCurta = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
        const out = [`📢 *${safeTitle} (${dataCurta})*`, ''];
        for (const it of items) {
            const cab = it.color ? `📱 *${it.name}* - ${it.color}` : `📱 *${it.name}*`;
            out.push(cab);
            const activeInst = resolveItemInstallments(it, selectedInstallments);
            const chosen = activeInst.length ? activeInst[activeInst.length - 1] : null;
            if (chosen) {
                const totFmt = _fmtMoney(chosen.total).full;
                const parcFmt = _fmtMoney(chosen.value).full;
                out.push(`💳 ${chosen.count} parcelas de R$ ${parcFmt} (R$ ${totFmt})`);
            } else if (!selectedInstallments && it.installmentCount && it.cardPrice) {
                const totFmt = _fmtMoney(it.cardPrice).full;
                if (it.installmentValue) {
                    const parcFmt = _fmtMoney(it.installmentValue).full;
                    out.push(`💳 ${it.installmentCount} parcelas de R$ ${parcFmt} (R$ ${totFmt})`);
                } else {
                    out.push(`R$ ${totFmt} (${it.installmentCount}x)`);
                }
            } else if (!selectedInstallments && it.cardPrice) {
                out.push(`R$ ${_fmtMoney(it.cardPrice).full} (Cartão)`);
            }
            if (it.cashPrice) {
                out.push(`R$ ${_fmtMoney(it.cashPrice).full} (Dinheiro)`);
            }
            out.push('');
        }
        return out.join('\n').trim();
    }

    // ───────────────────────── preferências e logo ─────────────────────────

    function _loadPrefs() {
        try {
            const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
            return Object.assign({}, DEFAULT_PREFS, raw && typeof raw === 'object' ? raw : {});
        } catch (e) {
            return Object.assign({}, DEFAULT_PREFS);
        }
    }

    function _savePrefs(prefs) {
        try {
            localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        } catch (e) {}
    }

    function _loadSavedLogo() {
        try {
            const raw = JSON.parse(localStorage.getItem(STUDIO_LOGO_KEY) || '{}');
            if (raw && typeof raw.logoDataUrl === 'string' && raw.logoDataUrl.startsWith('data:image/')) {
                return raw.logoDataUrl;
            }
        } catch (e) {}
        return '';
    }

    function _saveLogoDataUrl(dataUrl) {
        try {
            const prev = JSON.parse(localStorage.getItem(STUDIO_LOGO_KEY) || '{}');
            const next = Object.assign({}, prev && typeof prev === 'object' ? prev : {}, { logoDataUrl: dataUrl });
            localStorage.setItem(STUDIO_LOGO_KEY, JSON.stringify(next));
        } catch (e) {}
    }

    // ───────────────────────── busca e preparo de fotos ─────────────────────────

    function _proxyUrl(rawUrl, fallbackUrl) {
        const p = new URLSearchParams();
        p.set('proxyUrl', rawUrl);
        if (fallbackUrl) p.set('fallbackUrl', fallbackUrl);
        return `${API_URL}?${p.toString()}`;
    }

    async function _searchImagesRaw({ query, baseModel = '', color = '', forceLive = false, forceRefresh = false, max = MAX_CANDIDATAS }) {
        const cleanQ = String(query || '').trim();
        if (cleanQ.length < 2) return { images: [], canEnrichLive: false };
        const cacheKey = `${forceLive ? 'live:' : ''}${cleanQ.toLowerCase()}|${String(color || '').toLowerCase()}`;
        if (!forceRefresh && !forceLive && _searchCache.has(cacheKey)) {
            const hit = _searchCache.get(cacheKey);
            return { images: hit.images.slice(0, max), canEnrichLive: hit.canEnrichLive };
        }
        const payload = JSON.stringify({
            productName: cleanQ,
            query: cleanQ,
            baseModel: baseModel || '',
            color: color || '',
            rawName: cleanQ,
            includeBase64: false,
            source: 'all',
            forceLive: Boolean(forceLive),
        });

        const callApi = async () => {
            const resp = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload,
            });
            const data = await resp.json().catch(() => ({}));
            return { resp, data };
        };

        let { resp, data } = await callApi();
        const isTimeoutEmpty = (r, d) => {
            const imgs = Array.isArray(d && d.images) ? d.images : [];
            if (imgs.length > 0) return false;
            if (r.status === 503 || r.status === 504) return true;
            return /timeout|timed\s*out|esgotad|ocupad/i.test(String((d && d.error) || ''));
        };
        if (isTimeoutEmpty(resp, data)) {
            await new Promise((r) => setTimeout(r, 1400));
            ({ resp, data } = await callApi());
        }
        if (!resp.ok) {
            throw new Error((data && data.error) || `Erro HTTP ${resp.status}`);
        }
        const provider = String((data && data.provider) || '').toLowerCase();
        const isLive = Boolean(provider && provider !== 'catalog');
        const list = (Array.isArray(data && data.images) ? data.images : [])
            .filter((i) => i && typeof i.url === 'string' && /^https?:\/\//i.test(i.url))
            .map((i) => ({
                url: i.url,
                fallbackUrl: typeof i.fallbackUrl === 'string' ? i.fallbackUrl : '',
                domain: typeof i.domain === 'string' ? i.domain : '',
                external: isLive && i.domain !== 'catálogo' && i.domain !== 'loja',
            }));
        const canEnrichLive = Boolean(data && data.canEnrichLive);
        if (list.length) _searchCache.set(cacheKey, { images: list, canEnrichLive });
        return { images: list.slice(0, max), canEnrichLive };
    }

    async function _searchCandidatesForItem(item, forceRefresh) {
        try {
            const r = await _searchImagesRaw({
                query: item.searchQuery,
                baseModel: item.name,
                color: item.color || '',
                forceLive: false,
                forceRefresh,
                max: MAX_CANDIDATAS,
            });
            return r.images;
        } catch (e) {
            return [];
        }
    }

    async function _fetchImageBlob(url, fallbackUrl) {
        const tryFetch = async (target, timeoutMs) => {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), timeoutMs);
            try {
                const resp = await fetch(target, { mode: 'cors', referrerPolicy: 'no-referrer', signal: ctrl.signal });
                if (!resp.ok) return null;
                const blob = await resp.blob();
                if (!blob || blob.size === 0 || !String(blob.type || '').startsWith('image/')) return null;
                return blob;
            } catch (e) {
                return null;
            } finally {
                clearTimeout(timer);
            }
        };
        const direct = await tryFetch(url, 4500);
        if (direct) return direct;
        const proxied = await tryFetch(_proxyUrl(url, fallbackUrl), 8500);
        if (proxied) return proxied;
        if (fallbackUrl && fallbackUrl !== url) {
            const fb = await tryFetch(fallbackUrl, 4500);
            if (fb) return fb;
        }
        throw new Error('Imagem indisponível');
    }

    function _decodeImage(blobOrDataUrl) {
        return new Promise((resolve, reject) => {
            const isDataUrl = typeof blobOrDataUrl === 'string';
            const src = isDataUrl ? blobOrDataUrl : URL.createObjectURL(blobOrDataUrl);
            const img = new Image();
            img.onload = () => {
                if (!isDataUrl) URL.revokeObjectURL(src);
                resolve(img);
            };
            img.onerror = () => {
                if (!isDataUrl) URL.revokeObjectURL(src);
                reject(new Error('Falha ao decodificar imagem'));
            };
            img.src = src;
        });
    }

    function _trimWhiteBorders(img) {
        const maxSide = 760;
        const iw = img.naturalWidth || img.width || 400;
        const ih = img.naturalHeight || img.height || 400;
        const scale = Math.min(1, maxSide / Math.max(iw, ih));
        const w = Math.max(1, Math.round(iw * scale));
        const h = Math.max(1, Math.round(ih * scale));

        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        try {
            const data = ctx.getImageData(0, 0, w, h).data;
            for (let y = 0; y < h; y += 2) {
                for (let x = 0; x < w; x += 2) {
                    const i = (y * w + x) * 4;
                    if (data[i] < 238 || data[i + 1] < 238 || data[i + 2] < 238) {
                        if (x < x0) x0 = x;
                        if (x > x1) x1 = x;
                        if (y < y0) y0 = y;
                        if (y > y1) y1 = y;
                    }
                }
            }
        } catch (e) {
            return c;
        }
        if (x1 < 0) return c;
        const bw = x1 - x0 + 1;
        const bh = y1 - y0 + 1;
        if (bw * bh > w * h * 0.92 || bw * bh < w * h * 0.02) return c;
        const pad = Math.round(Math.max(bw, bh) * 0.04);
        const ax = Math.max(0, x0 - pad);
        const ay = Math.max(0, y0 - pad);
        const aw = Math.min(w, x1 + pad + 1) - ax;
        const ah = Math.min(h, y1 + pad + 1) - ay;

        const out = document.createElement('canvas');
        out.width = aw;
        out.height = ah;
        out.getContext('2d').drawImage(c, ax, ay, aw, ah, 0, 0, aw, ah);
        c.width = c.height = 0;
        return out;
    }

    async function _loadTrimmedPhoto(url, fallbackUrl) {
        if (_imgBitmapCache.has(url)) return _imgBitmapCache.get(url);
        const blob = await _fetchImageBlob(url, fallbackUrl);
        const img = await _decodeImage(blob);
        const trimmed = _trimWhiteBorders(img);
        _imgBitmapCache.set(url, trimmed);
        return trimmed;
    }

    // ───────────────────────── desenho Canvas 2D ─────────────────────────

    function _roundRect(ctx, x, y, w, h, r) {
        const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
    }

    function _wrapLines(ctx, text, maxWidth, maxLines) {
        const words = String(text || '').trim().split(/\s+/).filter(Boolean);
        if (!words.length) return [];
        const lines = [];
        let cur = '';
        for (let i = 0; i < words.length; i++) {
            const test = cur ? `${cur} ${words[i]}` : words[i];
            if (ctx.measureText(test).width <= maxWidth) {
                cur = test;
            } else {
                if (!cur) {
                    // Palavra única maior que a largura
                    let cut = words[i];
                    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
                    lines.push(`${cut}…`);
                    if (lines.length >= maxLines) return lines;
                } else {
                    lines.push(cur);
                    if (lines.length >= maxLines) {
                        let last = lines[maxLines - 1];
                        while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
                        lines[maxLines - 1] = `${last}…`;
                        return lines;
                    }
                    cur = words[i];
                }
            }
        }
        if (cur) lines.push(cur);
        return lines.slice(0, maxLines);
    }

    function _drawPriceValue(ctx, { prefix, amount, suffix = '', x, y, maxW, fontSize, color, suffixColor = '', smallerCents, align = 'center' }) {
        const fmt = _fmtMoney(amount);
        const fontFamily = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        let sz = fontSize;

        const measure = (s) => {
            const decSz = smallerCents ? Math.round(s * 0.56) : s;
            const prefSz = Math.round(s * 0.56);
            const sufSz = Math.max(10, Math.round(s * 0.50));
            ctx.font = `700 ${prefSz}px ${fontFamily}`;
            const wPref = prefix ? ctx.measureText(prefix).width : 0;
            ctx.font = `900 ${s}px ${fontFamily}`;
            const wInt = ctx.measureText(fmt.int).width;
            ctx.font = `800 ${decSz}px ${fontFamily}`;
            const wDec = ctx.measureText(fmt.dec).width;
            ctx.font = `600 ${sufSz}px ${fontFamily}`;
            const wSuf = suffix ? ctx.measureText(suffix).width : 0;
            return { total: wPref + wInt + wDec + wSuf, wPref, wInt, wDec, wSuf, prefSz, decSz, sufSz };
        };

        let m = measure(sz);
        while (m.total > maxW && sz > 12) {
            sz -= 1;
            m = measure(sz);
        }

        let startX = align === 'center' ? x - m.total / 2 : (align === 'right' ? x - m.total : x);
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';

        if (prefix) {
            ctx.font = `700 ${m.prefSz}px ${fontFamily}`;
            ctx.fillText(prefix, startX, y - (smallerCents ? Math.round(sz * 0.04) : 0));
            startX += m.wPref;
        }
        ctx.font = `900 ${sz}px ${fontFamily}`;
        ctx.fillText(fmt.int, startX, y);
        startX += m.wInt;

        ctx.font = `800 ${m.decSz}px ${fontFamily}`;
        ctx.fillText(fmt.dec, startX, smallerCents ? y - Math.round(sz * 0.24) : y);
        startX += m.wDec;

        if (suffix) {
            ctx.save();
            if (suffixColor) {
                ctx.fillStyle = suffixColor;
            } else {
                ctx.globalAlpha = 0.85;
            }
            ctx.font = `600 ${m.sufSz}px ${fontFamily}`;
            ctx.fillText(suffix, startX, y - (smallerCents ? Math.round(sz * 0.04) : 0));
            ctx.restore();
        }

        return { width: m.total, height: sz };
    }

    function _renderPageCanvas(pageItems, pageIndex, totalPages, opts) {
        const fmt = FORMATS[opts.format] || FORMATS.stories;
        const theme = THEMES.find((t) => t.id === opts.theme) || THEMES[0];
        const dpr = opts.exportScale || 1;
        const W = fmt.w;
        const H = fmt.h;

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        const fontFamily = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

        // 1. Fundo com gradiente suave + brilho radial sutil
        const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
        bgGrad.addColorStop(0, theme.bgTop);
        bgGrad.addColorStop(1, theme.bgBottom);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        const glow1 = ctx.createRadialGradient(W * 0.85, H * 0.06, 20, W * 0.85, H * 0.06, W * 0.72);
        glow1.addColorStop(0, theme.glow);
        glow1.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow1;
        ctx.fillRect(0, 0, W, H);

        const glow2 = ctx.createRadialGradient(W * 0.12, H * 0.94, 20, W * 0.12, H * 0.94, W * 0.65);
        glow2.addColorStop(0, theme.glow);
        glow2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow2;
        ctx.fillRect(0, 0, W, H);

        // 2. Cabeçalho editorial
        const padX = 52;
        const topY = fmt.h >= 1800 ? 64 : 44;
        const headerInk = theme.headerInk || theme.ink;
        const headerMuted = theme.headerMuted || theme.muted;

        // Logo opcional à direita do cabeçalho
        let logoReservedW = 0;
        const hasLogo = Boolean(opts.showLogo && opts.logoImg);
        if (hasLogo) {
            const logoMaxH = fmt.h >= 1800 ? 110 : 88;
            const logoMaxW = 190;
            const lRatio = Math.min(logoMaxW / opts.logoImg.naturalWidth, logoMaxH / opts.logoImg.naturalHeight);
            const lw = Math.round(opts.logoImg.naturalWidth * lRatio);
            const lh = Math.round(opts.logoImg.naturalHeight * lRatio);
            logoReservedW = lw + 24;
            ctx.save();
            _roundRect(ctx, W - padX - lw, topY + 4, lw, lh, 14);
            ctx.clip();
            ctx.drawImage(opts.logoImg, W - padX - lw, topY + 4, lw, lh);
            ctx.restore();
        }

        // Eyebrow pill (data + página)
        const eyebrowParts = ['CATÁLOGO'];
        if (opts.showDate) eyebrowParts.push(_todayBr());
        if (totalPages > 1) eyebrowParts.push(`PÁG. ${pageIndex + 1}/${totalPages}`);
        const eyebrowText = eyebrowParts.join('  ·  ');

        ctx.font = `700 18px ${fontFamily}`;
        const eyW = ctx.measureText(eyebrowText).width + 32;
        const eyH = 34;
        const eyX = hasLogo ? padX : (W - eyW) / 2;
        _roundRect(ctx, eyX, topY, eyW, eyH, 999);
        ctx.fillStyle = theme.headerEyebrowBg;
        ctx.fill();
        ctx.fillStyle = theme.headerEyebrowInk;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(eyebrowText, eyX + 16, topY + eyH / 2 + 1);

        // Título principal
        const titleMaxW = W - padX * 2 - logoReservedW;
        let titleSz = fmt.h >= 1800 ? 54 : 44;
        const rawTitle = (opts.title || 'OFERTAS DO DIA').toUpperCase();
        ctx.font = `900 ${titleSz}px ${fontFamily}`;
        let titleLines = _wrapLines(ctx, rawTitle, titleMaxW, 2);
        while (titleLines.length > 1 && titleSz > 36 && ctx.measureText(rawTitle).width < titleMaxW * 1.35) {
            titleSz -= 2;
            ctx.font = `900 ${titleSz}px ${fontFamily}`;
            titleLines = _wrapLines(ctx, rawTitle, titleMaxW, 2);
        }

        ctx.fillStyle = headerInk;
        ctx.textAlign = hasLogo ? 'left' : 'center';
        ctx.textBaseline = 'top';
        const titleX = hasLogo ? padX : W / 2;
        let cursorY = topY + eyH + 14;
        for (const line of titleLines) {
            ctx.fillText(line, titleX, cursorY);
            cursorY += Math.round(titleSz * 1.12);
        }

        if (opts.subtitle) {
            ctx.font = `500 22px ${fontFamily}`;
            ctx.fillStyle = headerMuted;
            ctx.fillText(opts.subtitle.slice(0, 72), titleX, cursorY + 4);
            cursorY += 34;
        }

        // Filete de destaque
        const barW = 92;
        const barX = hasLogo ? padX : (W - barW) / 2;
        _roundRect(ctx, barX, cursorY + 10, barW, 5, 99);
        ctx.fillStyle = theme.accent;
        ctx.fill();

        const gridTop = cursorY + 34;
        const footerH = opts.signature ? 70 : 44;
        const gridH = H - gridTop - footerH;
        const gridW = W - padX * 2;

        // 3. Grade de cartões (centralizando última linha incompleta)
        const { cols, rows } = opts.grid;
        const gap = cols >= 3 ? 20 : 26;
        const cardW = (gridW - gap * (cols - 1)) / cols;
        const cardH = (gridH - gap * (rows - 1)) / rows;
        const horizontalCard = cols === 1 && cardW > cardH * 1.15 && opts.showPhotos;

        const usedRows = Math.ceil(pageItems.length / cols);
        const extraRowsOffset = usedRows < rows ? ((rows - usedRows) * (cardH + gap)) / 2 : 0;
        const cardBoxes = [];

        for (let i = 0; i < pageItems.length; i++) {
            const item = pageItems[i];
            const row = Math.floor(i / cols);
            const col = i % cols;
            const itemsInThisRow = row === usedRows - 1 ? (pageItems.length - row * cols) : cols;
            const rowWidth = itemsInThisRow * cardW + (itemsInThisRow - 1) * gap;
            const rowStartX = padX + (gridW - rowWidth) / 2;
            const cx = rowStartX + col * (cardW + gap);
            const cy = gridTop + extraRowsOffset + row * (cardH + gap);

            cardBoxes.push({
                localIndex: i,
                itemIndex: pageIndex * opts.grid.perPage + i,
                x: cx,
                y: cy,
                w: cardW,
                h: cardH,
            });

            _drawProductCard(ctx, item, {
                x: cx,
                y: cy,
                w: cardW,
                h: cardH,
                horizontal: horizontalCard,
                theme,
                opts,
                fontFamily,
            });
        }
        canvas._cardBoxes = cardBoxes;
        canvas._logicalW = W;
        canvas._logicalH = H;

        // 4. Rodapé
        const footerY = H - footerH / 2;
        ctx.strokeStyle = theme.dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.10)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, H - footerH + 6);
        ctx.lineTo(W - padX, H - footerH + 6);
        ctx.stroke();

        ctx.textBaseline = 'middle';
        if (opts.signature) {
            ctx.font = `700 22px ${fontFamily}`;
            ctx.fillStyle = headerInk;
            ctx.textAlign = 'center';
            ctx.fillText(opts.signature, W / 2, footerY + 2);
        } else {
            ctx.font = `500 17px ${fontFamily}`;
            ctx.fillStyle = headerMuted;
            ctx.textAlign = 'center';
            ctx.fillText('Valores sujeitos a alteração sem aviso prévio', W / 2, footerY + 2);
        }

        return canvas;
    }

    function _drawProductCard(ctx, item, { x, y, w, h, horizontal, theme, opts, fontFamily }) {
        // Sombra suave + fundo do cartão
        ctx.save();
        ctx.shadowColor = theme.dark ? 'rgba(0, 0, 0, 0.36)' : 'rgba(15, 23, 42, 0.10)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        _roundRect(ctx, x, y, w, h, 22);
        ctx.fillStyle = theme.cardBg;
        ctx.fill();
        ctx.restore();

        _roundRect(ctx, x, y, w, h, 22);
        ctx.strokeStyle = theme.cardBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const innerPad = Math.max(16, Math.round(Math.min(w, h) * 0.055));

        if (horizontal) {
            // Cartão horizontal luxuoso (para 2–3 produtos em 1 coluna no Stories!)
            const photoBoxW = Math.round((w - innerPad * 3) * 0.42);
            const photoBoxH = h - innerPad * 2;
            const photoX = x + innerPad;
            const photoY = y + innerPad;
            _drawPhotoWell(ctx, item, photoX, photoY, photoBoxW, photoBoxH, theme, fontFamily);

            const infoX = photoX + photoBoxW + innerPad;
            const infoW = w - (infoX - x) - innerPad;
            _drawInfoAndPrices(ctx, item, {
                x: infoX,
                y: y + innerPad,
                w: infoW,
                h: h - innerPad * 2,
                align: 'left',
                theme,
                opts,
                fontFamily,
            });
            return;
        }

        // Cartão vertical padrão (grade 2×2, 2×3, 3×4...)
        const hasPhotoArea = Boolean(opts.showPhotos);
        const contentX = x + innerPad;
        const contentW = w - innerPad * 2;
        let curY = y + innerPad;

        const activeInst = resolveItemInstallments(item, opts.selectedInstallments);
        const extraCardLines = Math.max(0, activeInst.length - 1);

        if (hasPhotoArea) {
            let photoRatio = h > 550 ? 0.49 : h > 440 ? 0.44 : 0.40;
            if (extraCardLines === 1) photoRatio -= 0.05;
            else if (extraCardLines === 2) photoRatio -= 0.09;
            else if (extraCardLines >= 3) photoRatio -= 0.13;
            photoRatio = Math.max(0.24, photoRatio);
            const photoH = Math.round(h * photoRatio);
            _drawPhotoWell(ctx, item, contentX, curY, contentW, photoH, theme, fontFamily);
            curY += photoH + Math.round(innerPad * 0.68);
        }

        const remH = (y + h - innerPad) - curY;
        _drawInfoAndPrices(ctx, item, {
            x: contentX,
            y: curY,
            w: contentW,
            h: remH,
            align: 'center',
            theme,
            opts,
            fontFamily,
        });
    }

    function _drawPhotoWell(ctx, item, x, y, w, h, theme, fontFamily) {
        _roundRect(ctx, x, y, w, h, 16);
        ctx.fillStyle = theme.photoBg;
        ctx.fill();

        if (item.photoCanvas) {
            const pad = Math.round(Math.min(w, h) * 0.07);
            const maxW = Math.max(10, w - pad * 2);
            const maxH = Math.max(10, h - pad * 2);
            const ratio = Math.min(maxW / item.photoCanvas.width, maxH / item.photoCanvas.height);
            const dw = Math.round(item.photoCanvas.width * ratio);
            const dh = Math.round(item.photoCanvas.height * ratio);
            ctx.drawImage(item.photoCanvas, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        } else {
            ctx.fillStyle = '#cbd5e1';
            ctx.font = `700 ${Math.max(16, Math.round(Math.min(w, h) * 0.12))}px ${fontFamily}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const label = item.photoState === 'pending' ? '⏳' : '📷';
            ctx.fillText(label, x + w / 2, y + h / 2);
        }
    }

    function _drawInfoAndPrices(ctx, item, { x, y, w, h, align, theme, opts, fontFamily }) {
        const anchorX = align === 'center' ? x + w / 2 : x;
        const compact = h < 200 || w < 260;

        // Nome do produto (até 2 linhas)
        let nameSz = compact ? Math.max(19, Math.min(24, Math.round(w * 0.088))) : Math.max(24, Math.min(34, Math.round(w * 0.078)));
        ctx.font = `800 ${nameSz}px ${fontFamily}`;
        let nameLines = _wrapLines(ctx, item.name, w, 2);
        if (nameLines.length === 2 && nameSz > 20) {
            nameSz = Math.round(nameSz * 0.9);
            ctx.font = `800 ${nameSz}px ${fontFamily}`;
            nameLines = _wrapLines(ctx, item.name, w, 2);
        }

        ctx.fillStyle = theme.ink;
        ctx.textAlign = align;
        ctx.textBaseline = 'top';
        let curY = y;
        for (const line of nameLines) {
            ctx.fillText(line, anchorX, curY);
            curY += Math.round(nameSz * 1.18);
        }

        // Pílula de cor (se existir)
        if (item.color) {
            curY += 6;
            const pillFont = compact ? 14 : 16;
            ctx.font = `700 ${pillFont}px ${fontFamily}`;
            const pillTxt = item.color.slice(0, 26);
            const pillW = Math.min(w, ctx.measureText(pillTxt).width + 22);
            const pillH = compact ? 24 : 28;
            const pillX = align === 'center' ? x + (w - pillW) / 2 : x;
            _roundRect(ctx, pillX, curY, pillW, pillH, 999);
            ctx.fillStyle = theme.pillBg;
            ctx.fill();
            ctx.fillStyle = theme.pillInk;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pillTxt, pillX + pillW / 2, curY + pillH / 2 + 1);
            curY += pillH + 6;
        }

        // Blocos de preço ancorados na base do cartão
        const hasCash = Boolean(item.cashPrice);
        const activeInst = resolveItemInstallments(item, opts.selectedInstallments);
        const explicitEmptyInst = Array.isArray(opts.selectedInstallments) && opts.selectedInstallments.length === 0 && (item.installments || []).length > 0;
        const hasLegacyCardOnly = !explicitEmptyInst && activeInst.length === 0 && Boolean(item.cardPrice || (item.installmentCount && item.installmentValue));
        const hasCard = activeInst.length > 0 || hasLegacyCardOnly;
        if (!hasCash && !hasCard) return;

        const globalSuffix = String(opts.lineSuffix || '').trim();
        const itemSuffix = globalSuffix || String(item.lineSuffix || '').trim();
        const showTotal = opts.showInstallmentTotal !== false;

        const cashSlot = hasCash ? {
            kind: 'avista',
            label: hasCard ? 'DINHEIRO / PIX' : 'À VISTA',
            prefix: 'R$ ',
            amount: item.cashPrice,
            suffix: !hasCard && itemSuffix ? ` ${itemSuffix}` : '',
            subNote: '',
        } : null;

        let cardSlot = null;
        if (activeInst.length >= 2) {
            // Múltiplas linhas de parcelamento (2, 3, 4+ formas ao mesmo tempo!)
            const multiLines = activeInst.map((row) => {
                const useParc = opts.cardMode === 'parcelas';
                const totTag = showTotal && useParc ? ` (R$ ${_fmtMoney(row.total).full})` : '';
                const sufTag = itemSuffix ? ` ${itemSuffix}` : '';
                if (useParc) {
                    return {
                        prefix: `${row.count}x R$ `,
                        amount: row.value,
                        suffix: `${totTag}${sufTag}`,
                    };
                }
                const parcTag = showTotal ? ` (${row.count}x R$ ${_fmtMoney(row.value).full})` : '';
                return {
                    prefix: `${row.count}x · R$ `,
                    amount: row.total,
                    suffix: `${parcTag}${sufTag}`,
                };
            });
            cardSlot = {
                kind: 'cartao',
                label: item.entryValue > 0
                    ? `ENTRADA R$ ${_fmtMoney(item.entryValue).full} + CARTÃO`
                    : 'PARCELAMENTO NO CARTÃO',
                multiLines,
                subNote: '',
            };
        } else if (activeInst.length === 1 || hasLegacyCardOnly) {
            const single = activeInst[0] || {
                count: item.installmentCount,
                value: item.installmentValue,
                total: item.cardPrice || (item.installmentCount && item.installmentValue ? item.installmentCount * item.installmentValue : null),
            };
            const useParc = opts.cardMode === 'parcelas' && single.count && single.value;
            const sufInline = itemSuffix ? ` ${itemSuffix}` : '';
            cardSlot = useParc
                ? {
                    kind: 'cartao',
                    label: item.entryValue > 0
                        ? `ENTRADA R$ ${_fmtMoney(item.entryValue).full} + ${single.count}X NO CARTÃO`
                        : `${single.count}X NO CARTÃO`,
                    prefix: `${single.count}x R$ `,
                    amount: single.value,
                    suffix: sufInline,
                    subNote: showTotal && single.total ? `Total R$ ${_fmtMoney(single.total).full}` : '',
                }
                : {
                    kind: 'cartao',
                    label: single.count ? `CARTÃO (${single.count}X)` : 'CARTÃO',
                    prefix: 'R$ ',
                    amount: single.total || (single.count * single.value),
                    suffix: sufInline,
                    subNote: showTotal && single.count && single.value
                        ? `${single.count}x de R$ ${_fmtMoney(single.value).full}`
                        : '',
                };
        }

        const slots = [];
        if (opts.orderPrices === 'cartao') {
            if (cardSlot) slots.push(cardSlot);
            if (cashSlot) slots.push(cashSlot);
        } else {
            if (cashSlot) slots.push(cashSlot);
            if (cardSlot) slots.push(cardSlot);
        }

        const availPriceH = Math.max(76, (y + h) - curY - 4);
        const twoSlots = slots.length === 2;
        const multiCount = cardSlot && cardSlot.multiLines ? cardSlot.multiLines.length : 1;
        const spacious = !compact && availPriceH >= 190 && multiCount <= 2;

        // Escala dinâmica inteligente: mantém o valor principal grande e garante
        // espaço confortável quando há 2, 3, 4+ linhas de parcelamento.
        let primarySz = compact
            ? (twoSlots ? Math.min(34, Math.round(availPriceH * 0.26)) : Math.min(40, Math.round(availPriceH * 0.40)))
            : spacious
                ? (twoSlots ? Math.min(54, Math.round(availPriceH * 0.30)) : Math.min(64, Math.round(availPriceH * 0.44)))
                : (twoSlots ? Math.min(44, Math.round(availPriceH * 0.25)) : Math.min(52, Math.round(availPriceH * 0.40)));
        if (multiCount >= 3 && twoSlots) {
            primarySz = Math.min(primarySz, Math.max(24, Math.round(availPriceH * 0.20)));
        }
        const secondarySz = Math.max(17, Math.round(primarySz * 0.64));

        // Tamanho da fonte para múltiplas linhas de parcelamento (auto-ajusta à altura disponível)
        const computeMultiRowSz = (idx) => {
            const isPrimary = idx === 0;
            const share = twoSlots ? (isPrimary ? 0.56 : 0.54) : 0.82;
            const targetH = Math.max(54, availPriceH * share);
            const perRow = (targetH - 28) / Math.max(2, multiCount);
            const maxCap = compact ? 22 : (isPrimary ? 34 : 30);
            return Math.max(13, Math.min(maxCap, Math.floor(perRow * 0.72)));
        };

        const lblSz = compact ? 11 : (spacious ? 15 : 13);
        const subSz = compact ? 12 : (spacious ? 16 : 14);
        const lblH = compact ? 15 : (spacious ? 21 : 18);

        // Calcula altura total dos blocos para ancorar embaixo sem colidir com o título
        const blockMetrics = slots.map((slot, idx) => {
            const isBox = opts.boxTarget === slot.kind;
            const padV = isBox ? (compact ? 14 : (spacious ? 22 : 16)) : 6;
            if (slot.multiLines) {
                const rowSz = computeMultiRowSz(idx);
                const rowStep = Math.round(rowSz * 1.28);
                const bh = lblH + rowStep * slot.multiLines.length + padV + 4;
                return { bh, sz: rowSz, rowStep };
            }
            const sz = idx === 0 ? primarySz : secondarySz;
            const subH = slot.subNote ? (compact ? 15 : (spacious ? 21 : 18)) : 0;
            const bh = lblH + sz + subH + padV;
            return { bh, sz, rowStep: 0 };
        });

        let slotGap = twoSlots ? (compact ? 8 : (spacious ? 14 : 10)) : 0;
        let totalBlockH = blockMetrics.reduce((a, b) => a + b.bh, 0) + slotGap;

        // Se ainda passar da altura livre (ex.: 6 parcelas em cartão compacto), comprime suavemente
        if (totalBlockH > availPriceH && totalBlockH > 0) {
            const scale = Math.max(0.68, availPriceH / totalBlockH);
            blockMetrics.forEach((m) => {
                m.bh = Math.round(m.bh * scale);
                m.sz = Math.max(12, Math.round(m.sz * scale));
                m.rowStep = Math.round(m.rowStep * scale);
            });
            slotGap = Math.round(slotGap * scale);
            totalBlockH = blockMetrics.reduce((a, b) => a + b.bh, 0) + slotGap;
        }

        let py = Math.max(curY + 4, y + h - totalBlockH);

        slots.forEach((slot, idx) => {
            const isBox = opts.boxTarget === slot.kind;
            const { bh, sz, rowStep } = blockMetrics[idx];
            const boxBg = slot.kind === 'cartao' ? theme.cardBoxBg : theme.boxBg;
            const boxInk = slot.kind === 'cartao' ? theme.cardBoxInk : theme.boxInk;
            const innerX = isBox ? (align === 'center' ? x + w / 2 : x + 14) : anchorX;
            const maxLineW = isBox ? Math.max(40, w - 24) : w;

            if (isBox) {
                const radius = slot.multiLines && opts.boxShape === 'capsula' ? 22 : (BOX_SHAPES[opts.boxShape] ?? 12);
                _roundRect(ctx, x, py, w, bh, radius);
                ctx.fillStyle = boxBg;
                ctx.fill();
            }

            const topPad = isBox ? 7 : 0;
            ctx.fillStyle = isBox ? boxInk : theme.muted;
            if (isBox) ctx.globalAlpha = 0.86;
            ctx.font = `700 ${lblSz}px ${fontFamily}`;
            ctx.textAlign = align;
            ctx.textBaseline = 'top';
            ctx.fillText(slot.label, innerX, py + topPad);
            if (isBox) ctx.globalAlpha = 1;

            if (slot.multiLines) {
                const lineColor = isBox ? boxInk : (idx === 0 ? theme.priceInk : theme.subPriceInk);
                let lineY = py + topPad + lblH + Math.round(sz * 0.92);
                for (let li = 0; li < slot.multiLines.length; li++) {
                    const row = slot.multiLines[li];
                    _drawPriceValue(ctx, {
                        prefix: row.prefix,
                        amount: row.amount,
                        suffix: row.suffix,
                        x: innerX,
                        y: lineY,
                        maxW: maxLineW,
                        fontSize: sz,
                        color: lineColor,
                        suffixColor: isBox ? '' : theme.muted,
                        smallerCents: opts.smallerCents,
                        align,
                    });
                    lineY += rowStep;
                }
            } else {
                const valColor = isBox ? boxInk : (idx === 0 ? theme.priceInk : theme.subPriceInk);
                const valBaseY = py + topPad + lblH + Math.round(sz * 0.94);
                _drawPriceValue(ctx, {
                    prefix: slot.prefix,
                    amount: slot.amount,
                    suffix: slot.suffix || '',
                    x: innerX,
                    y: valBaseY,
                    maxW: maxLineW,
                    fontSize: sz,
                    color: valColor,
                    suffixColor: isBox ? '' : theme.muted,
                    smallerCents: opts.smallerCents,
                    align,
                });

                if (slot.subNote) {
                    ctx.fillStyle = isBox ? boxInk : theme.muted;
                    if (isBox) ctx.globalAlpha = 0.84;
                    ctx.font = `600 ${subSz}px ${fontFamily}`;
                    ctx.textAlign = align;
                    ctx.textBaseline = 'top';
                    ctx.fillText(slot.subNote, innerX, valBaseY + 4);
                    if (isBox) ctx.globalAlpha = 1;
                }
            }

            py += bh + slotGap;
        });
    }

    // ───────────────────────── estilos e DOM do modal ─────────────────────────

    function _injectUi() {
        if (_injected || typeof document === 'undefined') return;
        _injected = true;

        const style = document.createElement('style');
        style.id = 'pro-catalog-styles';
        style.textContent = `
.pc-overlay {
    position: fixed; inset: 0; z-index: 10050;
    background: rgba(9, 13, 22, 0.72); backdrop-filter: blur(4px);
    display: none; align-items: center; justify-content: center; padding: 14px;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    box-sizing: border-box;
}
.pc-overlay *, .pc-overlay *::before, .pc-overlay *::after { box-sizing: border-box; }
.pc-overlay.open { display: flex; }
.pc-modal {
    width: min(1140px, 100%); max-height: calc(100vh - 28px); max-height: calc(100dvh - 28px);
    background: #ffffff; color: #0f172a; border-radius: 16px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
    display: flex; flex-direction: column; overflow: hidden;
}
.pc-head {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 12px 16px; border-bottom: 1px solid #e2e8f0; background: #f8fafc;
    flex-shrink: 0;
}
.pc-head-title {
    font-weight: 800; font-size: 15.5px; display: flex; align-items: center; gap: 8px;
    min-width: 0; flex-wrap: nowrap;
}
.pc-head-title > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-badge {
    font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
    background: #dbeafe; color: #1d4ed8; text-transform: uppercase; letter-spacing: .04em;
    flex-shrink: 0; white-space: nowrap;
}
.pc-head-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.pc-close {
    width: 36px; height: 36px; border-radius: 9px; border: 1px solid #cbd5e1;
    background: #fff; color: #334155; font-size: 20px; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.pc-close:hover { background: #f1f5f9; }
.pc-mobile-tabs {
    display: none; grid-template-columns: 1fr 1fr; gap: 6px;
    padding: 8px 12px; background: #f1f5f9; border-bottom: 1px solid #e2e8f0;
    flex-shrink: 0;
}
.pc-mobile-tab {
    padding: 9px 10px; border-radius: 9px; border: 1px solid transparent;
    background: transparent; color: #475569; font-size: 13.5px; font-weight: 700;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
}
.pc-mobile-tab.active {
    background: #ffffff; color: #0f172a; border-color: #cbd5e1;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}
.pc-body {
    display: grid; grid-template-columns: 330px minmax(0, 1fr);
    min-height: 0; flex: 1; overflow: hidden;
}
.pc-sidebar {
    padding: 14px 16px; border-right: 1px solid #e2e8f0; overflow-y: auto;
    display: flex; flex-direction: column; gap: 12px; background: #fcfdff;
    min-width: 0; max-width: 100%; -webkit-overflow-scrolling: touch;
}
.pc-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.pc-field label { font-size: 12px; font-weight: 700; color: #475569; }
.pc-field input[type="text"], .pc-field select {
    width: 100%; min-width: 0; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px;
    font-size: 13px; background: #fff; color: #0f172a; box-sizing: border-box;
}
.pc-row2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.pc-themes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.pc-theme-btn {
    border: 2px solid transparent; border-radius: 9px; padding: 6px 4px;
    cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 4px;
    background: #f1f5f9; font-size: 10.5px; font-weight: 700; color: #334155;
}
.pc-theme-btn.active { border-color: #2563eb; background: #eff6ff; color: #1d4ed8; }
.pc-swatch {
    width: 100%; height: 22px; border-radius: 6px; border: 1px solid rgba(15,23,42,0.14);
    display: flex; align-items: center; justify-content: flex-end; padding-right: 4px; box-sizing: border-box;
}
.pc-swatch i { width: 10px; height: 10px; border-radius: 999px; display: block; }
.pc-checks { display: flex; flex-direction: column; gap: 6px; }
.pc-check {
    display: flex; align-items: center; gap: 8px; font-size: 13px; color: #1e293b; cursor: pointer;
}
.pc-check input { width: 16px; height: 16px; accent-color: #2563eb; }
.pc-inst-box {
    display: flex; flex-direction: column; gap: 6px;
    padding: 9px 10px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0;
}
.pc-inst-head {
    display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
}
.pc-inst-head label { font-size: 12px; font-weight: 700; color: #334155; }
.pc-inst-actions { display: flex; gap: 4px; }
.pc-inst-mini {
    border: 1px solid #cbd5e1; background: #fff; color: #475569; border-radius: 6px;
    padding: 2px 7px; font-size: 11px; font-weight: 700; cursor: pointer;
}
.pc-inst-mini:hover { background: #e2e8f0; color: #0f172a; }
.pc-inst-chips {
    display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 5px;
}
.pc-inst-chip {
    padding: 6px 2px; border-radius: 7px; border: 1px solid #cbd5e1;
    background: #ffffff; color: #334155; font-size: 12px; font-weight: 700;
    cursor: pointer; text-align: center; transition: background .12s, border-color .12s, color .12s;
}
.pc-inst-chip:hover { border-color: #60a5fa; }
.pc-inst-chip.active {
    background: #1d4ed8; border-color: #1e40af; color: #ffffff;
}
.pc-logo-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pc-logo-thumb {
    width: 34px; height: 34px; object-fit: contain; border-radius: 6px;
    border: 1px solid #cbd5e1; background: #fff;
}
.pc-btn {
    padding: 8px 12px; border-radius: 9px; border: 1px solid #cbd5e1;
    background: #fff; color: #0f172a; font-size: 13px; font-weight: 700;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
}
.pc-btn:hover:not(:disabled) { background: #f1f5f9; }
.pc-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.pc-btn-primary { background: #16a34a; border-color: #15803d; color: #fff; }
.pc-btn-primary:hover:not(:disabled) { background: #15803d; }
.pc-btn-accent { background: #1d4ed8; border-color: #1e40af; color: #fff; }
.pc-btn-accent:hover:not(:disabled) { background: #1e40af; }
.pc-btn-sm { padding: 5px 9px; font-size: 12px; border-radius: 7px; }
.pc-stage-wrap {
    display: flex; flex-direction: column; min-height: 0; min-width: 0; max-width: 100%;
    background: #1e293b; color: #f8fafc; overflow: hidden;
}
.pc-stage-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    padding: 10px 14px; border-bottom: 1px solid rgba(255,255,255,0.10); background: #0f172a;
    flex-shrink: 0;
}
.pc-status { font-size: 12.5px; color: #cbd5e1; }
.pc-stage {
    flex: 1; min-height: 0; overflow: auto; padding: 16px; display: flex; gap: 18px;
    align-items: flex-start; justify-content: center; flex-wrap: wrap;
    -webkit-overflow-scrolling: touch;
}
.pc-page-card {
    display: flex; flex-direction: column; align-items: center; gap: 8px;
}
.pc-canvas-wrap {
    position: relative; display: inline-block; line-height: 0; border-radius: 10px; overflow: hidden;
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45); background: #0b1220;
}
.pc-page-card canvas {
    display: block; max-height: 520px; width: auto; max-width: 100%;
}
.pc-stage[data-zoomed="1"] {
    justify-content: flex-start;
}
.pc-stage[data-zoomed="1"] .pc-page-card {
    margin: 0 auto;
}
.pc-stage[data-zoomed="1"] .pc-page-card canvas {
    max-height: none; max-width: none;
}
.pc-stage-zoom {
    display: inline-flex; align-items: center; gap: 3px;
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16);
    border-radius: 9px; padding: 2px 4px;
}
.pc-stage-zoom button {
    background: transparent; border: none; color: #f8fafc; cursor: pointer;
    min-width: 26px; height: 26px; border-radius: 6px; font-weight: 800; font-size: 13px;
    display: inline-flex; align-items: center; justify-content: center; padding: 0 5px;
}
.pc-stage-zoom button:hover { background: rgba(255,255,255,0.14); }
.pc-stage-zoom-val {
    font-size: 11.5px; font-weight: 700; color: #e2e8f0; min-width: 38px; text-align: center;
    user-select: none; cursor: pointer; padding: 0 3px;
}
.pc-no-price-badge {
    font-size: 10.5px; font-weight: 800; padding: 2px 6px; border-radius: 999px;
    background: #fef3c7; color: #92400e; white-space: nowrap; flex-shrink: 0;
}
.pc-status-warn {
    display: inline-flex; align-items: center; gap: 4px; margin-left: 8px;
    padding: 2px 8px; border-radius: 999px; background: #fef3c7; color: #92400e;
    font-size: 11.5px; font-weight: 700;
}
.pc-price-fix {
    display: none; align-items: center; gap: 8px; flex-wrap: wrap;
    padding: 10px 12px; border-radius: 10px; background: #fffbeb; border: 1px solid #fcd34d;
    color: #78350f; font-size: 12.5px;
}
.pc-price-fix.show { display: flex; }
.pc-price-fix input {
    width: 128px; padding: 7px 10px; border: 1px solid #f59e0b; border-radius: 8px;
    font-size: 13px; color: #0f172a; background: #fff;
}
.pc-zoom-overlay {
    position: fixed; inset: 0; z-index: 10070;
    background: rgba(6, 10, 18, 0.94); backdrop-filter: blur(6px);
    display: none; flex-direction: column;
    height: 100vh; height: 100dvh; width: 100%; overflow: hidden;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    box-sizing: border-box;
}
.pc-zoom-overlay *, .pc-zoom-overlay *::before, .pc-zoom-overlay *::after { box-sizing: border-box; }
.pc-zoom-overlay.open { display: flex; }
.pc-zoom-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    padding: 10px 14px; background: rgba(15, 23, 42, 0.96);
    border-bottom: 1px solid rgba(255,255,255,0.12); flex-shrink: 0; color: #f8fafc;
}
.pc-zoom-group {
    display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap;
}
.pc-zoom-btn {
    border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.08); color: #f8fafc;
    border-radius: 8px; padding: 6px 10px; font-size: 12.5px; font-weight: 700; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 32px;
}
.pc-zoom-btn:hover:not(:disabled) { background: rgba(255,255,255,0.18); }
.pc-zoom-btn.active { background: #2563eb; border-color: #60a5fa; color: #fff; }
.pc-zoom-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.pc-zoom-pct {
    font-size: 12.5px; font-weight: 800; color: #93c5fd; min-width: 48px; text-align: center;
    font-variant-numeric: tabular-nums;
}
.pc-zoom-viewport {
    flex: 1; min-height: 0; overflow: auto; position: relative;
    display: flex; align-items: flex-start; justify-content: flex-start;
    padding: 18px; cursor: grab; -webkit-overflow-scrolling: touch;
    touch-action: pan-x pan-y;
}
.pc-zoom-viewport.dragging { cursor: grabbing; user-select: none; }
.pc-zoom-canvas-host {
    margin: auto; position: relative; line-height: 0; border-radius: 10px; overflow: hidden;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.65); background: #0b1220; flex-shrink: 0;
}
.pc-zoom-canvas-host canvas { display: block; }
.pc-zoom-hint {
    text-align: center; font-size: 11.5px; color: #94a3b8;
    padding: 6px 12px; background: rgba(15, 23, 42, 0.9);
    border-top: 1px solid rgba(255,255,255,0.08); flex-shrink: 0;
}
.pc-hit-layer {
    position: absolute; inset: 0; pointer-events: none;
}
.pc-card-hit {
    position: absolute; pointer-events: auto; cursor: pointer;
    border: 2px solid transparent; border-radius: 10px; background: transparent;
    padding: 0; margin: 0; transition: border-color .15s ease, background-color .15s ease;
}
.pc-card-hit:hover, .pc-card-hit:focus-visible {
    border-color: #38bdf8; background: rgba(56, 189, 248, 0.08); outline: none;
}
.pc-card-hit::after {
    content: '📷 Alterar foto';
    position: absolute; top: 6px; right: 6px;
    padding: 4px 8px; border-radius: 999px;
    background: rgba(15, 23, 42, 0.88); color: #f8fafc;
    border: 1px solid rgba(56, 189, 248, 0.65);
    font: 700 10.5px/1 system-ui, -apple-system, sans-serif;
    opacity: 0; transform: translateY(-2px);
    transition: opacity .15s ease, transform .15s ease;
    pointer-events: none; white-space: nowrap;
}
.pc-card-hit:hover::after, .pc-card-hit:focus-visible::after {
    opacity: 1; transform: translateY(0);
}
@media (hover: none) {
    .pc-card-hit::after {
        content: '📷';
        padding: 4px 6px; font-size: 11px;
        opacity: 0.88; transform: none;
    }
}
.pc-page-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center; }
.pc-items-strip {
    border-top: 1px solid rgba(255,255,255,0.12); background: #0f172a;
    padding: 10px 14px; display: flex; flex-direction: column; gap: 8px;
    flex-shrink: 0; min-width: 0; max-width: 100%;
}
.pc-items-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: #cbd5e1; }
.pc-items-list { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; max-width: 100%; -webkit-overflow-scrolling: touch; }
.pc-item-chip {
    flex: 0 0 auto; display: flex; align-items: center; gap: 8px;
    background: #1e293b; border: 1px solid rgba(255,255,255,0.14); border-radius: 9px;
    padding: 5px 8px; color: #f8fafc; cursor: pointer; font-size: 12px;
}
.pc-item-chip:hover { border-color: #60a5fa; }
.pc-item-chip.active { border-color: #38bdf8; background: #1e3a5f; }
.pc-item-chip img, .pc-item-chip .pc-chip-ph {
    width: 30px; height: 30px; border-radius: 6px; object-fit: contain; background: #fff;
    display: inline-flex; align-items: center; justify-content: center; color: #64748b; font-size: 14px;
}
.pc-item-chip span { max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-photo-overlay {
    position: fixed; inset: 0; z-index: 10060;
    background: rgba(9, 13, 22, 0.68); backdrop-filter: blur(3px);
    display: none; align-items: center; justify-content: center; padding: 14px;
}
.pc-photo-overlay.open { display: flex; }
.pc-photo-modal {
    width: min(720px, 100%); max-height: min(88vh, 780px);
    background: #ffffff; color: #0f172a; border-radius: 14px;
    box-shadow: 0 22px 54px rgba(0, 0, 0, 0.42);
    display: flex; flex-direction: column; overflow: hidden;
}
.pc-photo-head {
    display: flex; align-items: center; gap: 12px; padding: 12px 16px;
    border-bottom: 1px solid #e2e8f0; background: #f8fafc;
}
.pc-photo-current {
    width: 48px; height: 48px; border-radius: 8px; border: 1px solid #cbd5e1;
    background: #fff; display: grid; place-items: center; overflow: hidden; flex-shrink: 0;
    color: #94a3b8; font-weight: 700; font-size: 18px;
}
.pc-photo-current img { width: 100%; height: 100%; object-fit: contain; }
.pc-photo-meta { min-width: 0; flex: 1; }
.pc-photo-over { margin: 0; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: .04em; }
.pc-photo-title { margin: 2px 0 0; font-size: 15px; font-weight: 800; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-photo-color { margin: 2px 0 0; font-size: 12px; color: #475569; }
.pc-photo-body {
    padding: 14px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; flex: 1;
}
.pc-photo-search { display: flex; gap: 8px; }
.pc-photo-search input {
    flex: 1; min-width: 0; padding: 9px 11px; border: 1px solid #cbd5e1; border-radius: 9px;
    font-size: 13.5px; color: #0f172a; background: #fff;
}
.pc-photo-status { margin: 0; font-size: 12.5px; color: #475569; min-height: 18px; }
.pc-photo-status[data-tipo="erro"] { color: #b91c1c; font-weight: 600; }
.pc-photo-grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 10px;
}
.pc-photo-opt {
    position: relative; aspect-ratio: 1; border-radius: 10px;
    border: 2px solid #e2e8f0; background: #fff; padding: 6px;
    cursor: pointer; overflow: hidden; transition: border-color .15s, transform .15s;
}
.pc-photo-opt:hover { border-color: #2563eb; transform: translateY(-1px); }
.pc-photo-opt[aria-current="true"] { border-color: #16a34a; box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.22); }
.pc-photo-opt[aria-current="true"]::after {
    content: '✓'; position: absolute; top: 5px; right: 5px;
    width: 20px; height: 20px; border-radius: 999px;
    background: #16a34a; color: #fff; font: 800 12px/20px system-ui, sans-serif; text-align: center;
}
.pc-photo-opt[data-ocupada="sim"] { opacity: 0.55; pointer-events: none; }
.pc-photo-opt img { width: 100%; height: 100%; object-fit: contain; display: block; }
.pc-photo-extras {
    display: flex; gap: 8px; flex-wrap: wrap; align-items: center;
    padding-top: 8px; border-top: 1px solid #e2e8f0;
}
.pc-photo-link { display: flex; gap: 6px; flex: 1 1 240px; }
.pc-photo-link input {
    flex: 1; min-width: 0; padding: 7px 10px; border: 1px solid #cbd5e1; border-radius: 8px;
    font-size: 12.5px; color: #0f172a;
}
.pc-photo-foot {
    display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
    padding: 11px 16px; border-top: 1px solid #e2e8f0; background: #f8fafc;
}
.pc-btn-danger { color: #b91c1c; border-color: #fecaca; background: #fff5f5; }
.pc-btn-danger:hover:not(:disabled) { background: #fee2e2; }
@media (max-width: 1040px) and (min-width: 861px) {
    .pc-body { grid-template-columns: 300px minmax(0, 1fr); }
    .pc-page-card canvas { max-height: calc(100dvh - 240px); }
}
@media (max-width: 860px) {
    .pc-overlay { padding: 0; }
    .pc-modal {
        border-radius: 0; width: 100%;
        height: 100vh; max-height: 100vh;
        height: 100dvh; max-height: 100dvh;
        padding-top: env(safe-area-inset-top, 0px);
    }
    .pc-head { padding: 10px 12px; }
    .pc-head-title { font-size: 14.5px; }
    .pc-mobile-tabs { display: grid; }
    .pc-body {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr);
        overflow: hidden;
    }
    .pc-modal[data-tab="preview"] .pc-sidebar { display: none; }
    .pc-modal[data-tab="config"] .pc-stage-wrap { display: none; }
    .pc-sidebar {
        border-right: none; border-bottom: none;
        overflow-y: auto; padding: 14px 14px calc(18px + env(safe-area-inset-bottom, 0px));
    }
    .pc-stage-wrap { height: 100%; }
    .pc-stage { padding: 12px; }
    .pc-page-card canvas { max-height: calc(100dvh - 300px); min-height: 240px; }
    .pc-items-strip { padding: 8px 12px calc(10px + env(safe-area-inset-bottom, 0px)); }
    /* Evita auto-zoom do Safari no iPhone ao focar inputs/selects */
    .pc-field input[type="text"],
    .pc-field select,
    .pc-photo-search input,
    .pc-photo-link input,
    .pc-price-fix input { font-size: 16px; min-height: 40px; }
    .pc-btn { min-height: 38px; }
    .pc-btn-sm { min-height: 36px; }
    .pc-photo-overlay { padding: 10px; }
    .pc-photo-modal { max-height: calc(100dvh - 20px); }
    .pc-photo-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .pc-photo-foot { padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px)); }
    .pc-zoom-bar { padding: 8px 10px; gap: 6px; }
    .pc-zoom-btn { padding: 6px 8px; font-size: 12px; min-height: 34px; }
    .pc-zoom-viewport { padding: 10px; }
}
@media (max-width: 480px) {
    .pc-badge { display: none; }
    .pc-open-full-long { display: none; }
    .pc-stage-bar { padding: 7px 10px; gap: 6px; }
    .pc-stage-bar .pc-btn-sm { padding: 5px 8px; font-size: 12px; }
    .pc-status { font-size: 11.5px; width: 100%; }
    .pc-page-card canvas { max-height: calc(100dvh - 285px); }
    .pc-zoom-preset-300 { display: none; }
}
        `;
        document.head.appendChild(style);

        const overlay = document.createElement('div');
        overlay.className = 'pc-overlay';
        overlay.id = 'pcOverlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Catálogo Profissional');
        overlay.innerHTML = `
<div class="pc-modal" id="pcModal" data-tab="preview">
    <div class="pc-head">
        <div class="pc-head-title">
            <span>✨ Catálogo Pro</span>
            <span class="pc-badge" id="pcCountBadge">0 produtos</span>
        </div>
        <div class="pc-head-actions">
            <button type="button" class="pc-btn pc-btn-sm" id="pcOpenFullBtn" title="Abre o Gerador de Catálogos completo já preenchido com esses produtos">🎨 Gerador<span class="pc-open-full-long"> completo</span> ↗</button>
            <button type="button" class="pc-close" id="pcCloseBtn" aria-label="Fechar">×</button>
        </div>
    </div>
    <div class="pc-mobile-tabs" id="pcMobileTabs" role="tablist" aria-label="Alternar entre prévia e personalização">
        <button type="button" class="pc-mobile-tab active" id="pcTabPreview" data-pc-tab="preview" role="tab" aria-selected="true">👁️ Prévia &amp; Salvar</button>
        <button type="button" class="pc-mobile-tab" id="pcTabConfig" data-pc-tab="config" role="tab" aria-selected="false">⚙️ Personalizar</button>
    </div>
    <div class="pc-body">
        <aside class="pc-sidebar">
            <div class="pc-field">
                <label for="pcTitle">Título do catálogo</label>
                <input type="text" id="pcTitle" placeholder="OFERTAS DO DIA">
            </div>
            <div class="pc-row2">
                <div class="pc-field">
                    <label for="pcFormat">Formato</label>
                    <select id="pcFormat">
                        <option value="stories">Stories (9:16)</option>
                        <option value="feed">Feed (4:5)</option>
                        <option value="quadrado">Quadrado (1:1)</option>
                    </select>
                </div>
                <div class="pc-field">
                    <label for="pcCols">Colunas</label>
                    <select id="pcCols">
                        <option value="auto">Automático</option>
                        <option value="2">2 colunas</option>
                        <option value="3">3 colunas</option>
                    </select>
                </div>
            </div>
            <div class="pc-field">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <label>Tema visual</label>
                    <button type="button" class="pc-btn pc-btn-sm" id="pcShuffleBtn">🎲 Sortear</button>
                </div>
                <div class="pc-themes" id="pcThemes"></div>
            </div>
            <div class="pc-row2">
                <div class="pc-field">
                    <label for="pcOrder">Ordem dos preços</label>
                    <select id="pcOrder">
                        <option value="avista">Dinheiro em cima</option>
                        <option value="cartao">Cartão em cima</option>
                    </select>
                </div>
                <div class="pc-field">
                    <label for="pcBox">Caixa destaque</label>
                    <select id="pcBox">
                        <option value="avista">No Dinheiro / Pix</option>
                        <option value="cartao">No Cartão</option>
                        <option value="nenhum">Sem caixa</option>
                    </select>
                </div>
            </div>
            <div class="pc-row2">
                <div class="pc-field">
                    <label for="pcBoxShape">Formato caixa</label>
                    <select id="pcBoxShape">
                        <option value="suave">Cantos suaves</option>
                        <option value="reto">Quinas vivas</option>
                        <option value="capsula">Cápsula</option>
                    </select>
                </div>
                <div class="pc-field">
                    <label for="pcCardMode">Cartão mostra</label>
                    <select id="pcCardMode">
                        <option value="parcelas">Parcelas (10x)</option>
                        <option value="total">Valor total</option>
                    </select>
                </div>
            </div>
            <div class="pc-inst-box" id="pcInstallmentsBox" style="display:none;">
                <div class="pc-inst-head">
                    <label>Parcelas no cartão <span id="pcInstCountHint" style="font-weight:500;color:#64748b;"></span></label>
                    <div class="pc-inst-actions">
                        <button type="button" class="pc-inst-mini" id="pcInstOnlyMaxBtn" title="Mostra apenas a maior parcela">Só maior</button>
                        <button type="button" class="pc-inst-mini" id="pcInstNoneBtn" title="Oculta linhas de cartão">Nenhuma</button>
                    </div>
                </div>
                <div class="pc-inst-chips" id="pcInstallmentChips"></div>
                <label class="pc-check" style="margin-top:2px;"><input type="checkbox" id="pcShowTotal" checked> <span>Mostrar total junto da parcela</span></label>
            </div>
            <div class="pc-field">
                <label for="pcLineSuffix">Texto no final da linha (opcional)</label>
                <input type="text" id="pcLineSuffix" placeholder="Ex.: no cartão, sem juros, c/ garantia">
            </div>
            <div class="pc-field">
                <label for="pcSignature">Assinatura / @loja</label>
                <input type="text" id="pcSignature" placeholder="@sualoja · WhatsApp">
            </div>
            <div class="pc-checks">
                <label class="pc-check"><input type="checkbox" id="pcShowPhotos" checked> <span>Fotos dos produtos</span></label>
                <label class="pc-check"><input type="checkbox" id="pcSmallerCents" checked> <span>Centavos menores (,00)</span></label>
                <label class="pc-check"><input type="checkbox" id="pcShowDate" checked> <span>Mostrar data no topo</span></label>
                <label class="pc-check"><input type="checkbox" id="pcShowLogo" checked> <span>Mostrar logomarca</span></label>
            </div>
            <div class="pc-logo-row">
                <img id="pcLogoThumb" class="pc-logo-thumb" alt="Logo" style="display:none;">
                <label class="pc-btn pc-btn-sm" style="cursor:pointer;">
                    📷 Logo
                    <input type="file" id="pcLogoInput" accept="image/*" style="display:none;">
                </label>
                <button type="button" class="pc-btn pc-btn-sm" id="pcLogoClearBtn" style="display:none;">Remover logo</button>
            </div>
        </aside>
        <section class="pc-stage-wrap">
            <div class="pc-stage-bar">
                <span class="pc-status" id="pcStatus">Preparando catálogo...</span>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <div class="pc-stage-zoom" aria-label="Zoom da prévia">
                        <button type="button" id="pcStageZoomOut" title="Diminuir zoom da prévia" aria-label="Diminuir zoom">−</button>
                        <span class="pc-stage-zoom-val" id="pcStageZoomVal" title="Clique para voltar a 100%">100%</span>
                        <button type="button" id="pcStageZoomIn" title="Aumentar zoom da prévia" aria-label="Aumentar zoom">+</button>
                    </div>
                    <button type="button" class="pc-btn pc-btn-sm" id="pcStageZoomFullBtn" title="Abrir prévia em tela cheia com zoom em alta resolução">🔍 Zoom</button>
                    <button type="button" class="pc-btn pc-btn-sm" id="pcRefreshPhotosBtn">🔄 Rebuscar<span class="pc-open-full-long"> fotos</span></button>
                    <button type="button" class="pc-btn pc-btn-sm pc-btn-primary" id="pcDownloadAllBtn">💾 Baixar PNG</button>
                    <button type="button" class="pc-btn pc-btn-sm pc-btn-accent" id="pcShareAllBtn" style="display:none;">📤 Compartilhar</button>
                </div>
            </div>
            <div class="pc-stage" id="pcStage"></div>
            <div class="pc-items-strip" id="pcItemsStrip">
                <div class="pc-items-head">
                    <span>Clique num produto da prévia ou abaixo para escolher a imagem:</span>
                    <span id="pcPhotoProgress"></span>
                </div>
                <div class="pc-items-list" id="pcItemsList"></div>
            </div>
        </section>
    </div>
</div>
<div class="pc-photo-overlay" id="pcPhotoOverlay" role="dialog" aria-modal="true" aria-labelledby="pcPhotoTitle">
    <div class="pc-photo-modal" id="pcPhotoModal">
        <div class="pc-photo-head">
            <span class="pc-photo-current" id="pcPhotoCurrent">📷</span>
            <div class="pc-photo-meta">
                <p class="pc-photo-over">Escolher imagem do produto</p>
                <h3 class="pc-photo-title" id="pcPhotoTitle"></h3>
                <p class="pc-photo-color" id="pcPhotoColor"></p>
            </div>
            <button type="button" class="pc-close" id="pcPhotoCloseBtn" aria-label="Fechar seletor de foto">×</button>
        </div>
        <div class="pc-photo-body">
            <form class="pc-price-fix" id="pcPriceFixForm">
                <span>⚠️ Este item está sem valor. Informar preço à vista (R$):</span>
                <input type="text" id="pcPriceFixInput" inputmode="decimal" placeholder="Ex.: 1.290,00" aria-label="Valor à vista do produto">
                <button type="submit" class="pc-btn pc-btn-sm pc-btn-primary">Aplicar valor</button>
            </form>
            <form class="pc-photo-search" id="pcPhotoSearchForm">
                <input type="search" id="pcPhotoQuery" placeholder="Digite ou ajuste o termo de busca..." autocomplete="off">
                <button type="submit" class="pc-btn pc-btn-accent">Buscar</button>
            </form>
            <p class="pc-photo-status" id="pcPhotoStatus" role="status"></p>
            <div class="pc-photo-grid" id="pcPhotoGrid"></div>
            <button type="button" class="pc-btn" id="pcPhotoMoreBtn" style="display:none;align-self:center;">🌐 Buscar mais na internet</button>
            <div class="pc-photo-extras">
                <label class="pc-btn pc-btn-sm" style="cursor:pointer;">
                    📁 Enviar do aparelho
                    <input type="file" id="pcPhotoFile" accept="image/*" style="display:none;">
                </label>
                <form class="pc-photo-link" id="pcPhotoLinkForm">
                    <input type="url" id="pcPhotoLink" placeholder="ou cole o endereço (https://...) de uma imagem" aria-label="Endereço da imagem">
                    <button type="submit" class="pc-btn pc-btn-sm">Usar</button>
                </form>
            </div>
        </div>
        <div class="pc-photo-foot">
            <button type="button" class="pc-btn pc-btn-sm" id="pcPhotoAutoBtn">🔄 Voltar à automática</button>
            <button type="button" class="pc-btn pc-btn-sm pc-btn-danger" id="pcPhotoNoneBtn">🚫 Cartão sem foto</button>
        </div>
    </div>
</div>
<div class="pc-zoom-overlay" id="pcZoomOverlay" role="dialog" aria-modal="true" aria-label="Zoom em alta resolução do catálogo">
    <div class="pc-zoom-bar">
        <div class="pc-zoom-group" id="pcZoomPageNav" style="display:none;">
            <button type="button" class="pc-zoom-btn" id="pcZoomPrevPage" aria-label="Página anterior">‹</button>
            <span id="pcZoomPageLabel" style="font-size:12.5px;font-weight:700;padding:0 4px;">Pág. 1/1</span>
            <button type="button" class="pc-zoom-btn" id="pcZoomNextPage" aria-label="Próxima página">›</button>
        </div>
        <div class="pc-zoom-group" aria-label="Níveis de zoom">
            <button type="button" class="pc-zoom-btn" id="pcZoomOutBtn" title="Diminuir zoom" aria-label="Diminuir zoom">−</button>
            <span class="pc-zoom-pct" id="pcZoomPct">Ajustar</span>
            <button type="button" class="pc-zoom-btn" id="pcZoomInBtn" title="Aumentar zoom" aria-label="Aumentar zoom">+</button>
            <button type="button" class="pc-zoom-btn active" data-zoom-preset="fit">Ajustar</button>
            <button type="button" class="pc-zoom-btn" data-zoom-preset="1">100%</button>
            <button type="button" class="pc-zoom-btn" data-zoom-preset="1.5">150%</button>
            <button type="button" class="pc-zoom-btn" data-zoom-preset="2">200%</button>
            <button type="button" class="pc-zoom-btn pc-zoom-preset-300" data-zoom-preset="3">300%</button>
        </div>
        <div class="pc-zoom-group">
            <button type="button" class="pc-zoom-btn" id="pcZoomCloseBtn" aria-label="Fechar zoom">✕ Fechar</button>
        </div>
    </div>
    <div class="pc-zoom-viewport" id="pcZoomViewport">
        <div class="pc-zoom-canvas-host" id="pcZoomCanvasHost"></div>
    </div>
    <div class="pc-zoom-hint">Arraste para navegar · Duplo clique/toque alterna 200% · Pinça ou roda do mouse ajusta o zoom</div>
</div>
        `;
        document.body.appendChild(overlay);

        // Eventos do modal principal, sub-modal de foto e visualizador de zoom
        const photoOverlay = document.getElementById('pcPhotoOverlay');
        const zoomOverlay = document.getElementById('pcZoomOverlay');
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });
        photoOverlay.addEventListener('click', (e) => {
            if (e.target === photoOverlay) _closePhotoModal();
        });
        document.getElementById('pcCloseBtn').addEventListener('click', close);
        document.getElementById('pcPhotoCloseBtn').addEventListener('click', _closePhotoModal);
        document.getElementById('pcZoomCloseBtn').addEventListener('click', _closeZoomModal);
        document.getElementById('pcStageZoomOut').addEventListener('click', () => _setStageZoom(_stageZoom - 0.25));
        document.getElementById('pcStageZoomIn').addEventListener('click', () => _setStageZoom(_stageZoom + 0.25));
        document.getElementById('pcStageZoomVal').addEventListener('click', () => _setStageZoom(1));
        document.getElementById('pcStageZoomFullBtn').addEventListener('click', () => _openZoomModal(0));
        document.getElementById('pcZoomPrevPage').addEventListener('click', () => _openZoomModal(_zoomState.pageIdx - 1));
        document.getElementById('pcZoomNextPage').addEventListener('click', () => _openZoomModal(_zoomState.pageIdx + 1));
        document.getElementById('pcZoomOutBtn').addEventListener('click', () => _applyZoomScale((_zoomState.scale || 1) - 0.25, 'custom'));
        document.getElementById('pcZoomInBtn').addEventListener('click', () => _applyZoomScale((_zoomState.scale || 1) + 0.25, 'custom'));
        zoomOverlay.querySelectorAll('[data-zoom-preset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const p = btn.dataset.zoomPreset;
                if (p === 'fit') _applyZoomScale(null, 'fit');
                else _applyZoomScale(Number(p) || 1, 'preset');
            });
        });

        // Arrastar para navegar + roda do mouse + duplo clique + pinça no celular
        const zoomVp = document.getElementById('pcZoomViewport');
        let _drag = null;
        zoomVp.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            _drag = { x: e.clientX, y: e.clientY, sl: zoomVp.scrollLeft, st: zoomVp.scrollTop };
            zoomVp.classList.add('dragging');
        });
        window.addEventListener('mousemove', (e) => {
            if (!_drag) return;
            zoomVp.scrollLeft = _drag.sl - (e.clientX - _drag.x);
            zoomVp.scrollTop = _drag.st - (e.clientY - _drag.y);
        });
        window.addEventListener('mouseup', () => {
            if (!_drag) return;
            _drag = null;
            zoomVp.classList.remove('dragging');
        });
        zoomVp.addEventListener('wheel', (e) => {
            if (!_zoomState.open) return;
            if (e.ctrlKey || e.metaKey || _zoomState.mode !== 'fit') {
                e.preventDefault();
                const step = e.deltaY < 0 ? 0.2 : -0.2;
                _applyZoomScale((_zoomState.scale || 1) + step, 'custom', e.clientX, e.clientY);
            }
        }, { passive: false });
        let _lastTapAt = 0;
        zoomVp.addEventListener('dblclick', (e) => {
            if (!_zoomState.open) return;
            if (_zoomState.mode === 'fit' || (_zoomState.scale || 1) < 1.6) {
                _applyZoomScale(2, 'preset', e.clientX, e.clientY);
            } else {
                _applyZoomScale(null, 'fit');
            }
        });
        let _pinchStart = null;
        zoomVp.addEventListener('touchstart', (e) => {
            if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                _pinchStart = {
                    dist: Math.hypot(dx, dy) || 1,
                    scale: _zoomState.scale || 1,
                    cx: (e.touches[0].clientX + e.touches[1].clientX) / 2,
                    cy: (e.touches[0].clientY + e.touches[1].clientY) / 2,
                };
            } else if (e.touches.length === 1) {
                const now = Date.now();
                if (now - _lastTapAt < 300) {
                    const t = e.touches[0];
                    if (_zoomState.mode === 'fit' || (_zoomState.scale || 1) < 1.6) {
                        _applyZoomScale(2, 'preset', t.clientX, t.clientY);
                    } else {
                        _applyZoomScale(null, 'fit');
                    }
                    _lastTapAt = 0;
                } else {
                    _lastTapAt = now;
                }
            }
        }, { passive: true });
        zoomVp.addEventListener('touchmove', (e) => {
            if (e.touches.length === 2 && _pinchStart) {
                e.preventDefault();
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy) || 1;
                const nextScale = _pinchStart.scale * (dist / _pinchStart.dist);
                _applyZoomScale(nextScale, 'custom', _pinchStart.cx, _pinchStart.cy);
            }
        }, { passive: false });
        zoomVp.addEventListener('touchend', (e) => {
            if (e.touches.length < 2) _pinchStart = null;
        }, { passive: true });

        document.getElementById('pcPriceFixForm').addEventListener('submit', (e) => {
            e.preventDefault();
            if (!_state || _pickerIdx < 0 || !_state.items[_pickerIdx]) return;
            const parsed = _parseBrNumber(document.getElementById('pcPriceFixInput').value);
            if (!parsed) {
                _setPhotoModalStatus('Informe um valor válido (ex.: 1.290,00).', 'erro');
                return;
            }
            const item = _state.items[_pickerIdx];
            item.cashPrice = parsed;
            document.getElementById('pcPriceFixForm').classList.remove('show');
            _setPhotoModalStatus(`Valor R$ ${_fmtMoney(parsed).full} aplicado ao cartão.`);
            _renderItemsStrip();
            _renderAllPages();
        });

        document.querySelectorAll('[data-pc-tab]').forEach((btn) => {
            btn.addEventListener('click', () => _setMobileTab(btn.dataset.pcTab));
        });
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (zoomOverlay.classList.contains('open')) {
                e.stopPropagation();
                _closeZoomModal();
                return;
            }
            if (photoOverlay.classList.contains('open')) {
                e.stopPropagation();
                _closePhotoModal();
                return;
            }
            if (overlay.classList.contains('open')) close();
        });

        const bindPref = (id, key, isCheck) => {
            const el = document.getElementById(id);
            el.addEventListener(isCheck ? 'change' : 'input', () => {
                if (!_state) return;
                _state.prefs[key] = isCheck ? el.checked : el.value;
                _savePrefs(_state.prefs);
                _renderAllPages();
                if (key === 'showPhotos' && el.checked) _fetchMissingPhotos(false);
            });
        };

        document.getElementById('pcTitle').addEventListener('input', (e) => {
            if (!_state) return;
            _state.title = e.target.value;
            _renderAllPages();
        });
        bindPref('pcFormat', 'format', false);
        bindPref('pcCols', 'colsPref', false);
        bindPref('pcOrder', 'orderPrices', false);
        bindPref('pcBox', 'boxTarget', false);
        bindPref('pcBoxShape', 'boxShape', false);
        bindPref('pcCardMode', 'cardMode', false);
        bindPref('pcShowTotal', 'showInstallmentTotal', true);
        bindPref('pcSignature', 'signature', false);
        bindPref('pcShowPhotos', 'showPhotos', true);
        bindPref('pcSmallerCents', 'smallerCents', true);
        bindPref('pcShowDate', 'showDate', true);
        bindPref('pcShowLogo', 'showLogo', true);

        document.getElementById('pcLineSuffix').addEventListener('input', (e) => {
            if (!_state) return;
            _state.lineSuffix = e.target.value;
            _renderAllPages();
        });
        document.getElementById('pcInstOnlyMaxBtn').addEventListener('click', () => {
            if (!_state || !_state.availableInstallments.length) return;
            const max = _state.availableInstallments[_state.availableInstallments.length - 1];
            _state.selectedInstallments = [max];
            _renderInstallmentChips();
            _renderAllPages();
        });
        document.getElementById('pcInstNoneBtn').addEventListener('click', () => {
            if (!_state) return;
            _state.selectedInstallments = [];
            _renderInstallmentChips();
            _renderAllPages();
        });

        document.getElementById('pcShuffleBtn').addEventListener('click', () => {
            if (!_state) return;
            const others = THEMES.filter((t) => t.id !== _state.prefs.theme);
            const picked = others[Math.floor(Math.random() * others.length)] || THEMES[0];
            const shapes = ['suave', 'reto', 'capsula'];
            _state.prefs.theme = picked.id;
            _state.prefs.boxShape = shapes[Math.floor(Math.random() * shapes.length)];
            document.getElementById('pcBoxShape').value = _state.prefs.boxShape;
            _savePrefs(_state.prefs);
            _renderThemeButtons();
            _renderAllPages();
        });

        document.getElementById('pcLogoInput').addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file || !_state) return;
            const reader = new FileReader();
            reader.onload = async () => {
                const dataUrl = String(reader.result || '');
                if (!dataUrl.startsWith('data:image/')) return;
                _state.logoDataUrl = dataUrl;
                _state.logoImg = await _decodeImage(dataUrl).catch(() => null);
                _saveLogoDataUrl(dataUrl);
                _syncLogoUi();
                _renderAllPages();
            };
            reader.readAsDataURL(file);
            e.target.value = '';
        });

        document.getElementById('pcLogoClearBtn').addEventListener('click', () => {
            if (!_state) return;
            _state.logoDataUrl = '';
            _state.logoImg = null;
            _saveLogoDataUrl('');
            _syncLogoUi();
            _renderAllPages();
        });

        document.getElementById('pcRefreshPhotosBtn').addEventListener('click', () => {
            if (!_state) return;
            _state.items.forEach((it) => {
                if (!it.customPhoto) {
                    it.photoCanvas = null;
                    it.photoUrl = '';
                    it.photoIndex = -1;
                    it.photoState = 'pending';
                }
            });
            _fetchMissingPhotos(true);
        });

        document.getElementById('pcDownloadAllBtn').addEventListener('click', () => _exportAllPages('download'));
        document.getElementById('pcShareAllBtn').addEventListener('click', () => _exportAllPages('share'));
        document.getElementById('pcOpenFullBtn').addEventListener('click', _openInFullGenerator);

        document.getElementById('pcPhotoSearchForm').addEventListener('submit', (e) => {
            e.preventDefault();
            _searchInPhotoModal({ forceLive: false, forceRefresh: true });
        });
        document.getElementById('pcPhotoMoreBtn').addEventListener('click', () => {
            _searchInPhotoModal({ forceLive: true, forceRefresh: true });
        });
        document.getElementById('pcPhotoFile').addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file || !_state || _pickerIdx < 0) return;
            const it = _state.items[_pickerIdx];
            _setPhotoModalStatus('Preparando imagem do aparelho...');
            try {
                const img = await _decodeImage(file);
                it.photoCanvas = _trimWhiteBorders(img);
                it.photoUrl = 'custom:file';
                it.photoState = 'ready';
                it.customPhoto = true;
                _closePhotoModal();
                _renderItemsStrip();
                _renderAllPages();
            } catch (err) {
                _setPhotoModalStatus('Não foi possível ler essa imagem. Tente outro arquivo.', 'erro');
            }
            e.target.value = '';
        });
        document.getElementById('pcPhotoLinkForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!_state || _pickerIdx < 0) return;
            const url = (document.getElementById('pcPhotoLink').value || '').trim();
            if (!/^https?:\/\//i.test(url)) {
                _setPhotoModalStatus('Cole um endereço que comece com http:// ou https://.', 'erro');
                return;
            }
            const it = _state.items[_pickerIdx];
            _setPhotoModalStatus('Carregando imagem do endereço...');
            try {
                const trimmed = await _loadTrimmedPhoto(url, '');
                it.photoCanvas = trimmed;
                it.photoUrl = url;
                it.photoState = 'ready';
                it.customPhoto = true;
                _closePhotoModal();
                _renderItemsStrip();
                _renderAllPages();
            } catch (err) {
                _setPhotoModalStatus('Não foi possível abrir esse endereço de imagem. Tente outro link.', 'erro');
            }
        });
        document.getElementById('pcPhotoAutoBtn').addEventListener('click', () => {
            if (!_state || _pickerIdx < 0) return;
            const it = _state.items[_pickerIdx];
            if (!it) return;
            it.photoCanvas = null;
            it.photoUrl = '';
            it.photoIndex = -1;
            it.photoState = 'pending';
            it.customPhoto = false;
            _closePhotoModal();
            _renderItemsStrip();
            _renderAllPages();
            _fetchMissingPhotos(true);
        });
        document.getElementById('pcPhotoNoneBtn').addEventListener('click', () => {
            if (!_state || _pickerIdx < 0) return;
            const it = _state.items[_pickerIdx];
            if (!it) return;
            it.photoCanvas = null;
            it.photoUrl = '';
            it.photoIndex = -1;
            it.photoState = 'none';
            it.customPhoto = true;
            _closePhotoModal();
            _renderItemsStrip();
            _renderAllPages();
        });
    }

    function _setMobileTab(tab) {
        const active = tab === 'config' ? 'config' : 'preview';
        const modal = document.getElementById('pcModal');
        if (modal) modal.dataset.tab = active;
        document.querySelectorAll('[data-pc-tab]').forEach((btn) => {
            const isSel = btn.dataset.pcTab === active;
            btn.classList.toggle('active', isSel);
            btn.setAttribute('aria-selected', String(isSel));
        });
    }

    function _renderInstallmentChips() {
        const box = document.getElementById('pcInstallmentsBox');
        const wrap = document.getElementById('pcInstallmentChips');
        const hint = document.getElementById('pcInstCountHint');
        if (!box || !wrap || !_state) return;

        const avail = _state.availableInstallments || [];
        if (!avail.length) {
            box.style.display = 'none';
            return;
        }
        box.style.display = 'flex';
        const selSet = new Set(_state.selectedInstallments || []);
        if (hint) {
            hint.textContent = selSet.size ? `(${selSet.size} ativa${selSet.size > 1 ? 's' : ''})` : '(oculto)';
        }
        wrap.innerHTML = avail.map((n) => {
            const active = selSet.has(n) ? ' active' : '';
            return `<button type="button" class="pc-inst-chip${active}" data-inst="${n}" aria-pressed="${selSet.has(n)}">${n}x</button>`;
        }).join('');
        wrap.querySelectorAll('.pc-inst-chip').forEach((btn) => {
            btn.addEventListener('click', () => {
                const n = Number(btn.dataset.inst);
                const cur = new Set(_state.selectedInstallments || []);
                if (cur.has(n)) cur.delete(n);
                else cur.add(n);
                _state.selectedInstallments = Array.from(cur).sort((a, b) => a - b);
                _renderInstallmentChips();
                _renderAllPages();
            });
        });
    }

    function _renderThemeButtons() {
        const wrap = document.getElementById('pcThemes');
        if (!wrap || !_state) return;
        wrap.innerHTML = THEMES.map((t) => {
            const active = t.id === _state.prefs.theme ? ' active' : '';
            return `<button type="button" class="pc-theme-btn${active}" data-theme="${t.id}" title="${_esc(t.name)}">` +
                `<span class="pc-swatch" style="background:linear-gradient(135deg,${t.bgTop},${t.bgBottom});"><i style="background:${t.boxBg};"></i></span>` +
                `<span>${_esc(t.name.split(' ')[0])}</span></button>`;
        }).join('');
        wrap.querySelectorAll('.pc-theme-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                _state.prefs.theme = btn.dataset.theme;
                _savePrefs(_state.prefs);
                _renderThemeButtons();
                _renderAllPages();
            });
        });
    }

    function _syncLogoUi() {
        const thumb = document.getElementById('pcLogoThumb');
        const clearBtn = document.getElementById('pcLogoClearBtn');
        if (!thumb || !clearBtn || !_state) return;
        const has = Boolean(_state.logoDataUrl);
        thumb.style.display = has ? 'block' : 'none';
        if (has) thumb.src = _state.logoDataUrl;
        clearBtn.style.display = has ? 'inline-flex' : 'none';
    }

    function _getRenderOpts(exportScale) {
        const grid = computeGrid(_state.items.length, _state.prefs.format, _state.prefs.colsPref);
        return {
            title: _state.title,
            subtitle: _state.subtitle || '',
            format: _state.prefs.format,
            theme: _state.prefs.theme,
            orderPrices: _state.prefs.orderPrices,
            boxTarget: _state.prefs.boxTarget,
            boxShape: _state.prefs.boxShape,
            cardMode: _state.prefs.cardMode,
            showInstallmentTotal: _state.prefs.showInstallmentTotal !== false,
            selectedInstallments: _state.availableInstallments.length ? _state.selectedInstallments : null,
            lineSuffix: _state.lineSuffix || '',
            smallerCents: _state.prefs.smallerCents,
            showPhotos: _state.prefs.showPhotos,
            showDate: _state.prefs.showDate,
            showLogo: _state.prefs.showLogo,
            signature: _state.prefs.signature,
            logoImg: _state.logoImg,
            grid,
            exportScale,
        };
    }

    function _setStageZoom(next) {
        const clamped = Math.max(1, Math.min(2.5, Math.round(next * 4) / 4));
        if (clamped === _stageZoom && document.getElementById('pcStage')?.children.length) return;
        _stageZoom = clamped;
        const valEl = document.getElementById('pcStageZoomVal');
        if (valEl) valEl.textContent = `${Math.round(_stageZoom * 100)}%`;
        _renderAllPages();
    }

    function _openZoomModal(pageIdx, preserve) {
        if (!_state) return;
        const opts = _getRenderOpts(2);
        const { perPage, pages } = opts.grid;
        const safePage = Math.max(0, Math.min(pages - 1, Number(pageIdx) || 0));
        const slice = _state.items.slice(safePage * perPage, (safePage + 1) * perPage);
        const hiCanvas = _renderPageCanvas(slice, safePage, pages, opts);
        const fmt = FORMATS[opts.format] || FORMATS.stories;

        // Limpa canvas anterior para liberar memória
        if (_zoomState.canvas && _zoomState.canvas !== hiCanvas) {
            _zoomState.canvas.width = _zoomState.canvas.height = 0;
        }
        _zoomState = {
            open: true,
            pageIdx: safePage,
            mode: (preserve && preserve.preserveMode) || 'fit',
            scale: (preserve && preserve.preserveScale) || 1,
            canvas: hiCanvas,
            logicalW: hiCanvas._logicalW || fmt.w,
            logicalH: hiCanvas._logicalH || fmt.h,
        };

        const host = document.getElementById('pcZoomCanvasHost');
        if (host) {
            host.innerHTML = '';
            host.appendChild(hiCanvas);
        }

        const nav = document.getElementById('pcZoomPageNav');
        const navLbl = document.getElementById('pcZoomPageLabel');
        const prevBtn = document.getElementById('pcZoomPrevPage');
        const nextBtn = document.getElementById('pcZoomNextPage');
        if (nav) nav.style.display = pages > 1 ? 'inline-flex' : 'none';
        if (navLbl) navLbl.textContent = `Pág. ${safePage + 1}/${pages}`;
        if (prevBtn) prevBtn.disabled = safePage <= 0;
        if (nextBtn) nextBtn.disabled = safePage >= pages - 1;

        const overlay = document.getElementById('pcZoomOverlay');
        if (overlay) overlay.classList.add('open');

        // Aplica escala preservada ou "Ajustar" após o layout do overlay estar visível
        const applyScale = () => {
            if (preserve && preserve.preserveMode && preserve.preserveMode !== 'fit') {
                _applyZoomScale(preserve.preserveScale, preserve.preserveMode);
            } else {
                _applyZoomScale(null, 'fit');
            }
        };
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(applyScale);
        } else {
            applyScale();
        }
        if (!preserve) {
            _emit('pro_catalog_zoom_open', { page: safePage + 1, pages });
        }
    }

    function _closeZoomModal() {
        _zoomState.open = false;
        if (_zoomState.canvas) {
            _zoomState.canvas.width = _zoomState.canvas.height = 0;
            _zoomState.canvas = null;
        }
        const host = document.getElementById('pcZoomCanvasHost');
        if (host) host.innerHTML = '';
        const overlay = document.getElementById('pcZoomOverlay');
        if (overlay) overlay.classList.remove('open');
    }

    function _applyZoomScale(targetScale, mode, focalClientX, focalClientY) {
        if (!_zoomState.open || !_zoomState.canvas) return;
        const vp = document.getElementById('pcZoomViewport');
        const host = document.getElementById('pcZoomCanvasHost');
        const pctEl = document.getElementById('pcZoomPct');
        const overlay = document.getElementById('pcZoomOverlay');
        if (!vp || !host) return;

        const pad = vp.clientWidth < 520 ? 20 : 36;
        const availW = Math.max(200, vp.clientWidth - pad);
        const availH = Math.max(200, vp.clientHeight - pad);
        const fitScale = Math.min(availW / _zoomState.logicalW, availH / _zoomState.logicalH);

        const prevScale = _zoomState.scale || fitScale;
        const nextMode = mode || 'custom';
        let nextScale;
        if (nextMode === 'fit' || targetScale == null) {
            nextScale = fitScale;
        } else {
            nextScale = Math.max(0.25, Math.min(3.5, Number(targetScale) || 1));
        }

        // Mantém o ponto focal sob o cursor/toque ao dar zoom
        let relX = 0.5;
        let relY = 0.5;
        const hostRect = host.getBoundingClientRect();
        if (typeof focalClientX === 'number' && typeof focalClientY === 'number' && hostRect.width > 0 && hostRect.height > 0) {
            relX = Math.max(0, Math.min(1, (focalClientX - hostRect.left) / hostRect.width));
            relY = Math.max(0, Math.min(1, (focalClientY - hostRect.top) / hostRect.height));
        } else if (prevScale > 0 && hostRect.width > 0 && hostRect.height > 0) {
            const vpRect = vp.getBoundingClientRect();
            relX = Math.max(0, Math.min(1, (vpRect.left + vpRect.width / 2 - hostRect.left) / hostRect.width));
            relY = Math.max(0, Math.min(1, (vpRect.top + vpRect.height / 2 - hostRect.top) / hostRect.height));
        }

        const cssW = Math.max(120, Math.round(_zoomState.logicalW * nextScale));
        const cssH = Math.max(120, Math.round(_zoomState.logicalH * nextScale));
        _zoomState.scale = nextScale;
        _zoomState.mode = nextMode;
        _zoomState.canvas.style.width = `${cssW}px`;
        _zoomState.canvas.style.height = `${cssH}px`;

        if (nextMode === 'fit') {
            vp.scrollLeft = 0;
            vp.scrollTop = 0;
        } else if (typeof focalClientX === 'number' && typeof focalClientY === 'number') {
            const vpRect = vp.getBoundingClientRect();
            const offsetInVpX = focalClientX - vpRect.left;
            const offsetInVpY = focalClientY - vpRect.top;
            vp.scrollLeft = Math.max(0, Math.round(relX * cssW - offsetInVpX + pad / 2));
            vp.scrollTop = Math.max(0, Math.round(relY * cssH - offsetInVpY + pad / 2));
        } else {
            vp.scrollLeft = Math.max(0, Math.round(relX * cssW - vp.clientWidth / 2 + pad / 2));
            vp.scrollTop = Math.max(0, Math.round(relY * cssH - vp.clientHeight / 2 + pad / 2));
        }

        if (pctEl) {
            pctEl.textContent = nextMode === 'fit' ? 'Ajustar' : `${Math.round(nextScale * 100)}%`;
        }
        if (overlay) {
            overlay.querySelectorAll('[data-zoom-preset]').forEach((btn) => {
                const p = btn.dataset.zoomPreset;
                const isActive = (nextMode === 'fit' && p === 'fit')
                    || (nextMode !== 'fit' && p !== 'fit' && Math.abs(Number(p) - nextScale) < 0.03);
                btn.classList.toggle('active', isActive);
            });
        }
    }

    function _renderAllPages() {
        if (!_state) return;
        const stage = document.getElementById('pcStage');
        const statusEl = document.getElementById('pcStatus');
        const dlBtn = document.getElementById('pcDownloadAllBtn');
        const shareBtn = document.getElementById('pcShareAllBtn');
        const stageZoomVal = document.getElementById('pcStageZoomVal');
        if (!stage) return;

        const renderScale = _stageZoom > 1 ? 2 : 1;
        const opts = _getRenderOpts(renderScale);
        const { perPage, pages } = opts.grid;
        const fmt = FORMATS[opts.format] || FORMATS.stories;

        stage.dataset.zoomed = _stageZoom > 1 ? '1' : '0';
        if (stageZoomVal) stageZoomVal.textContent = `${Math.round(_stageZoom * 100)}%`;

        const basePreviewH = typeof window !== 'undefined' && window.innerWidth <= 860
            ? Math.max(260, Math.min(460, window.innerHeight - 300))
            : 520;

        stage.innerHTML = '';
        for (let p = 0; p < pages; p++) {
            const slice = _state.items.slice(p * perPage, (p + 1) * perPage);
            const canvas = _renderPageCanvas(slice, p, pages, opts);
            if (_stageZoom > 1) {
                const targetH = Math.round(basePreviewH * _stageZoom);
                const targetW = Math.round(targetH * (fmt.w / fmt.h));
                canvas.style.width = `${targetW}px`;
                canvas.style.height = `${targetH}px`;
            }

            const wrap = document.createElement('div');
            wrap.className = 'pc-page-card';

            const canvasWrap = document.createElement('div');
            canvasWrap.className = 'pc-canvas-wrap';
            canvasWrap.appendChild(canvas);

            // Cartões clicáveis sobre a prévia (idêntico ao Gerador de Catálogos),
            // sem sujar o canvas exportado em PNG.
            if (opts.showPhotos && Array.isArray(canvas._cardBoxes) && canvas._cardBoxes.length) {
                const hitLayer = document.createElement('div');
                hitLayer.className = 'pc-hit-layer';
                const logW = canvas._logicalW || fmt.w;
                const logH = canvas._logicalH || fmt.h;
                canvas._cardBoxes.forEach((box) => {
                    const targetItem = _state.items[box.itemIndex];
                    if (!targetItem) return;
                    const hit = document.createElement('button');
                    hit.type = 'button';
                    hit.className = 'pc-card-hit';
                    hit.dataset.itemIdx = String(box.itemIndex);
                    hit.style.left = `${(box.x / logW) * 100}%`;
                    hit.style.top = `${(box.y / logH) * 100}%`;
                    hit.style.width = `${(box.w / logW) * 100}%`;
                    hit.style.height = `${(box.h / logH) * 100}%`;
                    hit.title = `Alterar imagem de ${targetItem.name}`;
                    hit.setAttribute('aria-label', `Alterar imagem de ${targetItem.name}`);
                    hit.addEventListener('click', () => _openPhotoModal(box.itemIndex));
                    hitLayer.appendChild(hit);
                });
                canvasWrap.appendChild(hitLayer);
            }

            wrap.appendChild(canvasWrap);

            const actions = document.createElement('div');
            actions.className = 'pc-page-actions';

            const lbl = document.createElement('span');
            lbl.style.cssText = 'font-size:12px;color:#cbd5e1;margin-right:4px;';
            lbl.textContent = pages > 1 ? `Página ${p + 1} de ${pages}` : `${fmt.w * 2}×${fmt.h * 2} (4K)`;
            actions.appendChild(lbl);

            const btnZoom = document.createElement('button');
            btnZoom.type = 'button';
            btnZoom.className = 'pc-btn pc-btn-sm pc-page-zoom-btn';
            btnZoom.textContent = '🔍 Zoom';
            btnZoom.title = 'Ampliar esta página em alta resolução';
            btnZoom.addEventListener('click', () => _openZoomModal(p));
            actions.appendChild(btnZoom);

            const btnSave = document.createElement('button');
            btnSave.type = 'button';
            btnSave.className = 'pc-btn pc-btn-sm pc-btn-primary';
            btnSave.textContent = '💾 Salvar PNG';
            btnSave.addEventListener('click', () => _exportSinglePage(p, 'download'));
            actions.appendChild(btnSave);

            const btnCopy = document.createElement('button');
            btnCopy.type = 'button';
            btnCopy.className = 'pc-btn pc-btn-sm';
            btnCopy.textContent = '📋 Copiar';
            btnCopy.addEventListener('click', () => _exportSinglePage(p, 'copy'));
            actions.appendChild(btnCopy);

            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                const btnShare = document.createElement('button');
                btnShare.type = 'button';
                btnShare.className = 'pc-btn pc-btn-sm pc-btn-accent';
                btnShare.textContent = '📤 Enviar';
                btnShare.addEventListener('click', () => _exportSinglePage(p, 'share'));
                actions.appendChild(btnShare);
            }

            wrap.appendChild(actions);
            stage.appendChild(wrap);
        }

        if (dlBtn) dlBtn.textContent = pages > 1 ? `💾 Baixar ${pages} PNGs` : '💾 Baixar PNG';
        if (shareBtn) {
            const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
            shareBtn.style.display = canShare ? 'inline-flex' : 'none';
        }
        if (statusEl) {
            const loaded = _state.items.filter((i) => i.photoCanvas).length;
            const photoTxt = _state.prefs.showPhotos ? ` · ${loaded}/${_state.items.length} fotos` : '';
            const missingPriceCount = _state.items.filter((i) => !_itemHasPrice(i)).length;
            statusEl.innerHTML = `${_esc(`${_state.items.length} produtos · ${pages} página(s) · ${fmt.w * 2}×${fmt.h * 2}${photoTxt}`)}`
                + (missingPriceCount > 0 ? `<span class="pc-status-warn">⚠️ ${missingPriceCount} sem valor</span>` : '');
        }
        if (_zoomState.open) {
            const prevMode = _zoomState.mode;
            const prevScale = _zoomState.scale;
            _openZoomModal(Math.min(_zoomState.pageIdx, pages - 1), { preserveMode: prevMode, preserveScale: prevScale });
        }
    }

    function _renderItemsStrip() {
        const listEl = document.getElementById('pcItemsList');
        const stripEl = document.getElementById('pcItemsStrip');
        if (!listEl || !_state) return;

        const hasMissingPrice = _state.items.some((i) => !_itemHasPrice(i));
        if (stripEl) stripEl.style.display = (_state.prefs.showPhotos || hasMissingPrice) ? 'flex' : 'none';

        listEl.innerHTML = '';
        _state.items.forEach((it, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pc-item-chip' + (_pickerIdx === idx ? ' active' : '');
            if (it.photoCanvas) {
                const img = document.createElement('img');
                img.src = it.photoCanvas.toDataURL('image/jpeg', 0.7);
                img.alt = '';
                btn.appendChild(img);
            } else {
                const ph = document.createElement('span');
                ph.className = 'pc-chip-ph';
                ph.textContent = it.photoState === 'pending' ? '⏳' : '📷';
                btn.appendChild(ph);
            }
            const nameEl = document.createElement('span');
            nameEl.textContent = it.color ? `${it.name} · ${it.color}` : it.name;
            btn.appendChild(nameEl);
            if (!_itemHasPrice(it)) {
                const warnEl = document.createElement('span');
                warnEl.className = 'pc-no-price-badge';
                warnEl.textContent = '⚠️ Sem valor';
                btn.appendChild(warnEl);
            }
            btn.addEventListener('click', () => _openPhotoModal(idx));
            listEl.appendChild(btn);
        });
    }

    function _setPhotoModalStatus(text, tipo = '') {
        const el = document.getElementById('pcPhotoStatus');
        if (!el) return;
        el.textContent = text || '';
        el.dataset.tipo = tipo;
    }

    function _renderPhotoModalCurrent(item) {
        const curEl = document.getElementById('pcPhotoCurrent');
        if (!curEl) return;
        curEl.innerHTML = '';
        if (item && item.photoCanvas) {
            const img = document.createElement('img');
            img.src = item.photoCanvas.toDataURL('image/jpeg', 0.8);
            img.alt = '';
            curEl.appendChild(img);
        } else {
            curEl.textContent = '📷';
        }
    }

    function _appendPhotoOption(gridEl, cand, item) {
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = 'pc-photo-opt';
        opt.dataset.url = cand.url;
        opt.setAttribute('aria-label', 'Usar esta imagem');
        if (item.photoUrl === cand.url) opt.setAttribute('aria-current', 'true');
        const img = document.createElement('img');
        img.src = cand.url;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => {
            if (!img.dataset.proxied) {
                img.dataset.proxied = '1';
                img.src = _proxyUrl(cand.url, cand.fallbackUrl);
            } else {
                opt.style.display = 'none';
            }
        };
        opt.appendChild(img);
        opt.addEventListener('click', async () => {
            opt.dataset.ocupada = 'sim';
            _setPhotoModalStatus('Preparando imagem selecionada...');
            try {
                const trimmed = await _loadTrimmedPhoto(cand.url, cand.fallbackUrl);
                item.photoCanvas = trimmed;
                item.photoUrl = cand.url;
                item.photoState = 'ready';
                item.customPhoto = true;
                if (!item.candidates.some((c) => c.url === cand.url)) {
                    item.candidates.unshift(cand);
                }
                _closePhotoModal();
                _renderItemsStrip();
                _renderAllPages();
            } catch (err) {
                opt.dataset.ocupada = 'nao';
                opt.style.display = 'none';
                _setPhotoModalStatus('Essa foto não abriu. Escolha outra opção.', 'erro');
            }
        });
        gridEl.appendChild(opt);
    }

    function _openPhotoModal(idx) {
        if (!_state || !_state.items[idx]) return;
        _pickerIdx = idx;
        const item = _state.items[idx];
        _renderItemsStrip();

        document.getElementById('pcPhotoTitle').textContent = item.name;
        document.getElementById('pcPhotoColor').textContent = item.color ? `Cor: ${item.color}` : 'Sem cor informada';
        document.getElementById('pcPhotoQuery').value = item.searchQuery || item.name;
        document.getElementById('pcPhotoLink').value = '';
        document.getElementById('pcPhotoFile').value = '';
        const priceFixForm = document.getElementById('pcPriceFixForm');
        const priceFixInput = document.getElementById('pcPriceFixInput');
        if (priceFixForm && priceFixInput) {
            priceFixInput.value = '';
            priceFixForm.classList.toggle('show', !_itemHasPrice(item));
        }
        _renderPhotoModalCurrent(item);

        const overlay = document.getElementById('pcPhotoOverlay');
        overlay.classList.add('open');

        // Mostra na hora o que já veio na busca inicial e já carrega opções completas
        const gridEl = document.getElementById('pcPhotoGrid');
        gridEl.innerHTML = '';
        if (item.candidates && item.candidates.length) {
            item.candidates.forEach((c) => _appendPhotoOption(gridEl, c, item));
        }
        _searchInPhotoModal({ forceLive: false, forceRefresh: false });
    }

    function _closePhotoModal() {
        _photoSearchToken += 1;
        _pickerIdx = -1;
        const overlay = document.getElementById('pcPhotoOverlay');
        if (overlay) overlay.classList.remove('open');
        _renderItemsStrip();
    }

    async function _searchInPhotoModal({ forceLive = false, forceRefresh = false } = {}) {
        if (!_state || _pickerIdx < 0 || !_state.items[_pickerIdx]) return;
        const mySearch = ++_photoSearchToken;
        const item = _state.items[_pickerIdx];
        const query = (document.getElementById('pcPhotoQuery').value || '').trim();
        const gridEl = document.getElementById('pcPhotoGrid');
        const moreBtn = document.getElementById('pcPhotoMoreBtn');

        if (query.length < 2) {
            _setPhotoModalStatus('Digite pelo menos 2 caracteres para buscar.', 'erro');
            return;
        }
        if (!forceLive) gridEl.innerHTML = '';
        moreBtn.style.display = 'none';
        _setPhotoModalStatus(forceLive ? 'Procurando mais fotos na internet...' : 'Buscando imagens...');

        const colorInQuery = item.color && query.toLowerCase().includes(item.color.toLowerCase()) ? item.color : '';
        const baseModel = query === item.searchQuery ? item.name : '';

        try {
            const { images, canEnrichLive } = await _searchImagesRaw({
                query,
                baseModel,
                color: colorInQuery,
                forceLive,
                forceRefresh,
                max: 18,
            });
            if (mySearch !== _photoSearchToken) return;
            const existing = new Set([...gridEl.querySelectorAll('.pc-photo-opt')].map((b) => b.dataset.url));
            for (const cand of images) {
                if (!existing.has(cand.url)) {
                    existing.add(cand.url);
                    _appendPhotoOption(gridEl, cand, item);
                }
            }
            const total = gridEl.querySelectorAll('.pc-photo-opt').length;
            _setPhotoModalStatus(
                total
                    ? `${total} foto(s) encontrada(s). Clique na que deseja usar no cartão.`
                    : 'Nenhuma foto encontrada para esse termo. Tente ajustar a busca, enviar do aparelho ou colar um link.'
            );
            moreBtn.style.display = (!forceLive && (canEnrichLive || total < 6)) ? 'inline-flex' : 'none';
        } catch (err) {
            if (mySearch !== _photoSearchToken) return;
            _setPhotoModalStatus(`Falha na busca: ${err && err.message ? err.message : 'tente novamente'}.`, 'erro');
            moreBtn.style.display = 'inline-flex';
        }
    }

    async function _fetchMissingPhotos(forceRefresh) {
        if (!_state || !_state.prefs.showPhotos) return;
        const myToken = ++_token;
        const progressEl = document.getElementById('pcPhotoProgress');
        const usedUrls = new Map(); // url -> visualId

        _state.items.forEach((it) => {
            if (it.photoUrl && it.photoCanvas && !usedUrls.has(it.photoUrl)) {
                usedUrls.set(it.photoUrl, it.visualId);
            }
        });

        const pending = _state.items.filter((it) => !it.photoCanvas && it.photoState !== 'none');
        if (!pending.length) {
            if (progressEl) progressEl.textContent = '';
            return;
        }

        let done = 0;
        const queue = pending.slice();
        const updateProg = () => {
            if (progressEl) progressEl.textContent = done < pending.length ? `Buscando fotos… ${done}/${pending.length}` : 'Fotos atualizadas';
        };
        updateProg();

        const worker = async () => {
            while (queue.length) {
                if (myToken !== _token) return;
                const it = queue.shift();
                try {
                    const cands = await _searchCandidatesForItem(it, forceRefresh);
                    if (myToken !== _token) return;
                    it.candidates = cands;

                    // Prioriza URLs ainda não usadas por outro modelo/cor
                    const uniqueFirst = [
                        ...cands.filter((c) => !c.external || !usedUrls.has(c.url) || usedUrls.get(c.url) === it.visualId),
                        ...cands.filter((c) => c.external && usedUrls.has(c.url) && usedUrls.get(c.url) !== it.visualId),
                    ];

                    let opened = false;
                    for (const cand of uniqueFirst) {
                        if (myToken !== _token) return;
                        const reserved = cand.external && !usedUrls.has(cand.url);
                        if (reserved) usedUrls.set(cand.url, it.visualId);
                        try {
                            const trimmed = await _loadTrimmedPhoto(cand.url, cand.fallbackUrl);
                            if (myToken !== _token) return;
                            it.photoCanvas = trimmed;
                            it.photoUrl = cand.url;
                            it.photoIndex = cands.indexOf(cand);
                            it.photoState = 'ready';
                            opened = true;
                            break;
                        } catch (e) {
                            if (reserved && usedUrls.get(cand.url) === it.visualId) usedUrls.delete(cand.url);
                        }
                    }
                    if (!opened) it.photoState = 'error';
                } catch (e) {
                    it.photoState = 'error';
                }
                done += 1;
                updateProg();
                _renderItemsStrip();
                _renderAllPages();
            }
        };

        await Promise.all(Array.from({ length: Math.min(CONCORRENCIA, queue.length) }, worker));
        if (myToken === _token && progressEl) {
            progressEl.textContent = '';
        }
    }

    // ───────────────────────── exportação (PNG 2x / copiar / compartilhar) ─────────────────────────

    function _slugify(str) {
        return String(str || 'catalogo')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48) || 'catalogo';
    }

    function _canvasToPngBlob(canvas) {
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error('Falha ao gerar PNG'));
            }, 'image/png');
        });
    }

    function _downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
    }

    async function _exportSinglePage(pageIdx, mode) {
        if (!_state) return;
        const statusEl = document.getElementById('pcStatus');
        const opts = _getRenderOpts(2); // Exportação 2x (2160px de largura)
        const { perPage, pages } = opts.grid;
        const slice = _state.items.slice(pageIdx * perPage, (pageIdx + 1) * perPage);
        const suffix = pages > 1 ? `-${String(pageIdx + 1).padStart(2, '0')}` : '';
        const filename = `${_slugify(_state.title)}${suffix}.png`;

        try {
            if (statusEl) statusEl.textContent = '⏳ Gerando PNG em alta resolução...';
            const hiCanvas = _renderPageCanvas(slice, pageIdx, pages, opts);
            const blob = await _canvasToPngBlob(hiCanvas);
            hiCanvas.width = hiCanvas.height = 0;

            if (mode === 'copy') {
                if (navigator.clipboard && typeof window.ClipboardItem === 'function') {
                    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
                    if (statusEl) statusEl.textContent = '✅ Imagem copiada! Cole direto no WhatsApp.';
                    _emit('pro_catalog_copy', { pages });
                    return;
                }
                _downloadBlob(blob, filename);
                if (statusEl) statusEl.textContent = '💾 Download iniciado (navegador sem cópia direta de imagem).';
                return;
            }

            if (mode === 'share' && typeof navigator.share === 'function') {
                const file = new File([blob], filename, { type: 'image/png' });
                if (!navigator.canShare || navigator.canShare({ files: [file] })) {
                    await navigator.share({ files: [file], title: _state.title });
                    if (statusEl) statusEl.textContent = '✅ Catálogo compartilhado!';
                    _emit('pro_catalog_share', { pages });
                    return;
                }
            }

            _downloadBlob(blob, filename);
            if (statusEl) statusEl.textContent = `✅ PNG salvo (${filename})!`;
            _emit('pro_catalog_download', { pages });
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            if (statusEl) statusEl.textContent = `⚠️ ${err && err.message ? err.message : 'Erro ao exportar PNG.'}`;
        }
    }

    async function _exportAllPages(mode) {
        if (!_state) return;
        const opts = _getRenderOpts(2);
        const { perPage, pages } = opts.grid;
        if (pages <= 1) return _exportSinglePage(0, mode);

        const statusEl = document.getElementById('pcStatus');
        try {
            const files = [];
            for (let p = 0; p < pages; p++) {
                if (statusEl) statusEl.textContent = `⏳ Gerando página ${p + 1} de ${pages}…`;
                const slice = _state.items.slice(p * perPage, (p + 1) * perPage);
                const hiCanvas = _renderPageCanvas(slice, p, pages, opts);
                const blob = await _canvasToPngBlob(hiCanvas);
                hiCanvas.width = hiCanvas.height = 0;
                const filename = `${_slugify(_state.title)}-${String(p + 1).padStart(2, '0')}.png`;
                files.push({ blob, filename, file: new File([blob], filename, { type: 'image/png' }) });
            }

            if (mode === 'share' && typeof navigator.share === 'function') {
                const shareFiles = files.map((f) => f.file);
                if (!navigator.canShare || navigator.canShare({ files: shareFiles })) {
                    await navigator.share({ files: shareFiles, title: _state.title });
                    if (statusEl) statusEl.textContent = `✅ ${pages} páginas compartilhadas!`;
                    _emit('pro_catalog_share', { pages });
                    return;
                }
            }

            for (const f of files) {
                _downloadBlob(f.blob, f.filename);
                await new Promise((r) => setTimeout(r, 450));
            }
            if (statusEl) statusEl.textContent = `✅ ${pages} imagens PNG salvas!`;
            _emit('pro_catalog_download', { pages });
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            if (statusEl) statusEl.textContent = `⚠️ ${err && err.message ? err.message : 'Erro ao exportar.'}`;
        }
    }

    function _openInFullGenerator() {
        if (!_state) return;
        const listText = buildGeneratorText(_state.title, _state.items, {
            selectedInstallments: _state.availableInstallments.length ? _state.selectedInstallments : null,
        });
        const payload = {
            text: listText,
            title: _state.title,
            signature: _state.prefs.signature || '',
            showPhotos: Boolean(_state.prefs.showPhotos),
            orderPrices: _state.prefs.orderPrices,
            boxTarget: _state.prefs.boxTarget,
            boxShape: _state.prefs.boxShape,
            cardMode: _state.prefs.cardMode,
            smallerCents: Boolean(_state.prefs.smallerCents),
            createdAt: Date.now(),
        };
        try {
            localStorage.setItem(HANDOFF_KEY, JSON.stringify(payload));
        } catch (e) {}
        const base = _state.generatorUrl || './geradorcatalogo/';
        const sep = base.includes('?') ? '&' : '?';
        window.open(`${base}${sep}handoff=1`, '_blank', 'noopener');
        _emit('pro_catalog_open_generator', { count: _state.items.length });
    }

    function _emit(name, meta) {
        if (_state && typeof _state.onEvent === 'function') {
            try { _state.onEvent(name, meta); } catch (e) {}
        }
    }

    // ───────────────────────── API pública ─────────────────────────

    async function open(options) {
        const opts = options && typeof options === 'object' ? options : {};
        const rawItems = Array.isArray(opts.items) ? opts.items : [];
        const items = rawItems.map(normalizeItem).filter((it) => it.name);
        if (items.length < 2) {
            return { ok: false, reason: 'min_items' };
        }

        _injectUi();
        const prefs = _loadPrefs();
        const logoDataUrl = opts.logoDataUrl || _loadSavedLogo();
        let logoImg = null;
        if (logoDataUrl) {
            logoImg = await _decodeImage(logoDataUrl).catch(() => null);
        }

        const availSet = new Set();
        for (const it of items) {
            for (const row of (it.installments || [])) availSet.add(row.count);
        }
        const availableInstallments = Array.from(availSet).sort((a, b) => a - b);

        let selectedInstallments = [];
        if (Array.isArray(opts.selectedInstallments)) {
            selectedInstallments = opts.selectedInstallments
                .map(Number)
                .filter((n) => availSet.has(n))
                .sort((a, b) => a - b);
        } else if (availableInstallments.length <= 6) {
            selectedInstallments = availableInstallments.slice();
        } else if (availableInstallments.length) {
            selectedInstallments = [availableInstallments[availableInstallments.length - 1]];
        }

        const detectedSuffix = items.map((i) => i.lineSuffix).find(Boolean) || '';
        const lineSuffix = typeof opts.lineSuffix === 'string' ? opts.lineSuffix.trim() : detectedSuffix;
        if (typeof opts.showInstallmentTotal === 'boolean') {
            prefs.showInstallmentTotal = opts.showInstallmentTotal;
        }

        _pickerIdx = -1;
        _stageZoom = 1;
        _closeZoomModal();
        _state = {
            title: String(opts.title || 'OFERTAS DO DIA').trim() || 'OFERTAS DO DIA',
            subtitle: String(opts.subtitle || '').trim(),
            items,
            availableInstallments,
            selectedInstallments,
            lineSuffix,
            prefs,
            logoDataUrl,
            logoImg,
            generatorUrl: opts.generatorUrl || './geradorcatalogo/',
            onEvent: typeof opts.onEvent === 'function' ? opts.onEvent : null,
        };

        // Preenche controles
        document.getElementById('pcCountBadge').textContent = `${items.length} produtos`;
        document.getElementById('pcTitle').value = _state.title;
        document.getElementById('pcFormat').value = prefs.format;
        document.getElementById('pcCols').value = prefs.colsPref;
        document.getElementById('pcOrder').value = prefs.orderPrices;
        document.getElementById('pcBox').value = prefs.boxTarget;
        document.getElementById('pcBoxShape').value = prefs.boxShape;
        document.getElementById('pcCardMode').value = prefs.cardMode;
        document.getElementById('pcShowTotal').checked = prefs.showInstallmentTotal !== false;
        document.getElementById('pcLineSuffix').value = lineSuffix;
        document.getElementById('pcSignature').value = prefs.signature || '';
        document.getElementById('pcShowPhotos').checked = Boolean(prefs.showPhotos);
        document.getElementById('pcSmallerCents').checked = Boolean(prefs.smallerCents);
        document.getElementById('pcShowDate').checked = Boolean(prefs.showDate);
        document.getElementById('pcShowLogo').checked = Boolean(prefs.showLogo);

        _renderInstallmentChips();
        _renderThemeButtons();
        _syncLogoUi();
        _renderItemsStrip();
        _renderAllPages();
        _setMobileTab('preview');

        const overlay = document.getElementById('pcOverlay');
        overlay.classList.add('open');
        _emit('pro_catalog_open', { count: items.length });

        if (prefs.showPhotos) {
            _fetchMissingPhotos(false);
        }
        return { ok: true, count: items.length };
    }

    function close() {
        _token += 1;
        _photoSearchToken += 1;
        _pickerIdx = -1;
        _stageZoom = 1;
        _closeZoomModal();
        const photoOverlay = document.getElementById('pcPhotoOverlay');
        if (photoOverlay) photoOverlay.classList.remove('open');
        const overlay = document.getElementById('pcOverlay');
        if (overlay) overlay.classList.remove('open');
    }

    const api = {
        open,
        close,
        normalizeItem,
        resolveItemInstallments,
        computeGrid,
        buildGeneratorText,
        THEMES,
        FORMATS,
        HANDOFF_KEY,
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    if (global) {
        global.ProCatalog = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
