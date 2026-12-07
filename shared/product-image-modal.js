(function (global) {
    'use strict';

    const API_PRODUCT_IMAGES_URL =
        (typeof window !== 'undefined' && window.location && window.location.hostname === 'caixa-kal3.vercel.app')
            ? '/api/product-images'
            : 'https://caixa-kal3.vercel.app/api/product-images';

    const STUDIO_STORAGE_KEY = 'calc_img_studio_nologo_v1';
    const STUDIO_SIZE = 800;
    const FRAME_LABELS = {
        curvo: 'Curvo',
        preta: 'Preta',
        polaroid: 'Polaroid',
        padrao: 'Padrão',
    };

    const _aiQueryCache = new Map();
    const _searchCache = new Map();
    const _blobCache = new Map();
    const _studioBlobCache = new Map();
    const _downloadUrls = [];

    let _initialized = false;
    let _drawerOpen = false;
    let _previewToken = 0;
    let _previewUrl = '';

    let _studioCfg = _loadStudioCfg();

    let _state = {
        items: [],
        activeTabIndex: 0,
        candidates: [],
        selectedCandidateIndex: -1,
        searchToken: 0,
        aiToken: 0,
        source: 'all',
        aiBaseModel: '',
        aiColors: [],
        selectedColor: '',
        canEnrichLive: false,
        lastShareFile: null,
        lastShareText: '',
        rawName: '',
        catalogProductId: null,
        catalogColors: [],
    };

    function _loadStudioCfg() {
        try {
            const raw = JSON.parse(localStorage.getItem(STUDIO_STORAGE_KEY) || 'null');
            if (raw && typeof raw === 'object') {
                const frame = FRAME_LABELS[raw.frame] ? raw.frame : 'curvo';
                return { enabled: Boolean(raw.enabled), frame };
            }
        } catch (e) {}
        return { enabled: false, frame: 'curvo' };
    }

    function _saveStudioCfg() {
        try {
            localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(_studioCfg));
        } catch (e) {}
    }

    function _escHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function _limparQueryImagem(nome) {
        let clean = String(nome || '').trim();
        try {
            clean = clean.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ');
        } catch (e) {}
        return clean
            .replace(/[*_`~|>]+/g, ' ')
            .replace(/\bR\$\s*\d[\d.,]*/gi, ' ')
            .replace(/\s*[-–—]\s*\d{3,5}(?:[.,]\d{2})?\s*$/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 140);
    }

    function _apelidoArquivoImagem(nome, mimeType) {
        const extMap = {
            'image/jpeg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
            'image/gif': 'gif',
            'image/avif': 'avif',
        };
        const ext = extMap[mimeType] || 'jpg';
        const base = String(nome || 'produto')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 50);
        return `${base || 'produto'}.${ext}`;
    }

    async function _copiarTextoSeguro(texto) {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(texto);
            return true;
        }
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    }


    const _ICON = {
        search: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
        external: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
        grid: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
        tag: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/></svg>',
        hand: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11.5v-7a1.5 1.5 0 0 1 3 0v7"/><path d="M14 11.5V6a1.5 1.5 0 0 1 3 0v7.5"/><path d="M8 13.5 6.4 11.9a1.6 1.6 0 0 0-2.3 2.2L8 19c1.2 1.3 2.6 2 4.5 2h1A5.5 5.5 0 0 0 19 15.5V9"/></svg>',
        frame: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><rect x="7.5" y="7.5" width="9" height="9" rx="1.5"/></svg>',
        copy: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
        save: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
        share: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>',
        close: '<svg class="pim-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    };

    function _el(id) {
        return document.getElementById(id);
    }

    function _setStatus(tipo, htmlMsg) {
        const el = _el('pimStatus');
        if (!el) return;
        el.className = 'pim-status' + (tipo ? ' ' + tipo : '');
        el.innerHTML = htmlMsg || '';
    }

    function _injectAssets() {
        if (!_el('pim-fonts')) {
            const link = document.createElement('link');
            link.id = 'pim-fonts';
            link.rel = 'stylesheet';
            link.href = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700&family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap';
            document.head.appendChild(link);
        }
        if (!_el('pim-styles')) {
            const style = document.createElement('style');
            style.id = 'pim-styles';
            style.textContent = `
                body.pim-modal-open { overflow: hidden; }
                .pim-overlay {
                    --pim-bg: #ffffff;
                    --pim-bg-alt: #f8fafc;
                    --pim-text: #1e293b;
                    --pim-muted: #64748b;
                    --pim-border: #cbd5e1;
                    --pim-green: #16a34a;
                    --pim-blue: #2563eb;
                    --pim-orange: #ea580c;
                    --pim-red: #dc2626;
                    position: fixed; inset: 0; z-index: 9800;
                    background: rgba(15, 23, 42, 0.64);
                    backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
                    display: none; align-items: center; justify-content: center; padding: 14px;
                    overscroll-behavior: contain;
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
                }
                .pim-overlay.show { display: flex; }
                .pim-overlay * { box-sizing: border-box; }
                .pim-modal {
                    width: 100%; max-width: 720px; max-height: 92vh; max-height: calc(100dvh - 20px);
                    background: var(--pim-bg-alt); color: var(--pim-text);
                    border: 2px solid var(--pim-border); border-radius: 18px;
                    box-shadow: 0 22px 64px rgba(0,0,0,0.38);
                    display: flex; flex-direction: column; overflow: hidden;
                    overscroll-behavior: contain;
                    animation: pimPop 0.2s ease-out;
                }
                @keyframes pimPop {
                    from { opacity: 0; transform: translateY(10px) scale(0.98); }
                    to { opacity: 1; transform: translateY(0) scale(1); }
                }
                .pim-header {
                    display: flex; align-items: center; justify-content: space-between; gap: 10px;
                    padding: 13px 16px; border-bottom: 1px solid var(--pim-border);
                    background: var(--pim-bg); flex-shrink: 0;
                }
                .pim-title-wrap { min-width: 0; flex: 1; }
                .pim-title { font-size: 1rem; font-weight: 700; color: var(--pim-text); display: flex; align-items: center; gap: 7px; }
                .pim-subtitle {
                    font-size: 0.78rem; color: var(--pim-muted); margin-top: 2px;
                    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                }
                .pim-close {
                    background: var(--pim-bg-alt); border: 1.5px solid var(--pim-border);
                    color: var(--pim-muted); border-radius: 9px; width: 34px; height: 34px;
                    font-size: 1rem; cursor: pointer; flex-shrink: 0; padding: 0; margin: 0;
                    display: inline-flex; align-items: center; justify-content: center; transition: all 0.15s;
                }
                .pim-close:hover { border-color: var(--pim-red); color: var(--pim-red); }
                .pim-tabs {
                    display: none; gap: 6px; padding: 9px 14px;
                    border-bottom: 1px solid var(--pim-border);
                    overflow-x: auto; flex-shrink: 0; background: var(--pim-bg-alt); scrollbar-width: thin;
                }
                .pim-tabs.show { display: flex; }
                .pim-tab {
                    display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;
                    padding: 5px 11px; border-radius: 999px; cursor: pointer; margin: 0; width: auto;
                    border: 1.5px solid var(--pim-border); background: var(--pim-bg);
                    color: var(--pim-muted); font-size: 0.8rem; font-weight: 600; max-width: 220px; transition: all 0.15s;
                }
                .pim-tab.active {
                    border-color: var(--pim-blue); background: rgba(37, 99, 235, 0.12); color: var(--pim-blue);
                }
                .pim-tab-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                .pim-tab.pim-tab-queue,
                .pim-tab.pim-tab-queue:hover { background: #0E7C86 !important; border-color: #0E7C86 !important; color: #fff !important; font-weight: 700; max-width: none !important; }
                .pim-tab.pim-tab-queue .pim-ico { width: 14px; height: 14px; }
                .pim-search {
                    display: flex; gap: 8px; padding: 10px 16px;
                    border-bottom: 1px solid var(--pim-border); background: var(--pim-bg);
                    flex-shrink: 0; align-items: center;
                }
                .pim-search input {
                    flex: 1; min-width: 0; width: auto !important; padding: 9px 12px !important; font-size: 15px !important;
                    border: 1.5px solid var(--pim-border) !important; border-radius: 10px !important;
                    background: var(--pim-bg-alt) !important; color: var(--pim-text) !important; margin: 0 !important;
                }
                .pim-search input:focus { outline: none; border-color: var(--pim-blue) !important; background: #fff !important; }
                .pim-search-btn {
                    padding: 9px 14px !important; border-radius: 10px !important; border: none !important; cursor: pointer;
                    background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%) !important; width: auto !important; margin: 0 !important;
                    color: #fff !important; font-weight: 700; font-size: 0.85rem !important; white-space: nowrap; flex-shrink: 0;
                }
                .pim-google-link {
                    padding: 8px 11px; border-radius: 10px; border: 1.5px solid var(--pim-border);
                    color: var(--pim-muted); text-decoration: none; font-size: 0.82rem; font-weight: 600;
                    white-space: nowrap; flex-shrink: 0; background: var(--pim-bg); transition: all 0.15s;
                }
                .pim-google-link:hover { border-color: var(--pim-green); color: var(--pim-green); }
                .pim-filter-row {
                    display: flex; align-items: center; gap: 6px;
                    padding: 7px 16px; border-bottom: 1px solid var(--pim-border);
                    background: var(--pim-bg); flex-shrink: 0; flex-wrap: wrap;
                }
                .pim-src-btn {
                    display: inline-flex; align-items: center; gap: 5px; cursor: pointer; user-select: none;
                    padding: 5px 11px !important; border-radius: 999px !important; border: 1.5px solid var(--pim-border) !important;
                    background: var(--pim-bg-alt) !important; color: var(--pim-muted) !important;
                    font-size: 0.77rem !important; font-weight: 600; width: auto !important; margin: 0 !important; transition: all 0.15s;
                }
                .pim-src-btn.ativo { border-color: var(--pim-blue) !important; background: rgba(37,99,235,0.12) !important; color: var(--pim-blue) !important; }
                .pim-src-btn.ativo-olx { border-color: var(--pim-orange) !important; background: rgba(234,88,12,0.12) !important; color: var(--pim-orange) !important; }
                .pim-src-btn.ativo-real { border-color: var(--pim-green) !important; background: rgba(22,163,74,0.13) !important; color: var(--pim-green) !important; }
                .pim-filter-hint { font-size: 0.72rem; color: var(--pim-muted); opacity: 0.85; margin-left: auto; }
                .pim-color-row {
                    display: none; align-items: center; gap: 5px;
                    padding: 5px 16px; border-bottom: 1px solid var(--pim-border);
                    background: var(--pim-bg-alt); flex-shrink: 0;
                    overflow-x: auto; flex-wrap: nowrap; scrollbar-width: none;
                }
                .pim-color-row::-webkit-scrollbar { display: none; }
                .pim-color-row.show { display: flex; }
                .pim-color-lbl { font-size: 0.72rem; font-weight: 700; color: var(--pim-muted); flex-shrink: 0; }
                .pim-color-btn {
                    padding: 3px 9px !important; border-radius: 999px !important; border: 1.5px solid var(--pim-border) !important;
                    background: var(--pim-bg) !important; color: var(--pim-muted) !important; margin: 0 !important; width: auto !important;
                    font-size: 0.72rem !important; font-weight: 600; cursor: pointer; flex-shrink: 0; transition: all 0.15s;
                }
                .pim-color-btn.ativo { border-color: var(--pim-green) !important; background: rgba(22,163,74,0.14) !important; color: var(--pim-green) !important; }
                .pim-color-count { font-size: 0.62rem; opacity: 0.75; margin-left: 2px; }
                .pim-body {
                    flex: 1 1 auto; min-height: 120px; overflow-y: auto; -webkit-overflow-scrolling: touch;
                    overscroll-behavior: contain; padding: 12px 14px;
                }
                .pim-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(136px, 1fr)); gap: 10px; }
                .pim-tile {
                    position: relative; border: 2px solid var(--pim-border); border-radius: 12px;
                    background: var(--pim-bg); overflow: hidden; cursor: pointer;
                    display: flex; flex-direction: column; transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
                }
                .pim-tile:hover { transform: translateY(-2px); border-color: var(--pim-blue); }
                .pim-tile.selected { border-color: var(--pim-green); box-shadow: 0 0 0 3px rgba(22,163,74,0.22); }
                .pim-thumb-wrap {
                    width: 100%; height: 124px; background: #fff;
                    display: flex; align-items: center; justify-content: center; padding: 6px;
                }
                .pim-thumb-wrap img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
                .pim-tile-check {
                    position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; border-radius: 50%;
                    background: var(--pim-green); color: #fff; font-size: 0.78rem; font-weight: 700;
                    display: none; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(0,0,0,0.25);
                }
                .pim-tile.selected .pim-tile-check { display: flex; }
                .pim-tile-meta {
                    padding: 6px 8px; font-size: 0.7rem; color: var(--pim-muted);
                    display: flex; justify-content: space-between; align-items: center; gap: 4px;
                    border-top: 1px solid var(--pim-border);
                }
                .pim-tile-domain { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                .pim-tile-dims { flex-shrink: 0; font-weight: 600; }
                .pim-enrich-wrap { display: flex; justify-content: center; padding: 12px 0 4px; }
                .pim-enrich-btn {
                    padding: 8px 16px !important; border-radius: 999px !important;
                    border: 1.5px dashed var(--pim-blue) !important; background: rgba(37, 99, 235, 0.06) !important;
                    color: var(--pim-blue) !important; font-size: 0.8rem !important; font-weight: 700;
                    cursor: pointer; width: auto !important; margin: 0 !important; transition: all 0.15s;
                }
                .pim-enrich-btn:hover:not(:disabled) { background: rgba(37, 99, 235, 0.14) !important; }
                .pim-enrich-btn:disabled { opacity: 0.6; cursor: wait; }
                .pim-empty { text-align: center; padding: 28px 14px; color: var(--pim-muted); font-size: 0.88rem; line-height: 1.55; }
                .pim-spinner {
                    border: 3px solid #e2e8f0; border-top: 3px solid var(--pim-blue); border-radius: 50%;
                    width: 28px; height: 28px; animation: pimSpin 0.9s linear infinite; margin: 0 auto 10px;
                }
                @keyframes pimSpin { to { transform: rotate(360deg); } }
                .pim-footer {
                    border-top: 1px solid var(--pim-border);
                    padding: 10px 14px calc(10px + env(safe-area-inset-bottom, 0px));
                    background: var(--pim-bg); flex-shrink: 0; display: flex; flex-direction: column; gap: 7px;
                }
                .pim-studio-box {
                    border: 1.5px solid var(--pim-border); border-radius: 11px;
                    background: var(--pim-bg-alt); padding: 7px 10px;
                }
                .pim-studio-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: nowrap; }
                .pim-studio-toggle {
                    display: inline-flex; align-items: center; gap: 7px; cursor: pointer; user-select: none;
                    font-size: 0.8rem; font-weight: 700; color: var(--pim-text); margin: 0; min-width: 0; white-space: nowrap;
                }
                .pim-studio-toggle input[type="checkbox"] { width: 16px; height: 16px; accent-color: var(--pim-green); cursor: pointer; flex-shrink: 0; transform: none !important; }
                .pim-studio-top-right { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
                .pim-studio-badge {
                    font-size: 0.7rem; font-weight: 600; color: var(--pim-muted);
                    background: var(--pim-bg); border: 1px solid var(--pim-border);
                    padding: 2px 8px; border-radius: 999px; white-space: nowrap; max-width: 190px; overflow: hidden; text-overflow: ellipsis;
                }
                .pim-studio-drawer-btn {
                    padding: 3px 9px !important; border-radius: 999px !important; border: 1.5px solid var(--pim-blue) !important;
                    background: rgba(37,99,235,0.08) !important; color: var(--pim-blue) !important;
                    font-size: 0.72rem !important; font-weight: 700; cursor: pointer; white-space: nowrap; width: auto !important; margin: 0 !important;
                }
                .pim-studio-panel {
                    display: none; flex-direction: column; gap: 6px;
                    margin-top: 7px; padding-top: 7px; border-top: 1px solid var(--pim-border);
                }
                .pim-studio-panel.open { display: flex; }
                .pim-studio-frames { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
                .pim-studio-frame-btn {
                    padding: 6px 4px !important; border-radius: 8px !important; border: 1.5px solid var(--pim-border) !important;
                    background: var(--pim-bg) !important; color: var(--pim-muted) !important; margin: 0 !important; width: 100% !important;
                    font-size: 0.72rem !important; font-weight: 700; cursor: pointer; text-align: center; line-height: 1.2;
                }
                .pim-studio-frame-btn.ativo {
                    border-color: var(--pim-green) !important; background: rgba(22,163,74,0.14) !important; color: var(--pim-green) !important;
                }
                .pim-selected-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
                .pim-sel-preview { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; }
                .pim-sel-preview img {
                    width: 44px; height: 44px; object-fit: contain; background: #fff;
                    border: 1.5px solid var(--pim-border); border-radius: 8px; flex-shrink: 0;
                }
                .pim-sel-preview img.studio-preview-thumb { width: 52px; height: 52px; cursor: zoom-in; }
                .pim-sel-info { min-width: 0; font-size: 0.78rem; color: var(--pim-muted); }
                .pim-sel-info strong { display: block; color: var(--pim-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .pim-sel-info span { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .pim-actions { display: flex; gap: 8px; flex-wrap: wrap; }
                .pim-btn {
                    padding: 10px 14px !important; border-radius: 10px !important; border: none !important; cursor: pointer;
                    font-size: 0.85rem !important; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
                    min-height: 40px; white-space: nowrap; width: auto !important; margin: 0 !important; color: #fff !important;
                    transition: opacity 0.15s, transform 0.15s;
                }
                .pim-btn:disabled { opacity: 0.48; cursor: not-allowed; }
                .pim-btn-copy { background: linear-gradient(135deg, #22c55e, #15803d) !important; }
                .pim-btn-save { background: linear-gradient(135deg, #3b82f6, #1d4ed8) !important; }
                .pim-btn-share { background: linear-gradient(135deg, #f97316, #ea580c) !important; }
                .pim-caption-opt {
                    display: inline-flex; align-items: center; gap: 7px; cursor: pointer; user-select: none;
                    font-size: 0.77rem; font-weight: 600; color: var(--pim-muted); margin: 0;
                }
                .pim-caption-opt input[type="checkbox"] { width: 15px; height: 15px; accent-color: var(--pim-orange); cursor: pointer; flex-shrink: 0; transform: none !important; }
                .pim-status {
                    font-size: 0.76rem; color: var(--pim-muted);
                    display: flex; align-items: center; gap: 8px; flex-wrap: wrap; line-height: 1.3;
                }
                .pim-status:empty { display: none; }
                .pim-status.ok { color: var(--pim-green); font-weight: 600; }
                .pim-status.err { color: var(--pim-red); font-weight: 600; }
                .pim-status.warn { color: var(--pim-orange); font-weight: 600; }
                @media (max-width: 600px) {
                    .pim-overlay { padding: 5px; }
                    .pim-modal { max-height: 96vh; max-height: calc(100dvh - 10px); border-radius: 14px; }
                    .pim-header { padding: 8px 12px; gap: 8px; }
                    .pim-title { font-size: 0.92rem; }
                    .pim-subtitle { font-size: 0.72rem; }
                    .pim-close { width: 30px; height: 30px; font-size: 0.9rem; border-radius: 8px; }
                    .pim-tabs { padding: 6px 10px; gap: 5px; }
                    .pim-tab { padding: 4px 9px; font-size: 0.74rem; max-width: 175px; }
                    .pim-search { flex-wrap: nowrap; padding: 7px 10px; gap: 6px; }
                    .pim-search input { font-size: 16px !important; padding: 7px 10px !important; }
                    .pim-search-btn { padding: 8px 11px !important; font-size: 0.82rem !important; }
                    .pim-search-btn .pim-search-txt { display: none; }
                    .pim-google-link { padding: 7px 9px; font-size: 0.76rem; }
                    .pim-filter-row { padding: 6px 10px; gap: 5px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
                    .pim-filter-row::-webkit-scrollbar { display: none; }
                    .pim-src-btn { padding: 4px 10px !important; font-size: 0.74rem !important; flex-shrink: 0; }
                    .pim-filter-hint { display: none; }
                    .pim-color-row { padding: 4px 10px; gap: 4px; }
                    .pim-color-btn { padding: 2px 8px !important; font-size: 0.7rem !important; }
                    .pim-body { min-height: 92px; padding: 8px 10px; }
                    .pim-grid { grid-template-columns: repeat(2, 1fr); gap: 7px; }
                    .pim-thumb-wrap { height: 96px; padding: 4px; }
                    .pim-tile-meta { padding: 4px 6px; font-size: 0.66rem; }
                    .pim-footer { padding: 8px 10px calc(8px + env(safe-area-inset-bottom, 0px)); gap: 6px; }
                    .pim-studio-box { padding: 6px 8px; border-radius: 9px; }
                    .pim-studio-toggle { font-size: 0.76rem; gap: 5px; }
                    .pim-studio-size-txt { display: none; }
                    .pim-studio-badge { font-size: 0.66rem; padding: 2px 7px; max-width: 130px; }
                    .pim-studio-drawer-btn { padding: 3px 8px !important; font-size: 0.7rem !important; }
                    .pim-studio-panel { gap: 5px; margin-top: 6px; padding-top: 6px; }
                    .pim-studio-frame-btn { padding: 5px 2px !important; font-size: 0.67rem !important; }
                    .pim-selected-bar { flex-direction: column; align-items: stretch; gap: 6px; }
                    .pim-sel-preview { gap: 8px; }
                    .pim-sel-preview img, .pim-sel-preview img.studio-preview-thumb { width: 40px; height: 40px; }
                    .pim-sel-info { font-size: 0.72rem; }
                    .pim-actions { display: flex; flex-wrap: nowrap; gap: 6px; width: 100%; }
                    .pim-actions .pim-btn {
                        flex: 1 1 0; min-width: 0; padding: 8px 6px !important; min-height: 38px; font-size: 0.76rem !important; gap: 4px;
                    }
                    .pim-actions .pim-btn-share { flex: 1.25 1 0; }
                    .pim-caption-opt { font-size: 0.72rem; gap: 6px; }
                    .pim-status { font-size: 0.72rem; }
                }
                @media (max-height: 540px) {
                    .pim-modal { overflow-y: auto; -webkit-overflow-scrolling: touch; }
                    .pim-body { flex: 0 0 auto; min-height: 110px; max-height: 46dvh; }
                }
                /* ── Tema moderno (camada final: só aparência, sem mudar comportamento) ── */
                .pim-overlay {
                    --pim-bg: #ffffff; --pim-bg-alt: #F4F6F9; --pim-text: #141A22; --pim-muted: #5A6474;
                    --pim-border: #DDE2EA; --pim-green: #1F8A4C; --pim-blue: #0E7C86; --pim-orange: #B4651A; --pim-red: #C8372D;
                    --pim-gel-soft: #E3F3F4; --pim-gel-ink: #0A5F67;
                    background: rgba(20, 26, 34, 0.55);
                    font-family: "Instrument Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
                }
                .pim-ico { width: 16px; height: 16px; flex-shrink: 0; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
                .pim-modal { background: var(--pim-bg); border: 1px solid var(--pim-border); border-radius: 20px; box-shadow: 0 30px 80px -24px rgba(20,26,34,0.55); }
                .pim-header { padding: 16px 18px 12px; border-bottom: none; }
                .pim-title { font-family: "Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif; font-size: 1.12rem; font-weight: 700; letter-spacing: -0.015em; }
                .pim-subtitle { font-size: 0.8rem; margin-top: 3px; }
                .pim-close { background: transparent; border: 1px solid var(--pim-border); border-radius: 10px; color: var(--pim-muted); }
                .pim-close:hover { border-color: var(--pim-text); color: var(--pim-text); background: var(--pim-bg-alt); }
                .pim-search { padding: 4px 18px 12px; border-bottom: none; gap: 8px; }
                .pim-search input {
                    border: 1px solid var(--pim-border) !important; border-radius: 12px !important; background: var(--pim-bg-alt) !important;
                    padding: 10px 14px !important; transition: border-color .15s, box-shadow .15s, background .15s;
                }
                .pim-search input:focus { border-color: var(--pim-blue) !important; background: #fff !important; box-shadow: 0 0 0 3px rgba(14,124,134,0.16); }
                .pim-search-btn {
                    background: var(--pim-text) !important; border-radius: 12px !important; padding: 10px 16px !important;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                .pim-search-btn:hover { background: #2A323D !important; }
                .pim-google-link {
                    display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--pim-border);
                    border-radius: 12px; padding: 9px 12px; color: var(--pim-text);
                }
                .pim-google-link:hover { border-color: var(--pim-text); color: var(--pim-text); background: var(--pim-bg-alt); }
                .pim-filter-row { padding: 0 18px 10px; border-bottom: none; gap: 6px; }
                .pim-src-btn {
                    border: 1px solid var(--pim-border) !important; background: #fff !important; color: var(--pim-muted) !important;
                    padding: 6px 12px !important; font-weight: 600;
                }
                .pim-src-btn:hover { color: var(--pim-text) !important; border-color: #B9C2CF !important; }
                .pim-src-btn.ativo, .pim-src-btn.ativo-olx, .pim-src-btn.ativo-real {
                    background: var(--pim-text) !important; border-color: var(--pim-text) !important; color: #fff !important;
                }
                .pim-filter-hint { font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; font-size: 0.68rem; letter-spacing: 0.02em; }
                .pim-color-row { padding: 0 18px 12px; border-bottom: 1px solid var(--pim-border); background: var(--pim-bg); gap: 6px; }
                .pim-color-lbl { font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; font-weight: 500; font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.06em; margin-right: 2px; }
                .pim-color-btn { border: 1px solid var(--pim-border) !important; background: #fff !important; color: var(--pim-text) !important; padding: 4px 11px !important; }
                .pim-color-btn.ativo { background: var(--pim-gel-soft) !important; border-color: var(--pim-blue) !important; color: var(--pim-gel-ink) !important; }
                .pim-color-count { font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; opacity: 0.7; }
                .pim-body { background: var(--pim-bg-alt); padding: 14px 16px; }
                .pim-grid { gap: 12px; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
                .pim-tile {
                    border: 1px solid var(--pim-border); border-radius: 14px; background: #fff;
                    box-shadow: 0 1px 2px rgba(20,26,34,0.05);
                }
                .pim-tile:hover { border-color: #B9C2CF; box-shadow: 0 10px 24px -14px rgba(20,26,34,0.35); }
                .pim-tile.selected { border-color: var(--pim-blue); box-shadow: 0 0 0 3px rgba(14,124,134,0.22); }
                .pim-thumb-wrap { height: 132px; margin: 6px 6px 0; width: auto; border-radius: 10px; background: #fff; }
                .pim-tile-check { background: var(--pim-blue); top: 9px; right: 9px; }
                .pim-tile-meta { border-top: none; padding: 6px 10px 8px; font-size: 0.68rem; }
                .pim-tile-dims { font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; font-weight: 500; }
                .pim-enrich-btn { border: 1px dashed var(--pim-blue) !important; background: #fff !important; color: var(--pim-gel-ink) !important; }
                .pim-enrich-btn:hover:not(:disabled) { background: var(--pim-gel-soft) !important; }
                .pim-spinner { border-color: var(--pim-border); border-top-color: var(--pim-blue); }
                .pim-footer { padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px)); gap: 9px; }
                .pim-studio-box { border: 1px solid var(--pim-border); border-radius: 12px; background: #fff; }
                .pim-studio-toggle { font-weight: 600; }
                .pim-studio-toggle input[type="checkbox"], .pim-caption-opt input[type="checkbox"] { accent-color: var(--pim-blue); }
                .pim-studio-toggle .pim-ico { color: var(--pim-muted); }
                .pim-studio-badge { font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; font-weight: 500; }
                .pim-studio-drawer-btn { border: 1px solid var(--pim-border) !important; background: #fff !important; color: var(--pim-text) !important; }
                .pim-studio-frame-btn { border: 1px solid var(--pim-border) !important; color: var(--pim-text) !important; }
                .pim-studio-frame-btn.ativo { background: var(--pim-gel-soft) !important; border-color: var(--pim-blue) !important; color: var(--pim-gel-ink) !important; }
                .pim-sel-preview img { border: 1px solid var(--pim-border); border-radius: 10px; }
                .pim-btn { border-radius: 12px !important; font-weight: 600; transition: background .15s, box-shadow .15s, transform .08s; }
                .pim-btn:not(:disabled):active { transform: translateY(1px); }
                .pim-btn-copy { background: var(--pim-blue) !important; }
                .pim-btn-copy:not(:disabled):hover { background: var(--pim-gel-ink) !important; }
                .pim-btn-save { background: #fff !important; color: var(--pim-text) !important; border: 1px solid var(--pim-border) !important; }
                .pim-btn-save:not(:disabled):hover { border-color: var(--pim-text) !important; }
                .pim-btn-share { background: var(--pim-text) !important; }
                .pim-btn-share:not(:disabled):hover { background: #2A323D !important; }
                .pim-caption-opt { font-weight: 500; }
                .pim-status.warn { color: #9A5B12; }
                .pim-overlay :focus-visible { outline: 2px solid var(--pim-blue); outline-offset: 2px; }
                @media (max-width: 600px) {
                    .pim-header { padding: 12px 12px 8px; }
                    .pim-search, .pim-filter-row, .pim-color-row { padding-left: 12px; padding-right: 12px; }
                    .pim-grid { grid-template-columns: repeat(2, 1fr); gap: 8px; }
                    .pim-thumb-wrap { height: 104px; }
                }
                @media (prefers-reduced-motion: reduce) {
                    .pim-modal { animation: none; }
                    .pim-overlay * { transition: none !important; }
                }
            `;
            document.head.appendChild(style);
        }

        if (!_el('pimOverlay')) {
            const overlay = document.createElement('div');
            overlay.id = 'pimOverlay';
            overlay.className = 'pim-overlay';
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-labelledby', 'pimTitle');
            overlay.innerHTML = `
                <div class="pim-modal" id="pimModal">
                    <div class="pim-header">
                        <div class="pim-title-wrap">
                            <div class="pim-title" id="pimTitle">Fotos do produto</div>
                            <div class="pim-subtitle" id="pimSubtitle">Busca pelo nome exato</div>
                        </div>
                        <button type="button" class="pim-close" id="pimCloseBtn" title="Fechar (Esc)" aria-label="Fechar">${_ICON.close}</button>
                    </div>
                    <div class="pim-tabs" id="pimTabs"></div>
                    <div class="pim-search">
                        <input type="text" id="pimQuery" placeholder="Digite o nome do produto para buscar...">
                        <button type="button" class="pim-search-btn" id="pimSearchBtn" title="Buscar imagens" aria-label="Buscar imagens">${_ICON.search}<span class="pim-search-txt">Buscar</span></button>
                        <a class="pim-google-link" id="pimGoogleLink" href="https://www.google.com/search?tbm=isch" target="_blank" rel="noopener noreferrer" title="Abrir pesquisa no Google Imagens">Google ${_ICON.external}</a>
                    </div>
                    <div class="pim-filter-row" id="pimFilterRow">
                        <button type="button" class="pim-src-btn ativo" data-src="all" title="Busca geral de imagens">${_ICON.grid} Geral</button>
                        <button type="button" class="pim-src-btn" data-src="olx" title="Fotos reais de anúncios na OLX">${_ICON.tag} OLX</button>
                        <button type="button" class="pim-src-btn" data-src="real" title="Fotos reais do produto na mão (hands-on)">${_ICON.hand} Na mão</button>
                        <span class="pim-filter-hint" id="pimFilterHint">Todas as fontes</span>
                    </div>
                    <div class="pim-color-row" id="pimColorRow"></div>
                    <div class="pim-body" id="pimBody">
                        <div class="pim-empty">Selecione um produto ou digite o nome acima para buscar imagens.</div>
                    </div>
                    <div class="pim-footer" id="pimFooter">
                        <div class="pim-studio-box" id="pimStudioBox">
                            <div class="pim-studio-top">
                                <label class="pim-studio-toggle" title="Encaixa a imagem em 800×800 completando o fundo com os pixels da foto">
                                    <input type="checkbox" id="pimStudioEnabled">
                                    ${_ICON.frame}<span>Montagem<span class="pim-studio-size-txt"> 800×800</span></span>
                                </label>
                                <div class="pim-studio-top-right">
                                    <span class="pim-studio-badge" id="pimStudioBadge">Opcional</span>
                                    <button type="button" class="pim-studio-drawer-btn" id="pimStudioDrawerBtn" style="display:none;">Ajustar ▾</button>
                                </div>
                            </div>
                            <div class="pim-studio-panel" id="pimStudioPanel">
                                <div class="pim-studio-frames" id="pimStudioFrames">
                                    <button type="button" class="pim-studio-frame-btn ativo" data-frame="curvo" title="Quadrado centralizado com bordas curvas e leve sombra inclinada">Curvo</button>
                                    <button type="button" class="pim-studio-frame-btn" data-frame="preta" title="Borda grossa preta destacando o produto">Preta</button>
                                    <button type="button" class="pim-studio-frame-btn" data-frame="polaroid" title="Estilo foto Instagram parecendo Polaroid">Polaroid</button>
                                    <button type="button" class="pim-studio-frame-btn" data-frame="padrao" title="Preenchimento 800×800 completado com os pixels da foto">Padrão</button>
                                </div>
                            </div>
                        </div>
                        <div class="pim-selected-bar">
                            <div class="pim-sel-preview" id="pimSelPreview" style="display:none;">
                                <img id="pimSelThumb" src="" alt="Prévia selecionada" referrerpolicy="no-referrer">
                                <div class="pim-sel-info">
                                    <strong id="pimSelTitle">Nenhuma imagem selecionada</strong>
                                    <span id="pimSelMeta"></span>
                                </div>
                            </div>
                            <div class="pim-actions">
                                <button type="button" class="pim-btn pim-btn-copy" id="pimBtnCopy" disabled>${_ICON.copy} Copiar</button>
                                <button type="button" class="pim-btn pim-btn-save" id="pimBtnSave" disabled>${_ICON.save} Salvar</button>
                                <button type="button" class="pim-btn pim-btn-share" id="pimBtnShare" style="display:none;" disabled>${_ICON.share} Compartilhar</button>
                            </div>
                        </div>
                        <label class="pim-caption-opt" id="pimCaptionWrap" style="display:none;">
                            <input type="checkbox" id="pimIncludeCaption" checked>
                            <span>Enviar com o nome do produto na legenda</span>
                        </label>
                        <div class="pim-status" id="pimStatus"></div>
                    </div>
                </div>
            `;
            document.body.appendChild(overlay);
        }
    }

    function _bindEvents() {
        if (_initialized) return;
        _initialized = true;

        const overlay = _el('pimOverlay');
        const modal = _el('pimModal');
        const queryEl = _el('pimQuery');

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });
        modal.addEventListener('click', (e) => e.stopPropagation());
        _el('pimCloseBtn').addEventListener('click', close);

        queryEl.addEventListener('input', () => {
            if (_state.selectedColor !== '__manual__') {
                _state.selectedColor = '__manual__';
                _renderColors();
            }
            // Digitou outro termo: deixa o banco re-identificar o produto pelo que foi digitado
            _state.catalogProductId = null;
            _state.rawName = '';
            _updateGoogleLink();
        });
        queryEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                search(true);
            }
        });
        _el('pimSearchBtn').addEventListener('click', () => search(true));

        document.querySelectorAll('.pim-src-btn').forEach((btn) => {
            btn.addEventListener('click', () => _selectSource(btn.dataset.src));
        });

        _el('pimStudioEnabled').addEventListener('change', () => {
            _studioCfg.enabled = Boolean(_el('pimStudioEnabled').checked);
            _drawerOpen = _studioCfg.enabled;
            _state.lastShareFile = null;
            _saveStudioCfg();
            _syncStudioUi();
            _updateSelectedBar();
        });

        _el('pimStudioDrawerBtn').addEventListener('click', () => {
            if (!_studioCfg.enabled) return;
            _drawerOpen = !_drawerOpen;
            _syncStudioUi();
        });

        document.querySelectorAll('.pim-studio-frame-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const f = btn.dataset.frame;
                if (!FRAME_LABELS[f]) return;
                _studioCfg.frame = f;
                _state.lastShareFile = null;
                _saveStudioCfg();
                _syncStudioUi();
                if (_studioCfg.enabled) _updateStudioPreview();
            });
        });

        _el('pimSelThumb').addEventListener('click', _openLightbox);
        _el('pimBtnCopy').addEventListener('click', copyImage);
        _el('pimBtnSave').addEventListener('click', saveImage);
        _el('pimBtnShare').addEventListener('click', shareImage);

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (_el('pimLightbox')) {
                _closeLightbox();
            } else if (overlay && overlay.classList.contains('show')) {
                close();
            }
        });
    }

    function _getActiveSource() {
        const src = _state.source;
        return (src === 'olx' || src === 'real') ? src : 'all';
    }

    function _buildGoogleTerm(q, src) {
        const clean = String(q || '').trim() || 'produto';
        if (src === 'olx') return /site:olx/i.test(clean) ? clean : `site:olx.com.br ${clean}`;
        if (src === 'real') return /\bhands[\s-]?on\b/i.test(clean) ? clean : `${clean} hands on`;
        return clean;
    }

    function _updateGoogleLink() {
        const link = _el('pimGoogleLink');
        const inp = _el('pimQuery');
        if (!link || !inp) return;
        const term = _buildGoogleTerm(inp.value, _getActiveSource());
        link.href = 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(term);
    }

    function _updateSourceButtons() {
        const src = _getActiveSource();
        document.querySelectorAll('.pim-src-btn').forEach((btn) => {
            const bSrc = btn.dataset.src;
            btn.classList.remove('ativo', 'ativo-olx', 'ativo-real');
            if (bSrc === src) {
                if (src === 'olx') btn.classList.add('ativo-olx');
                else if (src === 'real') btn.classList.add('ativo-real');
                else btn.classList.add('ativo');
            }
        });
        const hint = _el('pimFilterHint');
        if (hint) {
            if (src === 'olx') hint.textContent = 'Fotos reais da OLX (principal)';
            else if (src === 'real') hint.textContent = 'Fotos reais na mão (hands-on)';
            else hint.textContent = 'Todas as fontes';
        }
        _updateGoogleLink();
    }

    function _selectSource(src) {
        const norm = (src === 'olx' || src === 'real') ? src : 'all';
        if (_state.source === norm) return;
        _state.source = norm;
        _updateSourceButtons();
        const q = (_el('pimQuery')?.value || '').trim();
        if (q.length >= 2) search(false);
    }

    function _renderColors() {
        const row = _el('pimColorRow');
        if (!row) return;
        const colors = Array.isArray(_state.aiColors) ? _state.aiColors : [];
        if (colors.length === 0 || !_state.aiBaseModel) {
            row.classList.remove('show');
            row.innerHTML = '';
            return;
        }
        const sel = _state.selectedColor;
        row.innerHTML = [
            `<span class="pim-color-lbl">Cor</span>`,
            `<button type="button" class="pim-color-btn${sel === '' ? ' ativo' : ''}" data-color="">Todas</button>`,
            ...colors.map((c) => {
                const active = sel === c ? ' ativo' : '';
                const noBanco = _countCatalogPhotos(c);
                const badge = noBanco > 0 ? ` <span class="pim-color-count" title="${noBanco} foto(s) no banco">📷${noBanco}</span>` : '';
                return `<button type="button" class="pim-color-btn${active}" data-color="${_escHtml(c)}">${_escHtml(c)}${badge}</button>`;
            }),
        ].join('');
        row.classList.add('show');
        row.querySelectorAll('.pim-color-btn').forEach((btn) => {
            btn.addEventListener('click', () => _selectColor(btn.dataset.color || ''));
        });
    }

    function _colorKey(c) {
        return String(c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    function _countCatalogPhotos(color) {
        const k = _colorKey(color);
        if (!k) return 0;
        const hit = (_state.catalogColors || []).find((c) => {
            const ck = _colorKey(c.color);
            return ck === k || ck.split(' ')[0] === k.split(' ')[0];
        });
        return hit ? Number(hit.count || 0) : 0;
    }

    function _applyCatalogMeta(meta) {
        if (!meta || !meta.found) return;
        _state.catalogProductId = meta.productId || _state.catalogProductId;
        if (Array.isArray(meta.availableColors)) {
            _state.catalogColors = meta.availableColors
                .filter((c) => c && c.color)
                .map((c) => ({ color: String(c.color), count: Number(c.count || 0) }));
            const current = Array.isArray(_state.aiColors) ? _state.aiColors.slice() : [];
            for (const c of _state.catalogColors) {
                const name = c.color.charAt(0).toUpperCase() + c.color.slice(1);
                if (!current.some((a) => _colorKey(a) === _colorKey(name))) current.push(name);
            }
            _state.aiColors = current.slice(0, 8);
        }
        _renderColors();
    }

    function _selectColor(color) {
        const base = _state.aiBaseModel;
        if (!base) return;
        const nextColor = String(color || '').trim();
        _state.selectedColor = nextColor;
        const queryEl = _el('pimQuery');
        if (queryEl) {
            queryEl.value = nextColor ? `${base} ${nextColor}` : base;
        }
        _renderColors();
        _updateGoogleLink();
        search(false);
    }

    async function _optimizeWithAi(rawName) {
        const safeClean = _limparQueryImagem(rawName);
        if (safeClean.length < 2) return { searchQuery: safeClean, baseModel: safeClean, colors: [], nameColors: [] };
        const cacheKey = safeClean.toLowerCase();
        if (_aiQueryCache.has(cacheKey)) return _aiQueryCache.get(cacheKey);
        try {
            const resp = await fetch(API_PRODUCT_IMAGES_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'optimizeQuery', productName: safeClean }),
            });
            const data = await resp.json().catch(() => null);
            if (resp.ok && data && data.ok && typeof data.searchQuery === 'string' && data.searchQuery.trim().length >= 2) {
                const colors = Array.isArray(data.colors) ? data.colors.filter(Boolean) : [];
                const out = {
                    searchQuery: data.searchQuery.trim(),
                    baseModel: String(data.baseModel || '').trim() || data.searchQuery.trim(),
                    colors,
                    nameColors: Array.isArray(data.nameColors) ? data.nameColors.filter(Boolean) : colors,
                    catalog: data.catalog && data.catalog.found ? data.catalog : null,
                };
                _aiQueryCache.set(cacheKey, out);
                return out;
            }
        } catch (e) {}
        return { searchQuery: safeClean, baseModel: safeClean, colors: [], nameColors: [] };
    }

    async function _prepareActiveItemWithAi() {
        const queryEl = _el('pimQuery');
        const bodyEl = _el('pimBody');
        const activeItem = _state.items[_state.activeTabIndex] || null;
        const rawName = activeItem ? activeItem.name : (queryEl?.value || '').trim();

        _state.aiBaseModel = '';
        _state.aiColors = [];
        _state.selectedColor = '';
        _renderColors();

        if (!rawName || rawName.trim().length < 2) {
            if (bodyEl) {
                bodyEl.innerHTML = '<div class="pim-empty">Digite o nome do produto acima e clique em <strong>🔎 Buscar</strong> para visualizar as imagens.</div>';
            }
            setTimeout(() => queryEl && queryEl.focus(), 60);
            return;
        }

        const aiToken = ++_state.aiToken;
        const safeClean = _limparQueryImagem(rawName);
        const cached = _aiQueryCache.get(safeClean.toLowerCase());

        if (!cached) {
            if (queryEl) queryEl.value = safeClean;
            _updateGoogleLink();
            _setStatus('', '⏳ Buscando fotos...');
            if (bodyEl) {
                bodyEl.innerHTML = '<div class="pim-empty"><div class="pim-spinner"></div>Buscando fotos do produto...</div>';
            }
        }

        const opt = cached || await _optimizeWithAi(rawName);
        if (aiToken !== _state.aiToken) return;

        // Busca exata: o termo é o próprio nome da lista; a base sem cor serve para os botões de cor.
        _state.aiBaseModel = opt.baseModel || opt.searchQuery;
        _state.aiColors = opt.colors || [];
        _state.rawName = safeClean;
        _state.catalogProductId = opt.catalog ? opt.catalog.productId : null;
        _state.catalogColors = opt.catalog && Array.isArray(opt.catalog.availableColors) ? opt.catalog.availableColors : [];
        const nameColors = opt.nameColors || [];
        _state.selectedColor = nameColors.length === 1 ? nameColors[0] : '';
        if (queryEl) queryEl.value = opt.searchQuery;

        _renderColors();
        _updateGoogleLink();
        search(false);
    }

    function _renderTabs() {
        const tabsEl = _el('pimTabs');
        if (!tabsEl) return;
        const items = _state.items;
        if (!items || items.length <= 1) {
            tabsEl.classList.remove('show');
            tabsEl.innerHTML = '';
            return;
        }
        const queueBtn = global.ShareQueue
            ? `<button type="button" class="pim-tab pim-tab-queue" id="pimQueueBtn" title="Busca a foto de cada produto e envia um por vez, com o texto de cada um">${_ICON.share}<span class="pim-tab-name">Enviar os ${items.length} em sequência</span></button>`
            : '';
        tabsEl.innerHTML = queueBtn + items.map((it, idx) => {
            const active = idx === _state.activeTabIndex ? ' active' : '';
            return `<button type="button" class="pim-tab${active}" data-tab="${idx}" title="${_escHtml(it.name)}">` +
                `<span class="pim-tab-name">${_escHtml(it.name)}</span></button>`;
        }).join('');
        tabsEl.classList.add('show');
        const qBtn = _el('pimQueueBtn');
        if (qBtn) {
            qBtn.addEventListener('click', () => {
                const itens = _state.items.map((it) => ({ name: it.name, caption: it.caption }));
                close();
                openShareQueue(itens);
            });
        }
        tabsEl.querySelectorAll('.pim-tab[data-tab]').forEach((btn) => {
            btn.addEventListener('click', () => selectTab(Number(btn.dataset.tab)));
        });
        const activeBtn = tabsEl.querySelector('.pim-tab.active');
        if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
            activeBtn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
        }
    }

    function _updateHeader() {
        const subEl = _el('pimSubtitle');
        const active = _state.items[_state.activeTabIndex] || null;
        if (!subEl) return;
        if (active) {
            const posTxt = _state.items.length > 1 ? `Item ${_state.activeTabIndex + 1} de ${_state.items.length} · ` : '';
            const extra = active.subtitle ? ` · ${active.subtitle}` : '';
            subEl.textContent = `${posTxt}${_limparQueryImagem(active.name) || active.name}${extra}`;
        } else {
            subEl.textContent = 'Busca pelo nome exato';
        }
    }

    function selectTab(tabIdx) {
        if (tabIdx < 0 || tabIdx >= _state.items.length) return;
        _state.activeTabIndex = tabIdx;
        _state.candidates = [];
        _state.selectedCandidateIndex = -1;
        _state.lastShareFile = null;
        _renderTabs();
        _updateHeader();
        _updateSelectedBar();
        _prepareActiveItemWithAi();
    }

    function _buildProxyUrl(rawUrl, fallbackUrl) {
        const p = new URLSearchParams();
        p.set('proxyUrl', rawUrl);
        if (fallbackUrl) p.set('fallbackUrl', fallbackUrl);
        return `${API_PRODUCT_IMAGES_URL}?${p.toString()}`;
    }

    function _onTileError(imgEl, idx) {
        const item = _state.candidates[idx];
        if (!item) return;
        const stage = Number(imgEl.dataset.stage || '0');
        if (stage === 0) {
            imgEl.dataset.stage = '1';
            imgEl.src = _buildProxyUrl(item.url, item.fallbackUrl);
            return;
        }
        if (stage === 1 && item.fallbackUrl) {
            imgEl.dataset.stage = '2';
            imgEl.src = item.fallbackUrl;
            return;
        }
        const tile = imgEl.closest('.pim-tile');
        if (tile) tile.style.display = 'none';
        item._broken = true;
        if (_state.selectedCandidateIndex === idx) {
            const nextIdx = _state.candidates.findIndex((c) => !c._broken);
            if (nextIdx !== -1) {
                selectCandidate(nextIdx);
            } else {
                _state.selectedCandidateIndex = -1;
                _updateSelectedBar();
                const bodyEl = _el('pimBody');
                if (bodyEl) {
                    const q = (_el('pimQuery')?.value || '').trim();
                    const term = _buildGoogleTerm(q, _getActiveSource());
                    bodyEl.innerHTML = `<div class="pim-empty">Nenhuma prévia pôde ser carregada diretamente.<br><a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(term)}" target="_blank" rel="noopener noreferrer">Abrir no Google Imagens ↗</a></div>`;
                }
            }
        }
    }

    function _renderGallery(images, canEnrichLive = false, preserveIdx = 0) {
        const bodyEl = _el('pimBody');
        if (!bodyEl) return;

        if (!images || images.length === 0) {
            const q = (_el('pimQuery')?.value || '').trim();
            const term = _buildGoogleTerm(q, _getActiveSource());
            bodyEl.innerHTML = `<div class="pim-empty">Nenhuma imagem encontrada para <strong>${_escHtml(q)}</strong>.<br>Tente ajustar o termo acima, trocar de modo ou abrir no <a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(term)}" target="_blank" rel="noopener noreferrer">Google Imagens ↗</a>.</div>`;
            _state.selectedCandidateIndex = -1;
            _updateSelectedBar();
            return;
        }

        const enrichHtml = canEnrichLive
            ? `<div class="pim-enrich-wrap"><button type="button" class="pim-enrich-btn" id="pimEnrichLiveBtn">+ Buscar mais ao vivo</button></div>`
            : '';

        bodyEl.innerHTML = '<div class="pim-grid">' + images.map((img, idx) => {
            const src = img.base64
                ? `data:${_escHtml(img.mimeType || 'image/jpeg')};base64,${img.base64}`
                : _escHtml(img.url);
            const dims = img.width && img.height ? `${img.width}×${img.height}` : '';
            const domain = _escHtml(img.domain || '');
            return `<div class="pim-tile" data-img-idx="${idx}" title="Selecionar imagem ${idx + 1}">` +
                `<div class="pim-tile-check">✓</div>` +
                `<div class="pim-thumb-wrap"><img src="${src}" alt="Imagem ${idx + 1}" loading="lazy" referrerpolicy="no-referrer" data-stage="0"></div>` +
                `<div class="pim-tile-meta"><span class="pim-tile-domain">${domain || 'imagem'}</span>${dims ? `<span class="pim-tile-dims">${dims}</span>` : ''}</div>` +
                `</div>`;
        }).join('') + '</div>' + enrichHtml;

        bodyEl.querySelectorAll('.pim-tile').forEach((tile) => {
            const idx = Number(tile.dataset.imgIdx);
            const img = tile.querySelector('img');
            tile.addEventListener('click', () => selectCandidate(idx));
            if (img) img.addEventListener('error', () => _onTileError(img, idx));
        });

        const enrichBtn = _el('pimEnrichLiveBtn');
        if (enrichBtn) {
            enrichBtn.addEventListener('click', () => search(true, true));
        }

        const targetIdx = preserveIdx >= 0 && preserveIdx < images.length ? preserveIdx : 0;
        selectCandidate(targetIdx);
    }

    function selectCandidate(idx) {
        const item = _state.candidates[idx];
        if (!item || item._broken) return;
        _state.selectedCandidateIndex = idx;
        _state.lastShareFile = null;
        document.querySelectorAll('.pim-tile').forEach((el) => {
            el.classList.toggle('selected', Number(el.dataset.imgIdx) === idx);
        });
        _updateSelectedBar();
        _setStatus('', '');
    }

    function _syncStudioUi() {
        const cbEnabled = _el('pimStudioEnabled');
        const panel = _el('pimStudioPanel');
        const badge = _el('pimStudioBadge');
        const drawerBtn = _el('pimStudioDrawerBtn');

        const enabled = Boolean(_studioCfg.enabled);
        if (cbEnabled) cbEnabled.checked = enabled;
        if (panel) panel.classList.toggle('open', enabled && _drawerOpen);
        if (drawerBtn) {
            drawerBtn.style.display = enabled ? 'inline-flex' : 'none';
            drawerBtn.textContent = _drawerOpen ? 'Ocultar ▴' : 'Ajustar ▾';
        }
        if (badge) {
            badge.textContent = enabled ? (FRAME_LABELS[_studioCfg.frame] || 'Curvo') : 'Opcional';
        }
        document.querySelectorAll('.pim-studio-frame-btn').forEach((btn) => {
            btn.classList.toggle('ativo', btn.dataset.frame === _studioCfg.frame);
        });
    }

    function _updateSelectedBar() {
        const idx = _state.selectedCandidateIndex;
        const item = idx >= 0 ? _state.candidates[idx] : null;
        const previewEl = _el('pimSelPreview');
        const thumbEl = _el('pimSelThumb');
        const titleEl = _el('pimSelTitle');
        const metaEl = _el('pimSelMeta');
        const btnCopy = _el('pimBtnCopy');
        const btnSave = _el('pimBtnSave');
        const btnShare = _el('pimBtnShare');
        const captionWrap = _el('pimCaptionWrap');

        const activeProd = _state.items[_state.activeTabIndex] || null;
        const canShowShare = typeof navigator.share === 'function';
        const hasSelection = Boolean(item);
        const captionText = activeProd && activeProd.caption ? String(activeProd.caption).trim() : '';

        if (btnCopy) btnCopy.disabled = !hasSelection;
        if (btnSave) btnSave.disabled = !hasSelection;
        if (btnShare) {
            btnShare.style.display = canShowShare ? 'inline-flex' : 'none';
            btnShare.disabled = !hasSelection;
        }
        if (captionWrap) {
            captionWrap.style.display = (canShowShare && hasSelection && captionText) ? 'inline-flex' : 'none';
        }

        if (!item) {
            if (previewEl) previewEl.style.display = 'none';
            if (thumbEl) thumbEl.classList.remove('studio-preview-thumb');
            return;
        }

        if (previewEl) previewEl.style.display = 'flex';
        if (thumbEl) {
            const activeTileImg = document.querySelector(`.pim-tile[data-img-idx="${idx}"] img`);
            thumbEl.src = activeTileImg?.currentSrc || (item.base64
                ? `data:${item.mimeType || 'image/jpeg'};base64,${item.base64}`
                : item.url);
            thumbEl.classList.toggle('studio-preview-thumb', Boolean(_studioCfg.enabled));
            thumbEl.title = _studioCfg.enabled ? 'Toque para ampliar a montagem 800×800' : 'Toque para ampliar';
        }
        if (titleEl) titleEl.textContent = activeProd ? activeProd.name : (_el('pimQuery')?.value || 'Imagem selecionada');
        const parts = [];
        if (item.domain) parts.push(item.domain);
        if (item.width && item.height) parts.push(`${item.width}×${item.height}`);
        if (metaEl) metaEl.textContent = parts.join(' · ') || `Opção ${idx + 1}`;

        if (_studioCfg.enabled) {
            _updateStudioPreview();
        }
    }

    async function search(forceRefresh, forceLive = false) {
        const queryEl = _el('pimQuery');
        const bodyEl = _el('pimBody');
        const btnSearch = _el('pimSearchBtn');
        const q = (queryEl?.value || '').trim();
        const src = _getActiveSource();
        const onlyOlx = src === 'olx';
        const handsOn = src === 'real';

        if (q.length < 2) {
            _setStatus('warn', '⚠️ Digite pelo menos 2 caracteres para buscar.');
            if (queryEl) queryEl.focus();
            return;
        }

        _updateGoogleLink();
        const cacheKey = `${src}:${q.toLowerCase()}`;

        const okMsg = (qtd) => {
            if (onlyOlx) return `✅ ${qtd} foto(s) real(is) da OLX encontrada(s). Toque para selecionar.`;
            if (handsOn) return `✅ ${qtd} foto(s) real(is) (hands-on) encontrada(s). Toque para selecionar.`;
            return `✅ ${qtd} imagem(ns) encontrada(s). Toque para selecionar.`;
        };

        if (!forceRefresh && !forceLive && _searchCache.has(cacheKey)) {
            const cached = _searchCache.get(cacheKey);
            const cachedImgs = Array.isArray(cached) ? cached : (cached.images || []);
            const cachedCanEnrich = Array.isArray(cached) ? false : Boolean(cached.canEnrichLive);
            _state.candidates = cachedImgs.map((c) => ({ ...c, _broken: false }));
            _state.canEnrichLive = cachedCanEnrich;
            _renderGallery(_state.candidates, cachedCanEnrich);
            _setStatus('ok', okMsg(_state.candidates.length));
            return;
        }

        const token = ++_state.searchToken;
        const keepCurrentGallery = forceLive && _state.candidates.length > 0;
        const prevSelectedIdx = _state.selectedCandidateIndex;
        if (btnSearch) btnSearch.disabled = true;

        const loadingText = forceLive
            ? 'Buscando mais imagens ao vivo...'
            : onlyOlx
                ? 'Buscando fotos reais na OLX...'
                : handsOn
                    ? 'Buscando fotos reais (hands-on)...'
                    : 'Buscando imagens do produto...';

        if (keepCurrentGallery) {
            const enrichBtn = _el('pimEnrichLiveBtn');
            if (enrichBtn) {
                enrichBtn.disabled = true;
                enrichBtn.textContent = '⏳ Buscando mais ao vivo...';
            }
            _setStatus('', `⏳ ${loadingText}`);
        } else {
            _state.candidates = [];
            _state.selectedCandidateIndex = -1;
            _state.canEnrichLive = false;
            _updateSelectedBar();
            _setStatus('', `⏳ ${loadingText}`);
            if (bodyEl) {
                bodyEl.innerHTML = `<div class="pim-empty"><div class="pim-spinner"></div>${loadingText}</div>`;
            }
        }

        try {
            const baseModel = _state.selectedColor === '__manual__' ? '' : (_state.aiBaseModel || '');
            const activeColor = (_state.selectedColor && _state.selectedColor !== '__manual__') ? _state.selectedColor : '';
            const payload = JSON.stringify({
                productName: q,
                query: q,
                baseModel,
                color: activeColor,
                rawName: _state.rawName || '',
                catalogProductId: _state.catalogProductId || null,
                forceLive: Boolean(forceLive),
                includeBase64: false,
                source: src,
                onlyOlx,
                handsOn,
            });
            const executarBusca = async () => {
                const r = await fetch(API_PRODUCT_IMAGES_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: payload,
                });
                const d = await r.json().catch(() => ({}));
                return { resp: r, data: d };
            };

            let { resp, data } = await executarBusca();
            if (token !== _state.searchToken) return;

            const temTimeoutSemImagem = (r, d) => {
                const lista = Array.isArray(d && d.images) ? d.images : [];
                if (lista.length > 0) return false;
                if (r.status === 503 || r.status === 504) return true;
                return /timeout|timed\s*out|esgotad|ocupad/i.test(String((d && d.error) || ''));
            };
            if (temTimeoutSemImagem(resp, data)) {
                _setStatus('', '⏳ A busca demorou um pouco, concluindo...');
                await new Promise((resolve) => setTimeout(resolve, 1500));
                if (token !== _state.searchToken) return;
                ({ resp, data } = await executarBusca());
                if (token !== _state.searchToken) return;
            }
            _applyCatalogMeta(data.catalog);

            if (!resp.ok) {
                throw new Error(data.error || `Erro HTTP ${resp.status}`);
            }

            const imgs = Array.isArray(data.images) ? data.images : [];
            const canEnrichLive = Boolean(data.canEnrichLive);
            if (imgs.length > 0) _searchCache.set(cacheKey, { images: imgs, canEnrichLive });
            _state.candidates = imgs.map((c) => ({ ...c, _broken: false }));
            _state.canEnrichLive = canEnrichLive;
            _renderGallery(_state.candidates, canEnrichLive, keepCurrentGallery ? prevSelectedIdx : 0);
            const cat = data.catalog || {};
            if (imgs.length > 0 && cat.found && cat.colorMatch === 'none' && cat.requestedColor && data.provider === 'catalog') {
                const avail = (cat.availableColors || []).map((c) => c.color).filter(Boolean).join(', ');
                _setStatus('warn', `🎨 Sem fotos na cor <strong>${_escHtml(cat.requestedColor)}</strong> no banco. Mostrando: ${_escHtml(avail || 'outras cores')}. Use <strong>+ Buscar mais ao vivo</strong> para procurar ${_escHtml(cat.requestedColor)}.`);
            } else if (imgs.length > 0) {
                const ia = data.aiAssist && Array.isArray(data.aiAssist.usedFor) && data.aiAssist.usedFor.length && data.aiAssist.term
                    ? ` <span style="opacity:.8">Reforço da IA: também buscou “${_escHtml(data.aiAssist.term)}”.</span>`
                    : '';
                _setStatus('ok', okMsg(imgs.length) + ia);
            } else {
                _setStatus('warn', data.error || 'Nenhuma imagem encontrada. Tente editar o termo ou abrir no Google.');
            }
        } catch (err) {
            if (token !== _state.searchToken) return;
            if (keepCurrentGallery) {
                const enrichBtn = _el('pimEnrichLiveBtn');
                if (enrichBtn) {
                    enrichBtn.disabled = false;
                    enrichBtn.textContent = '+ Buscar mais ao vivo';
                }
                _setStatus('warn', `⚠️ ${_escHtml(err.message || 'Não foi possível buscar mais opções agora.')}`);
            } else {
                const term = _buildGoogleTerm(q, src);
                if (bodyEl) {
                    bodyEl.innerHTML = `<div class="pim-empty">❌ ${_escHtml(err.message || 'Falha ao buscar imagens.')}<br><br><a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(term)}" target="_blank" rel="noopener noreferrer">Abrir no Google Imagens ↗</a></div>`;
                }
                _setStatus('err', `❌ ${_escHtml(err.message || 'Erro ao buscar imagens.')}`);
            }
        } finally {
            if (btnSearch) btnSearch.disabled = false;
        }
    }

    function _base64ToBlob(b64, mimeType) {
        const bin = atob(b64);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: mimeType || 'image/jpeg' });
    }

    async function _fetchDirectCors(rawUrl, timeoutMs = 7000) {
        if (!rawUrl) return null;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const resp = await fetch(rawUrl, { mode: 'cors', referrerPolicy: 'no-referrer', signal: controller.signal });
            if (!resp.ok) return null;
            const blob = await resp.blob();
            if (!blob || blob.size === 0 || !String(blob.type || '').startsWith('image/')) return null;
            return blob;
        } catch (e) {
            return null;
        } finally {
            clearTimeout(timer);
        }
    }

    async function _getImageBlob(item) {
        if (!item) throw new Error('Nenhuma imagem selecionada.');
        if (_blobCache.has(item.url)) return _blobCache.get(item.url);
        if (item.base64) {
            const b = _base64ToBlob(item.base64, item.mimeType || 'image/jpeg');
            _blobCache.set(item.url, b);
            return b;
        }
        const direct = await _fetchDirectCors(item.url);
        if (direct) {
            _blobCache.set(item.url, direct);
            return direct;
        }
        let lastProxyErr = '';
        try {
            const resp = await fetch(_buildProxyUrl(item.url, item.fallbackUrl));
            if (resp.ok) {
                const blob = await resp.blob();
                if (blob && blob.size > 0 && String(blob.type || '').startsWith('image/')) {
                    _blobCache.set(item.url, blob);
                    return blob;
                }
                lastProxyErr = 'Arquivo retornado não é uma imagem válida.';
            } else {
                const errJson = await resp.json().catch(() => null);
                lastProxyErr = errJson?.error || `Erro HTTP ${resp.status}`;
            }
        } catch (err) {
            lastProxyErr = err?.message || 'Falha de rede no proxy';
        }
        if (item.fallbackUrl && item.fallbackUrl !== item.url) {
            const fbBlob = await _fetchDirectCors(item.fallbackUrl);
            if (fbBlob) {
                _blobCache.set(item.url, fbBlob);
                return fbBlob;
            }
        }
        throw new Error(
            lastProxyErr
                ? `Não foi possível carregar a imagem (${lastProxyErr}). Tente outra opção da lista.`
                : 'Não foi possível carregar a imagem selecionada. Tente outra opção da lista.'
        );
    }

    function _loadImageFromUrl(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Falha ao decodificar a imagem no navegador.'));
            img.src = src;
        });
    }

    async function _loadImageFromBlob(blob) {
        const objUrl = URL.createObjectURL(blob);
        try {
            return await _loadImageFromUrl(objUrl);
        } finally {
            URL.revokeObjectURL(objUrl);
        }
    }

    async function _convertBlobToPng(blob) {
        const img = await _loadImageFromBlob(blob);
        const w = img.naturalWidth || img.width || 500;
        const h = img.naturalHeight || img.height || 500;
        if (blob.type === 'image/png' && Math.max(w, h) <= 1600) return blob;
        const scale = Math.min(1, 1600 / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        try {
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            return await new Promise((resolve, reject) => {
                c.toBlob((png) => {
                    if (png) resolve(png);
                    else reject(new Error('Não foi possível converter a imagem para PNG.'));
                }, 'image/png');
            });
        } finally {
            c.width = 0;
            c.height = 0;
        }
    }

    function _drawRoundedRect(ctx, x, y, w, h, r) {
        const rad = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + w - rad, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
        ctx.lineTo(x + w, y + h - rad);
        ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
        ctx.lineTo(x + rad, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
        ctx.lineTo(x, y + rad);
        ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
    }

    function _detectCornerColor(img) {
        try {
            const sample = document.createElement('canvas');
            const S = 24;
            sample.width = S;
            sample.height = S;
            const sctx = sample.getContext('2d', { willReadFrequently: true });
            sctx.drawImage(img, 0, 0, S, S);
            const data = sctx.getImageData(0, 0, S, S).data;
            sample.width = 0;
            sample.height = 0;
            const rs = [], gs = [], bs = [];
            const push = (px, py) => {
                const idx = (py * S + px) * 4;
                if (data[idx + 3] < 20) return;
                rs.push(data[idx]);
                gs.push(data[idx + 1]);
                bs.push(data[idx + 2]);
            };
            for (let i = 0; i < 4; i++) {
                for (let j = 0; j < 4; j++) {
                    push(i, j);
                    push(S - 1 - i, j);
                    push(i, S - 1 - j);
                    push(S - 1 - i, S - 1 - j);
                }
            }
            if (!rs.length) return { r: 245, g: 245, b: 245 };
            const med = (arr) => { arr.sort((a, b) => a - b); return arr[Math.floor(arr.length / 2)]; };
            return { r: med(rs), g: med(gs), b: med(bs) };
        } catch (e) {
            return { r: 245, g: 245, b: 245 };
        }
    }

    function _drawPixelBackground(ctx, img, x, y, w, h, opts) {
        const o = opts || {};
        const corner = o.corner || _detectCornerColor(img);
        const blurAlpha = o.blurAlpha !== undefined ? o.blurAlpha : 0.88;
        const darken = o.darken || 0;

        ctx.save();
        ctx.fillStyle = `rgb(${corner.r}, ${corner.g}, ${corner.b})`;
        ctx.fillRect(x, y, w, h);

        const natW = img.naturalWidth || img.width || 1;
        const natH = img.naturalHeight || img.height || 1;
        const small = 28;
        const tmp = document.createElement('canvas');
        tmp.width = small;
        tmp.height = small;
        const tctx = tmp.getContext('2d');
        tctx.fillStyle = `rgb(${corner.r}, ${corner.g}, ${corner.b})`;
        tctx.fillRect(0, 0, small, small);

        const scaleCover = Math.max(small / natW, small / natH);
        const dw = natW * scaleCover;
        const dh = natH * scaleCover;
        tctx.imageSmoothingEnabled = true;
        tctx.imageSmoothingQuality = 'high';
        tctx.drawImage(img, (small - dw) / 2, (small - dh) / 2, dw, dh);

        ctx.globalAlpha = blurAlpha;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(tmp, x, y, w, h);
        tmp.width = 0;
        tmp.height = 0;

        if (darken > 0) {
            ctx.globalAlpha = 1;
            ctx.fillStyle = `rgba(15, 23, 42, ${darken})`;
            ctx.fillRect(x, y, w, h);
        }
        ctx.restore();
    }

    function _drawImageContain(ctx, img, x, y, w, h, pad) {
        const p = pad || 0;
        const availW = Math.max(1, w - p * 2);
        const availH = Math.max(1, h - p * 2);
        const natW = img.naturalWidth || img.width || 1;
        const natH = img.naturalHeight || img.height || 1;
        const scale = Math.min(availW / natW, availH / natH);
        const dw = natW * scale;
        const dh = natH * scale;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        ctx.restore();
    }

    async function _composeStudio800Blob(sourceBlob, activeProd, outputMime) {
        const S = STUDIO_SIZE;
        const frame = _studioCfg.frame || 'curvo';
        const mime = outputMime === 'image/png' ? 'image/png' : 'image/jpeg';

        const img = await _loadImageFromBlob(sourceBlob);
        const corner = _detectCornerColor(img);
        const canvas = document.createElement('canvas');
        canvas.width = S;
        canvas.height = S;
        const ctx = canvas.getContext('2d');

        if (frame === 'curvo') {
            _drawPixelBackground(ctx, img, 0, 0, S, S, { corner, blurAlpha: 0.92, darken: 0.14 });
            const cardSize = 644;
            const cardX = (S - cardSize) / 2;
            const cardY = (S - cardSize) / 2;
            const radius = 38;

            ctx.save();
            ctx.translate(S / 2 + 16, S / 2 + 20);
            ctx.rotate((2.6 * Math.PI) / 180);
            ctx.shadowColor = 'rgba(15, 23, 42, 0.42)';
            ctx.shadowBlur = 34;
            ctx.shadowOffsetX = 12;
            ctx.shadowOffsetY = 16;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
            _drawRoundedRect(ctx, -cardSize / 2, -cardSize / 2, cardSize, cardSize, radius);
            ctx.fill();
            ctx.restore();

            ctx.save();
            _drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, radius);
            ctx.clip();
            _drawPixelBackground(ctx, img, cardX, cardY, cardSize, cardSize, { corner, blurAlpha: 0.65, darken: 0 });
            _drawImageContain(ctx, img, cardX, cardY, cardSize, cardSize, 14);
            ctx.restore();

            ctx.save();
            _drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, radius);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.restore();
        } else if (frame === 'preta') {
            ctx.fillStyle = '#111111';
            ctx.fillRect(0, 0, S, S);
            const border = 54;
            const inner = S - border * 2;

            ctx.save();
            _drawRoundedRect(ctx, border, border, inner, inner, 10);
            ctx.clip();
            _drawPixelBackground(ctx, img, border, border, inner, inner, { corner, blurAlpha: 0.78, darken: 0 });
            _drawImageContain(ctx, img, border, border, inner, inner, 10);
            ctx.restore();

            ctx.save();
            _drawRoundedRect(ctx, border, border, inner, inner, 10);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
        } else if (frame === 'polaroid') {
            _drawPixelBackground(ctx, img, 0, 0, S, S, { corner, blurAlpha: 0.92, darken: 0.16 });
            const pW = 644;
            const pH = 728;
            const pX = (S - pW) / 2;
            const pY = (S - pH) / 2;

            ctx.save();
            ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
            ctx.shadowBlur = 32;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 14;
            const grad = ctx.createLinearGradient(pX, pY, pX, pY + pH);
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(1, '#f8fafc');
            ctx.fillStyle = grad;
            _drawRoundedRect(ctx, pX, pY, pW, pH, 12);
            ctx.fill();
            ctx.restore();

            const winX = pX + 34;
            const winY = pY + 34;
            const winW = pW - 68;
            const winH = 538;

            ctx.save();
            _drawRoundedRect(ctx, winX, winY, winW, winH, 6);
            ctx.clip();
            _drawPixelBackground(ctx, img, winX, winY, winW, winH, { corner, blurAlpha: 0.72, darken: 0 });
            _drawImageContain(ctx, img, winX, winY, winW, winH, 8);
            ctx.restore();

            ctx.save();
            _drawRoundedRect(ctx, winX, winY, winW, winH, 6);
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();

            const tituloLimpo = _limparQueryImagem(
                (activeProd && activeProd.forceTitle) || _state.aiBaseModel || (activeProd ? activeProd.name : (_el('pimQuery')?.value || ''))
            );
            if (tituloLimpo) {
                ctx.save();
                ctx.fillStyle = '#334155';
                ctx.font = '600 24px "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const maxW = pW - 110;
                let txt = tituloLimpo;
                while (txt.length > 6 && ctx.measureText(txt).width > maxW) {
                    txt = txt.slice(0, -2).trimEnd() + '…';
                }
                ctx.fillText(txt, S / 2, pY + pH - 76);
                ctx.restore();
            }
        } else {
            _drawPixelBackground(ctx, img, 0, 0, S, S, { corner, blurAlpha: 0.85, darken: 0 });
            _drawImageContain(ctx, img, 0, 0, S, S, 16);
        }

        return await new Promise((resolve, reject) => {
            canvas.toBlob((outBlob) => {
                canvas.width = 0;
                canvas.height = 0;
                if (outBlob) resolve(outBlob);
                else reject(new Error('Não foi possível gerar a montagem 800×800.'));
            }, mime, mime === 'image/jpeg' ? 0.93 : undefined);
        });
    }

    function _studioCacheKey(item, activeProd, outputMime) {
        const prodTitle = _studioCfg.frame === 'polaroid'
            ? _limparQueryImagem((activeProd && activeProd.forceTitle) || _state.aiBaseModel || (activeProd ? activeProd.name : (_el('pimQuery')?.value || '')))
            : '';
        return [item.url || '', _studioCfg.frame || 'curvo', prodTitle, outputMime].join('|');
    }

    async function _getFinalBlobForAction(item, activeProd, opts) {
        const rawBlob = await _getImageBlob(item);
        if (!_studioCfg.enabled) return rawBlob;
        const outputMime = (opts && opts.preferPng) ? 'image/png' : 'image/jpeg';
        const key = _studioCacheKey(item, activeProd, outputMime);
        if (_studioBlobCache.has(key)) return _studioBlobCache.get(key);
        const composed = await _composeStudio800Blob(rawBlob, activeProd, outputMime);
        if (_studioBlobCache.size >= 12) {
            const oldest = _studioBlobCache.keys().next().value;
            _studioBlobCache.delete(oldest);
        }
        _studioBlobCache.set(key, composed);
        return composed;
    }

    async function _updateStudioPreview() {
        const idx = _state.selectedCandidateIndex;
        const item = idx >= 0 ? _state.candidates[idx] : null;
        const thumbEl = _el('pimSelThumb');
        const metaEl = _el('pimSelMeta');
        if (!item || !_studioCfg.enabled) return;

        const activeProd = _state.items[_state.activeTabIndex] || null;
        const token = ++_previewToken;
        const frameLbl = FRAME_LABELS[_studioCfg.frame] || 'Curvo';
        if (metaEl) metaEl.textContent = `⏳ Gerando 800×800 (${frameLbl})...`;

        try {
            const composedBlob = await _getFinalBlobForAction(item, activeProd, { preferPng: false });
            if (token !== _previewToken || !_studioCfg.enabled) return;
            if (_previewUrl) URL.revokeObjectURL(_previewUrl);
            _previewUrl = URL.createObjectURL(composedBlob);
            if (thumbEl) {
                thumbEl.src = _previewUrl;
                thumbEl.classList.add('studio-preview-thumb');
            }
            if (metaEl) metaEl.textContent = `800×800 · ${frameLbl} · Toque na foto p/ ampliar`;
        } catch (e) {
            if (token !== _previewToken) return;
            if (metaEl) metaEl.textContent = `800×800 (${frameLbl}) pronto ao salvar/compartilhar`;
        }
    }

    function _closeLightbox() {
        const lb = _el('pimLightbox');
        if (lb) lb.remove();
    }

    function _openLightbox() {
        const idx = _state.selectedCandidateIndex;
        const item = idx >= 0 ? _state.candidates[idx] : null;
        if (!item) return;
        const thumbEl = _el('pimSelThumb');
        const src = (_studioCfg.enabled && _previewUrl)
            ? _previewUrl
            : (thumbEl?.currentSrc || thumbEl?.src || item.url);
        if (!src) return;

        _closeLightbox();
        const lb = document.createElement('div');
        lb.id = 'pimLightbox';
        lb.style.cssText = 'position:fixed;inset:0;z-index:10100;background:rgba(15,23,42,0.82);backdrop-filter:blur(4px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px;';
        lb.addEventListener('click', _closeLightbox);

        const badgeTxt = _studioCfg.enabled
            ? `Montagem 800×800 · ${FRAME_LABELS[_studioCfg.frame] || 'Curvo'}`
            : 'Prévia da imagem selecionada';

        lb.innerHTML =
            `<div style="color:#fff;font-size:0.86rem;font-weight:700;text-align:center;">${_escHtml(badgeTxt)}</div>` +
            `<img src="${_escHtml(src)}" alt="Prévia ampliada" style="max-width:min(92vw,520px);max-height:74vh;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,0.45);background:#fff;object-fit:contain;">` +
            `<button type="button" id="pimLightboxCloseBtn" style="background:#fff;color:#0f172a;border:none;border-radius:999px;padding:9px 20px;font-weight:700;font-size:0.84rem;cursor:pointer;width:auto;">✕ Fechar prévia</button>`;

        lb.querySelector('img').addEventListener('click', (e) => e.stopPropagation());
        lb.querySelector('#pimLightboxCloseBtn').addEventListener('click', _closeLightbox);
        document.body.appendChild(lb);
    }

    function _createImageFile(blob, nomeProduto, sufixo) {
        const baseName = sufixo ? `${nomeProduto || 'produto'} ${sufixo}` : nomeProduto;
        const filename = _apelidoArquivoImagem(baseName, blob.type);
        return new File([blob], filename, { type: blob.type || 'image/jpeg' });
    }

    function _getCaptionForShare(activeProd) {
        const cb = _el('pimIncludeCaption');
        if (cb && !cb.checked) return '';
        return activeProd && activeProd.caption ? String(activeProd.caption).trim() : '';
    }

    async function _shareReadyFile(file, title, caption) {
        const texto = String(caption || '').trim();
        if (texto) {
            const payload = { files: [file], title: title || 'Produto', text: texto };
            if (!navigator.canShare || navigator.canShare(payload)) {
                await navigator.share(payload);
                return { comLegenda: true, legendaCopiada: false };
            }
            if (navigator.canShare({ files: [file] })) {
                let copiou = false;
                try { copiou = await _copiarTextoSeguro(texto); } catch (e) { copiou = false; }
                await navigator.share({ files: [file], title: title || 'Produto' });
                return { comLegenda: false, legendaCopiada: copiou };
            }
        }
        await navigator.share({ files: [file], title: title || 'Produto' });
        return { comLegenda: false, legendaCopiada: false };
    }

    function _shareSuccessMsg(info) {
        if (info?.comLegenda) return '✅ Compartilhado com foto e texto do produto!';
        if (info?.legendaCopiada) return '✅ Foto compartilhada! Texto do produto copiado para colar junto.';
        return '✅ Compartilhamento aberto!';
    }

    async function _triggerCachedShare() {
        if (!_state.lastShareFile) return;
        const activeProd = _state.items[_state.activeTabIndex];
        const title = activeProd ? activeProd.name : (_el('pimQuery')?.value || 'Produto');
        const caption = _state.lastShareText || _getCaptionForShare(activeProd);
        try {
            const info = await _shareReadyFile(_state.lastShareFile, title, caption);
            _setStatus('ok', _shareSuccessMsg(info));
        } catch (err) {
            if (err?.name !== 'AbortError') {
                _setStatus('warn', '⚠️ Compartilhamento indisponível. Use 💾 Salvar.');
            }
        }
    }

    async function copyImage() {
        const item = _state.candidates[_state.selectedCandidateIndex];
        if (!item) return;

        const activeProd = _state.items[_state.activeTabIndex];
        const nomeProduto = activeProd ? activeProd.name : (_el('pimQuery')?.value || 'produto');
        const isStudio = Boolean(_studioCfg.enabled);
        const btnCopy = _el('pimBtnCopy');
        if (btnCopy) btnCopy.disabled = true;
        _setStatus('', isStudio ? '⏳ Gerando montagem 800×800 para copiar...' : '⏳ Preparando imagem para copiar...');

        try {
            const canClipboardImage = !!(
                navigator.clipboard &&
                typeof navigator.clipboard.write === 'function' &&
                typeof ClipboardItem !== 'undefined'
            );

            if (canClipboardImage) {
                const pngPromise = isStudio
                    ? _getFinalBlobForAction(item, activeProd, { preferPng: true })
                    : _getImageBlob(item).then(_convertBlobToPng);
                let copied = false;
                try {
                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngPromise })]);
                    copied = true;
                } catch (e1) {
                    try {
                        const pngBlob = await pngPromise;
                        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
                        copied = true;
                    } catch (e2) {
                        copied = false;
                    }
                }
                if (copied) {
                    _setStatus('ok', isStudio ? '✅ Montagem 800×800 copiada! Agora é só colar no WhatsApp.' : '✅ Imagem copiada! Agora é só colar no WhatsApp.');
                    return;
                }
            }

            const blob = await _getFinalBlobForAction(item, activeProd, { preferPng: false });
            const file = _createImageFile(blob, nomeProduto, isStudio ? '800x800' : '');
            const caption = _getCaptionForShare(activeProd);
            _state.lastShareFile = file;
            _state.lastShareText = caption;

            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    const info = await _shareReadyFile(file, nomeProduto, caption);
                    _setStatus('ok', _shareSuccessMsg(info));
                    return;
                } catch (shareErr) {
                    if (shareErr?.name === 'AbortError') {
                        _setStatus('', 'Compartilhamento cancelado.');
                        return;
                    }
                    _setStatus('warn', '⚠️ Cópia direta indisponível neste navegador. <button type="button" class="pim-btn pim-btn-share" id="pimRetryShareCopy" style="padding:5px 10px !important;min-height:unset;font-size:0.78rem !important;">📤 Compartilhar no WhatsApp</button> ou use 💾 Salvar.');
                    const retryBtn = _el('pimRetryShareCopy');
                    if (retryBtn) retryBtn.addEventListener('click', _triggerCachedShare);
                    return;
                }
            }

            _setStatus('warn', '⚠️ Seu navegador não suporta copiar imagem direto. Clique em 💾 Salvar para baixar.');
        } catch (err) {
            _setStatus('err', `❌ ${_escHtml(err.message || 'Erro ao copiar imagem.')}`);
        } finally {
            if (btnCopy) btnCopy.disabled = _state.selectedCandidateIndex < 0;
        }
    }

    async function saveImage() {
        const item = _state.candidates[_state.selectedCandidateIndex];
        if (!item) return;

        const activeProd = _state.items[_state.activeTabIndex];
        const nomeProduto = activeProd ? activeProd.name : (_el('pimQuery')?.value || 'produto');
        const isStudio = Boolean(_studioCfg.enabled);
        const btnSave = _el('pimBtnSave');
        if (btnSave) btnSave.disabled = true;
        _setStatus('', isStudio ? '⏳ Gerando montagem 800×800 para salvar...' : '⏳ Baixando imagem...');

        try {
            const blob = await _getFinalBlobForAction(item, activeProd, { preferPng: false });
            const filename = _apelidoArquivoImagem(isStudio ? `${nomeProduto} 800x800` : nomeProduto, blob.type);
            const objUrl = URL.createObjectURL(blob);
            _downloadUrls.push(objUrl);

            const a = document.createElement('a');
            a.href = objUrl;
            a.download = filename;
            a.rel = 'noopener';
            document.body.appendChild(a);
            a.click();
            a.remove();

            setTimeout(() => URL.revokeObjectURL(objUrl), 60000);
            _setStatus('ok', `✅ Download iniciado (${_escHtml(filename)})!`);
        } catch (err) {
            _setStatus('err', `❌ ${_escHtml(err.message || 'Erro ao baixar imagem.')}`);
        } finally {
            if (btnSave) btnSave.disabled = _state.selectedCandidateIndex < 0;
        }
    }

    async function shareImage() {
        const item = _state.candidates[_state.selectedCandidateIndex];
        if (!item) return;

        const activeProd = _state.items[_state.activeTabIndex];
        const nomeProduto = activeProd ? activeProd.name : (_el('pimQuery')?.value || 'produto');
        const caption = _getCaptionForShare(activeProd);
        const isStudio = Boolean(_studioCfg.enabled);
        const btnShare = _el('pimBtnShare');
        if (btnShare) btnShare.disabled = true;
        _setStatus('', isStudio ? '⏳ Gerando montagem 800×800 para compartilhar...' : '⏳ Preparando foto e texto para compartilhar...');

        try {
            const blob = await _getFinalBlobForAction(item, activeProd, { preferPng: false });
            const file = _createImageFile(blob, nomeProduto, isStudio ? '800x800' : '');
            _state.lastShareFile = file;
            _state.lastShareText = caption;

            if (navigator.canShare && !navigator.canShare({ files: [file] })) {
                _setStatus('warn', '⚠️ Este navegador não suporta compartilhamento direto de imagens. Use 💾 Salvar.');
                return;
            }
            const info = await _shareReadyFile(file, nomeProduto, caption);
            _setStatus('ok', _shareSuccessMsg(info));
        } catch (err) {
            if (err?.name === 'AbortError') {
                _setStatus('', 'Compartilhamento cancelado.');
            } else if (err?.name === 'NotAllowedError') {
                _setStatus('warn', '👆 Tudo pronto! <button type="button" class="pim-btn pim-btn-share" id="pimRetryShareBtn" style="padding:5px 10px !important;min-height:unset;font-size:0.78rem !important;">📤 Tocar para compartilhar</button>');
                const retryBtn = _el('pimRetryShareBtn');
                if (retryBtn) retryBtn.addEventListener('click', _triggerCachedShare);
            } else {
                _setStatus('err', `❌ ${_escHtml(err.message || 'Erro ao compartilhar imagem.')}`);
            }
        } finally {
            if (btnShare) btnShare.disabled = _state.selectedCandidateIndex < 0;
        }
    }

    function open(config) {
        _injectAssets();
        _bindEvents();

        const rawItems = Array.isArray(config?.items) ? config.items : [];
        const items = rawItems
            .map((it) => {
                if (typeof it === 'string') {
                    const line0 = it.split('\n')[0].trim();
                    return { name: line0 || it.trim(), caption: it.trim(), subtitle: '' };
                }
                if (it && typeof it === 'object') {
                    return {
                        name: String(it.name || it.produto || '').trim(),
                        caption: String(it.caption ?? it.name ?? '').trim(),
                        subtitle: String(it.subtitle || '').trim(),
                    };
                }
                return null;
            })
            .filter((it) => it && it.name);

        let focusIdx = Number.isInteger(config?.focusIndex) ? config.focusIndex : 0;
        if (focusIdx < 0 || focusIdx >= items.length) focusIdx = 0;

        _state = {
            items,
            activeTabIndex: focusIdx,
            candidates: [],
            selectedCandidateIndex: -1,
            searchToken: _state.searchToken + 1,
            aiToken: _state.aiToken + 1,
            source: 'all',
            aiBaseModel: '',
            aiColors: [],
            selectedColor: '',
            lastShareFile: null,
            lastShareText: '',
            rawName: '',
            catalogProductId: null,
            catalogColors: [],
        };

        _drawerOpen = false;
        _updateSourceButtons();
        _syncStudioUi();
        _renderColors();

        const queryEl = _el('pimQuery');
        if (queryEl && items.length === 0) queryEl.value = '';

        _renderTabs();
        _updateHeader();
        _updateSelectedBar();
        _setStatus('', '');

        document.body.classList.add('pim-modal-open');
        _el('pimOverlay').classList.add('show');

        _prepareActiveItemWithAi();
    }

    // Fila de envio (shared/share-queue.js): usa a mesma foto final do modal,
    // inclusive a montagem 800×800 quando ela estiver ligada.
    function openShareQueue(items) {
        if (!global.ShareQueue) return false;
        global.ShareQueue.open({
            items,
            getBlob: (img, ref) => _getFinalBlobForAction(img, {
                name: ref && ref.name ? ref.name : '',
                forceTitle: _limparQueryImagem(ref && ref.name ? ref.name : ''),
            }, { preferPng: false }),
            studioLabel: () => (_studioCfg.enabled ? `montagem 800×800 (${FRAME_LABELS[_studioCfg.frame] || 'Curvo'})` : ''),
        });
        return true;
    }

    function close() {
        _closeLightbox();
        const overlay = _el('pimOverlay');
        if (overlay) overlay.classList.remove('show');
        document.body.classList.remove('pim-modal-open');
        _state.searchToken += 1;
        _state.aiToken += 1;
    }

    global.ProductImageModal = {
        open,
        close,
        openShareQueue,
        search,
        selectTab,
        selectCandidate,
        copyImage,
        saveImage,
        shareImage,
        getState: () => ({ ..._state, studio: { ..._studioCfg }, drawerOpen: _drawerOpen }),
        _selectSource,
        _selectColor,
        _getFinalBlobForAction,
        _loadImageFromBlob,
        _openLightbox,
        _closeLightbox,
    };
})(window);
