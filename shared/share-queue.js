/*
 * Fila de envio de fotos (ShareQueue)
 * ------------------------------------
 * Para quando o cliente pede vários produtos: em vez de abrir as fotos de
 * cada um, escolher e compartilhar um por um, a fila já busca a melhor foto
 * de cada produto (mesmo banco/API do modal de fotos) e deixa o envio em
 * sequência: "Enviar próximo" manda a foto + o texto daquele produto e já
 * passa para o seguinte. Também dá para mandar todas juntas.
 *
 * Uso:
 *   ShareQueue.open({
 *     items: [{ name: 'iPhone 13 128GB Preto', caption: 'texto com valores', ref: {...} }],
 *     getBlob: async (candidate, item) => Blob,   // opcional (ex.: aplica a montagem 800×800)
 *     studioLabel: () => 'Montagem 800×800',      // opcional, só informativo
 *     onEvent: (nome, dados) => {},               // opcional (log)
 *   });
 *
 * O navegador só permite abrir o menu de compartilhar a partir de um toque,
 * então cada produto precisa de um toque. Por isso as fotos são baixadas
 * antes: quando a pessoa toca, o arquivo já está pronto e o menu abre na hora.
 */
(function (global) {
    'use strict';

    const API_URL =
        (typeof window !== 'undefined' && window.location && window.location.hostname === 'caixa-kal3.vercel.app')
            ? '/api/product-images'
            : 'https://caixa-kal3.vercel.app/api/product-images';

    const MAX_ITEMS = 20;
    const MAX_OPCOES = 12;
    const CONCORRENCIA = 2;
    const CAPTION_KEY = 'share_queue_caption_v1';

    const _resolveCache = new Map(); // nome limpo -> { images, color, searchQuery }
    const _blobCache = new Map();    // url -> Blob

    let _cfg = null;
    let _items = [];
    let _token = 0;
    let _expanded = -1;
    let _busy = false;
    let _injected = false;

    const ICON = {
        close: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        share: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>',
        check: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
        swap: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3.5-3.5"/><path d="M20 16H7l3.5 3.5"/></svg>',
        stack: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/></svg>',
        save: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
        copy: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
        image: '<svg class="sq-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m20 16-4.5-4.5L7 20"/></svg>',
    };

    // ───────────────────────── utilidades ─────────────────────────

    function _esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Mesma limpeza do modal de fotos: tira emoji, negrito do WhatsApp e preço.
    function _limparNome(nome) {
        let clean = String(nome || '').trim();
        try {
            clean = clean.replace(/\p{Extended_Pictographic}|️|‍/gu, ' ');
        } catch (e) {}
        return clean
            .replace(/[*_`~|>]+/g, ' ')
            .replace(/\bR\$\s*\d[\d.,]*/gi, ' ')
            .replace(/\s*[-–—]\s*\d{3,5}(?:[.,]\d{2})?\s*$/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 140);
    }

    function _nomeArquivo(nome, mimeType, pos) {
        const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
        const ext = extMap[mimeType] || 'jpg';
        const base = String(nome || 'produto')
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 46);
        const prefixo = pos ? String(pos).padStart(2, '0') + '-' : '';
        return `${prefixo}${base || 'produto'}.${ext}`;
    }

    async function _copiarTexto(texto) {
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(texto);
                return true;
            }
        } catch (e) {}
        try {
            const ta = document.createElement('textarea');
            ta.value = texto;
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            return ok;
        } catch (e) {
            return false;
        }
    }

    function _proxyUrl(rawUrl, fallbackUrl) {
        const p = new URLSearchParams();
        p.set('proxyUrl', rawUrl);
        if (fallbackUrl) p.set('fallbackUrl', fallbackUrl);
        return `${API_URL}?${p.toString()}`;
    }

    function _thumbSrc(img) {
        if (!img) return '';
        if (img.base64) return `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}`;
        return img.url || '';
    }

    let _canShareFilesMemo = null;
    function _podeCompartilharArquivos() {
        if (_canShareFilesMemo !== null) return _canShareFilesMemo;
        try {
            const f = new File([new Blob(['x'], { type: 'image/jpeg' })], 'teste.jpg', { type: 'image/jpeg' });
            _canShareFilesMemo = typeof navigator.share === 'function' &&
                (!navigator.canShare || navigator.canShare({ files: [f] }));
        } catch (e) {
            _canShareFilesMemo = false;
        }
        return _canShareFilesMemo;
    }

    function _incluirTexto() {
        const cb = document.getElementById('sqCaption');
        return !cb || cb.checked;
    }

    function _evento(nome, dados) {
        try { if (_cfg && typeof _cfg.onEvent === 'function') _cfg.onEvent(nome, dados || {}); } catch (e) {}
    }

    // ───────────────────────── busca das fotos ─────────────────────────

    async function _post(body, timeoutMs = 25000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const resp = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            const data = await resp.json().catch(() => ({}));
            return { ok: resp.ok, status: resp.status, data };
        } finally {
            clearTimeout(timer);
        }
    }

    async function _resolverFotos(nome) {
        const limpo = _limparNome(nome);
        const chave = limpo.toLowerCase();
        if (_resolveCache.has(chave)) return _resolveCache.get(chave);
        if (limpo.length < 2) return { images: [], color: '', searchQuery: limpo };

        // 1) Mesmo passo do modal (sem IA): nome exato, cores escritas no nome e o produto do banco.
        let searchQuery = limpo;
        let baseModel = limpo;
        let nameColors = [];
        let catalogProductId = null;
        try {
            const r = await _post({ action: 'optimizeQuery', productName: limpo }, 15000);
            if (r.ok && r.data && r.data.ok && typeof r.data.searchQuery === 'string' && r.data.searchQuery.trim().length >= 2) {
                searchQuery = r.data.searchQuery.trim();
                baseModel = String(r.data.baseModel || '').trim() || searchQuery;
                nameColors = Array.isArray(r.data.nameColors) ? r.data.nameColors.filter(Boolean) : [];
                if (r.data.catalog && r.data.catalog.found) catalogProductId = r.data.catalog.productId || null;
            }
        } catch (e) {}

        // 2) Busca das fotos pelo nome exato, priorizando o banco próprio.
        const color = nameColors.length === 1 ? nameColors[0] : '';
        const q = searchQuery;
        const payloadFotos = {
            productName: q,
            query: q,
            baseModel,
            color,
            rawName: limpo,
            catalogProductId,
            forceLive: false,
            includeBase64: false,
            source: 'all',
            onlyOlx: false,
            handsOn: false,
        };
        let r2 = await _post(payloadFotos);
        let images = Array.isArray(r2.data && r2.data.images) ? r2.data.images.slice(0, MAX_OPCOES) : [];
        const deuTimeoutVazio = !images.length && (
            r2.status === 503 ||
            r2.status === 504 ||
            /timeout|timed\s*out|esgotad|ocupad/i.test(String((r2.data && r2.data.error) || ''))
        );
        if (deuTimeoutVazio) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            r2 = await _post(payloadFotos);
            images = Array.isArray(r2.data && r2.data.images) ? r2.data.images.slice(0, MAX_OPCOES) : [];
        }
        if (!r2.ok && !images.length) throw new Error((r2.data && r2.data.error) || 'Falha ao buscar fotos');
        const out = { images, color, searchQuery };
        if (images.length) _resolveCache.set(chave, out);
        return out;
    }

    async function _blobDireto(url, timeoutMs = 7000) {
        if (!url) return null;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const resp = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: controller.signal });
            if (!resp.ok) return null;
            const blob = await resp.blob();
            if (!blob || !blob.size || !String(blob.type || '').startsWith('image/')) return null;
            return blob;
        } catch (e) {
            return null;
        } finally {
            clearTimeout(timer);
        }
    }

    async function _blobPadrao(img) {
        if (_blobCache.has(img.url)) return _blobCache.get(img.url);
        let blob = null;
        if (img.base64) {
            const bin = atob(img.base64);
            const arr = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            blob = new Blob([arr], { type: img.mimeType || 'image/jpeg' });
        }
        if (!blob) blob = await _blobDireto(img.url);
        if (!blob) {
            try {
                const resp = await fetch(_proxyUrl(img.url, img.fallbackUrl));
                if (resp.ok) {
                    const b = await resp.blob();
                    if (b && b.size && String(b.type || '').startsWith('image/')) blob = b;
                }
            } catch (e) {}
        }
        if (!blob && img.fallbackUrl && img.fallbackUrl !== img.url) blob = await _blobDireto(img.fallbackUrl);
        if (!blob) throw new Error('Não foi possível baixar esta foto.');
        _blobCache.set(img.url, blob);
        return blob;
    }

    async function _obterBlob(img, it) {
        if (_cfg && typeof _cfg.getBlob === 'function') {
            const b = await _cfg.getBlob(img, it.ref || it);
            if (b) return b;
        }
        return _blobPadrao(img);
    }

    // WebP/AVIF viram JPEG: o WhatsApp às vezes trata .webp como figurinha
    // e alguns apps não abrem AVIF. Fundo branco para não escurecer transparência.
    async function _paraFormatoCompativel(blob) {
        const tipo = String(blob.type || '').toLowerCase();
        if (tipo === 'image/jpeg' || tipo === 'image/png') return blob;
        try {
            const url = URL.createObjectURL(blob);
            const img = await new Promise((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = reject;
                el.src = url;
            });
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            const jpg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
            return jpg || blob;
        } catch (e) {
            return blob;
        }
    }

    // Deixa o arquivo pronto antes do toque, para o menu de compartilhar abrir na hora.
    function _prepararArquivo(it) {
        const img = it.images[it.pick];
        if (!img) { it.file = null; it.filePromise = null; return null; }
        const token = _token;
        const pickAtual = it.pick;
        it.file = null;
        it.fileError = '';
        it.filePromise = (async () => {
            try {
                const blob = await _paraFormatoCompativel(await _obterBlob(img, it));
                if (token !== _token || it.pick !== pickAtual) return null;
                const file = new File([blob], _nomeArquivo(it.label, blob.type, it.pos), { type: blob.type || 'image/jpeg' });
                it.file = file;
                return file;
            } catch (err) {
                if (token !== _token || it.pick !== pickAtual) return null;
                // Foto escolhida não baixou: tenta a próxima opção sozinho.
                const prox = it.images.findIndex((c, i) => i > it.pick && !c._broken);
                img._broken = true;
                if (prox !== -1) {
                    it.pick = prox;
                    _render();
                    return _prepararArquivo(it);
                }
                it.fileError = err && err.message ? err.message : 'Falha ao baixar a foto';
                _render();
                return null;
            }
        })();
        return it.filePromise;
    }

    async function _processarFila() {
        const token = _token;
        let cursor = 0;
        const worker = async () => {
            while (cursor < _items.length) {
                const it = _items[cursor++];
                if (token !== _token) return;
                it.state = 'loading';
                _render();
                try {
                    const res = await _resolverFotos(it.name);
                    if (token !== _token) return;
                    it.images = res.images.map((c) => ({ ...c, _broken: false }));
                    it.color = res.color;
                    it.pick = it.images.length ? 0 : -1;
                    it.state = it.images.length ? 'ready' : 'empty';
                    _render();
                    if (it.images.length) _prepararArquivo(it).then(() => token === _token && _render());
                } catch (err) {
                    if (token !== _token) return;
                    it.state = 'error';
                    it.error = err && err.message ? err.message : 'Falha ao buscar fotos';
                    _render();
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(CONCORRENCIA, _items.length) }, worker));
    }

    // ───────────────────────── envio ─────────────────────────

    function _proximoIndice() {
        // Segue a ordem da lista: o próximo é sempre o primeiro ainda não enviado.
        return _items.findIndex((it) => !it.sent);
    }

    async function _compartilharItem(idx) {
        const it = _items[idx];
        if (!it || _busy || it.state === 'pending' || it.state === 'loading') return;
        const texto = _incluirTexto() ? String(it.caption || '').trim() : '';
        _busy = true;
        _render();
        try {
            if (it.pick < 0) {
                // Sem foto: manda só o texto, para a fila não travar.
                if (!texto) { _status('warn', 'Este produto ficou sem foto e sem texto. Pule para o próximo.'); return; }
                if (typeof navigator.share === 'function') {
                    await navigator.share({ text: texto });
                } else {
                    await _copiarTexto(texto);
                    _status('ok', 'Texto copiado. Cole no WhatsApp.');
                }
                _marcarEnviado(idx, 'texto');
                return;
            }

            let file = it.file;
            if (!file) {
                _status('', 'Preparando a foto…');
                file = await (it.filePromise || _prepararArquivo(it));
            }
            if (!file) throw new Error(it.fileError || 'A foto ainda não ficou pronta.');

            if (!_podeCompartilharArquivos()) {
                _baixarArquivo(file);
                if (texto) await _copiarTexto(texto);
                _status('ok', texto ? 'Foto baixada e texto copiado.' : 'Foto baixada.');
                _marcarEnviado(idx, 'download');
                return;
            }

            const payload = texto ? { files: [file], text: texto, title: it.label } : { files: [file], title: it.label };
            if (texto && navigator.canShare && !navigator.canShare(payload)) {
                await _copiarTexto(texto);
                await navigator.share({ files: [file], title: it.label });
                _marcarEnviado(idx, 'foto+texto copiado');
                _status('ok', 'Foto enviada. O texto foi copiado: cole junto no WhatsApp.');
                return;
            }
            await navigator.share(payload);
            _marcarEnviado(idx, 'foto+texto');
        } catch (err) {
            if (err && err.name === 'AbortError') {
                _status('', 'Envio cancelado. Toque de novo quando quiser.');
            } else if (err && err.name === 'NotAllowedError') {
                _status('warn', 'A foto ficou pronta. Toque de novo para enviar.');
            } else {
                _status('err', _esc((err && err.message) || 'Não foi possível compartilhar.'));
            }
        } finally {
            _busy = false;
            _render();
        }
    }

    function _marcarEnviado(idx, modo) {
        const it = _items[idx];
        if (!it) return;
        it.sent = true;
        _evento('fila_enviou_item', { pos: idx + 1, total: _items.length, modo });
        const prox = _proximoIndice();
        if (prox === -1) {
            const todos = _items.every((x) => x.sent);
            _status('ok', todos ? `Pronto: ${_items.length} produto(s) enviados.` : 'Enviado.');
        } else {
            _status('ok', `${it.pos} de ${_items.length} enviado. Próximo: ${_esc(_items[prox].label)}.`);
        }
    }

    async function _enviarTodasJuntas() {
        if (_busy) return;
        const prontos = _items.filter((it) => it.pick >= 0);
        if (!prontos.length) return;
        _busy = true;
        _render();
        try {
            _status('', 'Preparando as fotos…');
            const files = (await Promise.all(prontos.map((it) => it.file || it.filePromise || _prepararArquivo(it)))).filter(Boolean);
            if (!files.length) throw new Error('Nenhuma foto ficou pronta.');
            const texto = _incluirTexto()
                ? _items.map((it) => String(it.caption || '').trim()).filter(Boolean).join('\n\n')
                : '';
            // O WhatsApp costuma usar só um texto para várias fotos; copiamos também
            // para dar para colar como mensagem separada.
            const copiou = texto ? await _copiarTexto(texto) : false;
            if (!_podeCompartilharArquivos()) {
                files.forEach(_baixarArquivo);
                _status('ok', `${files.length} foto(s) baixadas${copiou ? ' e textos copiados' : ''}.`);
            } else {
                const payload = texto ? { files, text: texto, title: 'Produtos' } : { files, title: 'Produtos' };
                if (texto && navigator.canShare && !navigator.canShare(payload)) {
                    await navigator.share({ files, title: 'Produtos' });
                } else {
                    await navigator.share(payload);
                }
                _status('ok', `${files.length} foto(s) enviadas juntas.${copiou ? ' Os textos também foram copiados, caso queira colar separado.' : ''}`);
            }
            _items.forEach((it) => { if (it.pick >= 0) it.sent = true; });
            _evento('fila_enviou_todas', { total: files.length });
        } catch (err) {
            if (err && err.name === 'AbortError') _status('', 'Envio cancelado.');
            else if (err && err.name === 'NotAllowedError') _status('warn', 'As fotos ficaram prontas. Toque de novo em “Todas juntas”.');
            else _status('err', _esc((err && err.message) || 'Não foi possível compartilhar.'));
        } finally {
            _busy = false;
            _render();
        }
    }

    function _baixarArquivo(file) {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    async function _copiarTodosTextos() {
        const texto = _items.map((it) => String(it.caption || '').trim()).filter(Boolean).join('\n\n');
        if (!texto) return;
        const ok = await _copiarTexto(texto);
        _status(ok ? 'ok' : 'err', ok ? 'Textos de todos os produtos copiados.' : 'Não foi possível copiar.');
    }

    // ───────────────────────── interface ─────────────────────────

    function _status(tipo, html) {
        const el = document.getElementById('sqStatus');
        if (!el) return;
        el.className = 'sq-status' + (tipo ? ' ' + tipo : '');
        el.innerHTML = html || '';
    }

    function _injetar() {
        if (_injected) return;
        _injected = true;

        if (!document.getElementById('pim-fonts') && !document.getElementById('sq-fonts')) {
            const link = document.createElement('link');
            link.id = 'sq-fonts';
            link.rel = 'stylesheet';
            link.href = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap';
            document.head.appendChild(link);
        }

        const style = document.createElement('style');
        style.id = 'sq-style';
        style.textContent = `
.sq-overlay{--sq-bg:#fff;--sq-alt:#F4F6F9;--sq-ink:#141A22;--sq-muted:#5A6474;--sq-line:#DDE2EA;--sq-gel:#0E7C86;--sq-gel-soft:#E3F3F4;--sq-gel-ink:#0A5F67;--sq-amber:#D9930D;--sq-btn:#141A22;--sq-btn-txt:#fff;
  position:fixed;inset:0;z-index:10050;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(20,26,34,.55);
  font-family:"Instrument Sans","Segoe UI",system-ui,-apple-system,sans-serif;color:var(--sq-ink);-webkit-font-smoothing:antialiased}
[data-theme="dark"] .sq-overlay{--sq-bg:#1B2028;--sq-alt:#141820;--sq-ink:#EEF1F5;--sq-muted:#A3ACB9;--sq-line:#2F3743;--sq-gel:#3FB5BE;--sq-gel-soft:rgba(63,181,190,.14);--sq-gel-ink:#7FD6DC;--sq-btn:#EEF1F5;--sq-btn-txt:#141A22;background:rgba(0,0,0,.62)}
.sq-overlay.show{display:flex}
.sq-overlay *{box-sizing:border-box}
.sq-ico{width:16px;height:16px;flex-shrink:0;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.sq-sheet{width:min(560px,100%);max-height:min(88vh,820px);display:flex;flex-direction:column;background:var(--sq-bg);border:1px solid var(--sq-line);border-radius:20px;box-shadow:0 30px 80px -24px rgba(0,0,0,.55);overflow:hidden}
.sq-head{display:flex;align-items:flex-start;gap:12px;padding:18px 18px 12px}
.sq-head-txt{flex:1;min-width:0}
.sq-title{margin:0;font-family:"Bricolage Grotesque","Instrument Sans",system-ui,sans-serif;font-size:1.18rem;font-weight:700;letter-spacing:-.015em;line-height:1.2}
.sq-sub{margin:3px 0 0;font-size:.84rem;color:var(--sq-muted);line-height:1.4}
.sq-x{width:36px;height:36px;border-radius:10px;border:1px solid var(--sq-line);background:transparent;color:var(--sq-muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;flex-shrink:0}
.sq-x:hover{color:var(--sq-ink);border-color:var(--sq-ink)}
.sq-meter{height:3px;margin:0 18px;background:var(--sq-line);border-radius:3px;overflow:hidden}
.sq-meter>i{display:block;height:100%;width:0;background:var(--sq-gel);transition:width .35s ease}
.sq-list{flex:1;overflow-y:auto;padding:6px 10px 10px;background:var(--sq-bg);overscroll-behavior:contain}
.sq-row{position:relative;display:grid;grid-template-columns:28px 64px 1fr;gap:12px;align-items:start;padding:12px 8px;border-radius:14px}
.sq-row+.sq-row{border-top:1px solid var(--sq-line);border-radius:0}
.sq-row.next{background:var(--sq-gel-soft);border-radius:14px}
.sq-row.next+.sq-row{border-top-color:transparent}
.sq-num{width:26px;height:26px;border-radius:50%;border:1.5px solid var(--sq-line);display:flex;align-items:center;justify-content:center;font-family:"JetBrains Mono",ui-monospace,Consolas,monospace;font-size:.72rem;font-weight:500;color:var(--sq-muted);margin-top:19px;background:var(--sq-bg)}
.sq-row.next .sq-num{border-color:var(--sq-gel);color:var(--sq-gel-ink)}
.sq-row.sent .sq-num{background:var(--sq-gel);border-color:var(--sq-gel);color:#fff}
.sq-row.sent .sq-num .sq-ico{width:14px;height:14px;stroke-width:2.6}
.sq-thumb{width:64px;height:64px;border-radius:12px;border:1px solid var(--sq-line);background:#fff;overflow:hidden;display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;color:var(--sq-muted)}
.sq-thumb img{width:100%;height:100%;object-fit:contain;display:block}
.sq-thumb.loading{background:linear-gradient(100deg,var(--sq-alt) 30%,var(--sq-line) 50%,var(--sq-alt) 70%);background-size:300% 100%;animation:sqShimmer 1.2s linear infinite;cursor:default}
.sq-row.sent .sq-thumb{opacity:.6}
@keyframes sqShimmer{from{background-position:100% 0}to{background-position:0 0}}
.sq-info{min-width:0}
.sq-name{margin:0;font-weight:700;font-size:.94rem;line-height:1.3;overflow-wrap:anywhere}
.sq-cap{margin:3px 0 0;font-size:.8rem;color:var(--sq-muted);line-height:1.35;white-space:pre-line;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sq-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-top:8px}
.sq-pill{font-family:"JetBrains Mono",ui-monospace,Consolas,monospace;font-size:.66rem;font-weight:500;text-transform:uppercase;letter-spacing:.05em;color:var(--sq-muted)}
.sq-pill.ok{color:var(--sq-gel-ink)}
.sq-pill.warn{color:var(--sq-amber)}
.sq-link{border:none;background:none;padding:2px 0;font:inherit;font-size:.8rem;font-weight:600;color:var(--sq-ink);display:inline-flex;align-items:center;gap:5px;cursor:pointer;text-decoration:underline;text-decoration-color:var(--sq-line);text-underline-offset:3px;width:auto;margin:0}
.sq-link:hover{text-decoration-color:currentColor}
.sq-link:disabled{opacity:.45;cursor:default}
.sq-link .sq-ico{width:14px;height:14px}
.sq-opts{grid-column:2/-1;display:flex;gap:8px;overflow-x:auto;padding:2px 0 4px;scrollbar-width:thin}
.sq-opt{flex:0 0 auto;width:62px;height:62px;border-radius:10px;border:1px solid var(--sq-line);background:#fff;padding:0;overflow:hidden;cursor:pointer;margin:0}
.sq-opt img{width:100%;height:100%;object-fit:contain;display:block}
.sq-opt.on{border-color:var(--sq-gel);box-shadow:0 0 0 2px var(--sq-gel)}
.sq-foot{border-top:1px solid var(--sq-line);padding:12px 18px calc(14px + env(safe-area-inset-bottom));background:var(--sq-bg);display:flex;flex-direction:column;gap:10px}
.sq-cap-opt{display:flex;align-items:center;gap:8px;font-size:.82rem;color:var(--sq-muted);cursor:pointer;margin:0;font-weight:500}
.sq-cap-opt input{width:16px;height:16px;accent-color:var(--sq-gel);margin:0}
.sq-main{width:100%;min-height:52px;border:none;border-radius:14px;background:var(--sq-gel);color:#fff;font:inherit;font-weight:700;font-size:.98rem;display:flex;align-items:center;justify-content:center;gap:10px;cursor:pointer;padding:10px 16px;margin:0;text-align:left}
.sq-main .sq-ico{width:18px;height:18px}
.sq-main span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.sq-main small{font-family:"JetBrains Mono",ui-monospace,Consolas,monospace;font-weight:500;font-size:.72rem;opacity:.85;flex-shrink:0}
.sq-main:disabled{opacity:.5;cursor:default}
.sq-main.done{background:var(--sq-btn);color:var(--sq-btn-txt)}
.sq-sec{display:flex;flex-wrap:wrap;gap:8px}
.sq-sec button{flex:1 1 auto;min-height:40px;border-radius:12px;border:1px solid var(--sq-line);background:var(--sq-bg);color:var(--sq-ink);font:inherit;font-weight:600;font-size:.84rem;display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;padding:8px 12px;margin:0;width:auto}
.sq-sec button:hover{border-color:var(--sq-ink)}
.sq-sec button:disabled{opacity:.45;cursor:default}
.sq-status{font-size:.8rem;color:var(--sq-muted);min-height:1em;line-height:1.4}
.sq-status:empty{display:none}
.sq-status.ok{color:var(--sq-gel-ink)}
.sq-status.warn{color:var(--sq-amber)}
.sq-status.err{color:#C2410C}
.sq-overlay :focus-visible{outline:2px solid var(--sq-gel);outline-offset:2px}
body.sq-open{overflow:hidden}
@media (max-width:640px){
  .sq-overlay{padding:0;align-items:flex-end}
  .sq-sheet{width:100%;max-height:92vh;border-radius:20px 20px 0 0;border-bottom:none}
  .sq-row{grid-template-columns:24px 56px 1fr;gap:10px}
  .sq-num{width:24px;height:24px;margin-top:16px}
  .sq-thumb{width:56px;height:56px}
}
@media (prefers-reduced-motion:reduce){.sq-thumb.loading{animation:none}.sq-meter>i{transition:none}}
`;
        document.head.appendChild(style);

        const overlay = document.createElement('div');
        overlay.className = 'sq-overlay';
        overlay.id = 'sqOverlay';
        overlay.innerHTML = `
            <div class="sq-sheet" role="dialog" aria-modal="true" aria-labelledby="sqTitle">
                <div class="sq-head">
                    <div class="sq-head-txt">
                        <h2 class="sq-title" id="sqTitle">Enviar fotos</h2>
                        <p class="sq-sub" id="sqSub"></p>
                    </div>
                    <button type="button" class="sq-x" id="sqClose" aria-label="Fechar">${ICON.close}</button>
                </div>
                <div class="sq-meter" aria-hidden="true"><i id="sqMeter"></i></div>
                <div class="sq-list" id="sqList"></div>
                <div class="sq-foot">
                    <label class="sq-cap-opt"><input type="checkbox" id="sqCaption"> Mandar o texto de cada produto junto da foto</label>
                    <button type="button" class="sq-main" id="sqMain"></button>
                    <div class="sq-sec" id="sqSec"></div>
                    <div class="sq-status" id="sqStatus" aria-live="polite"></div>
                </div>
            </div>`;
        document.body.appendChild(overlay);

        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        document.getElementById('sqClose').addEventListener('click', close);
        const cb = document.getElementById('sqCaption');
        let salvo = null;
        try { salvo = localStorage.getItem(CAPTION_KEY); } catch (e) {}
        cb.checked = salvo !== '0';
        cb.addEventListener('change', () => {
            try { localStorage.setItem(CAPTION_KEY, cb.checked ? '1' : '0'); } catch (e) {}
        });
        document.getElementById('sqMain').addEventListener('click', () => {
            const prox = _proximoIndice();
            if (prox === -1) { close(); return; }
            _compartilharItem(prox);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && overlay.classList.contains('show')) close();
        });

        // Delegação de cliques na lista (trocar foto, enviar só este, escolher opção)
        document.getElementById('sqList').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-act]');
            if (!btn) return;
            const idx = Number(btn.dataset.idx);
            const it = _items[idx];
            if (!it) return;
            const act = btn.dataset.act;
            if (act === 'swap') {
                _expanded = _expanded === idx ? -1 : idx;
                _render();
            } else if (act === 'send') {
                _compartilharItem(idx);
            } else if (act === 'pick') {
                const op = Number(btn.dataset.op);
                if (!it.images[op] || op === it.pick) return;
                it.pick = op;
                it.sent = false;
                _prepararArquivo(it).then(() => _render());
                _render();
            }
        });
    }

    function _render() {
        const list = document.getElementById('sqList');
        if (!list) return;
        const total = _items.length;
        const enviados = _items.filter((it) => it.sent).length;
        const prox = _proximoIndice();
        const podeArquivos = _podeCompartilharArquivos();

        const sub = document.getElementById('sqSub');
        if (sub) {
            sub.textContent = podeArquivos
                ? `${total} produto${total > 1 ? 's' : ''}. Cada toque no botão verde manda a foto e o texto de um produto e já passa para o seguinte.`
                : `${total} produto${total > 1 ? 's' : ''}. Este navegador não compartilha fotos direto: elas são baixadas e o texto é copiado.`;
            const studio = _cfg && typeof _cfg.studioLabel === 'function' ? _cfg.studioLabel() : '';
            if (studio) sub.textContent += ` Fotos com ${studio}.`;
        }
        const meter = document.getElementById('sqMeter');
        if (meter) meter.style.width = total ? `${Math.round((enviados / total) * 100)}%` : '0';

        list.innerHTML = _items.map((it, idx) => {
            const img = it.pick >= 0 ? it.images[it.pick] : null;
            const loading = it.state === 'pending' || it.state === 'loading';
            const cls = ['sq-row'];
            if (it.sent) cls.push('sent');
            if (idx === prox) cls.push('next');

            let thumb;
            if (loading) thumb = `<div class="sq-thumb loading" aria-label="Buscando foto"></div>`;
            else if (img) thumb = `<button type="button" class="sq-thumb" data-act="swap" data-idx="${idx}" title="Trocar foto"><img src="${_esc(_thumbSrc(img))}" alt="" referrerpolicy="no-referrer" loading="lazy" data-sq-img="${idx}"></button>`;
            else thumb = `<div class="sq-thumb">${ICON.image}</div>`;

            let pill;
            if (it.sent) pill = '<span class="sq-pill ok">Enviado</span>';
            else if (loading) pill = '<span class="sq-pill">Buscando foto…</span>';
            else if (it.state === 'error') pill = '<span class="sq-pill warn">Erro na busca · vai só o texto</span>';
            else if (it.state === 'empty') pill = '<span class="sq-pill warn">Sem foto · vai só o texto</span>';
            else if (it.fileError) pill = '<span class="sq-pill warn">Foto não baixou</span>';
            else if (!it.file) pill = '<span class="sq-pill">Preparando…</span>';
            else pill = '<span class="sq-pill ok">Pronto</span>';

            const acoes = [];
            if (!loading && it.images.length > 1) {
                acoes.push(`<button type="button" class="sq-link" data-act="swap" data-idx="${idx}">${ICON.swap}${_expanded === idx ? 'Fechar opções' : 'Trocar foto'}</button>`);
            }
            if (!loading) {
                acoes.push(`<button type="button" class="sq-link" data-act="send" data-idx="${idx}" ${_busy ? 'disabled' : ''}>${ICON.share}${it.sent ? 'Enviar de novo' : 'Enviar só este'}</button>`);
            }

            const opcoes = (_expanded === idx && it.images.length > 1)
                ? `<div class="sq-opts">${it.images.map((c, op) => c._broken ? '' :
                    `<button type="button" class="sq-opt${op === it.pick ? ' on' : ''}" data-act="pick" data-idx="${idx}" data-op="${op}" aria-label="Foto ${op + 1}"><img src="${_esc(_thumbSrc(c))}" alt="" referrerpolicy="no-referrer" loading="lazy"></button>`).join('')}</div>`
                : '';

            // Prévia do texto sem repetir a linha do nome.
            let cap = String(it.caption || '').trim();
            const linhas = cap.split(/\r?\n/);
            if (linhas.length && _limparNome(linhas[0]) === it.label) cap = linhas.slice(1).join('\n').trim();
            const capPreview = cap && cap !== it.label ? `<p class="sq-cap">${_esc(cap)}</p>` : '';

            return `<div class="${cls.join(' ')}">` +
                `<div class="sq-num">${it.sent ? ICON.check : it.pos}</div>` +
                thumb +
                `<div class="sq-info"><p class="sq-name">${_esc(it.label)}</p>${capPreview}<div class="sq-meta">${pill}${acoes.join('')}</div></div>` +
                opcoes +
                `</div>`;
        }).join('');

        // Miniatura que não abre direto passa pelo proxy uma vez.
        list.querySelectorAll('img').forEach((el) => {
            el.addEventListener('error', function onErr() {
                if (el.dataset.proxied) { el.style.visibility = 'hidden'; return; }
                el.dataset.proxied = '1';
                const raw = el.getAttribute('src');
                if (raw && !raw.startsWith('data:')) el.src = _proxyUrl(raw);
            });
        });

        const main = document.getElementById('sqMain');
        if (main) {
            main.classList.remove('done');
            if (prox === -1) {
                const algumCarregando = _items.some((it) => it.state === 'pending' || it.state === 'loading');
                if (algumCarregando) {
                    main.disabled = true;
                    main.innerHTML = `<span>Buscando as fotos…</span>`;
                } else {
                    main.disabled = false;
                    main.classList.add('done');
                    main.innerHTML = `${ICON.check}<span>Tudo enviado · fechar</span>`;
                }
            } else {
                const alvo = _items[prox];
                const alvoCarregando = alvo.state === 'pending' || alvo.state === 'loading';
                main.disabled = _busy || alvoCarregando;
                const verbo = podeArquivos ? 'Enviar' : 'Baixar';
                main.innerHTML = `${ICON.share}<span>${_busy ? 'Abrindo…' : alvoCarregando ? `Buscando foto de ${_esc(alvo.label)}…` : `${verbo} ${_esc(alvo.label)}`}</span><small>${prox + 1}/${total}</small>`;
            }
        }

        const sec = document.getElementById('sqSec');
        if (sec) {
            const comFoto = _items.filter((it) => it.pick >= 0).length;
            const botoes = [];
            if (comFoto > 1) {
                botoes.push(`<button type="button" id="sqAll" ${_busy ? 'disabled' : ''}>${podeArquivos ? ICON.stack : ICON.save}${podeArquivos ? `Todas juntas (${comFoto})` : `Baixar todas (${comFoto})`}</button>`);
            }
            botoes.push(`<button type="button" id="sqCopyAll">${ICON.copy}Copiar textos</button>`);
            sec.innerHTML = botoes.join('');
            const bAll = document.getElementById('sqAll');
            if (bAll) bAll.addEventListener('click', _enviarTodasJuntas);
            document.getElementById('sqCopyAll').addEventListener('click', _copiarTodosTextos);
        }
    }

    // ───────────────────────── API pública ─────────────────────────

    function open(config) {
        _injetar();
        _cfg = config || {};
        _token += 1;
        _expanded = -1;
        _busy = false;

        const brutos = Array.isArray(_cfg.items) ? _cfg.items : [];
        const itens = brutos
            .map((it) => {
                if (typeof it === 'string') {
                    const l0 = it.split('\n')[0].trim();
                    return { name: l0 || it.trim(), caption: it.trim() };
                }
                if (it && typeof it === 'object') {
                    return {
                        name: String(it.name || it.produto || '').trim(),
                        caption: String(it.caption ?? it.name ?? '').trim(),
                        ref: it.ref,
                    };
                }
                return null;
            })
            .filter((it) => it && it.name);

        const excedente = Math.max(0, itens.length - MAX_ITEMS);
        _items = itens.slice(0, MAX_ITEMS).map((it, i) => ({
            ...it,
            label: _limparNome(it.name) || it.name,
            pos: i + 1,
            state: 'pending',
            images: [],
            pick: -1,
            file: null,
            filePromise: null,
            fileError: '',
            sent: false,
        }));

        document.getElementById('sqOverlay').classList.add('show');
        document.body.classList.add('sq-open');
        _status('', excedente ? `Mostrando os ${MAX_ITEMS} primeiros (${excedente} ficaram de fora).` : '');
        _render();
        _evento('fila_abriu', { total: _items.length });
        if (_items.length) _processarFila();
        setTimeout(() => { const m = document.getElementById('sqMain'); if (m) m.focus({ preventScroll: true }); }, 60);
    }

    function close() {
        _token += 1;
        const ov = document.getElementById('sqOverlay');
        if (ov) ov.classList.remove('show');
        document.body.classList.remove('sq-open');
    }

    global.ShareQueue = { open, close, _limparNome };
})(window);
