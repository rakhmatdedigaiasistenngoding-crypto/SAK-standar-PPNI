/**
 * SimrsUatPrintHelpers — Utilitas Cetak Resmi RSJD & Resolusi Class ES6 Lintas Modul
 *
 * Menyediakan:
 * 1. `buildKopHtml(opts)` — Kop surat resmi RSJD Provinsi Lampung dengan `<base href>` & URL absolut logo (`OPT-05`).
 * 2. `buildSimQrSvg(seedText, opts)` — Generator SVG QR deterministik 0-dependensi untuk simulasi TTD digital.
 * 3. `openPrintWithFallback(html, docTitle, opts)` — Membuka `window.open('', '_blank')` + menyuntikkan `<base href>`,
 *    lalu fallback otomatis ke modal `#modalPrintPreviewFallback` berisi `<iframe id="iframePrintPreviewFallback" srcdoc="...">` (`OPT-09`).
 * 4. `stripInteractivePills(html, opts)` — Membersihkan elemen interaktif (`.mpp-tag-remove`, tautan `<a>`, `contenteditable`, handler inline) sebelum cetak.
 * 5. `resolveGlobalClass(className)` — Lookup aman constructor/class ES6 top-level (seperti `SimrsRichPillEditor`) tanpa bergantung pada `window[name]`.
 */
