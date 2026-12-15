/**
 * SimrsUatAccountsEngine — Mesin Reusable Akun, Profesi, Role, Mode Layout, & Pohon Menu SIMRS
 *
 * Generalisasi lintas modul dari pola MPP v2.1 (0% PII):
 * - Dokter (`topnav`, `skin-purple`): 0 tombol Beralih Role; menu unit dokter + menu modul di bilah atas.
 * - Non-Dokter (`sidebar`, `skin-green`): ketat 1 role aktif di sidebar + Beralih Role di dropdown profil/header kanan atas.
 * - Kepatuhan 1-Aksi-1-Tempat (`ERR-G-050`) & `ERR-G-042`:
 *   - Tepat 1 `.js-sim-logout` di dropdown profil.
 *   - Tombol `Evaluasi UAT` (`[data-nav="uat_evaluation"]`) ditempatkan tunggal di pita hitam UAT (`0` di Topnav/Sidebar SIMRS).
 *   - `Catatan User` (`data-nav="helpdesk_catatan"`) terpisah khusus Helpdesk SIMRS produksi.
 *   - `.js-open-acct-settings` & `openSettingsModal()` hanya aktif bila `isAdminAllowed === true`.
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

    function cloneJson(obj, fallback) {
        try {
            return JSON.parse(JSON.stringify(obj));
        } catch (e) {
            return fallback;
        }
    }

    function normalizeKeywords(kw) {
        if (Array.isArray(kw)) {
            return kw.map(function (item) {
                return String(item || '').trim().toUpperCase();
            }).filter(Boolean);
        }
        var single = String(kw || '').trim().toUpperCase();
        return single ? [single] : [];
    }

    var SimrsUatAccountsEngine = {
        accounts: [],
        roleCatalog: [],
        activeAcctKey: '',
        activeRoleName: '',
        moduleRoleKeyword: '',
        _moduleKeywords: [],
        moduleNavTitle: 'Modul UAT',
        moduleNavIcon: 'fa fa-cubes',
        moduleMenuItems: [],
        landingPageNonDokter: 'module_dashboard',
        landingPageDokter: 'dokter_dashboard',
        onChangeCallback: null,
        onNavigateCallback: null,
        onPickAccountCallback: null,
        onLogoutCallback: null,
        renderDokterDashboardExtras: null,
        _isAdminModeFn: null,
        _isAdminAllowed: false,
        _settingsSelectedAcctKey: '',
        _settingsSelectedRoleIdx: 0,

        init: function (cfg) {
            var c = cfg || {};
            this.moduleRoleKeyword = c.moduleRoleKeyword !== undefined ? c.moduleRoleKeyword : '';
            this._moduleKeywords = normalizeKeywords(this.moduleRoleKeyword);
            this.moduleNavTitle = String(c.moduleNavTitle || c.moduleTitle || 'Modul UAT');
            this.moduleNavIcon = String(c.moduleNavIcon || 'fa fa-cubes');
            this.landingPageDokter = String(c.landingPageDokter || 'dokter_dashboard');

            var rawMenuItems = Array.isArray(c.moduleMenuItems) ? c.moduleMenuItems : [];
            if (rawMenuItems.length > 0) {
                this.moduleMenuItems = rawMenuItems.map(function (it) {
                    return {
                        nav: String((it && it.nav) || 'module_dashboard'),
                        label: String((it && it.label) || 'Dashboard'),
                        icon: String((it && it.icon) || 'fa fa-dashboard')
                    };
                });
            } else {
                var defaultNav = String(c.landingPageNonDokter || 'module_dashboard');
                this.moduleMenuItems = [{
                    nav: defaultNav,
                    label: 'Dashboard ' + this.moduleNavTitle,
                    icon: 'fa fa-dashboard'
                }];
            }
            this.landingPageNonDokter = String(c.landingPageNonDokter || this.moduleMenuItems[0].nav || 'module_dashboard');

            var selfSan = this;
            var rawAccts = Array.isArray(c.accounts) ? c.accounts : [];
            var rawCat = Array.isArray(c.roleCatalog) ? c.roleCatalog : [];
            this.roleCatalog = rawCat.filter(function (rc) {
                return rc && !selfSan.isInternalDevRole(rc.nama_role);
            });
            this.accounts = rawAccts.map(function (a) {
                var clone = JSON.parse(JSON.stringify(a || {}));
                clone.roles = selfSan._filterUserRoles(clone.roles, clone.default_layout_mode);
                clone.is_multi_role = clone.roles.length > 1;
                if (clone.default_active_role && selfSan.isInternalDevRole(clone.default_active_role)) {
                    clone.default_active_role = clone.roles[0].nama_role;
                }
                if (clone.role_utama && selfSan.isInternalDevRole(clone.role_utama)) {
                    clone.role_utama = clone.roles[0].nama_role;
                }
                return clone;
            });
            this.activeAcctKey = c.activeAcctKey || (this.accounts[0] ? this.accounts[0].acct_key : '');
            this.activeRoleName = (c.activeRoleName && !this.isInternalDevRole(c.activeRoleName)) ? c.activeRoleName : '';
            this.onChangeCallback = typeof c.onChange === 'function' ? c.onChange : null;
            this.onNavigateCallback = typeof c.onNavigate === 'function' ? c.onNavigate : null;
            this.onPickAccountCallback = typeof c.onPickAccount === 'function' ? c.onPickAccount : null;
            this.onLogoutCallback = typeof c.onLogout === 'function' ? c.onLogout : null;
            this.renderDokterDashboardExtras = c.renderDokterDashboardExtras || null;
            this._isAdminModeFn = typeof c.isAdminMode === 'function' ? c.isAdminMode : null;
            this._isAdminAllowed = (typeof c.isAdminAllowed === 'boolean')
                ? c.isAdminAllowed
                : (this._isAdminModeFn ? Boolean(this._isAdminModeFn()) : false);
            this._settingsSelectedAcctKey = this.activeAcctKey;
            this._settingsSelectedRoleIdx = 0;

            this._ensureValidSelection();
            this._bindDocumentEvents();
        },

        isInternalDevRole: function (roleName) {
            return /(SANDBOX|DEVELOPER|PROGRAMMER)/i.test(String(roleName || ''));
        },

        _filterUserRoles: function (roles, layoutMode) {
            var self = this;
            var clean = (Array.isArray(roles) ? roles : []).filter(function (r) {
                var rName = (typeof r === 'string') ? r : (r && r.nama_role ? r.nama_role : '');
                return rName && !self.isInternalDevRole(rName);
            });
            if (!clean.length) {
                clean.push({
                    nama_role: 'ADMINISTRATOR SIMRS',
                    layout_type: layoutMode || 'sidebar',
                    dashboard_url: 'content/',
                    menus: []
                });
            }
            return clean;
        },

        _matchesModuleKeyword: function (roleName) {
            if (!this._moduleKeywords.length) return true;
            var upper = String(roleName || '').toUpperCase();
            if (!upper) return false;
            return this._moduleKeywords.some(function (kw) {
                return upper.indexOf(kw) !== -1;
            });
        },

        _checkAdminAllowed: function (explicitOverride) {
            if (typeof this._isAdminModeFn === 'function') {
                this._isAdminAllowed = Boolean(this._isAdminModeFn());
            } else if (typeof explicitOverride === 'boolean') {
                this._isAdminAllowed = explicitOverride;
            }
            if (global.location && String(global.location.search || '').indexOf('mode=tester') !== -1) {
                return false;
            }
            return this._isAdminAllowed === true;
        },

        _ensureValidSelection: function () {
            var acct = this.getActiveAccount();
            if (!acct && this.accounts.length > 0) {
                acct = this.accounts[0];
                this.activeAcctKey = acct.acct_key;
            }
            if (!acct) return;
            var roles = acct.roles || [];
            var hasRole = roles.some(function (r) {
                return String(r.nama_role || '').toUpperCase() === String(this.activeRoleName || '').toUpperCase();
            }, this);
            if (!hasRole) {
                if (acct.is_dokter && acct.role_utama) {
                    this.activeRoleName = acct.role_utama;
                } else {
                    var self = this;
                    var modRole = this._moduleKeywords.length
                        ? roles.find(function (r) { return self._matchesModuleKeyword(r.nama_role); })
                        : null;
                    this.activeRoleName = modRole
                        ? modRole.nama_role
                        : (acct.default_active_role || (roles[0] ? roles[0].nama_role : 'UNSET'));
                }
            }
        },

        getActiveAccount: function () {
            var key = this.activeAcctKey;
            return this.accounts.find(function (a) { return a.acct_key === key; }) || this.accounts[0] || null;
        },

        getActiveRoleObj: function () {
            var acct = this.getActiveAccount();
            if (!acct) return null;
            var target = String(this.activeRoleName || '').toUpperCase();
            return (acct.roles || []).find(function (r) {
                return String(r.nama_role || '').toUpperCase() === target;
            }) || (acct.roles || [])[0] || null;
        },

        hasModuleAccess: function () {
            var acct = this.getActiveAccount();
            if (!acct) return false;
            if (acct.is_developer) return true;
            if (!this._moduleKeywords.length) return true;
            var self = this;
            return (acct.roles || []).some(function (r) {
                return self._matchesModuleKeyword(r.nama_role);
            });
        },

        isModuleRoleActive: function () {
            var acct = this.getActiveAccount();
            if (!acct) return false;
            if (!this._moduleKeywords.length) return true;
            if (this._matchesModuleKeyword(this.activeRoleName)) return true;
            if (acct.is_developer && String(this.activeRoleName || '').toUpperCase().indexOf('DEVELOPER') !== -1) {
                return true;
            }
            return false;
        },

        getEffectiveLayoutMode: function () {
            var acct = this.getActiveAccount();
            if (!acct) return 'sidebar';
            if (acct.default_layout_mode === 'topnav' || acct.is_dokter) {
                return 'topnav';
            }
            return 'sidebar';
        },

        getEffectiveSkin: function () {
            return this.getEffectiveLayoutMode() === 'topnav' ? 'skin-purple' : 'skin-green';
        },

        applyBodyClasses: function () {
            if (!global.jQuery) return;
            var mode = this.getEffectiveLayoutMode();
            var skin = this.getEffectiveSkin();
            var $body = global.jQuery('body');
            $body.removeClass('skin-purple skin-green layout-topnav-mode layout-sidebar-mode sidebar-collapse');
            $body.addClass(skin);
            $body.addClass(mode === 'topnav' ? 'layout-topnav-mode' : 'layout-sidebar-mode');
        },

        selectAccount: function (acctKey, optionalRoleName) {
            var found = this.accounts.find(function (a) { return a.acct_key === acctKey; });
            if (!found) return;
            this.activeAcctKey = found.acct_key;
            if (optionalRoleName) {
                this.activeRoleName = optionalRoleName;
            } else if (found.is_dokter) {
                this.activeRoleName = found.default_active_role || found.role_utama || ((found.roles && found.roles[0]) ? found.roles[0].nama_role : 'Dokter');
            } else {
                var self = this;
                var modRole = this._moduleKeywords.length
                    ? (found.roles || []).find(function (r) { return self._matchesModuleKeyword(r.nama_role); })
                    : null;
                this.activeRoleName = found.default_active_role || (modRole ? modRole.nama_role : ((found.roles && found.roles[0]) ? found.roles[0].nama_role : 'UNSET'));
            }
            this._ensureValidSelection();
            this._emitChange('switch_account');
        },

        switchRole: function (roleName) {
            var acct = this.getActiveAccount();
            if (!acct || acct.is_dokter || this.getEffectiveLayoutMode() === 'topnav') {
                return;
            }
            this.activeRoleName = roleName;
            this._ensureValidSelection();
            this._emitChange('switch_role');
        },

        _emitChange: function (reason) {
            if (typeof this.onChangeCallback === 'function') {
                this.onChangeCallback({
                    reason: reason,
                    acctKey: this.activeAcctKey,
                    roleName: this.activeRoleName,
                    accounts: this.accounts,
                    roleCatalog: this.roleCatalog
                });
            }
        },

        _isModuleRouteActive: function (activeRoute) {
            var rt = activeRoute || {};
            if (rt.page === this.landingPageNonDokter || rt.page === 'dashboard' || rt.page === 'form') {
                return true;
            }
            return this.moduleMenuItems.some(function (item) {
                return rt.page === item.nav || rt.nav === item.nav;
            });
        },

        _bindDocumentEvents: function () {
            var $ = global.jQuery;
            if (!$ || !global.document) return;
            var self = this;
            $(global.document).off('.uatacct')
                .on('click.uatacct', '.js-open-acct-picker', function (e) {
                    e.preventDefault();
                    self.openAccountPickerModal();
                })
                .on('click.uatacct', '.js-open-role-switch', function (e) {
                    e.preventDefault();
                    self.openRoleSwitchModal();
                })
                .on('click.uatacct', '.js-open-acct-settings', function (e) {
                    e.preventDefault();
                    self.openSettingsModal();
                })
                .on('click.uatacct', '.js-noop-link', function (e) {
                    e.preventDefault();
                });
        },

        _bindMountEvents: function ($headerMount, $sidebarMount) {
            var $ = global.jQuery;
            if (!$) return;
            var self = this;

            if ($headerMount && $headerMount.length) {
                $headerMount.off('.uatacct')
                    .on('click.uatacct', '.js-nav-action', function (e) {
                        if (typeof self.onNavigateCallback === 'function') {
                            e.preventDefault();
                            $('.tooltip').remove();
                            self.onNavigateCallback({
                                nav: $(this).data('nav'),
                                label: $(this).data('label') || '',
                                element: this
                            });
                        }
                    })
                    .on('click.uatacct', '.js-toggle-sidebar', function (e) {
                        e.preventDefault();
                        e.stopPropagation();
                        if ($(global).width() <= 767) $('body').toggleClass('sidebar-open');
                        else $('body').toggleClass('sidebar-collapse');
                    })
                    .on('click.uatacct', '.js-sim-logout', function (e) {
                        if (typeof self.onLogoutCallback === 'function') {
                            e.preventDefault();
                            self.onLogoutCallback();
                        }
                    });
            }

            if ($sidebarMount && $sidebarMount.length) {
                $sidebarMount.off('.uatacct')
                    .on('click.uatacct', '.js-nav-action', function (e) {
                        if (typeof self.onNavigateCallback === 'function') {
                            e.preventDefault();
                            $('.tooltip').remove();
                            self.onNavigateCallback({
                                nav: $(this).data('nav'),
                                label: $(this).data('label') || '',
                                element: this
                            });
                        }
                    })
                    .on('click.uatacct', '.js-treeview-toggle', function (e) {
                        e.preventDefault();
                        e.stopPropagation();
                        var $li = $(this).closest('li');
                        var $ul = $li.children('ul.treeview-menu');
                        $li.toggleClass('menu-open active');
                        $ul.slideToggle(180);
                    });
            }
        },

        _ensureModalShell: function (modalId, bodyId, titleHtml, headerBg, dialogStyle) {
            var $ = global.jQuery;
            if (!$ || !global.document) return null;
            var el = global.document.getElementById(modalId);
            if (!el) {
                var styleAttr = dialogStyle ? (' style="' + esc(dialogStyle) + '"') : '';
                $('body').append(
                    '<div class="modal fade" id="' + esc(modalId) + '" tabindex="-1" role="dialog" aria-hidden="true">'
                    + '<div class="modal-dialog modal-lg" role="document"' + styleAttr + '>'
                    + '  <div class="modal-content">'
                    + '    <div class="modal-header" style="background:' + esc(headerBg || '#0f172a') + '; color:#fff;">'
                    + '      <button type="button" class="close" data-dismiss="modal" aria-label="Close" style="color:#fff; opacity:0.9;"><span>&times;</span></button>'
                    + '      <h4 class="modal-title">' + titleHtml + '</h4>'
                    + '    </div>'
                    + '    <div class="modal-body" id="' + esc(bodyId) + '" style="max-height:76vh; overflow-y:auto;"></div>'
                    + '    <div class="modal-footer">'
                    + '      <button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'
                    + '    </div>'
                    + '  </div>'
                    + '</div></div>'
                );
            }
            return $('#' + modalId);
        },

        renderHeaderAndSidebar: function ($headerMount, $sidebarMount, activeRoute, extras) {
            this.applyBodyClasses();
            var acct = this.getActiveAccount();
            if (!acct) return;
            var ex = extras || {};
            var route = activeRoute || {};
            var evalCount = Number(ex.evalCount || 0);
            var checklistBadge = ex.checklistBadge || '';
            var isAdminAllowed = this._checkAdminAllowed(
                typeof ex.isAdminAllowed === 'boolean' ? ex.isAdminAllowed : undefined
            );
            var uatBadgeText = checklistBadge || (evalCount > 0 ? String(evalCount) : 'Form');
            void uatBadgeText;
            var mode = this.getEffectiveLayoutMode();
            var roleObj = this.getActiveRoleObj();
            var roleLabel = roleObj ? roleObj.nama_role : (this.activeRoleName || 'UNSET');
            var hasMultiRole = (acct.roles || []).length > 1;
            var hasModAccess = this.hasModuleAccess();

            var now = new Date();
            var hari = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'][now.getDay()];
            var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
            var dateStr = hari + ', ' + pad2(now.getDate()) + '/' + pad2(now.getMonth() + 1) + '/' + now.getFullYear();
            var timeStr = pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds());

            if (mode === 'topnav') {
                if ($sidebarMount && $sidebarMount.length) $sidebarMount.empty();
                var topMenusHtml = '';

                var isDashMain = (route.page === this.landingPageDokter || route.page === 'dokter_dashboard' || route.page === 'role_context');
                topMenusHtml += '<li class="' + (isDashMain ? 'active' : '') + '"><a href="#" class="js-nav-action" data-nav="' + esc(this.landingPageDokter) + '"><i class="fa fa-desktop"></i> <span>Dashboard</span></a></li>';

                if (acct.is_dokter) {
                    var units = acct.dokter_units || [];
                    var hasRajal = units.some(function (u) { return Number(u.id_unit) === 1; });
                    var hasRanap = units.some(function (u) { return Number(u.id_unit) === 2; });
                    var hasIgd = units.some(function (u) { return Number(u.id_unit) === 3; });

                    if (hasRajal) {
                        topMenusHtml += '<li class="dropdown">'
                            + '<a href="#" class="dropdown-toggle" data-toggle="dropdown"><i class="fa fa-fw fa-wheelchair"></i> <span>Rawat Jalan</span> <span class="caret"></span></a>'
                            + '<ul class="dropdown-menu" role="menu">'
                            + '<li><a href="#" class="js-nav-action" data-nav="role_submenu" data-label="Rawat Jalan - Pemeriksaan Pasien"><i class="fa fa-stethoscope"></i> Pemeriksaan Pasien</a></li>'
                            + '</ul></li>';
                    }
                    if (hasRanap) {
                        topMenusHtml += '<li class="dropdown">'
                            + '<a href="#" class="dropdown-toggle" data-toggle="dropdown"><i class="fa fa-fw fa-bed"></i> <span>Rawat Inap</span> <span class="caret"></span></a>'
                            + '<ul class="dropdown-menu" role="menu">'
                            + '<li><a href="#" class="js-nav-action" data-nav="role_submenu" data-label="Rawat Inap - Pemeriksaan Pasien">Pemeriksaan Pasien</a></li>'
                            + '<li><a href="#" class="js-nav-action" data-nav="role_submenu" data-label="Rawat Inap - Permintaan Makanan">Permintaan Makanan</a></li>'
                            + '<li><a href="#" class="js-nav-action" data-nav="role_submenu" data-label="Rawat Inap - Jadwal Dinas">Jadwal Dinas</a></li>'
                            + '</ul></li>';
                    }
                    if (hasIgd) {
                        topMenusHtml += '<li class="dropdown">'
                            + '<a href="#" class="dropdown-toggle" data-toggle="dropdown"><i class="fa fa-fw fa-medkit"></i> <span>IGD</span> <span class="caret"></span></a>'
                            + '<ul class="dropdown-menu" role="menu">'
                            + '<li><a href="#" class="js-nav-action" data-nav="role_submenu" data-label="IGD - Pemeriksaan Pasien">Pemeriksaan Pasien</a></li>'
                            + '<li><a href="#" class="js-nav-action" data-nav="role_submenu" data-label="IGD - Jadwal Dinas">Jadwal Dinas</a></li>'
                            + '</ul></li>';
                    }
                }

                if (hasModAccess && this.moduleMenuItems.length > 0) {
                    var isModActive = this._isModuleRouteActive(route);
                    var modItemsHtml = this.moduleMenuItems.map(function (item) {
                        var isItemAct = (route.page === item.nav || route.nav === item.nav);
                        return '<li class="' + (isItemAct ? 'active' : '') + '"><a href="#" class="js-nav-action" data-nav="' + esc(item.nav) + '"><i class="' + esc(item.icon || 'fa fa-dashboard') + '"></i> ' + esc(item.label) + '</a></li>';
                    }).join('');
                    topMenusHtml += '<li class="dropdown ' + (isModActive ? 'active' : '') + '">'
                        + '<a href="#" class="dropdown-toggle" data-toggle="dropdown"><i class="' + esc(this.moduleNavIcon) + '"></i> <span>' + esc(this.moduleNavTitle) + '</span> <span class="caret"></span></a>'
                        + '<ul class="dropdown-menu" role="menu">' + modItemsHtml + '</ul></li>';
                }

                topMenusHtml += '<li><a href="#" class="js-nav-action" data-nav="helpdesk_catatan"><i class="fa fa-comments-o"></i> <span>Catatan User</span> <span class="label label-info">Helpdesk</span></a></li>';

                var hakStr = acct.is_dokter ? 'DOKTER' : esc(String(roleLabel).toUpperCase());
                var brandNav = acct.is_dokter ? this.landingPageDokter : this.landingPageNonDokter;

                if ($headerMount && $headerMount.length) {
                    $headerMount.html(
                        '<nav class="navbar navbar-static-top">'
                        + '<div class="container-fluid" style="padding:0 15px;">'
                        + '  <div class="navbar-header">'
                        + '    <a href="#" class="navbar-brand js-nav-action" data-nav="' + esc(brandNav) + '"><img src="assets/jasmine_logo_admin.png" width="25" style="margin-right:8px; margin-top:-3px; display:inline-block;" alt="Logo"><b>SIMRS</b>Jasmine</a>'
                        + '    <button type="button" class="navbar-toggle collapsed" data-toggle="collapse" data-target="#simrs-topnav-collapse"><i class="fa fa-bars"></i></button>'
                        + '  </div>'
                        + '  <div class="collapse navbar-collapse pull-left" id="simrs-topnav-collapse"><ul class="nav navbar-nav">' + topMenusHtml + '</ul></div>'
                        + '  <div class="navbar-custom-menu"><ul class="nav navbar-nav">'
                        + '    <li><a href="#" class="js-noop-link"><span class="hidden-xs">' + esc(dateStr) + '</span> <span id="simrsClock">' + esc(timeStr) + '</span></a></li>'
                        + '    <li class="hidden-sm hidden-xs"><a href="#" class="js-noop-link" style="cursor:default;" title="Seluruh menu Dokter sudah tampil langsung di navbar atas">Hak Akses User | <b><i class="fa fa-user"></i> ' + hakStr + '</b></a></li>'
                        + '    <li class="dropdown user user-menu">'
                        + '      <a href="#" class="dropdown-toggle" data-toggle="dropdown">'
                        + '        <img src="' + esc(acct.avatar || 'assets/dokter.jpg') + '" class="user-image" alt="User Image">'
                        + '        <span class="hidden-xs">' + esc(acct.nick_name || acct.initials_label || acct.display_name) + '</span>'
                        + '      </a>'
                        + '      <ul class="dropdown-menu">'
                        + '        <li class="user-header">'
                        + '          <img src="' + esc(acct.avatar || 'assets/dokter.jpg') + '" class="img-circle" alt="User Image">'
                        + '          <p>' + esc(acct.display_name || acct.display_label_uat || acct.acct_key) + '<small>' + esc(acct.is_dokter ? ('DOKTER • ' + roleLabel) : roleLabel) + '</small></p>'
                        + '        </li>'
                        + '        <li class="user-footer">'
                        + (isAdminAllowed
                            ? '<div class="pull-left"><a href="#" class="btn btn-default btn-flat js-open-acct-settings"><i class="fa fa-cog"></i> Pengaturan</a></div>'
                            + '<div class="pull-right"><a href="#" class="btn btn-danger btn-flat js-sim-logout" style="color:#fff;"><i class="fa fa-sign-out"></i> Sign Out</a></div>'
                            : '<a href="#" class="btn btn-danger btn-flat js-sim-logout" style="color:#fff; width:100%;"><i class="fa fa-sign-out"></i> Sign Out / Ganti Petugas</a>')
                        + '        </li>'
                        + '      </ul>'
                        + '    </li>'
                        + '  </ul></div>'
                        + '</div></nav>'
                    );
                }
            } else {
                var hakSide = acct.is_dokter ? 'DOKTER' : esc(String(roleLabel).toUpperCase());
                var switchBtnSide = hasMultiRole
                    ? '<li class="user-footer" style="width:100%; padding:5px; background:#f8f9fa;"><a href="#" class="btn btn-default btn-flat text-blue js-open-role-switch" style="text-align:center; width:100%; font-weight:bold;"><i class="fa fa-exchange"></i> Beralih Role (' + esc((acct.roles || []).length) + ')</a></li>'
                    : '';

                if ($headerMount && $headerMount.length) {
                    $headerMount.html(
                        '<a href="#" class="logo js-nav-action" data-nav="' + esc(this.landingPageNonDokter) + '">'
                        + '  <span class="logo-mini"><img src="assets/jasmine_logo.png" width="32" alt="Mini"></span>'
                        + '  <span class="logo-lg"><img src="assets/jasmine_logo_admin.png" width="32" style="margin-right:6px;" alt="Logo">SIMRS Jasmine</span>'
                        + '</a>'
                        + '<nav class="navbar navbar-static-top">'
                        + '  <a href="#" class="sidebar-toggle js-toggle-sidebar" role="button"><span class="sr-only">Toggle navigation</span></a>'
                        + '  <div class="navbar-custom-menu"><ul class="nav navbar-nav">'
                        + '    <li><a href="#" class="js-nav-action" data-nav="helpdesk_catatan"><i class="fa fa-comments-o"></i> <span class="hidden-xs">Catatan User</span></a></li>'
                        + '    <li><a href="#" class="js-noop-link"><span class="hidden-xs">' + esc(dateStr) + '</span> <span id="simrsClock">' + esc(timeStr) + '</span></a></li>'
                        + '    <li class="hidden-sm hidden-xs"><a href="#" class="js-open-role-switch" title="Klik untuk beralih role">Hak Akses User | <b><i class="fa fa-user"></i> ' + hakSide + '</b></a></li>'
                        + '    <li class="dropdown user user-menu">'
                        + '      <a href="#" class="dropdown-toggle" data-toggle="dropdown">'
                        + '        <img src="' + esc(acct.avatar || 'assets/admin.jpg') + '" class="user-image" alt="User Image">'
                        + '        <span class="hidden-xs">' + esc(acct.nick_name || acct.initials_label || acct.display_name) + '</span>'
                        + '      </a>'
                        + '      <ul class="dropdown-menu">'
                        + '        <li class="user-header">'
                        + '          <img src="' + esc(acct.avatar || 'assets/admin.jpg') + '" class="img-circle" alt="User Image">'
                        + '          <p>' + esc(acct.display_name || acct.display_label_uat || acct.acct_key) + '<small>' + esc(roleLabel) + ' (' + esc(acct.profesi || '-') + ')</small></p>'
                        + '        </li>'
                        +          switchBtnSide
                        + '        <li class="user-footer">'
                        + (isAdminAllowed
                            ? '<div class="pull-left"><a href="#" class="btn btn-default btn-flat js-open-acct-settings"><i class="fa fa-cog"></i> Pengaturan</a></div>'
                            + '<div class="pull-right"><a href="#" class="btn btn-danger btn-flat js-sim-logout" style="color:#fff;"><i class="fa fa-sign-out"></i> Sign Out</a></div>'
                            : '<a href="#" class="btn btn-danger btn-flat js-sim-logout" style="color:#fff; width:100%;"><i class="fa fa-sign-out"></i> Sign Out / Ganti Petugas</a>')
                        + '        </li>'
                        + '      </ul>'
                        + '    </li>'
                        + '  </ul></div>'
                        + '</nav>'
                    );
                }

                // Ketat 1 role aktif per waktu pada Sidebar Non-Dokter (ERR-G-042 & ERR-G-050)
                var self = this;
                var isModRole = this.isModuleRoleActive();
                var roleMenusDb = (roleObj && Array.isArray(roleObj.menus)) ? roleObj.menus : [];
                var navUpper = String(this.moduleNavTitle || '').toUpperCase().trim();
                var filteredMenus = roleMenusDb.filter(function (mn) {
                    if (!isModRole) return true;
                    var nm = String((mn && mn.nama_menu) || '').toUpperCase().trim();
                    if (!nm) return true;
                    if (nm === navUpper) return false;
                    if (self._moduleKeywords.length && self._moduleKeywords.some(function (kw) {
                        return nm === kw || nm.indexOf(kw) === 0;
                    })) {
                        return false;
                    }
                    return true;
                });

                var sbHtml = '<section class="sidebar">'
                    + '<div class="user-panel">'
                    + '  <div class="pull-left image"><img src="' + esc(acct.avatar || 'assets/admin.jpg') + '" class="img-circle" alt="User"></div>'
                    + '  <div class="pull-left info"><p>' + esc(acct.nick_name || acct.initials_label || acct.display_name) + '</p><a href="#" class="js-noop-link"><i class="fa fa-circle text-success"></i> Online (' + esc(acct.profesi || '-') + ')</a></div>'
                    + '</div>'
                    + '<ul class="sidebar-menu" data-widget="tree">';

                if (!isModRole || filteredMenus.length > 0) {
                    sbHtml += '<li class="header">MAIN NAVIGATION</li>';
                    sbHtml += '<li class="' + (route.page === 'role_context' ? 'active' : '') + '"><a href="#" class="js-nav-action" data-nav="role_home"><i class="fa fa-desktop"></i> <span>Dashboard</span></a></li>';
                }

                filteredMenus.forEach(function (mn, idx) {
                    var subs = mn.submenus || [];
                    var isOpen = (route.page === 'role_context' && idx === 0);
                    sbHtml += '<li class="treeview ' + (isOpen ? 'active menu-open' : '') + '">'
                        + '<a href="#" class="js-treeview-toggle"><i class="' + esc(mn.icon || 'fa fa-folder') + '"></i> <span>' + esc(mn.nama_menu) + '</span>'
                        + '<span class="pull-right-container"><i class="fa fa-angle-left pull-right"></i></span></a>'
                        + '<ul class="treeview-menu" style="display:' + (isOpen ? 'block' : 'none') + ';">';
                    subs.forEach(function (sb) {
                        sbHtml += '<li><a href="#" class="js-nav-action" data-nav="role_submenu" data-label="' + esc(mn.nama_menu + ' - ' + sb.nama_sub_menu) + '"><i class="' + esc(sb.icon || 'fa fa-circle-o') + '"></i> ' + esc(sb.nama_sub_menu) + '</a></li>';
                    });
                    sbHtml += '</ul></li>';
                });

                if (isModRole && hasModAccess && this.moduleMenuItems.length > 0) {
                    sbHtml += '<li class="header" style="color:#f39c12; font-weight:bold;">' + esc(this.moduleNavTitle.toUpperCase()) + '</li>';
                    this.moduleMenuItems.forEach(function (item) {
                        var isItemAct = (route.page === item.nav || route.nav === item.nav || (item.nav === self.landingPageNonDokter && (route.page === 'dashboard' || route.page === 'form')));
                        sbHtml += '<li class="' + (isItemAct ? 'active' : '') + '"><a href="#" class="js-nav-action" data-nav="' + esc(item.nav) + '"><i class="' + esc(item.icon || 'fa fa-dashboard') + '"></i> <span>' + esc(item.label) + '</span></a></li>';
                    });
                }

                sbHtml += '</ul></section>';
                if ($sidebarMount && $sidebarMount.length) $sidebarMount.html(sbHtml);
            }

            this._bindMountEvents($headerMount, $sidebarMount);
        },

        renderDokterDashboardPage: function (extras) {
            var acct = this.getActiveAccount();
            var roleObj = this.getActiveRoleObj();
            var ex = extras || {};
            var topBanner = ex.unreadBannerHtml || ex.unreadOperanBanner || '';
            var unitsHtml = (acct && acct.dokter_units ? acct.dokter_units : []).map(function (u) {
                return '<span class="label label-primary" style="margin-right:5px; margin-bottom:4px; display:inline-block;">' + esc((u.nama_unit || '-') + ' \u2014 ' + (u.nama_ruangan || '-')) + '</span>';
            }).join('') || '<span class="text-muted">IGD</span>';

            var counts = ex.summaryCounts || {};
            var cntRajal = counts.rajal !== undefined ? Number(counts.rajal) : 18;
            var cntRanap = counts.ranap !== undefined ? Number(counts.ranap) : 116;
            var cntIgd = counts.igd !== undefined ? Number(counts.igd) : 11;

            var defaultWards = [
                { no: 1, nama: 'Ruang Anggrek', kap: 24, terisi: 19 },
                { no: 2, nama: 'Ruang Melati', kap: 24, terisi: 18 },
                { no: 3, nama: 'Ruang Garuda', kap: 20, terisi: 14 },
                { no: 4, nama: 'Ruang Gelatik', kap: 20, terisi: 16 },
                { no: 5, nama: 'Ruang Kutilang', kap: 22, terisi: 15 },
                { no: 6, nama: 'Ruang Murai (UPIP)', kap: 12, terisi: 9 },
                { no: 7, nama: 'Ruang Napza', kap: 16, terisi: 11 },
                { no: 8, nama: 'Ruang Nuri', kap: 20, terisi: 14 }
            ];
            var wards = Array.isArray(ex.wards) && ex.wards.length ? ex.wards : defaultWards;
            var wardRows = wards.map(function (w, i) {
                var kap = Number(w.kap || 0);
                var terisi = Number(w.terisi || 0);
                var sisa = Math.max(0, kap - terisi);
                return '<tr><td>' + esc(w.no !== undefined ? w.no : (i + 1)) + '.</td><td><strong>' + esc(w.nama) + '</strong></td><td>' + esc(kap) + ' TT</td><td><span class="badge bg-blue">' + esc(terisi) + '</span></td><td><span class="badge bg-green">' + esc(sisa) + ' Kosong</span></td></tr>';
            }).join('');

            var moduleExtrasHtml = '';
            if (typeof this.renderDokterDashboardExtras === 'function') {
                moduleExtrasHtml = String(this.renderDokterDashboardExtras(acct, roleObj, ex) || '');
            } else if (typeof this.renderDokterDashboardExtras === 'string') {
                moduleExtrasHtml = this.renderDokterDashboardExtras;
            }
            if (ex.extraHtml) {
                moduleExtrasHtml += String(ex.extraHtml);
            }

            var calloutIntro = ex.calloutText
                ? esc(ex.calloutText)
                : ('Sesuai peran asli SIMRS, profesi <strong>Dokter</strong> masuk melalui <strong>Dashboard Dokter (Topnav Ungu)</strong> dengan akses unit <code>master_ruangan_dokter</code> dan menu <strong>' + esc(this.moduleNavTitle) + '</strong> di bilah atas.');

            return '<div class="content-wrapper">'
                + '<section class="content-header">'
                + '  <h1>Dashboard Dokter <small>' + esc(acct ? (acct.display_name || acct.display_label_uat || acct.acct_key) : 'Dokter') + ' (' + esc(roleObj ? roleObj.nama_role : 'Dokter IGD [Jiwa]') + ')</small></h1>'
                + '  <ol class="breadcrumb"><li><a href="#" class="js-noop-link"><i class="fa fa-dashboard"></i> Home</a></li><li class="active">Dashboard Dokter</li></ol>'
                + '</section>'
                + '<section class="content">'
                +   topBanner
                + '  <div class="callout callout-info" style="border-left:5px solid #605ca8; background:#f5f3ff !important; color:#1e1b4b !important;">'
                + '    <div class="row">'
                + '      <div class="col-md-12">'
                + '        <h4 style="margin-top:0; color:#4c1d95;"><i class="fa fa-stethoscope"></i> Selamat Datang di Portal Dokter SIMRS Jasmine</h4>'
                + '        <p style="margin-bottom:6px;">' + calloutIntro + '</p>'
                + '        <div>' + unitsHtml + '</div>'
                + '      </div>'
                + '    </div>'
                + '  </div>'
                + '  <div class="row">'
                + '    <div class="col-lg-4 col-xs-6"><div class="small-box bg-aqua"><div class="inner"><h3>' + esc(cntRajal) + '</h3><p>Pasien Rawat Jalan</p></div><div class="icon"><i class="fa fa-wheelchair"></i></div></div></div>'
                + '    <div class="col-lg-4 col-xs-6"><div class="small-box bg-green"><div class="inner"><h3>' + esc(cntRanap) + '</h3><p>Pasien Rawat Inap</p></div><div class="icon"><i class="fa fa-bed"></i></div></div></div>'
                + '    <div class="col-lg-4 col-xs-12"><div class="small-box bg-yellow"><div class="inner"><h3>' + esc(cntIgd) + '</h3><p>Pasien IGD</p></div><div class="icon"><i class="fa fa-medkit"></i></div></div></div>'
                + '  </div>'
                + '  <div class="row">'
                + '    <div class="col-md-12"><div class="box box-info"><div class="box-header with-border"><h3 class="box-title"><i class="fa fa-hospital-o"></i> Informasi Ketersediaan Ruangan Rawat Inap</h3></div>'
                + '      <div class="box-body no-padding"><div class="table-responsive"><table class="table table-striped table-hover">'
                + '        <thead><tr><th style="width:35px;">#</th><th>Nama Ruangan</th><th>Kapasitas</th><th>Terisi</th><th>Tersedia</th></tr></thead>'
                + '        <tbody>' + wardRows + '</tbody>'
                + '      </table></div></div></div></div>'
                + '  </div>'
                +    moduleExtrasHtml
                + '</section></div>';
        },

        renderRoleContextPage: function (subLabel) {
            var acct = this.getActiveAccount();
            var roleObj = this.getActiveRoleObj();
            if (!acct || !roleObj) {
                return '<div class="content-wrapper"><section class="content"><div class="alert alert-warning">Role belum dipilih.</div></section></div>';
            }
            var menus = roleObj.menus || [];

            var menuCards = '';
            if (acct.is_dokter && String(roleObj.nama_role || '').toUpperCase().indexOf('DOKTER') !== -1) {
                var unitsHtml = (acct.dokter_units || []).map(function (u) {
                    return '<span class="label label-primary" style="margin-right:5px; display:inline-block; margin-bottom:4px;">' + esc((u.nama_unit || '-') + ' — ' + (u.nama_ruangan || '-')) + '</span>';
                }).join('') || '<span class="text-muted">Belum ada mapping ruangan dokter.</span>';
                menuCards += '<div class="box box-primary"><div class="box-header with-border"><h3 class="box-title"><i class="fa fa-hospital-o"></i> Akses Ruangan &amp; Unit Klinis Dokter (master_ruangan_dokter)</h3></div>'
                    + '<div class="box-body">' + unitsHtml + '</div></div>';
            }

            if (menus.length > 0) {
                menuCards += '<div class="row">';
                menus.forEach(function (mn) {
                    var subsHtml = (mn.submenus || []).map(function (sb) {
                        var routeHint = [sb.folder, sb.class, sb.method].filter(Boolean).join('/');
                        return '<li style="padding:4px 0; border-bottom:1px dashed #e2e8f0;">'
                            + '<i class="' + esc(sb.icon || 'fa fa-circle-o') + ' text-green"></i> <strong>' + esc(sb.nama_sub_menu) + '</strong>'
                            + (routeHint ? ' <code style="font-size:11px; margin-left:6px;">' + esc(routeHint) + '</code>' : '')
                            + '</li>';
                    }).join('');
                    menuCards += '<div class="col-md-6"><div class="box box-success"><div class="box-header with-border">'
                        + '<h3 class="box-title"><i class="' + esc(mn.icon || 'fa fa-folder') + '"></i> ' + esc(mn.nama_menu) + '</h3></div>'
                        + '<div class="box-body"><ul style="list-style:none; padding-left:0; margin:0;">' + (subsHtml || '<li class="text-muted">Tidak ada submenu</li>') + '</ul></div>'
                        + '</div></div>';
                });
                menuCards += '</div>';
            } else {
                menuCards += '<div class="callout callout-info"><h4><i class="fa fa-info-circle"></i> Menu Role: ' + esc(roleObj.nama_role) + '</h4>'
                    + '<p>Role ini di SIMRS menggunakan dashboard langsung (<code>' + esc(roleObj.dashboard_url || 'content/') + '</code>) atau menu khusus profesi.</p></div>';
            }

            return '<div class="content-wrapper">'
                + '<section class="content-header"><h1>Simulasi Konteks Profesi: ' + esc(roleObj.nama_role) + ' <small>' + esc(acct.display_name || acct.display_label_uat || acct.acct_key) + '</small></h1></section>'
                + '<section class="content">'
                + (subLabel ? '<div class="alert alert-info"><i class="fa fa-mouse-pointer"></i> Anda mengklik submenu simulasi: <strong>' + esc(subLabel) + '</strong>. Halaman ini menampilkan peta akses profesi aktual dari SIMRS.</div>' : '')
                + '<div class="box box-solid" style="border-top:3px solid #00a65a;"><div class="box-body">'
                + '  <div class="row"><div class="col-md-12">'
                + '    <h4 style="margin-top:0;"><strong>' + esc(acct.display_name || acct.display_label_uat || acct.acct_key) + '</strong> <span class="label label-info">' + esc(acct.profesi || '-') + '</span></h4>'
                + '    <p style="margin-bottom:8px;">Role Aktif: <strong>' + esc(roleObj.nama_role) + '</strong> &bull; Mode Layout: <code>' + esc(this.getEffectiveLayoutMode()) + '</code> &bull; Skin: <code>' + esc(this.getEffectiveSkin()) + '</code></p>'
                + '    <p class="text-muted" style="margin-bottom:0;">Pada mode ini, menu di Sidebar/Topnav otomatis menyesuaikan hak akses role aktif seperti sistem SIMRS Jasmine sesungguhnya. Gunakan menu <strong>Hak Akses User / Beralih Role</strong> di bilah atas kanan untuk berpindah ke role lain.</p>'
                + '  </div></div>'
                + '</div></div>'
                + menuCards
                + '</section></div>';
        },

        renderForbidden403Page: function (extras) {
            var acct = this.getActiveAccount();
            var ex = extras || {};
            var isAdminAllowed = this._checkAdminAllowed(
                typeof ex.isAdminAllowed === 'boolean' ? ex.isAdminAllowed : undefined
            );
            var reqRoleDisplay = this._moduleKeywords.length
                ? this._moduleKeywords.join(' / ')
                : this.moduleNavTitle;

            return '<div class="content-wrapper"><section class="content" style="padding-top:40px;">'
                + '<div class="error-page" style="max-width:640px; margin:0 auto; background:#fff; padding:26px; border-radius:8px; border-top:4px solid #dd4b39; box-shadow:0 4px 14px rgba(0,0,0,0.08);">'
                + '  <h2 class="headline text-red" style="float:none; font-size:52px; margin:0 0 10px 0;"><i class="fa fa-ban"></i> 403</h2>'
                + '  <div class="error-content" style="margin-left:0;">'
                + '    <h3 style="margin-top:0;">Akses Ditolak: Bukan Pemegang Role ' + esc(this.moduleNavTitle) + '</h3>'
                + '    <p>Akun aktif (<strong>' + esc(acct ? (acct.display_name || acct.display_label_uat || acct.acct_key) : '-') + '</strong>) saat ini tidak memiliki role <code>' + esc(reqRoleDisplay) + '</code> maupun hak akses Developer Sandbox, sehingga gateway akses memblokir modul <strong>' + esc(this.moduleNavTitle) + '</strong>.</p>'
                + '    <div style="margin-top:16px; display:flex; gap:8px; flex-wrap:wrap;">'
                + '      <button type="button" class="btn btn-primary js-open-acct-picker"><i class="fa fa-users"></i> Pilih Akun Lain</button>'
                + (isAdminAllowed
                    ? '      <button type="button" class="btn btn-warning js-open-acct-settings"><i class="fa fa-cog"></i> Aktifkan Role di Pengaturan</button>'
                    : '')
                + '    </div>'
                + '  </div>'
                + '</div></section></div>';
        },

        openAccountPickerModal: function () {
            var $ = global.jQuery;
            if (!$) return;
            var self = this;
            var groups = {
                dokter: { title: 'Profesi Dokter (Mode Topnav Ungu)', items: [] },
                apoteker: { title: 'Profesi Apoteker &amp; Farmasi (Mode Sidebar Hijau)', items: [] },
                perawat: { title: 'Profesi Perawat &amp; Tenaga Kesehatan (Mode Sidebar Hijau)', items: [] },
                custom: { title: 'Akun Simulasi Kustom (Pengaturan Mandiri)', items: [] }
            };
            this.accounts.forEach(function (a) {
                var profLower = String(a.profesi || '').toLowerCase();
                if (a.is_custom) groups.custom.items.push(a);
                else if (a.is_dokter) groups.dokter.items.push(a);
                else if (profLower.indexOf('apoteker') !== -1 || profLower.indexOf('farmasi') !== -1) groups.apoteker.items.push(a);
                else groups.perawat.items.push(a);
            });

            var html = '<div class="alert alert-info" style="padding:8px 12px; font-size:12.5px; margin-bottom:14px;">'
                + '<i class="fa fa-user-md"></i> Seluruh <strong>' + esc(this.accounts.length) + ' akun uji</strong> di bawah menduplikasi struktur profesi, role ganda, unit dokter, dan pohon menu SIMRS asli (dengan identitas staf disamarkan <strong>0% PII</strong>).</div>';

            ['dokter', 'apoteker', 'perawat', 'custom'].forEach(function (gk) {
                var grp = groups[gk];
                if (!grp.items.length) return;
                html += '<h5 style="font-weight:700; color:#1e293b; border-bottom:1px solid #e2e8f0; padding-bottom:5px; margin:12px 0 8px;">' + grp.title + '</h5><div class="row">';
                grp.items.forEach(function (a) {
                    var isActive = (a.acct_key === self.activeAcctKey);
                    var profLow = String(a.profesi || '').toLowerCase();
                    var cls = a.is_developer
                        ? 'acct-dev'
                        : (a.is_dokter ? 'acct-dokter' : (profLow.indexOf('apoteker') !== -1 || profLow.indexOf('farmasi') !== -1 ? 'acct-apoteker' : 'acct-perawat'));
                    var rolesBadges = (a.roles || []).map(function (r) {
                        var isMod = self._moduleKeywords.length ? self._matchesModuleKeyword(r.nama_role) : true;
                        return '<span class="label ' + (isMod ? 'label-success' : 'label-default') + '" style="display:inline-block; margin:2px 3px 0 0; font-weight:normal;">' + esc(r.nama_role) + '</span>';
                    }).join('');
                    var unitBadges = (a.dokter_units || []).map(function (u) {
                        return '<span class="label label-info" style="display:inline-block; margin:2px 3px 0 0; font-weight:normal;">' + esc(u.nama_ruangan || u.nama_unit || '-') + '</span>';
                    }).join('');
                    html += '<div class="col-md-6">'
                        + '<div class="acct-card ' + cls + (isActive ? ' acct-active' : '') + ' js-pick-account" data-key="' + esc(a.acct_key) + '">'
                        + '  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">'
                        + '    <div style="display:flex; align-items:center; gap:9px;">'
                        + '      <img src="' + esc(a.avatar || (a.is_dokter ? 'assets/dokter.jpg' : 'assets/admin.jpg')) + '" style="width:36px; height:36px; border-radius:50%; object-fit:cover;" alt="Avatar">'
                        + '      <div><div style="font-weight:700; color:#0f172a; font-size:13px;">' + esc(a.display_name || a.display_label_uat || a.acct_key) + '</div>'
                        + '      <div style="font-size:11px; color:#475569;">Profesi: <strong>' + esc(a.profesi || '-') + '</strong> &bull; Mode: <code>' + esc(a.default_layout_mode || 'sidebar') + '</code></div></div>'
                        + '    </div>'
                        + (isActive ? '<span class="label label-primary">Aktif</span>' : '<button type="button" class="btn btn-xs btn-default">Pilih</button>')
                        + '  </div>'
                        + '  <div style="margin-top:7px;">' + rolesBadges + '</div>'
                        + (unitBadges ? '<div style="margin-top:4px;"><small class="text-muted">Unit: </small>' + unitBadges + '</div>' : '')
                        + '</div></div>';
                });
                html += '</div>';
            });

            this._ensureModalShell('modalAcctPicker', 'modalAcctPickerBody', '<i class="fa fa-users"></i> Pilih Akun &amp; Profesi Simulasi', '#0f172a');
            var $body = $('#modalAcctPickerBody');
            $body.html(html);
            $body.off('.uatacct').on('click.uatacct', '.js-pick-account', function () {
                var key = $(this).data('key');
                $('#modalAcctPicker').modal('hide');
                if (typeof self.onPickAccountCallback === 'function') {
                    self.onPickAccountCallback(key);
                } else {
                    self.selectAccount(key);
                }
            });
            $('#modalAcctPicker').modal('show');
        },

        openRoleSwitchModal: function () {
            var $ = global.jQuery;
            if (!$) return;
            var acct = this.getActiveAccount();
            if (!acct || acct.is_dokter || this.getEffectiveLayoutMode() === 'topnav') return;
            var self = this;
            var isAdminAllowed = this._checkAdminAllowed();
            var roles = acct.roles || [];
            var html = '<p style="font-size:13px;">Akun Aktif: <strong>' + esc(acct.display_name || acct.display_label_uat || acct.acct_key) + '</strong> (' + esc(acct.profesi || '-') + '). Pilih role yang ingin dijalankan (otomatis memperbarui menu &amp; layout sesuai profesi):</p>';
            if (!roles.length) {
                html += '<div class="alert alert-warning">Akun ini belum memiliki role.' + (isAdminAllowed ? ' Tambahkan role melalui menu Pengaturan Akun.' : '') + '</div>';
            } else {
                html += '<div class="list-group">';
                roles.forEach(function (r) {
                    var isCur = String(r.nama_role || '').toUpperCase() === String(self.activeRoleName || '').toUpperCase();
                    var menuCnt = (r.menus || []).length;
                    html += '<a href="#" class="list-group-item js-pick-role ' + (isCur ? 'active' : '') + '" data-role="' + esc(r.nama_role) + '">'
                        + '<div style="display:flex; justify-content:space-between; align-items:center;">'
                        + '  <div><strong><i class="fa fa-id-badge"></i> ' + esc(r.nama_role) + '</strong>'
                        + '  <div style="font-size:11.5px; opacity:0.85;">Layout: ' + esc(r.layout_type || 'sidebar') + ' &bull; Menu DB: ' + esc(menuCnt) + ' grup</div></div>'
                        + (isCur ? '<span class="badge">Aktif</span>' : '<span class="btn btn-xs btn-default">Masuk Role Ini</span>')
                        + '</div></a>';
                });
                html += '</div>';
            }
            this._ensureModalShell('modalRoleSwitch', 'modalRoleSwitchBody', '<i class="fa fa-exchange"></i> Beralih Role / Hak Akses Akun', '#1e3a8a');
            var $body = $('#modalRoleSwitchBody');
            $body.html(html);
            $body.off('.uatacct').on('click.uatacct', '.js-pick-role, .js-quick-pick-role', function (e) {
                e.preventDefault();
                var rName = $(this).data('role');
                $('#modalRoleSwitch').modal('hide');
                self.switchRole(rName);
            });
            $('#modalRoleSwitch').modal('show');
        },

        openSettingsModal: function (defaultTab) {
            if (!this._checkAdminAllowed()) {
                return false;
            }
            var $ = global.jQuery;
            if (!$) return false;
            this._ensureModalShell(
                'modalAcctSettings',
                'modalAcctSettingsBody',
                '<i class="fa fa-cogs"></i> Pengaturan Akun, Role, Mode Layout &amp; Menu Profesi (Mandiri)',
                '#0f766e',
                'width:95%; max-width:1050px;'
            );
            this._renderSettingsModalBody(defaultTab || 'tab_set_accts');
            $('#modalAcctSettings').modal('show');
            return true;
        },

        _renderSettingsModalBody: function (activeTabId) {
            if (!this._checkAdminAllowed()) return;
            var $ = global.jQuery;
            var self = this;
            var selectedKey = this._settingsSelectedAcctKey || this.activeAcctKey;
            var selAcct = this.accounts.find(function (a) { return a.acct_key === selectedKey; }) || this.accounts[0];
            if (selAcct) this._settingsSelectedAcctKey = selAcct.acct_key;

            var selectedRoleIdx = typeof this._settingsSelectedRoleIdx === 'number' ? this._settingsSelectedRoleIdx : 0;
            if (!this.roleCatalog[selectedRoleIdx]) selectedRoleIdx = 0;
            this._settingsSelectedRoleIdx = selectedRoleIdx;

            var acctRows = this.accounts.map(function (a) {
                var isCur = (a.acct_key === self.activeAcctKey);
                return '<tr>'
                    + '<td><strong>' + esc(a.display_name || a.display_label_uat || a.acct_key) + '</strong>' + (a.is_custom ? ' <span class="label label-warning">Kustom</span>' : '') + (isCur ? ' <span class="label label-primary">Dipakai</span>' : '') + '<br><small class="text-muted"><code>' + esc(a.demo_username || a.acct_key) + '</code> &bull; ID Sim: ' + esc(a.id_pegawai_sim || '-') + '</small></td>'
                    + '<td>' + esc(a.profesi || '-') + (a.is_dokter ? ' <span class="label label-purple" style="background:#605ca8;">Dokter</span>' : '') + (a.is_developer ? ' <span class="label label-warning">Dev</span>' : '') + '</td>'
                    + '<td><code>' + esc(a.default_layout_mode || 'sidebar') + '</code></td>'
                    + '<td>' + esc((a.roles || []).length) + ' role</td>'
                    + '<td style="white-space:nowrap;">'
                    + '  <button type="button" class="btn btn-xs btn-primary js-set-use-acct" data-key="' + esc(a.acct_key) + '" title="Pakai akun ini"><i class="fa fa-sign-in"></i></button> '
                    + '  <button type="button" class="btn btn-xs btn-info js-set-edit-acct" data-key="' + esc(a.acct_key) + '" title="Edit akun &amp; role"><i class="fa fa-edit"></i></button> '
                    + (a.is_custom ? '<button type="button" class="btn btn-xs btn-danger js-set-del-acct" data-key="' + esc(a.acct_key) + '" title="Hapus akun kustom"><i class="fa fa-trash"></i></button>' : '')
                    + '</td></tr>';
            }).join('');

            var roleCheckboxes = '';
            if (selAcct) {
                var ownedRoles = (selAcct.roles || []).map(function (r) { return String(r.nama_role || '').toUpperCase(); });
                roleCheckboxes = this.roleCatalog.map(function (rc) {
                    var chk = ownedRoles.indexOf(String(rc.nama_role || '').toUpperCase()) !== -1 ? 'checked' : '';
                    return '<label style="display:inline-block; margin:4px 10px 4px 0; padding:5px 9px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:4px; font-weight:normal; cursor:pointer;">'
                        + '<input type="checkbox" class="js-set-role-cb" value="' + esc(rc.nama_role) + '" ' + chk + '> '
                        + '<strong>' + esc(rc.nama_role) + '</strong> <small class="text-muted">(' + esc(rc.layout_type || 'sidebar') + ')</small></label>';
                }).join('');
            }

            var unitSet = {};
            if (selAcct) {
                (selAcct.dokter_units || []).forEach(function (u) { unitSet[Number(u.id_unit)] = true; });
            }

            var roleOptions = this.roleCatalog.map(function (rc, idx) {
                return '<option value="' + esc(idx) + '" ' + (idx === selectedRoleIdx ? 'selected' : '') + '>' + esc(rc.nama_role) + ' (' + esc(rc.layout_type || 'sidebar') + ')</option>';
            }).join('');

            var catRole = this.roleCatalog[selectedRoleIdx];
            var menuEditorHtml = '';
            if (catRole) {
                var menusList = catRole.menus || [];
                if (!menusList.length) {
                    menuEditorHtml = '<div class="alert alert-warning" style="padding:8px 12px;">Role <strong>' + esc(catRole.nama_role) + '</strong> belum memiliki grup menu DB. Tambahkan grup menu baru di bawah.</div>';
                } else {
                    menuEditorHtml = menusList.map(function (mn, mIdx) {
                        var subHtml = (mn.submenus || []).map(function (sb, sIdx) {
                            return '<div style="display:flex; justify-content:space-between; align-items:center; padding:4px 8px; border-bottom:1px solid #f1f5f9;">'
                                + '<span><i class="' + esc(sb.icon || 'fa fa-circle-o') + '"></i> ' + esc(sb.nama_sub_menu) + '</span>'
                                + '<button type="button" class="btn btn-xs btn-danger js-set-del-submenu" data-ridx="' + esc(selectedRoleIdx) + '" data-midx="' + esc(mIdx) + '" data-sidx="' + esc(sIdx) + '"><i class="fa fa-times"></i></button>'
                                + '</div>';
                        }).join('');
                        return '<div class="panel panel-default" style="margin-bottom:10px;">'
                            + '<div class="panel-heading" style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px;">'
                            + '  <strong><i class="' + esc(mn.icon || 'fa fa-folder') + '"></i> ' + esc(mn.nama_menu) + '</strong>'
                            + '  <div>'
                            + '    <button type="button" class="btn btn-xs btn-success js-set-add-submenu" data-ridx="' + esc(selectedRoleIdx) + '" data-midx="' + esc(mIdx) + '"><i class="fa fa-plus"></i> Submenu</button> '
                            + '    <button type="button" class="btn btn-xs btn-danger js-set-del-menu" data-ridx="' + esc(selectedRoleIdx) + '" data-midx="' + esc(mIdx) + '"><i class="fa fa-trash"></i></button>'
                            + '  </div>'
                            + '</div>'
                            + '<div class="panel-body" style="padding:4px 8px;">' + (subHtml || '<em class="text-muted" style="font-size:12px;">Belum ada submenu</em>') + '</div>'
                            + '</div>';
                    }).join('');
                }
            }

            var html = '<ul class="nav nav-tabs" id="tabsAcctSettings" style="margin-bottom:14px;">'
                + '<li class="' + (activeTabId === 'tab_set_accts' ? 'active' : '') + '"><a href="#tab_set_accts" data-toggle="tab"><i class="fa fa-users"></i> 1. Daftar Akun Simulasi</a></li>'
                + '<li class="' + (activeTabId === 'tab_set_roles' ? 'active' : '') + '"><a href="#tab_set_roles" data-toggle="tab"><i class="fa fa-id-card"></i> 2. Role, Mode &amp; Unit Profesi</a></li>'
                + '<li class="' + (activeTabId === 'tab_set_menus' ? 'active' : '') + '"><a href="#tab_set_menus" data-toggle="tab"><i class="fa fa-sitemap"></i> 3. Editor Menu &amp; Submenu Role</a></li>'
                + '</ul>'
                + '<div class="tab-content">'
                + '  <div class="tab-pane ' + (activeTabId === 'tab_set_accts' ? 'active' : '') + '" id="tab_set_accts">'
                + '    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">'
                + '      <span class="text-muted" style="font-size:12.5px;">Kelola seluruh akun uji lokal (tersimpan di <code>localStorage</code>).</span>'
                + '      <div>'
                + '        <button type="button" class="btn btn-xs btn-success js-set-new-acct"><i class="fa fa-user-plus"></i> Tambah Akun Simulasi Baru</button> '
                + '        <button type="button" class="btn btn-xs btn-warning js-set-reset-accts"><i class="fa fa-refresh"></i> Reset Akun ke Baseline DB</button>'
                + '      </div>'
                + '    </div>'
                + '    <div id="boxNewAcctForm" style="display:none; background:#f0fdf4; border:1px solid #86efac; padding:12px; border-radius:6px; margin-bottom:12px;">'
                + '      <h5 style="margin-top:0; font-weight:700;">Tambah Akun Simulasi Uji Mandiri</h5>'
                + '      <div class="row">'
                + '        <div class="col-md-4 form-group"><label>Nama Tampilan Uji</label><input type="text" id="newAcctName" class="form-control input-sm" placeholder="mis. Perawat / Petugas Uji"></div>'
                + '        <div class="col-md-3 form-group"><label>Profesi</label><select id="newAcctProfesi" class="form-control input-sm"><option value="Perawat">Perawat</option><option value="Dokter">Dokter</option><option value="Apoteker">Apoteker</option><option value="Psikologi">Psikologi</option><option value="Penunjang">Penunjang / Analis</option><option value="Administrasi">Administrasi (Non-Modul)</option></select></div>'
                + '        <div class="col-md-3 form-group"><label>Mode Layout Default</label><select id="newAcctLayout" class="form-control input-sm"><option value="sidebar">Sidebar (Hijau)</option><option value="topnav">Topnav (Ungu)</option></select></div>'
                + '        <div class="col-md-2 form-group"><label>Role Awal</label><select id="newAcctHasModRole" class="form-control input-sm"><option value="1">Dengan ' + esc(this.moduleNavTitle) + '</option><option value="0">Tanpa Role (Uji 403)</option></select></div>'
                + '      </div>'
                + '      <button type="button" class="btn btn-xs btn-success js-set-save-new-acct"><i class="fa fa-save"></i> Simpan Akun Baru</button> '
                + '      <button type="button" class="btn btn-xs btn-default js-set-cancel-new-acct">Batal</button>'
                + '    </div>'
                + '    <div class="table-responsive"><table class="table table-bordered table-condensed table-striped" style="font-size:12.5px;">'
                + '      <thead><tr class="bg-gray"><th>Nama &amp; ID Sim</th><th>Profesi</th><th>Layout</th><th>Role</th><th>Aksi</th></tr></thead>'
                + '      <tbody>' + acctRows + '</tbody></table></div>'
                + '  </div>'

                + '  <div class="tab-pane ' + (activeTabId === 'tab_set_roles' ? 'active' : '') + '" id="tab_set_roles">'
                + '    <div class="form-group"><label>Pilih Akun yang Diatur:</label>'
                + '      <select id="selSetAcctKey" class="form-control input-sm">'
                +          this.accounts.map(function (a) { return '<option value="' + esc(a.acct_key) + '" ' + (selAcct && a.acct_key === selAcct.acct_key ? 'selected' : '') + '>' + esc(a.display_name || a.display_label_uat || a.acct_key) + ' (' + esc(a.profesi || '-') + ')</option>'; }).join('')
                + '      </select></div>'
                + (selAcct ? (
                    '<div class="row">'
                    + '<div class="col-md-5 form-group"><label>Nama Tampilan (0% PII)</label><input type="text" id="editAcctDisplayName" class="form-control input-sm" value="' + esc(selAcct.display_name || selAcct.display_label_uat || '') + '"></div>'
                    + '<div class="col-md-3 form-group"><label>Profesi</label><input type="text" id="editAcctProfesi" class="form-control input-sm" value="' + esc(selAcct.profesi || '') + '"></div>'
                    + '<div class="col-md-2 form-group"><label>Mode Layout</label><select id="editAcctLayout" class="form-control input-sm"><option value="sidebar" ' + (selAcct.default_layout_mode === 'sidebar' ? 'selected' : '') + '>Sidebar</option><option value="topnav" ' + (selAcct.default_layout_mode === 'topnav' ? 'selected' : '') + '>Topnav</option></select></div>'
                    + '<div class="col-md-2 form-group"><label>Tipe</label><div class="checkbox" style="margin-top:4px;"><label><input type="checkbox" id="editAcctIsDokter" ' + (selAcct.is_dokter ? 'checked' : '') + '> Dokter</label></div></div>'
                    + '</div>'
                    + '<div class="form-group"><label>Role Terdaftar pada Akun Ini (lepas role modul untuk uji blokade 403):</label><div>' + roleCheckboxes + '</div></div>'
                    + '<div class="form-group"><label>Akses Unit Dokter (jika Dokter / Topnav):</label><div>'
                    + '  <label class="checkbox-inline"><input type="checkbox" class="js-set-dkt-unit" value="1" ' + (unitSet[1] ? 'checked' : '') + '> Rawat Jalan</label>'
                    + '  <label class="checkbox-inline"><input type="checkbox" class="js-set-dkt-unit" value="2" ' + (unitSet[2] ? 'checked' : '') + '> Rawat Inap</label>'
                    + '  <label class="checkbox-inline"><input type="checkbox" class="js-set-dkt-unit" value="3" ' + (unitSet[3] ? 'checked' : '') + '> IGD</label>'
                    + '</div></div>'
                    + '<button type="button" class="btn btn-sm btn-primary js-set-save-acct-roles"><i class="fa fa-save"></i> Terapkan Perubahan Akun &amp; Role</button>'
                ) : '')
                + '  </div>'

                + '  <div class="tab-pane ' + (activeTabId === 'tab_set_menus' ? 'active' : '') + '" id="tab_set_menus">'
                + '    <div class="row" style="margin-bottom:12px;">'
                + '      <div class="col-md-6"><label>Pilih Role yang Diatur Menunya:</label><select id="selSetRoleIdx" class="form-control input-sm">' + roleOptions + '</select></div>'
                + '      <div class="col-md-6" style="padding-top:22px;">'
                + '        <button type="button" class="btn btn-sm btn-success js-set-add-menu" data-ridx="' + esc(selectedRoleIdx) + '"><i class="fa fa-plus"></i> Tambah Grup Menu Baru</button>'
                + '      </div>'
                + '    </div>'
                +      menuEditorHtml
                + '  </div>'
                + '</div>';

            $('#modalAcctSettingsBody').html(html);
            this._bindSettingsModalEvents();
        },

        _bindSettingsModalEvents: function () {
            var $ = global.jQuery;
            if (!$) return;
            var self = this;
            var $body = $('#modalAcctSettingsBody');

            $body.off('.uatacct')
                .on('click.uatacct', '.js-set-use-acct', function () {
                    var k = $(this).data('key');
                    $('#modalAcctSettings').modal('hide');
                    self.selectAccount(k);
                })
                .on('click.uatacct', '.js-set-edit-acct', function () {
                    self._settingsSelectedAcctKey = $(this).data('key');
                    self._renderSettingsModalBody('tab_set_roles');
                })
                .on('click.uatacct', '.js-set-del-acct', function () {
                    var k = $(this).data('key');
                    self.accounts = self.accounts.filter(function (a) { return a.acct_key !== k; });
                    self._ensureValidSelection();
                    self._emitChange('settings_accounts');
                    self._renderSettingsModalBody('tab_set_accts');
                })
                .on('click.uatacct', '.js-set-new-acct', function () {
                    $('#boxNewAcctForm').slideToggle();
                })
                .on('click.uatacct', '.js-set-cancel-new-acct', function () {
                    $('#boxNewAcctForm').slideUp();
                })
                .on('click.uatacct', '.js-set-save-new-acct', function () {
                    var nm = $.trim($('#newAcctName').val());
                    if (!nm) { global.alert('Nama Tampilan Uji wajib diisi.'); return; }
                    var prof = $('#newAcctProfesi').val();
                    var lay = $('#newAcctLayout').val();
                    var hasMod = $('#newAcctHasModRole').val() === '1';
                    var isDkt = (prof === 'Dokter');
                    var maxId = 1000;
                    self.accounts.forEach(function (a) {
                        var idNum = Number(a.id_pegawai_sim || 0);
                        if (idNum > maxId) maxId = idNum;
                    });
                    var newRoles = [];
                    if (hasMod && self._moduleKeywords.length) {
                        var modCat = self.roleCatalog.find(function (r) { return self._matchesModuleKeyword(r.nama_role); });
                        if (modCat) newRoles.push(cloneJson(modCat, modCat));
                    }
                    if (!newRoles.length) {
                        var fallbackCat = self.roleCatalog.find(function (r) {
                            var nmRole = String(r.nama_role || '').toUpperCase();
                            return (!self._moduleKeywords.length || !self._matchesModuleKeyword(nmRole))
                                && (nmRole === 'NURSE STATION' || nmRole === 'APOTEK' || nmRole !== '');
                        }) || self.roleCatalog[0];
                        if (fallbackCat) newRoles.push(cloneJson(fallbackCat, fallbackCat));
                    }
                    var newKey = 'acct_custom_' + Date.now();
                    self.accounts.push({
                        acct_key: newKey,
                        id_pegawai_sim: maxId + 1,
                        demo_username: 'custom_' + (maxId + 1),
                        display_name: nm,
                        nick_name: nm.split(' ').slice(0, 2).join(' '),
                        profesi: prof,
                        profesi_badge: prof + (hasMod ? (' ' + self.moduleNavTitle) : ' Non-Modul'),
                        jabatan: prof + ' Simulasi',
                        jk: 'L',
                        is_dokter: isDkt,
                        is_developer: false,
                        is_multi_role: newRoles.length > 1,
                        role_utama: '',
                        default_active_role: newRoles[0] ? newRoles[0].nama_role : 'UNSET',
                        default_layout_mode: lay,
                        default_skin: lay === 'topnav' ? 'skin-purple' : 'skin-green',
                        default_landing_page: isDkt ? self.landingPageDokter : self.landingPageNonDokter,
                        avatar: isDkt ? 'assets/dokter.jpg' : 'assets/admin.jpg',
                        dokter_units: isDkt ? [{ id_unit: 3, nama_unit: 'Instalasi Gawat Darurat', id_ruangan: 19, nama_ruangan: 'IGD Jiwa' }] : [],
                        roles: newRoles,
                        is_custom: true
                    });
                    self._emitChange('settings_accounts');
                    self._renderSettingsModalBody('tab_set_accts');
                })
                .on('click.uatacct', '.js-set-reset-accts', function () {
                    self._emitChange('reset_accounts_baseline');
                    self._renderSettingsModalBody('tab_set_accts');
                })
                .on('change.uatacct', '#selSetAcctKey', function () {
                    self._settingsSelectedAcctKey = $(this).val();
                    self._renderSettingsModalBody('tab_set_roles');
                })
                .on('click.uatacct', '.js-set-save-acct-roles', function () {
                    var key = $('#selSetAcctKey').val();
                    var acct = self.accounts.find(function (a) { return a.acct_key === key; });
                    if (!acct) return;
                    acct.display_name = $.trim($('#editAcctDisplayName').val()) || acct.display_name;
                    acct.nick_name = acct.display_name.split(' ').slice(0, 2).join(' ');
                    acct.profesi = $.trim($('#editAcctProfesi').val()) || acct.profesi;
                    acct.default_layout_mode = $('#editAcctLayout').val();
                    acct.default_skin = acct.default_layout_mode === 'topnav' ? 'skin-purple' : 'skin-green';
                    acct.is_dokter = $('#editAcctIsDokter').is(':checked');
                    acct.avatar = acct.is_dokter ? 'assets/dokter.jpg' : 'assets/admin.jpg';

                    var chosenRoles = [];
                    $body.find('.js-set-role-cb:checked').each(function () {
                        var rName = $(this).val();
                        var cat = self.roleCatalog.find(function (rc) { return rc.nama_role === rName; });
                        if (cat) chosenRoles.push(cloneJson(cat, cat));
                    });
                    acct.roles = chosenRoles;
                    acct.is_multi_role = chosenRoles.length > 1;

                    var units = [];
                    $body.find('.js-set-dkt-unit:checked').each(function () {
                        var uid = Number($(this).val());
                        if (uid === 1) units.push({ id_unit: 1, nama_unit: 'Rawat Jalan', id_ruangan: 1, nama_ruangan: 'Poliklinik Psikiatri Dewasa' });
                        if (uid === 2) units.push({ id_unit: 2, nama_unit: 'Rawat Inap', id_ruangan: 15, nama_ruangan: 'Ruang Anggrek' });
                        if (uid === 3) units.push({ id_unit: 3, nama_unit: 'Instalasi Gawat Darurat', id_ruangan: 19, nama_ruangan: 'IGD Jiwa' });
                    });
                    acct.dokter_units = units;

                    self._ensureValidSelection();
                    self._emitChange('settings_accounts');
                    if (typeof global.Swal !== 'undefined' && typeof global.Swal.fire === 'function') {
                        global.Swal.fire({ icon: 'success', title: 'Tersimpan', text: 'Pengaturan akun & role telah diterapkan ke simulasi.', timer: 1300, showConfirmButton: false });
                    }
                    self._renderSettingsModalBody('tab_set_roles');
                })
                .on('change.uatacct', '#selSetRoleIdx', function () {
                    self._settingsSelectedRoleIdx = Number($(this).val());
                    self._renderSettingsModalBody('tab_set_menus');
                })
                .on('click.uatacct', '.js-set-add-menu', function () {
                    var ridx = Number($(this).data('ridx'));
                    var rc = self.roleCatalog[ridx];
                    if (!rc) return;
                    var nama = global.prompt('Nama Grup Menu Baru untuk role ' + rc.nama_role + ':');
                    if (!nama || !nama.trim()) return;
                    rc.menus = rc.menus || [];
                    rc.menus.push({ id_menu: Date.now(), nama_menu: nama.trim(), icon: 'fa fa-folder-open', submenus: [] });
                    self._syncCatalogMenusToAccounts(rc);
                    self._emitChange('settings_menus');
                    self._renderSettingsModalBody('tab_set_menus');
                })
                .on('click.uatacct', '.js-set-del-menu', function () {
                    var ridx = Number($(this).data('ridx'));
                    var midx = Number($(this).data('midx'));
                    var rc = self.roleCatalog[ridx];
                    if (!rc || !rc.menus) return;
                    rc.menus.splice(midx, 1);
                    self._syncCatalogMenusToAccounts(rc);
                    self._emitChange('settings_menus');
                    self._renderSettingsModalBody('tab_set_menus');
                })
                .on('click.uatacct', '.js-set-add-submenu', function () {
                    var ridx = Number($(this).data('ridx'));
                    var midx = Number($(this).data('midx'));
                    var rc = self.roleCatalog[ridx];
                    if (!rc || !rc.menus || !rc.menus[midx]) return;
                    var nama = global.prompt('Nama Submenu Baru:');
                    if (!nama || !nama.trim()) return;
                    rc.menus[midx].submenus = rc.menus[midx].submenus || [];
                    rc.menus[midx].submenus.push({ id_sub_menu: Date.now(), nama_sub_menu: nama.trim(), icon: 'fa fa-circle-o', folder: 'simulasi', class: 'Menu', method: 'index' });
                    self._syncCatalogMenusToAccounts(rc);
                    self._emitChange('settings_menus');
                    self._renderSettingsModalBody('tab_set_menus');
                })
                .on('click.uatacct', '.js-set-del-submenu', function () {
                    var ridx = Number($(this).data('ridx'));
                    var midx = Number($(this).data('midx'));
                    var sidx = Number($(this).data('sidx'));
                    var rc = self.roleCatalog[ridx];
                    if (!rc || !rc.menus || !rc.menus[midx] || !rc.menus[midx].submenus) return;
                    rc.menus[midx].submenus.splice(sidx, 1);
                    self._syncCatalogMenusToAccounts(rc);
                    self._emitChange('settings_menus');
                    self._renderSettingsModalBody('tab_set_menus');
                });
        },

        _syncCatalogMenusToAccounts: function (roleCatObj) {
            this.accounts.forEach(function (a) {
                (a.roles || []).forEach(function (r) {
                    if (r.nama_role === roleCatObj.nama_role) {
                        r.menus = cloneJson(roleCatObj.menus || [], []);
                    }
                });
            });
        }
    };

    global.SimrsUatAccountsEngine = SimrsUatAccountsEngine;
})(typeof window !== 'undefined' ? window : global);
