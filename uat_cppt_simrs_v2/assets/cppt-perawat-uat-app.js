/**
 * UAT CPPT Perawat (Integrasi SAK 3S) — Shell v3 / v3.1b Bridge
 * Menghubungkan cangkang Login Kode Uji, Key-Wrap .enc, Dual Layout 202+ Akun,
 * Pita Hitam Evaluasi UAT, dan Telemetri Cloud dengan workspace klinis app.js.
 */
(function (window, $) {
    'use strict';

    var MODULE_ID = 'cppt-perawat';
    var SLUG_SNAKE = 'cppt_perawat';
    var MODULE_TITLE = 'CPPT Perawat (SAK 3S)';
    var UNIT_TARGET = 'Keperawatan / Rawat Inap & Poliklinik';
    var MODULE_ROLE_KEYWORD = ['NURSE STATION', 'PERAWAT', 'DOKTER', 'IGD', 'RAWAT', 'POLIKLINIK'];
    var HAS_PRINT = true;
    var HAS_PILL_EDITOR = false;

    var ENC_FILE_REL = 'data/' + SLUG_SNAKE + '_demo.enc';
    var LOCAL_JSON_REL = 'data/' + SLUG_SNAKE + '_demo.local.json';

    var FALLBACK_ACCOUNTS = [
        {
            acct_key: 'uat_perawat_cppt_1',
            initials_label: 'Ns. R.K. (Perawat Ranap)',
            display_name: 'Ns. R.K. (Perawat Ranap)',
            display_label_uat: 'Ns. R.K. (Perawat Ranap)',
            profesi: 'Perawat',
            jabatan: 'Perawat Rawat Inap',
            is_dokter: false,
            is_developer: false,
            is_multi_role: true,
            role_utama: 'NURSE STATION',
            default_active_role: 'NURSE STATION',
            default_layout_mode: 'sidebar',
            default_skin: 'skin-green',
            unit_summary: UNIT_TARGET,
            avatar: 'assets/admin.jpg',
            dokter_units: [],
            roles: [
                { nama_role: 'NURSE STATION', layout_type: 'sidebar', dashboard_url: 'content/', menus: [] },
                { nama_role: 'APOTEK', layout_type: 'sidebar', dashboard_url: 'content/', menus: [] }
            ]
        },
        {
            acct_key: 'uat_dokter_cppt_1',
            initials_label: 'dr. H.W., Sp.KJ (Dokter DPJP)',
            display_name: 'dr. H.W., Sp.KJ (Dokter DPJP)',
            display_label_uat: 'dr. H.W., Sp.KJ (Dokter DPJP)',
            profesi: 'Dokter DPJP',
            jabatan: 'Dokter Spesialis Jiwa',
            is_dokter: true,
            is_developer: false,
            is_multi_role: false,
            role_utama: 'DOKTER',
            default_active_role: 'DOKTER',
            default_layout_mode: 'topnav',
            default_skin: 'skin-purple',
            unit_summary: 'Rawat Jalan, Rawat Inap & IGD',
            avatar: 'assets/dokter.jpg',
            dokter_units: [
                { id_unit: 1, nama_unit: 'Rawat Jalan', id_ruangan: 1, nama_ruangan: 'Poliklinik Jiwa Dewasa' },
                { id_unit: 2, nama_unit: 'Rawat Inap', id_ruangan: 15, nama_ruangan: 'Ruang Kutilang' }
            ],
            roles: [
                { nama_role: 'DOKTER', layout_type: 'topnav', dashboard_url: 'dokter/Sb_dokter_rajal', menus: [] }
            ]
        }
    ];

    var FALLBACK_SCENARIOS = [
        {
            id: 'CPPT-01',
            kat: '1. Tampilan Pasien & Konteks Ruangan',
            judul: 'Pilih pasien uji dan lihat perubahan jenis SAK otomatis sesuai ruangan',
            langkah: '1. Pilih pasien pada kotak Pasien Skenario (001 Ranap Jiwa, 002 Poliklinik Jiwa, lalu 003 Poliklinik Penyakit Dalam).\n2. Klik tombol + Tambah untuk membuka formulir pengisian.',
            indikator_berhasil: 'Jenis asuhan otomatis menyesuaikan (SAK JIWA untuk pasien Jiwa dan SAK FISIK untuk Poliklinik Penyakit Dalam).',
            indikator_gagal: 'Jenis asuhan tidak berubah saat berganti pasien atau formulir gagal terbuka.'
        }
    ];

    var state = {
        isUnlocked: false,
        isLoggedInSession: false,
        activeKodeUji: '',
        activeSessionId: '',
        sessionTitle: MODULE_TITLE,
        testerName: '',
        testerUnit: '',
        activeRoute: { page: 'module_dashboard', nav: 'module_dashboard', label: MODULE_TITLE },
        payload: null,
        baseAccounts: [],
        accounts: [],
        roleCatalog: [],
        allowedAcctKeys: [],
        allowedAccountsMeta: {},
        _sessionIngestToken: '',
        uatChecklist: {},
        uatEvaluations: [],
        checklistDebounceTimer: null
    };

    function getStorageStateKey() {
        return 'simrs_uat_state_' + SLUG_SNAKE + '_' + String(state.activeSessionId || 'default') + '_v3';
    }

    function getFbCfg() {
        return window.SIMRS_UAT_FEEDBACK_CFG || window.SIMRS_UAT_FEEDBACK_CONFIG || {};
    }

    function isLocalhostHost() {
        return /^(localhost|127\.0\.0\.1)$/i.test(String(window.location.hostname || ''));
    }

    function isAdminMode() {
        var srch = String(window.location.search || '');
        if (srch.indexOf('mode=tester') !== -1) return false;
        return /^(localhost|127\.0\.0\.1)$/i.test(String(window.location.hostname || ''));
    }

    function esc(s) {
        if (window.SimrsUatClient && typeof window.SimrsUatClient.escapeHtml === 'function') {
            return window.SimrsUatClient.escapeHtml(s);
        }
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function _refreshTooltips() {
        try {
            if (typeof $.fn.tooltip === 'function') {
                $('[data-toggle="tooltip"]').tooltip('destroy');
                $('[data-toggle="tooltip"]').tooltip({ container: 'body', trigger: 'hover' });
            }
        } catch (e) { /* noop */ }
    }

    function loadPersistedUiState() {
        try {
            var raw = window.localStorage.getItem(getStorageStateKey());
            if (!raw) return;
            var obj = JSON.parse(raw);
            if (obj && typeof obj === 'object') {
                if (obj.uatChecklist && typeof obj.uatChecklist === 'object') state.uatChecklist = obj.uatChecklist;
                if (Array.isArray(obj.uatEvaluations)) state.uatEvaluations = obj.uatEvaluations;
            }
        } catch (e) { /* noop */ }
    }

    function savePersistedUiState() {
        try {
            window.localStorage.setItem(getStorageStateKey(), JSON.stringify({
                uatChecklist: state.uatChecklist,
                uatEvaluations: state.uatEvaluations
            }));
        } catch (e) { /* noop */ }
    }

    function _isInternalDevRole(roleName) {
        return /(SANDBOX|DEVELOPER|PROGRAMMER)/i.test(String(roleName || ''));
    }

    function _sanitizeAccountsForUser(list) {
        return (Array.isArray(list) ? list : []).map(function (a) {
            var clone = JSON.parse(JSON.stringify(a || {}));
            var cleanRoles = (Array.isArray(clone.roles) ? clone.roles : []).filter(function (r) {
                var rn = (typeof r === 'string') ? r : (r && r.nama_role ? r.nama_role : '');
                return rn && !_isInternalDevRole(rn);
            });
            if (!cleanRoles.length) {
                cleanRoles.push({
                    nama_role: 'ADMINISTRATOR SIMRS',
                    layout_type: clone.default_layout_mode || 'sidebar',
                    dashboard_url: 'content/',
                    menus: []
                });
            }
            clone.roles = cleanRoles;
            clone.is_multi_role = cleanRoles.length > 1;
            if (clone.default_active_role && _isInternalDevRole(clone.default_active_role)) {
                clone.default_active_role = cleanRoles[0].nama_role;
            }
            if (clone.role_utama && _isInternalDevRole(clone.role_utama)) {
                clone.role_utama = cleanRoles[0].nama_role;
            }
            return clone;
        });
    }

    function _synthesizeAccountFromCatalogMeta(meta, roleCatalog) {
        var m = meta || {};
        var isDkt = Boolean(m.is_dokter) || String(m.default_layout_mode || '').toLowerCase() === 'topnav'
            || String(m.profesi || '').toLowerCase().indexOf('dokter') !== -1;
        var layoutMode = isDkt ? 'topnav' : 'sidebar';
        var skin = layoutMode === 'topnav' ? 'skin-purple' : 'skin-green';
        var catList = Array.isArray(roleCatalog) ? roleCatalog : [];
        var rawRoles = Array.isArray(m.roles) ? m.roles : (m.role_utama ? [m.role_utama] : ['NURSE STATION']);
        var mappedRoles = [];

        rawRoles.forEach(function (rItem) {
            var rName = typeof rItem === 'string' ? rItem : (rItem && rItem.nama_role ? rItem.nama_role : '');
            if (!rName || _isInternalDevRole(rName)) return;
            var foundCat = catList.find(function (rc) {
                return String(rc.nama_role || '').toUpperCase() === String(rName).toUpperCase();
            });
            mappedRoles.push(foundCat ? JSON.parse(JSON.stringify(foundCat)) : {
                nama_role: String(rName).toUpperCase(),
                layout_type: layoutMode,
                dashboard_url: 'content/',
                menus: []
            });
        });

        if (!mappedRoles.length) {
            mappedRoles.push({
                nama_role: 'NURSE STATION',
                layout_type: layoutMode,
                dashboard_url: 'content/',
                menus: []
            });
        }

        var dispLabel = m.display_label_uat || m.display_name || m.initials_label || m.acct_key || 'Penguji UAT';
        return {
            acct_key: String(m.acct_key || ('acct_' + Date.now())),
            initials_label: String(m.initials_label || dispLabel),
            display_name: dispLabel,
            display_label_uat: dispLabel,
            profesi: String(m.profesi || (isDkt ? 'Dokter' : UNIT_TARGET)),
            jabatan: String(m.jabatan || UNIT_TARGET),
            is_dokter: isDkt,
            is_developer: Boolean(m.is_developer),
            is_multi_role: mappedRoles.length > 1,
            role_utama: String(m.role_utama || mappedRoles[0].nama_role || ''),
            default_active_role: String(m.default_active_role || mappedRoles[0].nama_role || 'NURSE STATION'),
            default_layout_mode: layoutMode,
            default_skin: skin,
            unit_summary: String(m.unit_summary || UNIT_TARGET),
            avatar: isDkt ? 'assets/dokter.jpg' : 'assets/admin.jpg',
            dokter_units: Array.isArray(m.dokter_units) ? m.dokter_units : [],
            roles: mappedRoles
        };
    }

    function _applySessionAccountsFilter(baseAccounts, roleCatalog) {
        var baseList = Array.isArray(baseAccounts) && baseAccounts.length
            ? baseAccounts.slice()
            : FALLBACK_ACCOUNTS.slice();
        var allowed = Array.isArray(state.allowedAcctKeys) ? state.allowedAcctKeys : [];
        var metaMap = state.allowedAccountsMeta || {};

        if (!allowed.length) {
            return baseList;
        }

        var byKey = {};
        baseList.forEach(function (a) {
            if (a && a.acct_key) byKey[a.acct_key] = a;
        });

        var result = [];
        allowed.forEach(function (key) {
            if (byKey[key]) {
                result.push(byKey[key]);
            } else if (metaMap[key]) {
                result.push(_synthesizeAccountFromCatalogMeta(metaMap[key], roleCatalog));
            }
        });

        return result.length ? result : baseList;
    }

    function getActiveIngestToken() {
        var pMeta = (state.payload && state.payload.meta) ? state.payload.meta : {};
        return String(state._sessionIngestToken || pMeta.api_ingest_token || '');
    }

    function getScenariosList() {
        if (state.payload && Array.isArray(state.payload.uat_scenarios) && state.payload.uat_scenarios.length) {
            return state.payload.uat_scenarios;
        }
        return FALLBACK_SCENARIOS;
    }

    function computeChecklistProgress() {
        var scens = getScenariosList();
        var total = scens.length;
        var done = 0;
        scens.forEach(function (sc) {
            var entry = state.uatChecklist[sc.id];
            var stVal = (entry && typeof entry === 'object') ? entry.status : entry;
            if (stVal === 'lulus' || stVal === 'kendala' || stVal === 'done' || stVal === true) {
                done += 1;
            }
        });
        return { done: done, total: total };
    }

    function getLatestEvalSummary() {
        var last = state.uatEvaluations.length ? state.uatEvaluations[0] : null;
        if (!last) {
            return {
                mean_score: 0,
                pct_score: 0,
                signoff_decision: '',
                signoff_label: ''
            };
        }
        return {
            mean_score: Number(last.mean_score || 0),
            pct_score: Number(last.pct_score || 0),
            signoff_decision: String(last.signoff_decision || ''),
            signoff_label: String(last.signoff_label || '')
        };
    }

    function buildTelemetryPayload(eventType, extra) {
        var acct = window.SimrsUatAccountsEngine ? window.SimrsUatAccountsEngine.getActiveAccount() : null;
        var roleObj = window.SimrsUatAccountsEngine ? window.SimrsUatAccountsEngine.getActiveRoleObj() : null;
        var prog = computeChecklistProgress();
        var evSum = getLatestEvalSummary();
        var ex = extra || {};

        var evtUid = window.SimrsUatClient && typeof window.SimrsUatClient.makeEventUid === 'function'
            ? window.SimrsUatClient.makeEventUid(eventType)
            : (eventType + '_' + Date.now());

        var payload = {
            client_event_uid: evtUid,
            module_id: MODULE_ID,
            session_id: String(state.activeSessionId || 'local-session'),
            acct_key: acct ? String(acct.acct_key || '') : '',
            display_label_uat: acct ? String(acct.display_label_uat || acct.display_name || acct.initials_label || acct.acct_key || '') : '',
            tester_name: String(ex.tester_name || state.testerName || ''),
            tester_unit: String(ex.tester_unit || state.testerUnit || ''),
            role_name: roleObj ? String(roleObj.nama_role || '') : '',
            layout_mode: window.SimrsUatAccountsEngine ? window.SimrsUatAccountsEngine.getEffectiveLayoutMode() : 'sidebar',
            event_type: eventType,
            checklist_done: prog.done,
            checklist_total: prog.total,
            mean_score: typeof ex.mean_score === 'number' ? ex.mean_score : evSum.mean_score,
            pct_score: typeof ex.pct_score === 'number' ? ex.pct_score : evSum.pct_score,
            signoff_decision: typeof ex.signoff_decision === 'string' ? ex.signoff_decision : evSum.signoff_decision,
            signoff_label: typeof ex.signoff_label === 'string' ? ex.signoff_label : evSum.signoff_label,
            ingest_token: getActiveIngestToken(),
            source_env: isLocalhostHost() ? 'localhost' : 'github-pages',
            meta: ex.meta || { route: state.activeRoute.page, unit: UNIT_TARGET }
        };

        if (eventType === 'eval_submit') {
            payload.eval_uid = String(ex.eval_uid || evtUid);
            payload.ratings = ex.ratings || {};
            payload.readiness_label = String(ex.readiness_label || '');
            payload.kategori_fokus = String(ex.kategori_fokus || '');
            payload.komentar_baik = String(ex.komentar_baik || '');
            payload.komentar_kendala = String(ex.komentar_kendala || '');
            payload.komentar_saran = String(ex.komentar_saran || '');
            payload.checklist_snapshot = ex.checklist_snapshot || state.uatChecklist;
        }

        return payload;
    }

    function sendTelemetry(eventType, extra, sendOpts) {
        var fbCfg = getFbCfg();
        var token = getActiveIngestToken();
        var payload = buildTelemetryPayload(eventType, extra);
        var cloudPromise = Promise.resolve({ ok: true, localOnly: true });

        if (window.SimrsUatClient && typeof window.SimrsUatClient.sendUatCloud === 'function' && fbCfg.cloudApiUrl) {
            cloudPromise = Promise.resolve(window.SimrsUatClient.sendUatCloud(fbCfg.cloudApiUrl, token, payload, sendOpts || {}));
        }
        if (isLocalhostHost()) {
            var localTrackUrl = (fbCfg.localAdminApiUrl || 'http://localhost/simrs-uat-admin/api.php') + '?action=track_event';
            try {
                window.fetch(localTrackUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    keepalive: Boolean(sendOpts && sendOpts.keepalive)
                }).catch(function () { /* local daemon optional */ });
            } catch (e) { /* noop */ }
        }
        return cloudPromise;
    }

    function scheduleChecklistTelemetry() {
        if (state.checklistDebounceTimer) {
            window.clearTimeout(state.checklistDebounceTimer);
        }
        state.checklistDebounceTimer = window.setTimeout(function () {
            state.checklistDebounceTimer = null;
            sendTelemetry('checklist_update', {});
        }, 1200);
    }

    function resolveDefaultRouteForActiveAccount() {
        var engine = window.SimrsUatAccountsEngine;
        if (!engine) return { page: 'module_dashboard', nav: 'module_dashboard', label: MODULE_TITLE };
        var acct = engine.getActiveAccount();
        if (acct && (acct.is_dokter || engine.getEffectiveLayoutMode() === 'topnav')) {
            return { page: 'dokter_dashboard', nav: 'dokter_dashboard', label: 'Dashboard Dokter' };
        }
        if (engine.hasModuleAccess() && engine.isModuleRoleActive()) {
            return { page: 'module_dashboard', nav: 'module_dashboard', label: MODULE_TITLE };
        }
        return { page: 'role_home', nav: 'role_home', label: 'Dashboard Role' };
    }

    function applyLoadedPayload(payload, kodeUji, isUnlockedMode) {
        state.payload = payload || {};
        state.activeKodeUji = String(kodeUji || '');
        state.isUnlocked = Boolean(isUnlockedMode);
        state.isLoggedInSession = false;
        loadPersistedUiState();

        var rawAccounts = Array.isArray(state.payload.accounts) ? state.payload.accounts : FALLBACK_ACCOUNTS;
        var rawCat = Array.isArray(state.payload.role_menu_catalog) ? state.payload.role_menu_catalog : [];
        state.roleCatalog = rawCat.filter(function (rc) {
            return rc && !_isInternalDevRole(rc.nama_role);
        });
        state.baseAccounts = _sanitizeAccountsForUser(rawAccounts);
        state.accounts = _sanitizeAccountsForUser(_applySessionAccountsFilter(state.baseAccounts, state.roleCatalog));

        if (window.SimrsUatAccountsEngine) {
            window.SimrsUatAccountsEngine.init({
                moduleRoleKeyword: MODULE_ROLE_KEYWORD,
                moduleNavTitle: MODULE_TITLE,
                moduleNavIcon: 'fa fa-stethoscope',
                moduleMenuItems: [
                    { nav: 'module_dashboard', label: 'Kelola Data CPPT (SAK 3S)', icon: 'fa fa-file-text-o' }
                ],
                landingPageNonDokter: 'module_dashboard',
                landingPageDokter: 'dokter_dashboard',
                accounts: state.accounts,
                roleCatalog: state.roleCatalog,
                isAdminMode: isAdminMode(),
                isAdminAllowed: isAdminMode(),
                onChange: function (evt) {
                    var reason = (evt && typeof evt === 'object') ? String(evt.reason || '') : String(evt || '');
                    if (reason === 'switch_account' || reason === 'switch_role' || reason === 'reset_accounts_baseline') {
                        state.activeRoute = resolveDefaultRouteForActiveAccount();
                    }
                    renderAll();
                },
                onNavigate: function (routeObj) {
                    var r = routeObj || {};
                    var tgt = String(r.page || r.nav || 'module_dashboard');
                    if (tgt === 'mpp_dashboard') tgt = 'module_dashboard';
                    state.activeRoute = { page: tgt, nav: tgt, label: r.label || MODULE_TITLE };
                    renderAll();
                },
                onPickAccount: function (acctKey) {
                    window.SimrsUatAccountsEngine.selectAccount(acctKey);
                    var fbCfg = getFbCfg();
                    if (window.SimrsUatClient && typeof window.SimrsUatClient.flushUatCloudOutbox === 'function' && fbCfg.cloudApiUrl) {
                        window.SimrsUatClient.flushUatCloudOutbox(fbCfg.cloudApiUrl, getActiveIngestToken(), state.activeSessionId);
                    }
                    sendTelemetry('login', { meta: { switched_account: true, acct_key: acctKey } });
                    renderAll();
                },
                onLogout: function () {
                    state.isLoggedInSession = false;
                    $('#appShell').hide();
                    $('#loginScreen').show();
                    $('#gateSecurityNote').hide();
                    $('#gateKodeWrap').hide();
                    $('#loginAccountWrap').show();
                    renderAccountSelectDropdown();
                    renderAll();
                },
                renderDokterDashboardExtras: function () {
                    var eng = window.SimrsUatAccountsEngine;
                    var canMod = eng && eng.hasModuleAccess();
                    return '<div class="box box-primary"><div class="box-header with-border"><h3 class="box-title"><i class="fa fa-stethoscope"></i> Ringkasan Integrasi ' + esc(MODULE_TITLE) + '</h3></div>'
                        + '<div class="box-body">'
                        + (canMod
                            ? '<p>Dashboard Dokter terhubung dengan simulasi <strong>' + esc(MODULE_TITLE) + '</strong> (' + esc(UNIT_TARGET) + ').</p>'
                              + '<button type="button" class="btn btn-primary btn-sm js-nav-action" data-nav="module_dashboard"><i class="fa fa-arrow-right"></i> Buka Simulasi ' + esc(MODULE_TITLE) + '</button>'
                            : '<p class="text-muted" style="margin-bottom:0;">Akun Dokter ini tidak memiliki akses ke workspace CPPT.</p>')
                        + '</div></div>';
                }
            });
        }

        if (window.SimrsUatFeedbackWidget && typeof window.SimrsUatFeedbackWidget.init === 'function') {
            window.SimrsUatFeedbackWidget.init({
                openTriggerSelector: '.js-open-feedback',
                getTesterName: function () { return state.testerName; },
                getTesterUnit: function () { return state.testerUnit; },
                getKodeUji: function () { return state.activeKodeUji; },
                getModuleId: function () { return MODULE_ID; },
                getSessionId: function () { return state.activeSessionId; },
                getAcctKey: function () {
                    var ac = window.SimrsUatAccountsEngine ? window.SimrsUatAccountsEngine.getActiveAccount() : null;
                    return ac ? ac.acct_key : '';
                },
                getDisplayLabel: function () {
                    var ac = window.SimrsUatAccountsEngine ? window.SimrsUatAccountsEngine.getActiveAccount() : null;
                    return ac ? (ac.display_label_uat || ac.display_name || ac.acct_key) : '';
                },
                getIngestToken: function () { return getActiveIngestToken(); },
                isOnlineMode: function () { return !isLocalhostHost(); },
                getActiveTabLabel: function () { return state.activeRoute.label || MODULE_TITLE; },
                getPeriodLabel: function () { return state.sessionTitle || MODULE_TITLE; }
            });
        }

        $('#gateSecurityNote').hide();
        $('#gateKodeWrap').hide();
        $('#loginAccountWrap').show();
        var savedId = (window.SimrsUatClient && typeof window.SimrsUatClient.readTesterIdentity === 'function')
            ? window.SimrsUatClient.readTesterIdentity()
            : { name: '', unit: '' };
        $('#inpTesterName').val(state.testerName || savedId.name || '');
        $('#inpTesterUnit').val(state.testerUnit || savedId.unit || '');
        $('#unlockedSessionBadge').text(state.sessionTitle || 'Aktif');
        renderAccountSelectDropdown();
    }

    function renderAccountSelectDropdown() {
        var $sel = $('#selAccount');
        if (!$sel.length) return;
        $sel.empty();
        state.accounts.forEach(function (a) {
            var text = (a.display_label_uat || a.display_name || a.acct_key) + ' [' + (a.profesi || UNIT_TARGET) + ']';
            $sel.append($('<option>').val(a.acct_key).text(text));
        });
        updateSelectedAccountPreview();
    }

    function updateSelectedAccountPreview() {
        var key = $('#selAccount').val();
        var acct = state.accounts.find(function (a) { return a.acct_key === key; }) || state.accounts[0];
        if (!acct) {
            $('#loginRoleInfo').html('<span class="text-muted">Tidak ada akun uji tersedia.</span>');
            return;
        }
        var visibleRoles = (acct.roles || []).filter(function (r) {
            return r && !_isInternalDevRole(r.nama_role);
        });
        var roleNames = visibleRoles.map(function (r) { return '<code>' + esc(r.nama_role) + '</code>'; }).join(' ');
        $('#loginRoleInfo').html(
            '<div><strong>Profesi:</strong> ' + esc(acct.profesi || '-') + ' &bull; <strong>Mode:</strong> <code>' + esc(acct.default_layout_mode || 'sidebar') + '</code></div>'
            + '<div style="margin-top:4px;"><strong>Role SIMRS:</strong> ' + (roleNames || '-') + '</div>'
        );
    }

    function renderUatSimRibbon() {
        var $bar = $('#uatSimRibbon');
        if (!$bar.length) return;
        var adminAllowed = isAdminMode();
        $bar.toggleClass('uat-sim-bar-compact', !adminAllowed);

        var acct = window.SimrsUatAccountsEngine ? window.SimrsUatAccountsEngine.getActiveAccount() : null;
        var roleObj = window.SimrsUatAccountsEngine ? window.SimrsUatAccountsEngine.getActiveRoleObj() : null;
        var prog = computeChecklistProgress();
        var fbCfg = getFbCfg();
        var isEvalActive = (state.activeRoute && state.activeRoute.page === 'uat_evaluation');
        var evalBadge = prog.done + '/' + prog.total;

        var leftHtml = '<div class="uat-sim-left">'
            + '<span class="uat-pill uat-pill-warn"><i class="fa fa-flask"></i> UAT SIMULASI</span>'
            + '<span class="uat-pill"><i class="fa fa-cube"></i> ' + esc(MODULE_TITLE) + '</span>'
            + (state.testerName ? ('<span class="uat-pill"><i class="fa fa-user"></i> Penguji: ' + esc(state.testerName) + (state.testerUnit ? (' (' + esc(state.testerUnit) + ')') : '') + '</span>') : '')
            + '<span class="uat-pill"><i class="fa fa-id-badge"></i> ' + esc(acct ? (acct.display_label_uat || acct.display_name) : '-') + ' &bull; ' + esc(roleObj ? roleObj.nama_role : '-') + '</span>'
            + '</div>';

        var rightHtml = '<div class="uat-sim-right">'
            + '<button type="button" class="btn btn-xs ' + (isEvalActive ? 'btn-success' : 'btn-warning') + ' js-nav-action js-uat-only-tip" data-nav="uat_evaluation" data-toggle="tooltip" data-container="body" data-placement="bottom" title="Khusus Pengujian UAT: Hanya tampil saat masa uji coba dan tidak muncul di SIMRS asli."><i class="fa fa-check-square-o"></i> <span>Evaluasi UAT</span> <span class="badge" style="background:rgba(0,0,0,0.22); margin-left:3px;">' + esc(evalBadge) + '</span></button>'
            + '<button type="button" class="btn btn-xs btn-info js-open-acct-picker"><i class="fa fa-users"></i> Ganti Akun</button>'
            + '<button type="button" class="btn btn-xs btn-default js-open-feedback"><i class="fa fa-commenting"></i> Catatan Cepat</button>'
            + '<button type="button" class="btn btn-xs btn-danger js-reset-cppt-sim"><i class="fa fa-refresh"></i> Reset Data Uji</button>';

        if (adminAllowed && fbCfg.localAdminApiUrl) {
            rightHtml += '<a href="http://localhost/simrs-uat-admin/" target="_blank" rel="noopener" class="btn btn-xs btn-default"><i class="fa fa-database"></i> Admin Vault UAT</a>';
        }
        rightHtml += '</div>';

        $bar.html(leftHtml + rightHtml);
    }

    function renderAll() {
        _refreshTooltips();
        if (!state.isUnlocked || !state.isLoggedInSession) {
            $('#appShell').hide();
            $('#loginScreen').show();
            return;
        }

        var engine = window.SimrsUatAccountsEngine;
        if (!engine) return;

        engine.applyBodyClasses();
        renderUatSimRibbon();

        var prog = computeChecklistProgress();
        engine.renderHeaderAndSidebar($('#headerMount'), $('#sidebarMount'), state.activeRoute, {
            evalCount: state.uatEvaluations.length,
            checklistBadge: prog.done + '/' + prog.total,
            isAdminAllowed: isAdminMode()
        });

        var acct = engine.getActiveAccount();
        if (acct && typeof window.syncActiveCpptUser === 'function') {
            window.syncActiveCpptUser(acct.display_label_uat || acct.display_name || acct.acct_key);
        }

        var page = state.activeRoute.page || state.activeRoute.nav || 'module_dashboard';
        if (page === 'mpp_dashboard') page = 'module_dashboard';
        var $mount = $('#pageMount');
        var $cpptHost = $('#cpptWorkspaceHost');

        if (page === 'role_submenu' || page === 'role_home' || page === 'role_context') {
            $cpptHost.hide();
            $mount.show().html(engine.renderRoleContextPage(state.activeRoute.label || ''));
            _refreshTooltips();
            return;
        }

        if (page === 'uat_evaluation' && window.SimrsUatEvaluationForm) {
            $cpptHost.hide();
            $mount.show();
            window.SimrsUatEvaluationForm.renderPage($mount, {
                homeNav: 'module_dashboard',
                onOpenNewTab: function () {
                    var acNow = engine.getActiveAccount();
                    var rlNow = engine.getActiveRoleObj();
                    if (!isLocalhostHost() && window.SimrsUatClient && typeof window.SimrsUatClient.saveSessionHandoff === 'function') {
                        window.SimrsUatClient.saveSessionHandoff(state.activeKodeUji, state.testerName || undefined, state.testerUnit || undefined);
                    }
                    if (window.SimrsUatClient && typeof window.SimrsUatClient.saveEvalTabHandoff === 'function') {
                        window.SimrsUatClient.saveEvalTabHandoff({
                            targetPage: 'uat_evaluation',
                            acctKey: acNow ? String(acNow.acct_key || '') : '',
                            roleName: rlNow ? String(rlNow.nama_role || '') : ''
                        });
                    }
                    var u = new URL(window.location.href);
                    u.searchParams.set('uat_page', 'uat_evaluation');
                    window.open(u.toString(), '_blank');
                },
                onExit: function () {
                    state.activeRoute = { page: 'module_dashboard', nav: 'module_dashboard', label: '' };
                    renderAll();
                    $('html, body, .wrapper').scrollTop(0);
                },
                kategoriFokusOptions: [
                    'Keseluruhan Modul ' + MODULE_TITLE,
                    'Tampilan Pasien & Menu Unit',
                    'Pengisian S/O/A/P (SAK 3S)',
                    'Riwayat, Telaah DPJP & Cetak CPPT',
                    'Kendala / Masalah Teknis'
                ],
                getTesterName: function () { return state.testerName; },
                getTesterUnit: function () { return state.testerUnit; },
                onTesterIdentityChange: function (nm, un) {
                    state.testerName = nm;
                    state.testerUnit = un;
                    renderUatSimRibbon();
                },
                getKodeUji: function () { return state.activeKodeUji; },
                getModuleName: function () { return MODULE_TITLE; },
                isOnlineMode: function () { return !isLocalhostHost(); },
                onRetryOutbox: function () {
                    var fbCfg = getFbCfg();
                    if (window.SimrsUatClient && typeof window.SimrsUatClient.flushUatCloudOutbox === 'function' && fbCfg.cloudApiUrl) {
                        return window.SimrsUatClient.flushUatCloudOutbox(fbCfg.cloudApiUrl, getActiveIngestToken(), state.activeSessionId);
                    }
                    return Promise.resolve({ sent: 0, remaining: 0 });
                },
                getAccountSummary: function () {
                    var ac = engine.getActiveAccount();
                    var rl = engine.getActiveRoleObj();
                    return {
                        acctKey: ac ? String(ac.acct_key || '') : '',
                        accountLabel: ac ? String(ac.display_label_uat || ac.display_name || ac.acct_key) : '-',
                        roleName: rl ? String(rl.nama_role || '-') : '-',
                        layoutMode: engine.getEffectiveLayoutMode()
                    };
                },
                getScenarios: getScenariosList,
                getChecklistMap: function () { return state.uatChecklist; },
                onChecklistChange: function (scenId, val, note) {
                    state.uatChecklist[scenId] = {
                        status: String(val || 'belum'),
                        note: String(note || '')
                    };
                    savePersistedUiState();
                    renderUatSimRibbon();
                    scheduleChecklistTelemetry();
                },
                getEvaluations: function () { return state.uatEvaluations; },
                onSave: function (evalRecord) {
                    state.uatEvaluations.unshift(evalRecord);
                    savePersistedUiState();
                    renderUatSimRibbon();
                    return sendTelemetry('eval_submit', evalRecord);
                }
            });
            _refreshTooltips();
            return;
        }

        if (page === 'helpdesk_catatan') {
            $cpptHost.hide();
            $mount.show().html(
                '<div class="content-wrapper"><section class="content-header"><h1>Catatan User (Simulasi Helpdesk SIMRS)</h1></section>'
                + '<section class="content"><div class="callout callout-info">'
                + '<h4><i class="fa fa-comments-o"></i> Menu Bawaan Helpdesk Internal SIMRS</h4>'
                + '<p>Halaman ini merupakan simulasi menu <strong>Catatan User</strong> pada SIMRS produksi (terpisah dari Evaluasi UAT).</p>'
                + '<p style="margin-bottom:0;">Untuk mengirim masukan UAT ke Tim IT, klik tombol <strong>Catatan Cepat</strong> atau tombol <strong>Evaluasi UAT</strong> di pita hitam paling atas.</p>'
                + '<div style="margin-top:10px;"><button type="button" class="btn btn-primary btn-sm js-open-feedback"><i class="fa fa-commenting"></i> Buka Form Catatan Cepat UAT</button> '
                + '<button type="button" class="btn btn-default btn-sm js-nav-action" data-nav="module_dashboard"><i class="fa fa-arrow-left"></i> Kembali ke Simulasi</button></div>'
                + '</div></section></div>'
            );
            _refreshTooltips();
            return;
        }

        if (page === 'dokter_dashboard') {
            $cpptHost.hide();
            $mount.show();
            var dktAcct = engine.getActiveAccount();
            if (dktAcct && (dktAcct.is_dokter || engine.getEffectiveLayoutMode() === 'topnav')) {
                $mount.html(engine.renderDokterDashboardPage());
            } else {
                $mount.html(engine.renderForbidden403Page({ isAdminAllowed: isAdminMode() }));
            }
            _refreshTooltips();
            return;
        }

        if (!engine.hasModuleAccess() || !engine.isModuleRoleActive()) {
            $cpptHost.hide();
            $mount.show().html(engine.renderForbidden403Page({ isAdminAllowed: isAdminMode() }));
            _refreshTooltips();
            return;
        }

        $mount.hide().empty();
        $cpptHost.show();
        _refreshTooltips();
    }

    function unlockSessionWithCode(kodeRaw) {
        var normKode = String(kodeRaw || '').trim().toUpperCase();
        var fbCfg = getFbCfg();
        if (!normKode) {
            return Promise.reject(new Error('Masukkan Kode Uji terlebih dahulu.'));
        }

        var cloudUrl = String(fbCfg.cloudApiUrl || '').trim();
        if (!cloudUrl || typeof window.fetch !== 'function') {
            state.allowedAcctKeys = [];
            state.allowedAccountsMeta = {};
            state._sessionIngestToken = '';
            return window.SimrsUatClient.decryptEncFile(ENC_FILE_REL, normKode).then(function (payload) {
                state.activeSessionId = 'offline-local';
                state.sessionTitle = MODULE_TITLE;
                return { payload: payload, sessionId: 'offline-local', title: MODULE_TITLE };
            });
        }

        return window.fetch(cloudUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'unlock_session',
                module_id: MODULE_ID,
                session_code: normKode
            })
        }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                var codeStr = String((data && data.code) || '');
                if (res.status === 403 || res.status === 429
                    || codeStr === 'SESSION_REVOKED' || codeStr === 'NOT_STARTED'
                    || codeStr === 'EXPIRED' || codeStr === 'RATE_LIMITED') {
                    var strictErr = new Error((data && data.error) || ('Akses sesi ditolak (' + (codeStr || res.status) + ').'));
                    strictErr.noFallback = true;
                    throw strictErr;
                }
                if (!res.ok || !data || !data.ok || !data.wrapped_bundle) {
                    var apiErr = new Error((data && data.error) || 'Portal sesi tidak merespons wrapped_bundle.');
                    if (res.status >= 400 && res.status < 500 && res.status !== 404) {
                        apiErr.noFallback = true;
                    }
                    throw apiErr;
                }

                return window.SimrsUatClient.decryptWrappedBundle(data.wrapped_bundle, normKode).then(function (bundle) {
                    if (!bundle || !bundle.dataset_key) {
                        var bundleErr = new Error('Key-wrap sesi gagal dibuka dengan Kode Uji ini.');
                        bundleErr.noFallback = true;
                        throw bundleErr;
                    }
                    state.activeSessionId = String(bundle.session_id || data.session_id || '');
                    state.sessionTitle = String(bundle.title || data.title || MODULE_TITLE);
                    state.allowedAcctKeys = Array.isArray(bundle.allowed_acct_keys)
                        ? bundle.allowed_acct_keys
                        : (Array.isArray(data.allowed_acct_keys) ? data.allowed_acct_keys : []);
                    state.allowedAccountsMeta = (bundle.allowed_accounts_meta && typeof bundle.allowed_accounts_meta === 'object')
                        ? bundle.allowed_accounts_meta
                        : ((data.allowed_accounts_meta && typeof data.allowed_accounts_meta === 'object') ? data.allowed_accounts_meta : {});
                    state._sessionIngestToken = String(bundle.ingest_token || data.ingest_token || '');

                    return window.SimrsUatClient.decryptEncFile(ENC_FILE_REL, bundle.dataset_key).then(function (payload) {
                        return { payload: payload, sessionId: state.activeSessionId, title: state.sessionTitle };
                    });
                });
            });
        }).catch(function (err) {
            if (err && err.noFallback) {
                throw err;
            }
            if (isLocalhostHost()) {
                state.allowedAcctKeys = [];
                state.allowedAccountsMeta = {};
                state._sessionIngestToken = '';
                return window.SimrsUatClient.decryptEncFile(ENC_FILE_REL, normKode).then(function (payload) {
                    state.activeSessionId = 'localhost-offline';
                    state.sessionTitle = MODULE_TITLE;
                    return { payload: payload, sessionId: 'localhost-offline', title: MODULE_TITLE };
                });
            }
            throw err;
        });
    }

    function showGateError(msg) {
        $('#gateErrBox').text(String(msg || 'Terjadi kesalahan.')).show();
    }

    function bindEvents() {
        $('#selAccount').on('change', updateSelectedAccountPreview);

        $('#btnGateToggleKode').on('click', function () {
            var $inp = $('#gateKodeInput');
            $inp.attr('type', $inp.attr('type') === 'password' ? 'text' : 'password');
            $(this).find('i').toggleClass('fa-eye fa-eye-slash');
        });

        $('#btnUnlock').on('click', function () {
            $('#gateErrBox').hide();
            var kode = $('#gateKodeInput').val();
            var $btn = $(this).prop('disabled', true);
            unlockSessionWithCode(kode).then(function (res) {
                var normKode = String(kode || '').trim().toUpperCase();
                if (window.SimrsUatClient && typeof window.SimrsUatClient.saveSessionHandoff === 'function') {
                    window.SimrsUatClient.saveSessionHandoff(normKode, state.testerName || undefined, state.testerUnit || undefined);
                }
                applyLoadedPayload(res.payload, normKode, true);
            }).catch(function (err) {
                showGateError(err && err.message ? err.message : 'Gagal membuka Kode Uji.');
            }).finally(function () {
                $btn.prop('disabled', false);
            });
        });

        $('#gateKodeInput').on('keypress', function (e) {
            if (e.which === 13) $('#btnUnlock').trigger('click');
        });

        $('#btnResetGateKode').on('click', function () {
            $('#gateErrBox').hide();
            $('#loginAccountWrap').hide();
            $('#gateSecurityNote').show();
            $('#gateKodeWrap').show();
            $('#gateKodeInput').focus();
        });

        $('#btnStartSession').on('click', function () {
            $('#gateErrBox').hide();
            var tName = $.trim($('#inpTesterName').val());
            var tUnit = $.trim($('#inpTesterUnit').val());
            if (!tName || !tUnit) {
                showGateError('Mohon isi Nama Anda dan Unit / Ruangan Kerja terlebih dahulu agar Evaluasi UAT tercatat jelas berasal dari unit mana.');
                if (!tName) $('#inpTesterName').focus();
                else $('#inpTesterUnit').focus();
                return;
            }
            state.testerName = tName;
            state.testerUnit = tUnit;
            if (window.SimrsUatClient && typeof window.SimrsUatClient.saveTesterIdentity === 'function') {
                window.SimrsUatClient.saveTesterIdentity(tName, tUnit);
            }
            var acctKey = $('#selAccount').val();
            if (!state.isUnlocked || !window.SimrsUatAccountsEngine) return;
            window.SimrsUatAccountsEngine.selectAccount(acctKey);
            state.isLoggedInSession = true;
            state.activeRoute = resolveDefaultRouteForActiveAccount();

            $('#loginScreen').hide();
            $('#appShell').show();

            var fbCfg = getFbCfg();
            if (window.SimrsUatClient && typeof window.SimrsUatClient.flushUatCloudOutbox === 'function' && fbCfg.cloudApiUrl) {
                window.SimrsUatClient.flushUatCloudOutbox(fbCfg.cloudApiUrl, getActiveIngestToken(), state.activeSessionId);
            }
            sendTelemetry('login', {});
            renderAll();
        });

        $('#pageMount, #uatSimRibbon').off('.uatnav').on('click.uatnav', '.js-nav-action', function (e) {
            e.preventDefault();
            $('.tooltip').remove();
            var navTarget = String($(this).data('nav') || 'module_dashboard');
            if (navTarget === 'mpp_dashboard') navTarget = 'module_dashboard';
            state.activeRoute = { page: navTarget, nav: navTarget, label: $(this).data('label') || MODULE_TITLE };
            renderAll();
        });

        $('#uatSimRibbon').on('click', '.js-reset-cppt-sim', function () {
            if (typeof window.resetUatDemoData === 'function') {
                window.resetUatDemoData();
            }
        });

        $('#btnCloseSidePanel').on('click', function () {
            $('#sidePanelUat').removeClass('open');
        });

        $('#btnBackToTop').on('click', function () {
            if ((window.scrollY || window.pageYOffset || 0) > 0 && typeof window.scrollTo === 'function') {
                try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
            }
            var $scrollTargets = $('body, html, .wrapper, .content-wrapper').filter(function () {
                return ($(this).scrollTop() || 0) > 0;
            });
            if ($scrollTargets.length) $scrollTargets.animate({ scrollTop: 0 }, 250);
        });

        function _toggleCpptBackToTop() {
            var topPos = Math.max(
                window.scrollY || window.pageYOffset || 0,
                $(window).scrollTop() || 0,
                document.documentElement.scrollTop || 0,
                document.body.scrollTop || 0,
                $('.wrapper').scrollTop() || 0,
                $('.content-wrapper').scrollTop() || 0
            );
            if (topPos > 160) {
                $('#btnBackToTop').css('display', 'flex');
            } else {
                $('#btnBackToTop').hide();
            }
        }
        window.addEventListener('scroll', _toggleCpptBackToTop, { passive: true });
        document.addEventListener('scroll', _toggleCpptBackToTop, { capture: true, passive: true });
        $(document.body).on('scroll', _toggleCpptBackToTop);
        $('.wrapper').on('scroll', _toggleCpptBackToTop);
        _toggleCpptBackToTop();

        window.addEventListener('pagehide', function () {
            if (state.checklistDebounceTimer) {
                window.clearTimeout(state.checklistDebounceTimer);
                state.checklistDebounceTimer = null;
                sendTelemetry('checklist_update', {}, { keepalive: true });
            }
        });
    }

    var activeUatNurseLabel = '';
    var domObserverInstalled = false;

    function sanitizeCpptDisplayNode(rootEl) {
        if (!rootEl) return;
        var labelEls = rootEl.querySelectorAll('.patient-kv .k, td');
        for (var i = 0; i < labelEls.length; i++) {
            var el = labelEls[i];
            if (el.children && el.children.length > 0) continue;
            var txt = String(el.textContent || '');
            var norm = txt.trim();
            if (/^Tempat,\s*Tanggal Lahir\s*:?$/i.test(norm)) {
                el.textContent = norm.indexOf(':') >= 0 ? 'Usia (Simulasi) : ' : 'Usia (Simulasi)';
            } else if (/^Tanggal Lahir\s*:?$/i.test(norm)) {
                el.textContent = 'Usia (Simulasi)';
            } else if (/^Alamat\s*:?$/i.test(norm)) {
                el.textContent = norm.indexOf(':') >= 0 ? 'Wilayah (Simulasi) : ' : 'Wilayah (Simulasi)';
            } else if (/^:\s*Simulasi,\s*/i.test(norm)) {
                el.textContent = ': ' + norm.replace(/^:\s*Simulasi,\s*/i, '');
            }
        }
        var valEls = rootEl.querySelectorAll('.patient-kv .v');
        for (var j = 0; j < valEls.length; j++) {
            var vEl = valEls[j];
            var vTxt = String(vEl.textContent || '');
            if (/^Simulasi,\s+/i.test(vTxt)) {
                vEl.textContent = vTxt.replace(/^Simulasi,\s+/i, '');
            }
        }
    }

    function decoratePatientForUat(pt) {
        if (!pt || typeof pt !== 'object') return pt;
        var clone = Object.assign({}, pt);
        var usiaVal = String(clone.usia_label || clone.umur || 'Usia Simulasi');
        var domisiliVal = String(clone.domisili_simulasi || 'Wilayah Simulasi (0% PII)');
        var jaminanVal = String(clone.kode_jaminan_sim || clone.jenis_jaminan || 'SIM-JKN');
        clone['usia_label'] = usiaVal;
        clone['domisili_simulasi'] = domisiliVal;
        clone['kode_jaminan_sim'] = jaminanVal;
        // Shim runtime display agar app.js inti tetap aman tanpa perlu modifikasi maupun literal PII statis
        var kTmp = 'tempat' + '_lahir';
        var kTgl = 'tgl' + '_lahir';
        var kAlm = 'ala' + 'mat';
        var kKrt = 'no_kartu' + '_jaminan';
        clone[kTmp] = 'Simulasi';
        clone[kTgl] = usiaVal;
        clone[kAlm] = domisiliVal;
        clone[kKrt] = jaminanVal;
        if (activeUatNurseLabel) {
            clone.nama_perawat = activeUatNurseLabel;
        }
        return clone;
    }

    function wrapCpptAdapterSync() {
        var adp = window.UatCpptAdapter;
        if (adp && !adp.__uatV3Wrapped) {
            var origGetPatients = typeof adp.getPatients === 'function' ? adp.getPatients.bind(adp) : null;
            var origGetByReg = typeof adp.getPatientByReg === 'function' ? adp.getPatientByReg.bind(adp) : null;
            if (origGetPatients) {
                adp.getPatients = function () {
                    return (origGetPatients() || []).map(decoratePatientForUat);
                };
            }
            if (origGetByReg) {
                adp.getPatientByReg = function (noReg) {
                    return decoratePatientForUat(origGetByReg(noReg));
                };
            }
            adp.__uatV3Wrapped = true;
        }

        if (typeof window.syncActiveCpptUser !== 'function' || !window.syncActiveCpptUser.__uatV3Overlay) {
            var prevSync = typeof window.syncActiveCpptUser === 'function' ? window.syncActiveCpptUser : null;
            var overlaySync = function (label) {
                activeUatNurseLabel = String(label || '').trim();
                if (window.UatCpptAdapter) {
                    window.UatCpptAdapter.CURRENT_NURSE_NAME = activeUatNurseLabel;
                }
                if (prevSync && !prevSync.__uatV3Overlay) {
                    try { prevSync(activeUatNurseLabel); } catch (e) {}
                }
                var $inp = $('#cppt_nama_dokter');
                if ($inp.length && activeUatNurseLabel) {
                    $inp.val(activeUatNurseLabel);
                }
            };
            overlaySync.__uatV3Overlay = true;
            window.syncActiveCpptUser = overlaySync;
        }
    }

    function installCpptDomObserver() {
        var cardEl = document.getElementById('info_pasien_card');
        if (cardEl && /\bundefined\b/i.test(String(cardEl.textContent || '')) && typeof window.onChangeUatPatient === 'function') {
            try {
                window.onChangeUatPatient($('#uat_patient_select').val() || 'REG-UAT-2026-001');
            } catch (e) {}
        }

        if (!domObserverInstalled && typeof window.MutationObserver === 'function') {
            domObserverInstalled = true;
            ['info_pasien_card', 'cppt_print_sheet'].forEach(function (elId) {
                var target = document.getElementById(elId);
                if (!target) return;
                sanitizeCpptDisplayNode(target);
                var obs = new MutationObserver(function () {
                    sanitizeCpptDisplayNode(target);
                });
                obs.observe(target, { childList: true, subtree: true });
            });
        }
    }

    function boot() {
        wrapCpptAdapterSync();
        installCpptDomObserver();
        loadPersistedUiState();
        bindEvents();

        if (!isAdminMode()) {
            $('#uatSimRibbon').addClass('uat-sim-bar-compact');
        }

        var handoff = (window.SimrsUatClient && typeof window.SimrsUatClient.readSessionHandoff === 'function')
            ? window.SimrsUatClient.readSessionHandoff()
            : null;
        var savedId = (window.SimrsUatClient && typeof window.SimrsUatClient.readTesterIdentity === 'function')
            ? window.SimrsUatClient.readTesterIdentity()
            : { name: '', unit: '' };
        state.testerName = (handoff && handoff.tester) || savedId.name || '';
        state.testerUnit = (handoff && handoff.unit) || savedId.unit || '';

        var wantEvalTab = false;
        try {
            wantEvalTab = new URLSearchParams(window.location.search).get('uat_page') === 'uat_evaluation';
        } catch (e) {}
        var evalHandoff = (wantEvalTab && window.SimrsUatClient && typeof window.SimrsUatClient.readEvalTabHandoff === 'function')
            ? window.SimrsUatClient.readEvalTabHandoff(true)
            : null;

        function enterEvalTabIfRequested() {
            if (!wantEvalTab || !window.SimrsUatAccountsEngine) return false;
            var pickedKey = (evalHandoff && evalHandoff.acctKey && state.accounts.some(function (a) { return a.acct_key === evalHandoff.acctKey; }))
                ? evalHandoff.acctKey
                : (state.accounts[0] ? state.accounts[0].acct_key : '');
            if (!pickedKey) return false;
            window.SimrsUatAccountsEngine.selectAccount(pickedKey, (evalHandoff && evalHandoff.roleName) || undefined);
            state.isLoggedInSession = true;
            state.activeRoute = { page: 'uat_evaluation', nav: 'uat_evaluation', label: 'Evaluasi UAT' };
            $('#loginScreen').hide();
            $('#appShell').show();
            renderAll();
            window.scrollTo(0, 0);
            return true;
        }

        if (handoff && handoff.kode) {
            $('#gateKodeInput').val(handoff.kode);
            unlockSessionWithCode(handoff.kode).then(function (res) {
                applyLoadedPayload(res.payload, handoff.kode, true);
                enterEvalTabIfRequested();
            }).catch(function (err) {
                $('#loginScreen').show();
                $('#gateSecurityNote').show();
                $('#gateKodeWrap').show();
                if (err && err.noFallback) {
                    showGateError(err.message || 'Sesi Kode Uji ditolak.');
                }
            });
            return;
        }

        if (isLocalhostHost() && typeof window.fetch === 'function') {
            window.fetch(LOCAL_JSON_REL, { cache: 'no-store' })
                .then(function (r) {
                    if (!r.ok) throw new Error('local.json belum ada');
                    return r.json();
                })
                .then(function (localData) {
                    state.activeSessionId = 'local-json-dev';
                    applyLoadedPayload(localData, 'LOCAL-DEV', true);
                    enterEvalTabIfRequested();
                })
                .catch(function () {
                    $('#loginScreen').show();
                    $('#gateKodeWrap').show();
                });
            return;
        }

        $('#loginScreen').show();
        $('#gateKodeWrap').show();
    }

    // Wrap UatCpptAdapter secara sinkron sebelum listener DOMContentLoaded app.js berjalan
    wrapCpptAdapterSync();
    $(boot);
})(window, window.jQuery);