(function (global) {
    'use strict';

    function esc(s) {
        if (global.SimrsUatClient && typeof global.SimrsUatClient.escapeHtml === 'function') {
            return global.SimrsUatClient.escapeHtml(s);
        }
        if (s === null || s === undefined) return '';
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function pad2(n) {
        return (n < 10 ? '0' : '') + n;
    }

    function getBaseHref() {
        if (global.SimrsUatClient && typeof global.SimrsUatClient.getAppBaseHref === 'function') {
            var h = String(global.SimrsUatClient.getAppBaseHref() || '');
            if (h && h.slice(-1) !== '/') h += '/';
            return h;
        }
        if (!global.location || !global.location.href) return '';
        var clean = String(global.location.href).replace(/[?#].*$/, '').replace(/[^/]*$/, '');
        if (clean && clean.slice(-1) !== '/') clean += '/';
        return clean;
    }

    function ensureLogoUrlsAbsolute(html, baseHref) {
        var base = String(baseHref || getBaseHref() || '');
        if (!base) return String(html || '');
        return String(html || '').replace(
            /(src\s*=\s*["'])(?:\.?\/)?(assets\/(?:Lampung_logo|logo_RSJ_Baru)\.png)(["'])/gi,
            function (_m, p1, path, p3) {
                return p1 + esc(base + path) + p3;
            }
        );
    }

    function ensureBaseHrefInDoc(html, docTitle, opts) {
        var base = String((opts && opts.baseHref) !== undefined ? opts.baseHref : getBaseHref());
        var raw = String(html || '');
        var hasHtmlDoc = /<!DOCTYPE|<html\b/i.test(raw);
        if (!hasHtmlDoc) {
            var orient = (opts && opts.orientation === 'landscape') ? 'landscape' : 'portrait';
            var now = new Date();
            var stamp = pad2(now.getDate()) + '/' + pad2(now.getMonth() + 1) + '/' + now.getFullYear()
                + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ' WIB';
            var title = String(docTitle || 'Pratinjau Cetak Resmi RSJD');
            raw = '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">'
                + '<title>' + esc(title) + '</title>'
                + (base ? '<base href="' + esc(base) + '">' : '')
                + '<style>'
                + '@page { size: A4 ' + orient + '; margin: 10mm 11mm 12mm 11mm; }'
                + '*{box-sizing:border-box;}'
                + 'body{font-family:Arial,Helvetica,sans-serif; font-size:9.5pt; line-height:1.25; color:#0f172a; margin:0; padding:14px; background:#e2e8f0;}'
                + '.sheet{max-width:960px; margin:0 auto; background:#fff; padding:16px 20px; box-shadow:0 4px 18px rgba(15,23,42,.2); border-radius:4px;}'
                + '.print-toolbar{background:#0f172a; color:#fff; padding:8px 14px; margin:0 auto 12px; max-width:960px; border-radius:5px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;}'
                + '.print-toolbar button{border:none; padding:6px 12px; border-radius:4px; font-weight:bold; cursor:pointer; color:#fff; font-size:12px;}'
                + '.kop-divider{border-top:3px solid #000; border-bottom:1px solid #000; height:4px; margin:4px 0 8px 0;}'
                + '.wrapper{width:100%; border:1px solid #000; border-collapse:collapse; margin-top:4px;}'
                + '.wrapper td, .wrapper th{border:1px solid #000; padding:3px 5px; vertical-align:top;}'
                + '.no-border-table{width:100%; border-collapse:collapse;}'
                + '.no-border-table td{border:none !important; padding:1px 2px; vertical-align:top;}'
                + '.mpp-tag-remove{display:none !important;}'
                + '@media print{body{background:#fff; padding:0;} .sheet{box-shadow:none; padding:0; max-width:100%;} .no-print{display:none !important;}}'
                + '</style></head><body>'
                + '<div class="print-toolbar no-print">'
                + '  <span><strong>' + esc(title) + '</strong> &bull; ' + esc(stamp) + '</span>'
                + '  <div style="display:flex; gap:6px;"><button type="button" style="background:#16a34a;" onclick="window.print()">Cetak / Simpan PDF</button><button type="button" style="background:#475569;" onclick="window.close()">Tutup</button></div>'
                + '</div>'
                + '<div class="sheet">' + raw + '</div>'
                + '</body></html>';
        } else if (base && !/<base\b/i.test(raw)) {
            if (/<head\b[^>]*>/i.test(raw)) {
                raw = raw.replace(/(<head\b[^>]*>)/i, '$1<base href="' + esc(base) + '">');
            } else {
                raw = raw.replace(/(<html\b[^>]*>)/i, '$1<head><base href="' + esc(base) + '"></head>');
            }
        }
        return ensureLogoUrlsAbsolute(raw, base);
    }

    /**
     * Membangun HTML Kop Surat Resmi RSJD Provinsi Lampung dengan URL logo absolut (`OPT-05`).
     */
    function buildKopHtml(opts, subtitleArg, addressArg) {
        var cfg = (opts && typeof opts === 'object') ? opts : {
            unitTitle: opts,
            subtitle: subtitleArg,
            address: addressArg
        };
        var base = cfg.baseHref !== undefined ? String(cfg.baseHref) : getBaseHref();
        if (base && base.slice(-1) !== '/') base += '/';

        var leftPath = String(cfg.logoLeftPath || 'assets/Lampung_logo.png').replace(/^\/+/, '');
        var rightPath = String(cfg.logoRightPath || 'assets/logo_RSJ_Baru.png').replace(/^\/+/, '');
        var logoLeft = cfg.logoLeftUrl || (base + leftPath);
        var logoRight = cfg.logoRightUrl || (base + rightPath);
        var logoWidth = Number(cfg.logoWidth || 56);

        var govTitle = cfg.govTitle || 'PEMERINTAH PROVINSI LAMPUNG';
        var hospTitle = cfg.hospitalTitle || 'RUMAH SAKIT JIWA DAERAH';
        var unitLine = cfg.unitTitle || cfg.unitInstalasi || 'SIMULASI UAT MODUL SIMRS (0% PII)';
        var subLine = cfg.subtitle
            ? '<div style="font-size:9.5px; font-weight:bold; color:#1e293b;">' + esc(cfg.subtitle) + '</div>'
            : '';
        var addrLine = cfg.address || 'Jl. Raya Gedong Tataan Km. 13 Telp. (0721) 271170 \u2014 Bandar Lampung';

        var html = '<table class="kop-table" style="width:100%; border-collapse:collapse; margin-bottom:4px;">'
            + '<tr>'
            + '<td width="13%" align="center" style="border:none;"><img src="' + esc(logoLeft) + '" width="' + esc(logoWidth) + '" alt="Logo Lampung"></td>'
            + '<td width="74%" align="center" style="border:none; line-height:1.3;">'
            + '  <div style="font-size:11px; font-weight:bold;">' + esc(govTitle) + '</div>'
            + '  <div style="font-size:14.5px; font-weight:bold; color:#004d40;">' + esc(hospTitle) + '</div>'
            + '  <div style="font-size:10.5px; font-weight:bold;">' + esc(unitLine) + '</div>'
            +    subLine
            + '  <div style="font-size:9px; color:#475569;">' + esc(addrLine) + '</div>'
            + '</td>'
            + '<td width="13%" align="center" style="border:none;"><img src="' + esc(logoRight) + '" width="' + esc(logoWidth) + '" alt="Logo RSJD"></td>'
            + '</tr></table>';

        if (cfg.showDivider !== false) {
            html += '<div class="kop-divider"></div>';
        }
        return html;
    }

    /**
     * Menghasilkan SVG QR deterministik berbasis teks untuk simulasi verifikasi TTD digital tanpa dependensi eksternal.
     */
    function buildSimQrSvg(seedText, opts) {
        var cfg = opts || {};
        var pxSize = Number(cfg.sizePx || 76);
        var hash = 2166136261;
        var s = String(seedText || 'SIMRS-UAT');
        for (var i = 0; i < s.length; i++) {
            hash ^= s.charCodeAt(i);
            hash = (hash * 16777619) >>> 0;
        }
        var size = 21;
        var cell = 3;
        var rects = [];
        function isFinder(r, c) {
            return (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
        }
        function drawFinder(ox, oy) {
            rects.push('<rect x="' + (ox * cell) + '" y="' + (oy * cell) + '" width="' + (7 * cell) + '" height="' + (7 * cell) + '" fill="#0f172a"/>');
            rects.push('<rect x="' + ((ox + 1) * cell) + '" y="' + ((oy + 1) * cell) + '" width="' + (5 * cell) + '" height="' + (5 * cell) + '" fill="#ffffff"/>');
            rects.push('<rect x="' + ((ox + 2) * cell) + '" y="' + ((oy + 2) * cell) + '" width="' + (3 * cell) + '" height="' + (3 * cell) + '" fill="#0f172a"/>');
        }
        drawFinder(0, 0);
        drawFinder(size - 7, 0);
        drawFinder(0, size - 7);
        var cur = hash;
        for (var r = 0; r < size; r++) {
            for (var c = 0; c < size; c++) {
                if (isFinder(r, c)) continue;
                cur = ((cur * 1664525 + 1013904223) >>> 0);
                if ((cur & 3) === 0 || ((r + c) % 5 === 0 && (cur & 1) === 1)) {
                    rects.push('<rect x="' + (c * cell) + '" y="' + (r * cell) + '" width="' + cell + '" height="' + cell + '" fill="#0f172a"/>');
                }
            }
        }
        var dim = size * cell;
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + esc(pxSize) + '" height="' + esc(pxSize) + '" viewBox="0 0 ' + dim + ' ' + dim + '" style="border:1px solid #cbd5e1; padding:3px; background:#fff;">' + rects.join('') + '</svg>';
    }

    /**
     * Membuka tab pratinjau cetak (`window.open('', '_blank')`) dengan injeksi `<base href>` & URL absolut logo (`OPT-05`),
     * dan otomatis fallback ke modal `#modalPrintPreviewFallback` berisi `<iframe id="iframePrintPreviewFallback" srcdoc="...">` (`OPT-09`).
     */
    function openPrintWithFallback(html, docTitle, opts) {
        var finalHtml = ensureBaseHrefInDoc(html, docTitle, opts);
        var win = null;
        try {
            win = global.open('', '_blank');
        } catch (e) {
            win = null;
        }
        if (win && win.document) {
            win.document.open();
            win.document.write(finalHtml);
            win.document.close();
            try { win.focus(); } catch (e2) {}
            return true;
        }

        var $ = global.jQuery;
        var doc = global.document;
        if (!$ || !doc) return false;

        var modal = doc.getElementById('modalPrintPreviewFallback');
        if (!modal) {
            $('body').append(
                '<div class="modal fade" id="modalPrintPreviewFallback" tabindex="-1" role="dialog" aria-hidden="true">'
                + '<div class="modal-dialog modal-lg" style="width:96%; max-width:1100px;">'
                + '  <div class="modal-content">'
                + '    <div class="modal-header" style="background:#0f172a; color:#fff;">'
                + '      <button type="button" class="close" data-dismiss="modal" style="color:#fff; opacity:1;"><span>&times;</span></button>'
                + '      <h4 class="modal-title" id="modalPrintPreviewTitle"><i class="fa fa-print"></i> Pratinjau Cetak Resmi</h4>'
                + '    </div>'
                + '    <div class="modal-body" style="padding:0; background:#cbd5e1;">'
                + '      <iframe id="iframePrintPreviewFallback" title="Pratinjau Cetak Resmi" style="width:100%; height:76vh; border:none; display:block;"></iframe>'
                + '    </div>'
                + '    <div class="modal-footer" style="background:#f8fafc;">'
                + '      <span class="pull-left text-muted" style="font-size:12px; margin-top:6px;"><i class="fa fa-info-circle"></i> Pop-up tab baru diblokir browser; menampilkan pratinjau tersemat (fallback).</span>'
                + '      <button type="button" class="btn btn-success" id="btnPrintFromModalFallback"><i class="fa fa-print"></i> Cetak Dokumen</button>'
                + '      <button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'
                + '    </div>'
                + '  </div>'
                + '</div></div>'
            );
        }
        $(doc).off('.uatprint').on('click.uatprint', '#btnPrintFromModalFallback', function () {
            var ifr = doc.getElementById('iframePrintPreviewFallback');
            if (ifr && ifr.contentWindow) ifr.contentWindow.print();
        });
        $('#modalPrintPreviewTitle').html('<i class="fa fa-print"></i> ' + esc(docTitle || 'Pratinjau Cetak Resmi'));
        var iframe = doc.getElementById('iframePrintPreviewFallback');
        if (iframe) {
            iframe.srcdoc = finalHtml;
        }
        var $modal = $('#modalPrintPreviewFallback');
        if (typeof $modal.modal === 'function') {
            $modal.modal('show');
        }
        return true;
    }

    /**
     * Menghapus kontrol interaktif pill (`.mpp-tag-remove`, tautan `<a>`, `contenteditable`, & atribut `on*`) untuk mode baca/cetak.
     */
    function stripInteractivePills(html, opts) {
        if (html === null || html === undefined || html === '') return '';
        var cfg = opts || {};
        var doc = global.document;
        if (doc && typeof doc.createElement === 'function') {
            var holder = doc.createElement('template');
            var root = holder.content ? holder : doc.createElement('div');
            if (holder.content) {
                holder.innerHTML = String(html);
                root = holder.content;
            } else {
                root.innerHTML = String(html);
            }

            var toRemove = root.querySelectorAll('.mpp-tag-remove, [data-pill-remove], .simrs-pill-dropdown, script, iframe, object, embed');
            Array.prototype.forEach.call(toRemove, function (el) {
                if (el && el.parentNode) el.parentNode.removeChild(el);
            });

            var links = root.querySelectorAll('a');
            Array.prototype.forEach.call(links, function (a) {
                var parent = a.parentNode;
                if (!parent) return;
                while (a.firstChild) {
                    parent.insertBefore(a.firstChild, a);
                }
                parent.removeChild(a);
            });

            if (cfg.flattenPills) {
                var pills = root.querySelectorAll('.mpp-tag-pill');
                Array.prototype.forEach.call(pills, function (p) {
                    p.className = 'uat-print-pill';
                    p.style.fontWeight = 'bold';
                });
            }

            var allNodes = root.querySelectorAll('*');
            Array.prototype.forEach.call(allNodes, function (el) {
                el.removeAttribute('contenteditable');
                el.removeAttribute('draggable');
                Array.prototype.slice.call(el.attributes || []).forEach(function (attr) {
                    var nm = String(attr.name || '').toLowerCase();
                    var val = String(attr.value || '').trim().toLowerCase();
                    if (nm.indexOf('on') === 0 || val.indexOf('javascript:') === 0) {
                        el.removeAttribute(attr.name);
                    }
                });
            });

            if (holder.content) {
                var outDiv = doc.createElement('div');
                outDiv.appendChild(holder.content.cloneNode(true));
                return outDiv.innerHTML.trim();
            }
            return root.innerHTML.trim();
        }

        // Fallback aman tanpa DOM (Node.js)
        var cleaned = String(html);
        cleaned = cleaned.replace(/<(script|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
        cleaned = cleaned.replace(/<span[^>]*class="[^"]*\bmpp-tag-remove\b[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '');
        cleaned = cleaned.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, '$1');
        cleaned = cleaned.replace(/\s+(?:contenteditable|draggable|on[a-z]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
        return cleaned.trim();
    }

    /**
     * Resolusi aman constructor/class ES6 top-level (`OPT-09`):
     * `class Foo {}` di `<script>` top-level tidak otomatis menjadi properti `window`,
     * sehingga membutuhkan lookup `typeof Foo !== 'undefined'` sebelum fallback ke `global[name]`.
     */
    function resolveGlobalClass(className) {
        if (typeof className !== 'string') return null;
        var name = className.trim();
        if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) return null;

        if (global && typeof global[name] !== 'undefined') {
            return global[name];
        }
        if (typeof globalThis !== 'undefined' && typeof globalThis[name] !== 'undefined') {
            return globalThis[name];
        }
        if (name === 'SimrsRichPillEditor' && typeof SimrsRichPillEditor !== 'undefined') {
            return SimrsRichPillEditor;
        }
        if (name === 'SimrsRichAutocomplete' && typeof SimrsRichAutocomplete !== 'undefined') {
            return SimrsRichAutocomplete;
        }
        if (name === 'SbTesterRunnerEngine' && typeof SbTesterRunnerEngine !== 'undefined') {
            return SbTesterRunnerEngine;
        }
        return null;
    }

    global.SimrsUatPrintHelpers = {
        getBaseHref: getBaseHref,
        buildKopHtml: buildKopHtml,
        buildSimQrSvg: buildSimQrSvg,
        openPrintWithFallback: openPrintWithFallback,
        stripInteractivePills: stripInteractivePills,
        resolveGlobalClass: resolveGlobalClass
    };
})(typeof window !== 'undefined' ? window : global);
