/**
 * app.js (V2) — Logic Duplikat UAT V2 CPPT Perawat SIMRS (Familiar Shell + Smart Split)
 * Cangkang menu vertikal Perawat (Ranap vs Rajal) + Smart Split Opsi A + Avatar SVG PPA + Filter PPA + Carry-Forward
 */
(function (global) {
  'use strict';

  var currentReg = 'REG-UAT-2026-001';
  var current_kategori_sak = 'JIWA';
  var unit_default_kategori_sak = 'JIWA';
  var has_confirmed_cross_sak = false;
  var save_method_cppt = 'add';
  var editing_cppt_id = null;
  var is_form_open = false;
  var is_sidebar_collapsed = false;
  var history_ppa_filter = 'ALL';
  var last_saved_cppt_id = null;
  var active_carry_from_id = null;

  function resolveDefaultSakByRuangan(pt) {
    if (!pt) return 'JIWA';
    if (pt.unit_jenis === 'NON_JIWA' || pt.unit_jenis === 'FISIK') return 'FISIK';
    if (pt.unit_jenis === 'JIWA') return 'JIWA';
    if (pt.default_kategori_sak === 'FISIK' || pt.default_kategori_sak === 'JIWA') {
      return pt.default_kategori_sak;
    }
    var txt = (String(pt.nama_ruangan || '') + ' ' + String(pt.role_unit || '')).toLowerCase();
    if (/non[\s-]*jiwa|penyakit dalam|anak|saraf|syaraf|gigi|umum|fisioterapi|bedah|kebidanan|fisik/.test(txt)) {
      return 'FISIK';
    }
    return 'JIWA';
  }
  global.resolveDefaultSakByRuangan = resolveDefaultSakByRuangan;

  // Mode tampilan (Default: Mode Poin; Versi Kalimat opsional di layar, otomatis saat cetak)
  var form_mode_kalimat = false;
  var history_mode_kalimat = false;

  // State pilihan SAK aktif
  var selected_sdki_ids = []; // array of integer id dari sb_sak_master_sdki_detail
  var sak_s_freeteks = '';
  var sak_o_freeteks = '';
  var slki_state = {}; // id_slki -> { durasi: 2, lt_ids: [], scores: { ind_id: { val: 5, label: 'Membaik' } } }
  var siki_state = {}; // id_siki -> { checked_ids: [], custom_instr: { det_id: '...' } }

  // Snapshots untuk tombol Batal modal
  var snapshot_s = null;
  var snapshot_o = null;
  var snapshot_p = null;

  // Modal filter & collapse state
  var filter_kat_s = 'ALL';
  var filter_kat_o = 'ALL';
  var active_plan_tab = 'slki';
  var collapsed_diag = { s: {}, o: {}, p: {} };
  var manual_override_search = { s: {}, o: {}, p: {} };

  // Penunjang orders attached ke draft CPPT (simulasi UAT)
  var penunjang_draft = {
    diagnosa_icd: [],
    asesmen_awal: '',
    resep: [],
    tindakan: [],
    lab: [],
    radiologi: [],
    fisioterapi: [],
    poli_lain: '',
    reqranap: ''
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hlText(text, query) {
    var raw = (text === null || text === undefined) ? '' : String(text);
    var q = (query === null || query === undefined) ? '' : String(query).trim();
    if (!q) return esc(raw);
    var reSafe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp(reSafe, 'gi');
    var out = '';
    var lastIdx = 0;
    var m;
    while ((m = re.exec(raw)) !== null) {
      if (m.index > lastIdx) out += esc(raw.slice(lastIdx, m.index));
      out += '<mark class="hl-match">' + esc(m[0]) + '</mark>';
      lastIdx = m.index + m[0].length;
      if (m[0].length === 0) break;
    }
    if (lastIdx < raw.length) out += esc(raw.slice(lastIdx));
    return out;
  }
  global.hlText = hlText;

  function isTidakTersedia(txt) {
    return /^\s*\(?tidak tersedia\)?\s*$/i.test(txt || '');
  }

  function getActiveDiagnoses() {
    return (global.SAK_MASTER_28 || []).filter(function (d) {
      return d.kategori_sak === current_kategori_sak;
    });
  }

  function getDiagById(idDiag) {
    var list = global.SAK_MASTER_28 || [];
    for (var i = 0; i < list.length; i++) {
      if (Number(list[i].id_diagnosa) === Number(idDiag)) return list[i];
    }
    return null;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function isValidYmd(y, m, d) {
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function formatDateOnlyIndo(val) {
    if (!val) return '-';
    var s = String(val).trim();
    if (!s) return '-';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
    var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return iso[3] + '/' + iso[2] + '/' + iso[1];
    return s;
  }

  function parseIndoDateToIso(val) {
    if (!val) return '';
    var s = String(val).trim();
    if (!s) return '';
    var dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) {
      var dd = parseInt(dmy[1], 10);
      var mm = parseInt(dmy[2], 10);
      var yyyy = parseInt(dmy[3], 10);
      if (!isValidYmd(yyyy, mm, dd)) return '';
      return yyyy + '-' + pad2(mm) + '-' + pad2(dd);
    }
    var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) {
      var iy = parseInt(iso[1], 10), im = parseInt(iso[2], 10), id = parseInt(iso[3], 10);
      return isValidYmd(iy, im, id) ? iso[1] + '-' + iso[2] + '-' + iso[3] : '';
    }
    return '';
  }

  function parseIndoDateTimeToParts(val) {
    if (!val) return null;
    var s = String(val).trim();
    var mDmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (mDmy) {
      var dd = parseInt(mDmy[1], 10);
      var mm = parseInt(mDmy[2], 10);
      var yyyy = parseInt(mDmy[3], 10);
      var hh = mDmy[4] !== undefined ? parseInt(mDmy[4], 10) : 0;
      var mi = mDmy[5] !== undefined ? parseInt(mDmy[5], 10) : 0;
      var ss = mDmy[6] !== undefined ? parseInt(mDmy[6], 10) : 0;
      if (!isValidYmd(yyyy, mm, dd) || hh < 0 || hh > 23 || mi < 0 || mi > 59 || ss < 0 || ss > 59) return null;
      var isoD = yyyy + '-' + pad2(mm) + '-' + pad2(dd);
      var hm = pad2(hh) + ':' + pad2(mi);
      var hms = hm + ':' + pad2(ss);
      return {
        isoDate: isoD,
        hm: hm,
        hms: hms,
        sql: isoD + ' ' + hms,
        localIso: isoD + 'T' + hm,
        indoDate: pad2(dd) + '/' + pad2(mm) + '/' + yyyy,
        indoDateTime: pad2(dd) + '/' + pad2(mm) + '/' + yyyy + ' ' + hm
      };
    }
    var mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if (mIso) {
      var iy = parseInt(mIso[1], 10), im = parseInt(mIso[2], 10), id = parseInt(mIso[3], 10);
      var ih = mIso[4] !== undefined ? parseInt(mIso[4], 10) : 0;
      var imi = mIso[5] !== undefined ? parseInt(mIso[5], 10) : 0;
      var iss = mIso[6] !== undefined ? parseInt(mIso[6], 10) : 0;
      if (!isValidYmd(iy, im, id) || ih < 0 || ih > 23 || imi < 0 || imi > 59 || iss < 0 || iss > 59) return null;
      var isoD2 = mIso[1] + '-' + mIso[2] + '-' + mIso[3];
      var hm2 = pad2(ih) + ':' + pad2(imi);
      var hms2 = hm2 + ':' + pad2(iss);
      return {
        isoDate: isoD2,
        hm: hm2,
        hms: hms2,
        sql: isoD2 + ' ' + hms2,
        localIso: isoD2 + 'T' + hm2,
        indoDate: mIso[3] + '/' + mIso[2] + '/' + mIso[1],
        indoDateTime: mIso[3] + '/' + mIso[2] + '/' + mIso[1] + ' ' + hm2
      };
    }
    return null;
  }

  function formatDatetimeLocalNow() {
    var d = new Date();
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function sqlDateFromLocalInput(val) {
    var parsed = parseIndoDateTimeToParts(val);
    if (parsed) return parsed.sql;
    return parseIndoDateTimeToParts(formatDatetimeLocalNow()).sql;
  }

  function localInputFromSql(sqlDt) {
    if (!sqlDt) return formatDatetimeLocalNow();
    var parsed = parseIndoDateTimeToParts(sqlDt);
    return parsed ? parsed.indoDateTime : formatDatetimeLocalNow();
  }

  function setIndoDateValue(inputId, val, includeTime) {
    var el = $(inputId);
    if (!el) return;
    var pickerEl = $(inputId + '_picker');
    var parsed = parseIndoDateTimeToParts(val);
    if (includeTime) {
      if (!parsed) parsed = parseIndoDateTimeToParts(formatDatetimeLocalNow());
      el.value = parsed.indoDateTime;
      if (pickerEl) pickerEl.value = parsed.localIso;
    } else {
      if (parsed) {
        el.value = parsed.indoDate;
        if (pickerEl) pickerEl.value = parsed.isoDate;
      } else {
        el.value = '';
        if (pickerEl) pickerEl.value = '';
      }
    }
  }

  global.openIdDatePicker = function (pickerId, textId, includeTime) {
    var picker = $(pickerId);
    var txt = $(textId);
    if (!picker) return;
    if (txt && txt.value) {
      var parsed = parseIndoDateTimeToParts(txt.value);
      if (parsed) {
        picker.value = includeTime ? parsed.localIso : parsed.isoDate;
      }
    }
    if (typeof picker.showPicker === 'function') {
      try {
        picker.showPicker();
        return;
      } catch (e) {}
    }
    picker.focus();
    picker.click();
  };

  global.syncPickerToIndoInput = function (pickerId, textId, includeTime) {
    var picker = $(pickerId);
    if (!picker || !picker.value) return;
    setIndoDateValue(textId, picker.value, includeTime);
    if (!includeTime && (textId === 'filter_tgl_mulai' || textId === 'filter_tgl_selesai')) {
      if (typeof global.load_cppt === 'function') global.load_cppt();
    }
  };

  global.onIndoDateTextChange = function (textId, pickerId, includeTime) {
    var txt = $(textId);
    if (!txt) return;
    var raw = (txt.value || '').trim();
    if (!raw) {
      var pEmpty = $(pickerId);
      if (pEmpty) pEmpty.value = '';
      return;
    }
    var parsed = parseIndoDateTimeToParts(raw);
    if (!parsed) {
      showUatToast('Format tanggal harus ' + (includeTime ? 'dd/mm/yyyy HH:mm' : 'dd/mm/yyyy') + '.', 'error');
      return;
    }
    txt.value = includeTime ? parsed.indoDateTime : parsed.indoDate;
    var picker = $(pickerId);
    if (picker) picker.value = includeTime ? parsed.localIso : parsed.isoDate;
  };

  function formatTglIndo(sqlDt) {
    if (!sqlDt) return '-';
    var p = String(sqlDt).trim().split(/[\sT]+/);
    var t = (p[1] || '').slice(0, 5);
    var dmy = (p[0] || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmy) return p[0] + (t ? ' ' + t + ' WIB' : '');
    var iso = (p[0] || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) return iso[3] + '/' + iso[2] + '/' + iso[1] + (t ? ' ' + t + ' WIB' : '');
    return sqlDt;
  }

  global.formatDateOnlyIndo = formatDateOnlyIndo;
  global.parseIndoDateToIso = parseIndoDateToIso;
  global.formatTglIndo = formatTglIndo;
  global.setIndoDateValue = setIndoDateValue;

  // =========================================================================
  // V2 AVATARS (SVG), SIDEBAR UNIT, SMART SPLIT, & PPA FILTER HELPERS
  // =========================================================================
  function getPatientAvatarSvg(jk) {
    var isF = (jk === 'P');
    return '<svg viewBox="0 0 64 64" aria-hidden="true">' +
      '<circle cx="32" cy="32" r="30" fill="' + (isF ? '#fce7f3' : '#dbeafe') + '"/>' +
      '<circle cx="32" cy="24" r="11" fill="' + (isF ? '#be185d' : '#1d4ed8') + '"/>' +
      '<path d="M13 55c2-11 11-16 19-16s17 5 19 16" fill="' + (isF ? '#db2777' : '#2563eb') + '"/>' +
    '</svg>';
  }

  function getPpaAvatarSvg(roleType) {
    if (roleType === 'PERAWAT') {
      return '<svg viewBox="0 0 48 48" aria-label="Avatar Perawat">' +
        '<circle cx="24" cy="24" r="22" fill="#dcfce7"/>' +
        '<path d="M15 11h18l-2 5H17z" fill="#ffffff" stroke="#00a65a" stroke-width="1.4"/>' +
        '<path d="M24 12.2v2.8M22.6 13.6h2.8" stroke="#00a65a" stroke-width="1.6" stroke-linecap="round"/>' +
        '<circle cx="24" cy="22.5" r="6.5" fill="#fbbf24"/>' +
        '<path d="M12 41c1.8-7.5 6.8-10.5 12-10.5s10.2 3 12 10.5" fill="#00a65a"/>' +
        '<path d="M21.5 30.8L24 35l2.5-4.2" fill="#ffffff"/>' +
      '</svg>';
    }
    if (roleType === 'APOTEKER') {
      return '<svg viewBox="0 0 48 48" aria-label="Avatar Apoteker">' +
        '<circle cx="24" cy="24" r="22" fill="#f3e8ff"/>' +
        '<circle cx="24" cy="19" r="6.5" fill="#fdba74"/>' +
        '<path d="M12 41c1.8-8 6.8-11 12-11s10.2 3 12 11" fill="#ffffff" stroke="#7c3aed" stroke-width="1.6"/>' +
        '<path d="M21 30l3 6 3-6" fill="#7c3aed"/>' +
        '<rect x="29" y="29" width="8" height="4" rx="2" transform="rotate(-35 33 31)" fill="#7c3aed"/>' +
      '</svg>';
    }
    return '<svg viewBox="0 0 48 48" aria-label="Avatar Dokter">' +
      '<circle cx="24" cy="24" r="22" fill="#dbeafe"/>' +
      '<circle cx="24" cy="18.5" r="6.5" fill="#fdba74"/>' +
      '<path d="M12 41c1.8-8 6.8-11 12-11s10.2 3 12 11" fill="#ffffff" stroke="#2563eb" stroke-width="1.6"/>' +
      '<path d="M18.5 29.5c0 4 2.5 6.5 5.5 6.5s5.5-2.5 5.5-6.5" fill="none" stroke="#1d4ed8" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="24" cy="36.5" r="2" fill="#2563eb"/>' +
    '</svg>';
  }

  function classifyCpptRole(cppt) {
    if (!cppt) return 'DOKTER';
    var ref = String(cppt.ref || '').toLowerCase();
    var prof = String(cppt.nama_profesi || '').toLowerCase();
    if (ref === 'pr' || prof.indexOf('perawat') !== -1) return 'PERAWAT';
    if (ref === 'apt' || prof.indexOf('apoteker') !== -1 || prof.indexOf('farmasi') !== -1) return 'APOTEKER';
    return 'DOKTER';
  }

  var RANAP_MENUS = [
    { id: 'ranap_edukasi', label: 'Edukasi Pasien', icon: '&#128214;', desc: 'Submenu Edukasi Pasien Rawat Inap (konteks navigasi Perawat Ranap).' },
    { id: 'ranap_monev', label: 'Monitor dan Evaluasi Pasien', icon: '&#128147;', desc: 'Submenu Monitoring & Evaluasi TTV / kondisi harian Rawat Inap.' },
    { id: 'ranap_tindakan', label: 'Tindakan', icon: '&#10004;', desc: 'Submenu Tindakan Keperawatan Rawat Inap.' },
    { id: 'ranap_jatuh', label: 'Pencegahan Resiko Jatuh', icon: '&#128737;', desc: 'Submenu Penilaian & Pencegahan Risiko Jatuh.' },
    { id: 'ranap_rohani', label: 'Permintaan Pelayanan Kerohanian', icon: '&#9829;', desc: 'Submenu Permintaan Pelayanan Kerohanian Pasien.' },
    { id: 'ranap_kaji_awal', label: 'Kaji Awal Keperawatan', icon: '&#129658;', desc: 'Submenu Pengkajian Awal Keperawatan Rawat Inap.' },
    { id: 'ranap_ews', label: 'EWS (IGD)', icon: '&#128200;', desc: 'Submenu Early Warning Score (EWS).' },
    { id: 'ranap_handover', label: 'Formulir Hand Over Shift', icon: '&#8644;', desc: 'Submenu Serah Terima Shift (SBAR) antar jaga perawat.' },
    { id: 'tab_cppt_perawat', label: 'Catatan Perkembangan Pasien Terintegrasi', icon: '&#128221;', isCppt: true },
    { id: 'ranap_pindah', label: 'History Pindah Ruangan', icon: '&#128682;', desc: 'Submenu Riwayat Pindah Kamar / Ruangan Rawat Inap.' },
    { id: 'ranap_cpo', label: 'Catatan Pemberian Obat', icon: '&#128138;', desc: 'Submenu Catatan Pemberian Obat (CPO) Rawat Inap.' }
  ];

  var RAJAL_MENUS = [
    { id: 'rajal_edukasi', label: 'EDUKASI PASIEN', icon: '&#128214;', desc: 'Tab Edukasi Pasien Nurse Station Poliklinik.' },
    { id: 'tab_cppt_perawat', label: 'CPPT', icon: '&#128221;', isCppt: true },
    { id: 'rajal_pengkajian', label: 'PENGKAJIAN AWAL KEPERAWATAN', icon: '&#129658;', desc: 'Tab Pengkajian Awal Keperawatan Poliklinik.' },
    { id: 'rajal_pelayanan', label: 'PELAYANAN', icon: '&#128196;', desc: 'Tab Pelayanan / Tindakan Keperawatan Poliklinik.' },
    { id: 'rajal_req_lab', label: 'REQ LAB', icon: '&#129514;', highlight: true, desc: 'Tab terpisah Request Lab di Nurse Station (tampil di luar form CPPT; tata kelola Standing Order & verifikasi DPJP sedang dikonfirmasikan pada KRS-01 & KRS-16).' },
    { id: 'rajal_alergi', label: 'ALERGI', icon: '&#9888;', desc: 'Tab Catatan Riwayat Alergi Pasien.' },
    { id: 'rajal_ganti_dokter', label: 'GANTI DOKTER', icon: '&#128260;', highlight: true, desc: 'Tab Ganti Dokter DPJP di Nurse Station (hak akses operasional berbasis SPO internal RS pada KRS-16).' }
  ];

  var EXTRA_TAB_META = {
    ranap_gizi: {
      label: 'CPPT / Catatan Gizi Rawat Inap',
      desc: 'Tab Gizi pada panel Perawat | Gizi Rawat Inap SIMRS asli. Tahap uji coba V2 berfokus pada fitur CPPT Perawat SAK 3S.'
    }
  };

  function findContextTabMeta(tabId) {
    var all = RANAP_MENUS.concat(RAJAL_MENUS);
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === tabId) return all[i];
    }
    return EXTRA_TAB_META[tabId] || null;
  }

  function renderUnitSidebar(pt) {
    var isRanap = (pt && pt.layanan_tipe === 'RANAP');
    var topBar = $('v2_ranap_top_bar');
    if (topBar) topBar.style.display = isRanap ? 'flex' : 'none';

    var sideTitle = $('v2_sidebar_title');
    if (sideTitle) sideTitle.textContent = isRanap ? 'Menu Perawat Rawat Inap' : 'Menu Nurse Station Rajal';

    var nav = $('v2_side_nav');
    if (!nav) return;
    var items = isRanap ? RANAP_MENUS : RAJAL_MENUS;
    nav.innerHTML = items.map(function (it) {
      var cls = (it.isCppt ? 'active' : '') + (it.highlight ? ' is-highlight' : '');
      return '<li class="' + cls.trim() + '" data-tab-id="' + esc(it.id) + '">' +
        '<a onclick="window.switchContextTab(\'' + esc(it.id) + '\')">' +
          '<span class="v2-side-ico">' + it.icon + '</span>' +
          '<span>' + esc(it.label) + '</span>' +
        '</a>' +
      '</li>';
    }).join('');
  }

  function applyShellLayoutState() {
    var grid = $('v2_cppt_grid');
    var btnToggle = $('btn_toggle_cppt_form');
    var shellBody = $('v2_shell_body');
    var btnSidebar = $('btn_toggle_v2_sidebar');

    if (grid) {
      if (is_form_open) grid.classList.add('is-split');
      else grid.classList.remove('is-split');
    }
    if (btnToggle) {
      if (is_form_open) {
        btnToggle.className = 'btn btn-sm btn-danger btn-v2-hdr';
        btnToggle.textContent = '× Tutup Form';
      } else {
        btnToggle.className = 'btn btn-sm btn-primary btn-v2-hdr';
        btnToggle.textContent = '+ Tambah';
      }
    }
    if (shellBody) {
      if (is_sidebar_collapsed) shellBody.classList.add('sidebar-collapsed');
      else shellBody.classList.remove('sidebar-collapsed');
    }
    if (btnSidebar) {
      btnSidebar.style.display = is_sidebar_collapsed ? 'inline-flex' : 'none';
    }
  }

  global.setFormPanelOpen = function (open, opts) {
    is_form_open = !!open;
    if (is_form_open) {
      is_sidebar_collapsed = true;
    } else if (!opts || !opts.keepSidebarState) {
      is_sidebar_collapsed = false;
    }
    applyShellLayoutState();
  };

  global.closeFormPanel = function () {
    if (save_method_cppt === 'edit' || active_carry_from_id) {
      resetFormCppt(false);
    }
    global.setFormPanelOpen(false);
  };

  global.toggleFormPanel = function () {
    if (is_form_open) {
      global.closeFormPanel();
      return;
    }
    resetFormCppt(true);
    global.setFormPanelOpen(true);
    var sc = $('form_cppt_scroll_area');
    if (sc && typeof sc.scrollTo === 'function') sc.scrollTo({ top: 0, behavior: 'smooth' });
  };

  global.toggleV2Sidebar = function () {
    is_sidebar_collapsed = !is_sidebar_collapsed;
    applyShellLayoutState();
  };

  global.cancelEditCppt = function () {
    resetFormCppt(false);
    global.setFormPanelOpen(false);
  };

  // =========================================================================
  // PATIENT & CONTEXT RENDERING
  // =========================================================================
  function renderPatientSelectorAndInfo() {
    var pts = global.UatCpptAdapter.getPatients();
    var sel = $('uat_patient_select');
    if (sel) {
      sel.innerHTML = pts.map(function (pt) {
        var defKat = resolveDefaultSakByRuangan(pt);
        return '<option value="' + esc(pt.no_reg) + '"' + (pt.no_reg === currentReg ? ' selected' : '') + '>' +
               esc(pt.nama_pasien) + ' — ' + esc(pt.nama_ruangan) + ' [Default: SAK ' + esc(defKat) + ']</option>';
      }).join('');
    }
    var pt = global.UatCpptAdapter.getPatientByReg(currentReg);
    var ptDefSak = resolveDefaultSakByRuangan(pt);
    var ptDefBadge = '<span class="badge ' + (ptDefSak === 'JIWA' ? 'bg-blue' : 'bg-yellow') + '" style="margin-left:6px; font-size:10.5px;">Default: SAK ' + esc(ptDefSak) + '</span>';
    $('hdr_patient_name').textContent = pt.nama_pasien;
    $('info_pasien_card').innerHTML =
      '<div class="patient-grid">' +
        '<div>' +
          '<div class="widget-user-header">' +
            '<div class="v2-patient-avatar">' + getPatientAvatarSvg(pt.jk) + '</div>' +
            '<div><h3 class="patient-name">' + esc(pt.nama_pasien) + '</h3><p class="patient-rm">No. RM: <b>' + esc(pt.no_rm) + '</b> | Reg: ' + esc(pt.no_reg) + '</p></div>' +
          '</div>' +
          '<div class="patient-kv"><span class="k">Tempat, Tanggal Lahir : </span><span class="v">' + esc(pt.tempat_lahir) + ', ' + esc(formatDateOnlyIndo(pt.tgl_lahir)) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Umur : </span><span class="v">' + esc(pt.umur) + '</span></div>' +
        '</div>' +
        '<div>' +
          '<div class="patient-kv"><span class="k">Agama : </span><span class="v">' + esc(pt.agama) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Jenis Kelamin : </span><span class="v">' + (pt.jk === 'L' ? 'Laki-laki' : 'Perempuan') + '</span></div>' +
          '<div class="patient-kv"><span class="k">Golongan Darah : </span><span class="v">' + esc(pt.gol_darah) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Status Perkawinan : </span><span class="v">' + esc(pt.status_merital) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Pekerjaan : </span><span class="v">' + esc(pt.pekerjaan) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Alamat : </span><span class="v">' + esc(pt.alamat) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Nama Ibu Kandung : </span><span class="v">' + esc(pt.nama_ibu_kandung) + '</span></div>' +
        '</div>' +
        '<div>' +
          '<div class="patient-kv"><span class="k">Tanggal Daftar : </span><span class="v">' + esc(pt.tgl_daftar_indo || '-') + '</span></div>' +
          '<div class="patient-kv"><span class="k">Jenis Pasien : </span><span class="v">' + esc(pt.jenis_pasien) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Cara Bayar : </span><span class="v">' + esc(pt.cara_bayar) + '</span></div>' +
          '<div class="patient-kv"><span class="k">Ruangan : </span><span class="v">' + esc(pt.nama_ruangan) + ptDefBadge + '</span></div>' +
          '<div class="patient-kv"><span class="k">Unit/Role Perawat : </span><span class="v">' + esc(pt.role_unit || pt.nama_perawat || 'Perawat') + '</span></div>' +
          '<div class="patient-kv"><span class="k">Dokter DPJP : </span><span class="v2-doctor-pill">' + esc(pt.nama_dokter) + '</span></div>' +
        '</div>' +
      '</div>';

    if ($('hdr_ruangan_tab')) $('hdr_ruangan_tab').textContent = pt.nama_ruangan;
    if ($('v2_hdr_unit_pill')) $('v2_hdr_unit_pill').textContent = '• ' + pt.nama_ruangan;
    $('cppt_nama_dokter').value = pt.nama_perawat;
    $('cppt_no_rm').value = pt.no_rm;
    $('cppt_no_reg').value = pt.no_reg;
    setIndoDateValue('cppt_tgl_perawatan', formatDatetimeLocalNow(), true);
    renderUnitSidebar(pt);
  }

  global.onChangeUatPatient = function (noReg) {
    currentReg = noReg;
    var pt = global.UatCpptAdapter.getPatientByReg(noReg);
    unit_default_kategori_sak = resolveDefaultSakByRuangan(pt);
    has_confirmed_cross_sak = false;
    history_ppa_filter = 'ALL';
    last_saved_cppt_id = null;
    active_carry_from_id = null;
    global.setFormPanelOpen(false);
    renderPatientSelectorAndInfo();
    resetFormCppt(false);
    global.switchKategoriSak(unit_default_kategori_sak, true);
    global.returnToCpptMenu();
    load_cppt();
  };

  global.switchContextTab = function (tabId, label, extraNote) {
    var meta = findContextTabMeta(tabId);
    var resolvedLabel = label || (meta ? meta.label : tabId);
    var resolvedNote = extraNote || (meta && meta.desc ? meta.desc : 'Ditampilkan sebagai cangkang navigasi Perawat SIMRS asli agar alur penempatan menu terasa familier saat UAT. Tahap uji coba V2 berfokus pada fitur CPPT Perawat SAK 3S.');
    document.querySelectorAll('#v2_side_nav li').forEach(function (li) {
      if (li.getAttribute('data-tab-id') === tabId) li.classList.add('active');
      else li.classList.remove('active');
    });
    if ($('tab_ranap_perawat')) $('tab_ranap_perawat').classList.toggle('active', tabId !== 'ranap_gizi');
    if ($('tab_ranap_gizi')) $('tab_ranap_gizi').classList.toggle('active', tabId === 'ranap_gizi');
    var notice = $('uat_other_tab_notice');
    var ws = $('cppt_perawat_workspace');
    if (tabId === 'tab_cppt_perawat') {
      if (notice) notice.style.display = 'none';
      if (ws) ws.style.display = '';
    } else {
      if (notice) notice.style.display = 'block';
      if (ws) ws.style.display = 'none';
      if ($('uat_other_tab_name')) $('uat_other_tab_name').textContent = resolvedLabel;
      if ($('uat_other_tab_desc')) $('uat_other_tab_desc').textContent = resolvedNote;
    }
  };

  global.returnToCpptMenu = function () {
    global.switchContextTab('tab_cppt_perawat');
  };

  function getSelectedCountsByKategori(sideOpt) {
    var fisik = 0;
    var jiwa = 0;
    (global.SAK_MASTER_28 || []).forEach(function (d) {
      (d.sdki_detail || []).forEach(function (det) {
        if (sideOpt && !isItemForSide(det, sideOpt.toUpperCase())) return;
        if (isTidakTersedia(det.item)) return;
        if (selected_sdki_ids.indexOf(det.id) !== -1) {
          if (d.kategori_sak === 'JIWA') jiwa++;
          else fisik++;
        }
      });
    });
    return { total: fisik + jiwa, fisik: fisik, jiwa: jiwa };
  }

  function applySakThemeToModals(kat) {
    var isJiwa = (kat === 'JIWA');
    var themeCls = isJiwa ? 'sak-theme-jiwa' : 'sak-theme-fisik';
    var label = isJiwa ? 'SAK JIWA' : 'SAK FISIK';
    var cnt = getActiveDiagnoses().length;
    var unitNote = (kat === unit_default_kategori_sak)
      ? 'Default Unit: SAK ' + unit_default_kategori_sak
      : 'Lintas Default Unit (Default: SAK ' + unit_default_kategori_sak + ')';
    var bannerText = isJiwa
      ? 'Mode Aktif: SAK JIWA (' + cnt + ' Diagnosis Jiwa PPNI) • ' + unitNote
      : 'Mode Aktif: SAK FISIK (' + cnt + ' Diagnosis Fisik/Umum PPNI) • ' + unitNote;

    ['modal_sak_s', 'modal_sak_o', 'modal_sak_p'].forEach(function (id) {
      var m = $(id);
      if (!m) return;
      m.classList.remove('sak-theme-fisik', 'sak-theme-jiwa');
      m.classList.add(themeCls);
    });

    ['s', 'o'].forEach(function (side) {
      var pill = $('badge_sak_mode_' + side);
      if (pill) pill.textContent = label;
      var txtEl = $('banner_sak_text_' + side);
      if (txtEl) txtEl.textContent = bannerText;
      var bf = $('modal_' + side + '_btn_fisik');
      var bj = $('modal_' + side + '_btn_jiwa');
      if (bf) bf.className = !isJiwa ? 'btn btn-xs btn-warning active' : 'btn btn-xs btn-default';
      if (bj) bj.className = isJiwa ? 'btn btn-xs btn-primary active' : 'btn btn-xs btn-default';
    });

    var inf = computeInferredDiagnoses();
    var allInf = inf.prioritas.concat(inf.tambahan);
    var infF = allInf.filter(function (e) { return e.diag.kategori_sak === 'FISIK'; }).length;
    var infJ = allInf.filter(function (e) { return e.diag.kategori_sak === 'JIWA'; }).length;
    var pillP = $('badge_sak_mode_p');
    var banP = $('banner_sak_mode_p');
    if (infF > 0 && infJ > 0) {
      if (pillP) pillP.textContent = 'CAMPURAN FISIK + JIWA';
      if (banP) banP.innerHTML = '<span>Mode Gabungan Aktif: ' + infF + ' Diagnosis SAK FISIK + ' + infJ + ' Diagnosis SAK JIWA</span>';
    } else {
      if (pillP) pillP.textContent = label;
      if (banP) banP.innerHTML = '<span>' + esc(bannerText) + '</span>';
    }
    var formBadge = $('v2_form_sak_badge');
    if (formBadge) {
      formBadge.className = 'badge ' + (isJiwa ? 'bg-blue' : 'bg-yellow');
      formBadge.textContent = label + (kat !== unit_default_kategori_sak ? ' (Lintas Unit)' : ' (Default)');
    }
  }

  // =========================================================================
  // SWITCHER SAK FISIK <-> SAK JIWA (NON-DESTRUKTIF + KONFIRMASI 1X LINTAS JENIS)
  // =========================================================================
  global.switchKategoriSak = function (kat, silent) {
    var target = (kat === 'JIWA') ? 'JIWA' : 'FISIK';
    if (!silent && target !== current_kategori_sak && !has_confirmed_cross_sak) {
      var confirmMsg = (current_kategori_sak === 'JIWA' && target === 'FISIK')
        ? 'Unit/Ruangan pasien ini secara default menggunakan SAK JIWA.\n\nApakah Anda ingin membuka daftar SAK FISIK (Non-Jiwa)?\n(Pemberitahuan ini hanya muncul 1 kali pada sesi pengisian ini; item yang sudah dicentang tetap aman tersimpan.)'
        : 'Unit/Ruangan pasien ini secara default menggunakan SAK FISIK (Non-Jiwa).\n\nApakah Anda ingin membuka daftar SAK JIWA?\n(Pemberitahuan ini hanya muncul 1 kali pada sesi pengisian ini; item yang sudah dicentang tetap aman tersimpan.)';
      if (typeof global.confirm === 'function' && !global.confirm(confirmMsg)) {
        return false;
      }
      has_confirmed_cross_sak = true;
    }
    current_kategori_sak = target;
    var btnF = $('btn_toggle_sak_fisik');
    var btnJ = $('btn_toggle_sak_jiwa');
    if (current_kategori_sak === 'FISIK') {
      if (btnF) btnF.className = 'btn btn-sm btn-sak-toggle btn-warning active';
      if (btnJ) btnJ.className = 'btn btn-sm btn-sak-toggle btn-default';
    } else {
      if (btnJ) btnJ.className = 'btn btn-sm btn-sak-toggle btn-primary active';
      if (btnF) btnF.className = 'btn btn-sm btn-sak-toggle btn-default';
    }
    applySakThemeToModals(current_kategori_sak);
    var ms = $('modal_sak_s');
    var mo = $('modal_sak_o');
    if (ms && ms.classList && ms.classList.contains('open')) renderSakDetailModal('s');
    if (mo && mo.classList && mo.classList.contains('open')) renderSakDetailModal('o');
    return true;
  };

  // =========================================================================
  // MODAL SAK S & SAK O (WITH READ-ONLY "Tidak tersedia" & FREE-TEXT)
  // =========================================================================
  function isItemForSide(det, side) {
    // side 'S': Mayor Subjektif, Minor Subjektif, Penyebab/Fisiologis/Psikologis/Situasional/Faktor Mekanis/Faktor Risiko
    // side 'O': Mayor Objektif, Minor Objektif, Kondisi Klinis Terkait (+ Penyebab/FR jika user buka dari O juga opsional - pisahkan jelas agar intuitif)
    if (side === 'S') {
      if (det.kategori === 'Mayor' || det.kategori === 'Minor') return det.jenis === 'Subjektif';
      return ['Penyebab', 'Fisiologis', 'Psikologis', 'Situasional', 'Faktor Mekanis', 'Faktor Ekonomi', 'Faktor Lingkungan', 'Faktor Risiko'].indexOf(det.kategori) !== -1;
    } else {
      if (det.kategori === 'Mayor' || det.kategori === 'Minor') return det.jenis === 'Objektif';
      return det.kategori === 'Kondisi Klinis Terkait';
    }
  }

  function matchCategoryFilter(det, flt) {
    if (flt === 'ALL') return true;
    if (flt === 'Mayor') return det.kategori === 'Mayor';
    if (flt === 'Minor') return det.kategori === 'Minor';
    if (flt === 'Etiologi') return ['Penyebab', 'Fisiologis', 'Psikologis', 'Situasional', 'Faktor Mekanis', 'Faktor Ekonomi', 'Faktor Lingkungan', 'Faktor Risiko'].indexOf(det.kategori) !== -1;
    if (flt === 'Kondisi') return det.kategori === 'Kondisi Klinis Terkait';
    return true;
  }

  function isDiagCollapsed(side, diagId, hasQuery) {
    if (hasQuery && !manual_override_search[side][diagId]) return false;
    return !!collapsed_diag[side][diagId];
  }

  function renderSakDetailModal(side) {
    var container = $('container_list_sak_' + side);
    var prevScroll = container ? container.scrollTop : 0;
    var diags = getActiveDiagnoses();
    var qRaw = ($('search_sak_' + side).value) || '';
    var q = qRaw.trim().toLowerCase();
    var hasQuery = q.length > 0;
    var flt = side === 's' ? filter_kat_s : filter_kat_o;
    var sideUpper = side.toUpperCase();
    var html = '';

    diags.forEach(function (diag) {
      var list = (diag.sdki_detail || []).filter(function (det) {
        if (!isItemForSide(det, sideUpper)) return false;
        if (!matchCategoryFilter(det, flt)) return false;
        if (q) {
          var hay = (diag.kode_sdki + ' ' + diag.nama_diagnosa + ' ' + det.kategori + ' ' + (det.jenis || '') + ' ' + det.item).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });
      if (!list.length) return;

      // Kelompokkan berdasarkan kategori + subjenis
      var byCat = {};
      list.forEach(function (det) {
        var key = det.kategori + (det.jenis ? ' (' + det.jenis + ')' : '');
        if (!byCat[key]) byCat[key] = [];
        byCat[key].push(det);
      });

      var diagSelCount = list.filter(function (det) {
        return !isTidakTersedia(det.item) && selected_sdki_ids.indexOf(det.id) !== -1;
      }).length;
      var diagCollapsed = isDiagCollapsed(side, diag.id_diagnosa, hasQuery);

      var bodyHtml = '';
      Object.keys(byCat).forEach(function (catLbl) {
        bodyHtml += '<div class="sak-subcat-label">' + hlText(catLbl, qRaw) + ' <small style="font-weight:600; color:#64748b;">(' + byCat[catLbl].length + ')</small></div>';
        byCat[catLbl].forEach(function (det) {
          if (isTidakTersedia(det.item)) {
            bodyHtml += '<div class="sak-readonly-row">&#9432; ' + hlText(det.item, qRaw) + ' (keterangan buku PPNI &mdash; tanpa input checkbox)</div>';
          } else {
            var checked = selected_sdki_ids.indexOf(det.id) !== -1;
            bodyHtml +=
              '<label class="sak-check-row">' +
                '<input type="checkbox" class="chk-sak-' + side + '" value="' + det.id + '" data-diagid="' + diag.id_diagnosa + '"' + (checked ? ' checked' : '') + ' onchange="window.onToggleSakCheckbox(' + det.id + ', this.checked, \'' + side + '\', ' + diag.id_diagnosa + ')">' +
                '<span>' + hlText(det.item, qRaw) + '</span>' +
              '</label>';
          }
        });
      });

      html +=
        '<div class="sak-group-card">' +
          '<div class="sak-group-title" onclick="window.toggleSakDiagCollapse(\'' + side + '\',' + diag.id_diagnosa + ')">' +
            '<span>' + hlText(diag.kode_sdki + ' — ' + diag.nama_diagnosa, qRaw) + '</span>' +
            '<span class="sak-hdr-right">' +
              '<span class="badge bg-gray">' + list.length + ' item</span>' +
              '<span class="badge bg-green" id="diag_sel_badge_' + side + '_' + diag.id_diagnosa + '" style="' + (diagSelCount ? '' : 'display:none;') + '">' + diagSelCount + ' terpilih</span>' +
              '<span class="badge ' + (diag.jenis_diagnosis === 'Risiko' ? 'bg-yellow' : 'bg-blue') + '">' + esc(diag.jenis_diagnosis) + '</span>' +
              '<button type="button" class="btn-collapse-toggle" onclick="event.stopPropagation(); window.toggleSakDiagCollapse(\'' + side + '\',' + diag.id_diagnosa + ')">' + (diagCollapsed ? '+ Expand' : '&minus; Minimize') + '</button>' +
            '</span>' +
          '</div>' +
          '<div class="sak-group-body' + (diagCollapsed ? ' is-collapsed' : '') + '">' + bodyHtml + '</div>' +
        '</div>';
    });

    if (!html) {
      html = '<div class="callout-info">Tidak ada item SDKI ' + (sideUpper === 'S' ? 'Subjektif' : 'Objektif') + ' yang cocok dengan kata kunci/filter pada kategori SAK ' + esc(current_kategori_sak) + '.</div>';
    }
    container.innerHTML = html;
    container.scrollTop = prevScroll;
    updateSelectedCountInfo(side);
  }

  function updateCardSelectionBadge(side, diagId) {
    var badge = $('diag_sel_badge_' + side + '_' + diagId);
    if (!badge) return;
    var diag = getDiagById(diagId);
    if (!diag) return;
    var cnt = (diag.sdki_detail || []).filter(function (det) {
      return isItemForSide(det, side.toUpperCase()) && !isTidakTersedia(det.item) && selected_sdki_ids.indexOf(det.id) !== -1;
    }).length;
    badge.textContent = cnt + ' terpilih';
    badge.style.display = cnt > 0 ? '' : 'none';
  }

  function updateSelectedCountInfo(side) {
    var c = getSelectedCountsByKategori(side);
    $('info_selected_sak_' + side).textContent =
      c.total + ' item SAK terpilih (Fisik: ' + c.fisik + ' | Jiwa: ' + c.jiwa + ')';
  }

  global.onToggleSakCheckbox = function (detId, checked, side, diagId) {
    detId = Number(detId);
    var idx = selected_sdki_ids.indexOf(detId);
    if (checked && idx === -1) selected_sdki_ids.push(detId);
    if (!checked && idx !== -1) selected_sdki_ids.splice(idx, 1);
    updateSelectedCountInfo(side);
    if (diagId !== undefined) updateCardSelectionBadge(side, diagId);
    applySakThemeToModals(current_kategori_sak);
  };

  global.resetSakSideChecklist = function (side) {
    var sideUpper = side.toUpperCase();
    var labelSide = sideUpper === 'S' ? '(S) Subjective' : '(O) Objective';
    if (!confirm('Reset seluruh centangan dan catatan bebas pada ' + labelSide + ' (termasuk SAK Fisik & Jiwa)?')) return;
    var removeSet = {};
    (global.SAK_MASTER_28 || []).forEach(function (d) {
      (d.sdki_detail || []).forEach(function (det) {
        if (isItemForSide(det, sideUpper)) removeSet[det.id] = true;
      });
    });
    selected_sdki_ids = selected_sdki_ids.filter(function (id) { return !removeSet[id]; });
    if (side === 's') {
      sak_s_freeteks = '';
      if ($('sak_s_freeteks')) $('sak_s_freeteks').value = '';
    } else {
      sak_o_freeteks = '';
      if ($('sak_o_freeteks')) $('sak_o_freeteks').value = '';
    }
    applySakThemeToModals(current_kategori_sak);
    renderSakDetailModal(side);
  };

  global.setSakModalFilter = function (side, flt, btn) {
    if (side === 's') filter_kat_s = flt; else filter_kat_o = flt;
    var parent = btn.parentElement;
    parent.querySelectorAll('button').forEach(function (b) { b.className = 'btn btn-xs btn-default'; });
    btn.className = 'btn btn-xs btn-primary';
    renderSakDetailModal(side);
  };

  global.filterSakModalItems = function (side) {
    if (!(($('search_sak_' + side).value) || '').trim()) {
      manual_override_search[side] = {};
    }
    renderSakDetailModal(side);
  };

  global.clearSakSearch = function (side) {
    var inp = $('search_sak_' + side);
    if (inp) {
      inp.value = '';
      inp.focus();
    }
    manual_override_search[side] = {};
    if (side === 'p') renderSakPModalContent();
    else renderSakDetailModal(side);
  };

  global.toggleSakDiagCollapse = function (side, diagId) {
    var inp = $('search_sak_' + side);
    var hasQuery = !!(inp && inp.value.trim());
    var curCollapsed = isDiagCollapsed(side, diagId, hasQuery);
    var nextCollapsed = !curCollapsed;
    collapsed_diag[side][diagId] = nextCollapsed;
    if (hasQuery) {
      manual_override_search[side][diagId] = nextCollapsed;
    }
    if (side === 'p') renderSakPModalContent();
    else renderSakDetailModal(side);
  };

  global.setAllSakCollapse = function (side, shouldCollapse) {
    var inp = $('search_sak_' + side);
    var hasQuery = !!(inp && inp.value.trim());
    if (side === 'p') {
      var inf = computeInferredDiagnoses();
      inf.prioritas.concat(inf.tambahan).forEach(function (e) {
        collapsed_diag.p[e.diag.id_diagnosa] = shouldCollapse;
        if (hasQuery) manual_override_search.p[e.diag.id_diagnosa] = shouldCollapse;
      });
      renderSakPModalContent();
    } else {
      getActiveDiagnoses().forEach(function (d) {
        collapsed_diag[side][d.id_diagnosa] = shouldCollapse;
        if (hasQuery) manual_override_search[side][d.id_diagnosa] = shouldCollapse;
      });
      renderSakDetailModal(side);
    }
  };

  global.openSakSModal = function () {
    snapshot_s = {
      ids: selected_sdki_ids.slice(),
      ft: sak_s_freeteks,
      kat: current_kategori_sak,
      confirmed: has_confirmed_cross_sak
    };
    $('sak_s_freeteks').value = sak_s_freeteks;
    applySakThemeToModals(current_kategori_sak);
    renderSakDetailModal('s');
    $('modal_sak_s').classList.add('open');
    if ($('container_list_sak_s')) $('container_list_sak_s').scrollTop = 0;
    var mb = document.querySelector('#modal_sak_s .modal-bdy');
    if (mb) mb.scrollTop = 0;
  };

  global.batalSakS = function () {
    if (snapshot_s) {
      selected_sdki_ids = snapshot_s.ids.slice();
      sak_s_freeteks = snapshot_s.ft;
      has_confirmed_cross_sak = !!snapshot_s.confirmed;
      if (snapshot_s.kat && snapshot_s.kat !== current_kategori_sak) {
        global.switchKategoriSak(snapshot_s.kat, true);
      }
    }
    $('modal_sak_s').classList.remove('open');
  };

  global.terapkanSakS = function () {
    sak_s_freeteks = $('sak_s_freeteks').value || '';
    $('modal_sak_s').classList.remove('open');
    renderGroupedSelected('s');
    calculateSakInference();
    syncPlanWithActiveDiagnoses(false);
  };

  global.openSakOModal = function () {
    snapshot_o = {
      ids: selected_sdki_ids.slice(),
      ft: sak_o_freeteks,
      kat: current_kategori_sak,
      confirmed: has_confirmed_cross_sak
    };
    $('sak_o_freeteks').value = sak_o_freeteks;
    applySakThemeToModals(current_kategori_sak);
    renderSakDetailModal('o');
    $('modal_sak_o').classList.add('open');
    if ($('container_list_sak_o')) $('container_list_sak_o').scrollTop = 0;
    var mb = document.querySelector('#modal_sak_o .modal-bdy');
    if (mb) mb.scrollTop = 0;
  };

  global.batalSakO = function () {
    if (snapshot_o) {
      selected_sdki_ids = snapshot_o.ids.slice();
      sak_o_freeteks = snapshot_o.ft;
      has_confirmed_cross_sak = !!snapshot_o.confirmed;
      if (snapshot_o.kat && snapshot_o.kat !== current_kategori_sak) {
        global.switchKategoriSak(snapshot_o.kat, true);
      }
    }
    $('modal_sak_o').classList.remove('open');
  };

  global.terapkanSakO = function () {
    sak_o_freeteks = $('sak_o_freeteks').value || '';
    $('modal_sak_o').classList.remove('open');
    renderGroupedSelected('o');
    calculateSakInference();
    syncPlanWithActiveDiagnoses(false);
  };

  function renderNumberedChecklistHtml(items, colorClass) {
    var list = (items || []).map(function (it) {
      return typeof it === 'string' ? it : (it && it.item ? String(it.item) : '');
    }).filter(Boolean);
    if (!list.length) return '';
    return '<span class="sak-chk-list">' + list.map(function (txt, idx) {
      var comma = (idx < list.length - 1) ? '<span class="sak-chk-comma">,</span>' : '';
      return '<span class="sak-chk-item-wrap">' +
               '<span class="sak-chk-item ' + (colorClass || '') + '">' +
                 '<span class="sak-chk-num">[' + (idx + 1) + ']</span> ' +
                 '<span>' + esc(txt) + '</span>' +
               '</span>' +
               comma +
             '</span>';
    }).join('') + '</span>';
  }
  global.renderNumberedChecklistHtml = renderNumberedChecklistHtml;

  function renderGroupedSelected(side) {
    var sideUpper = side.toUpperCase();
    var diags = global.SAK_MASTER_28 || [];
    var freeText = (side === 's' ? sak_s_freeteks : sak_o_freeteks) || '';
    var grouped = [];

    diags.forEach(function (d) {
      var picked = (d.sdki_detail || []).filter(function (det) {
        return isItemForSide(det, sideUpper) && selected_sdki_ids.indexOf(det.id) !== -1;
      });
      if (picked.length) grouped.push({ diag: d, items: picked });
    });

    if (!grouped.length && !freeText.trim()) {
      $('display_sak_' + side).innerHTML = '<i class="text-muted">Klik di sini untuk memilih data SDKI ' + (sideUpper === 'S' ? 'Subjective' : 'Objective') + ' (FISIK / JIWA)...</i>';
      $('cppt_' + side).value = '';
      return;
    }

    var katOrder = ['Mayor', 'Minor', 'Penyebab', 'Fisiologis', 'Psikologis', 'Situasional', 'Faktor Mekanis', 'Faktor Ekonomi', 'Faktor Lingkungan', 'Faktor Risiko', 'Kondisi Klinis Terkait'];
    var html = '<div style="line-height:1.55;">';
    var plain = (sideUpper === 'S' ? 'Subjektif SAK:\n' : 'Objektif SAK:\n');

    grouped.forEach(function (g) {
      var lbl = g.diag.kode_sdki + ' ' + g.diag.nama_diagnosa;
      var katBadge = '<span class="badge ' + (g.diag.kategori_sak === 'JIWA' ? 'bg-blue' : 'bg-yellow') + '" style="font-size:10px; margin-right:4px;">' + esc(g.diag.kategori_sak) + '</span>';
      var diagCls = g.diag.kategori_sak === 'FISIK' ? 'sak-text-fisik' : 'sak-text-jiwa';
      var byKat = {};
      var katKeys = [];
      g.items.forEach(function (it) {
        var k = it.kategori || 'Lainnya';
        if (!byKat[k]) {
          byKat[k] = [];
          katKeys.push(k);
        }
        byKat[k].push(it);
      });
      katKeys.sort(function (a, b) {
        var ia = katOrder.indexOf(a);
        var ib = katOrder.indexOf(b);
        if (ia === -1 && ib === -1) return 0;
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      });
      var rowsHtml = katKeys.map(function (k) {
        return '<div class="hist-sak-kat-row">' +
                 '<span class="badge ' + getSdkiKatBadgeClass(k) + ' hist-sak-kat-badge">' + esc(k) + '</span>' +
                 renderNumberedChecklistHtml(byKat[k], getSdkiKatTextClass(k)) +
               '</div>';
      }).join('');
      html += '<div class="hist-sak-group">' +
                '<div class="hist-sak-diag-hdr">' + katBadge + '<span class="' + diagCls + '">' + esc(lbl) + '</span></div>' +
                '<div class="hist-sak-kat-list">' + rowsHtml + '</div>' +
              '</div>';
      plain += '- [' + g.diag.kategori_sak + '] ' + lbl + ':\n' + g.items.map(function (it, idx) { return '  * [' + (idx + 1) + '] ' + it.item; }).join('\n') + '\n';
    });

    if (freeText.trim()) {
      var lines = freeText.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (lines.length) {
        html += '<div class="hist-sak-group"><div class="hist-sak-diag-hdr" style="color:#0f766e;"><span class="badge bg-teal" style="font-size:10px;">Bebas</span><span>Lain-lain (Bebas)</span></div>' +
                renderNumberedChecklistHtml(lines, '') + '</div>';
        plain += '- Lain-lain (Bebas):\n' + lines.map(function (l, idx) { return '  * [' + (idx + 1) + '] ' + l; }).join('\n') + '\n';
      }
    }

    html += '</div>';
    $('cppt_' + side).value = plain.trim();
    if (form_mode_kalimat) {
      var sentDraft = buildSakSentencesFromPayload(getCurrentDraftSakPayload());
      var sentHtml = side === 's' ? sentDraft.sHtml : sentDraft.oHtml;
      var sentTxt = side === 's' ? sentDraft.s : sentDraft.o;
      $('display_sak_' + side).innerHTML = sentHtml
        ? renderKalimatPreviewBox(sentHtml, true, true)
        : renderKalimatPreviewBox(sentTxt || '-', true, false);
    } else {
      $('display_sak_' + side).innerHTML = html;
    }
  }

  // =========================================================================
  // INFERENSI DIAGNOSIS OTOMATIS & KOMPOSER VERSI KALIMAT BAKU PPNI
  // =========================================================================
  function computeInferredDiagnosesFromIds(sdkiIds) {
    var diags = global.SAK_MASTER_28 || [];
    var prioritas = [];
    var tambahan = [];
    var ids = sdkiIds || [];

    diags.forEach(function (d) {
      var dets = d.sdki_detail || [];
      var anySelected = dets.some(function (x) { return ids.indexOf(x.id) !== -1; });
      if (!anySelected) return;

      var mayorSelectable = dets.filter(function (x) { return x.kategori === 'Mayor' && !isTidakTersedia(x.item); });
      var mayorSelected = mayorSelectable.filter(function (x) { return ids.indexOf(x.id) !== -1; });
      var frSelected = dets.filter(function (x) { return x.kategori === 'Faktor Risiko' && ids.indexOf(x.id) !== -1; });
      var causeSelected = dets.filter(function (x) {
        return ['Penyebab', 'Fisiologis', 'Psikologis', 'Situasional', 'Faktor Mekanis', 'Faktor Ekonomi', 'Faktor Lingkungan'].indexOf(x.kategori) !== -1 &&
               ids.indexOf(x.id) !== -1;
      });
      var kondSelected = dets.filter(function (x) { return x.kategori === 'Kondisi Klinis Terkait' && ids.indexOf(x.id) !== -1; });

      var pct = 0;
      var isPrioritas = false;
      if (d.jenis_diagnosis === 'Risiko' || mayorSelectable.length === 0) {
        pct = frSelected.length > 0 ? 100 : 40;
        isPrioritas = frSelected.length > 0;
      } else {
        pct = Math.round((mayorSelected.length / mayorSelectable.length) * 100);
        isPrioritas = pct >= 80;
      }

      var item = {
        diag: d,
        pct: pct,
        mayorCount: mayorSelected.length,
        mayorTotal: mayorSelectable.length,
        causes: causeSelected,
        faktorRisiko: frSelected,
        kondisi: kondSelected
      };
      if (isPrioritas) prioritas.push(item);
      else tambahan.push(item);
    });

    prioritas.sort(function (a, b) { return b.pct - a.pct; });
    tambahan.sort(function (a, b) { return b.pct - a.pct; });
    return { prioritas: prioritas, tambahan: tambahan };
  }

  function computeInferredDiagnoses() {
    return computeInferredDiagnosesFromIds(selected_sdki_ids);
  }

  function joinListId(arr) {
    var list = (arr || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    if (!list.length) return '';
    if (list.length === 1) return list[0];
    if (list.length === 2) return list[0] + ' dan ' + list[1];
    return list.slice(0, -1).join(', ') + ', dan ' + list[list.length - 1];
  }

  function lowerFirst(s) {
    var str = String(s || '').trim();
    if (!str) return '';
    if (/^(TD|N|S|RR|SpO2|SaO2|PCO2|PO2|PaO2|CRT|BAB|BAK|GCS|EKG|IV|NGT|ROM|ADL|BPH|DM|TB|HIV|PPOK|ISPA|ISK|Hb|pH|ICD)\b/.test(str)) {
      return str;
    }
    if (/^[A-Z]{2,}/.test(str)) return str;
    return str.charAt(0).toLowerCase() + str.slice(1);
  }

  function ensureDot(s) {
    var str = String(s || '').trim().replace(/\.+$/, '');
    return str ? str + '.' : '';
  }

  function normalizeDiagNameForSentence(s) {
    var str = String(s || '').trim();
    if (!str) return '';
    if (/^[A-Z0-9\s\/,()-]+$/.test(str) && /[A-Z]{3,}/.test(str)) {
      return str.toLowerCase().replace(/\b([a-z])/g, function (m, ch) { return ch.toUpperCase(); });
    }
    return str;
  }

  function getCurrentDraftSakPayload() {
    return {
      kategori_sak: current_kategori_sak,
      selected_sdki_ids: selected_sdki_ids.slice(),
      sak_s_freeteks: sak_s_freeteks,
      sak_o_freeteks: sak_o_freeteks,
      slki_state: JSON.parse(JSON.stringify(slki_state)),
      siki_state: JSON.parse(JSON.stringify(siki_state)),
      penunjang_draft: JSON.parse(JSON.stringify(penunjang_draft))
    };
  }

  function kalChip(cls, text) {
    return '<span class="kal-chip ' + cls + '">' + esc(text) + '</span>';
  }

  function kalBadge(cls, text) {
    return '<span class="badge ' + cls + '">' + esc(text) + '</span>';
  }

  function ensureDotHtml(s) {
    var str = String(s || '').trim();
    if (!str) return '';
    return /\.\s*$/.test(str) ? str : (str + '.');
  }

  function formatSubjektifPhrase(item) {
    var s = String(item || '').trim();
    if (!s) return '';
    s = s.replace(/^(?:mengeluh(?:kan)?|melaporkan)\s+/i, '');
    return lowerFirst(s);
  }

  function buildSakSentencesFromPayload(payload, fallbackRaw, opts) {
    var fb = fallbackRaw || {};
    var excludeTambahan = !!(opts && opts.excludeTambahan);
    if (!payload) {
      return {
        s: fb.s || '-',
        o: fb.o || '-',
        a: fb.a || '-',
        aPri: fb.a || '-',
        aTam: '',
        tamCount: 0,
        p: fb.p || '-',
        intruksi: fb.intruksi || '',
        sHtml: fb.s ? esc(fb.s) : '-',
        oHtml: fb.o ? esc(fb.o) : '-',
        aHtml: fb.a ? esc(fb.a) : '-',
        aPriHtml: fb.a ? esc(fb.a) : '-',
        aTamHtml: '',
        pHtml: fb.p ? esc(fb.p) : '-',
        intruksiHtml: fb.intruksi ? esc(fb.intruksi) : ''
      };
    }

    var ids = payload.selected_sdki_ids || [];
    var diags = global.SAK_MASTER_28 || [];

    // 1. (S) Subjective
    var sSym = [], sCause = [], sFr = [];
    diags.forEach(function (d) {
      (d.sdki_detail || []).forEach(function (det) {
        if (ids.indexOf(det.id) === -1 || isTidakTersedia(det.item)) return;
        if ((det.kategori === 'Mayor' || det.kategori === 'Minor') && det.jenis === 'Subjektif') sSym.push(det.item);
        else if (['Penyebab', 'Fisiologis', 'Psikologis', 'Situasional', 'Faktor Mekanis', 'Faktor Ekonomi', 'Faktor Lingkungan'].indexOf(det.kategori) !== -1) sCause.push(det.item);
        else if (det.kategori === 'Faktor Risiko') sFr.push(det.item);
      });
    });
    var sSentences = [];
    var sHtmlList = [];
    if (sSym.length) {
      sSentences.push('Pasien mengeluh/melaporkan ' + joinListId(sSym.map(formatSubjektifPhrase)) + '.');
      sHtmlList.push('Pasien mengeluh/melaporkan ' + joinListId(sSym.map(function (it) { return kalChip('kal-sdki-s', formatSubjektifPhrase(it)); })) + '.');
    }
    if (sCause.length) {
      sSentences.push('Faktor penyebab yang teridentifikasi meliputi ' + joinListId(sCause.map(lowerFirst)) + '.');
      sHtmlList.push('Faktor penyebab yang teridentifikasi meliputi ' + joinListId(sCause.map(function (it) { return kalChip('kal-etiologi', lowerFirst(it)); })) + '.');
    }
    if (sFr.length) {
      sSentences.push('Faktor risiko yang ditemukan meliputi ' + joinListId(sFr.map(lowerFirst)) + '.');
      sHtmlList.push('Faktor risiko yang ditemukan meliputi ' + joinListId(sFr.map(function (it) { return kalChip('kal-etiologi', lowerFirst(it)); })) + '.');
    }
    var sFreeLines = String(payload.sak_s_freeteks || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (sFreeLines.length) {
      if (!sSentences.length && sFreeLines.length === 1 && /^(pasien|klien|keluarga)\b/i.test(sFreeLines[0])) {
        var sFreeOne = ensureDot(sFreeLines[0]);
        sSentences.push(sFreeOne);
        sHtmlList.push(esc(sFreeOne));
      } else if (!sSym.length && !sFreeLines.some(function (l) { return /^(pasien|klien|keluarga)\b/i.test(l); })) {
        var sFreeJoined1 = joinListId(sFreeLines.map(lowerFirst));
        sSentences.push('Pasien melaporkan ' + sFreeJoined1 + '.');
        sHtmlList.push('Pasien melaporkan ' + esc(sFreeJoined1) + '.');
      } else {
        var sFreeJoined2 = joinListId(sFreeLines.map(lowerFirst));
        sSentences.push('Keluhan subjektif tambahan: ' + sFreeJoined2 + '.');
        sHtmlList.push('Keluhan subjektif tambahan: ' + esc(sFreeJoined2) + '.');
      }
    }

    // 2. (O) Objective
    var oObj = [], oKond = [];
    diags.forEach(function (d) {
      (d.sdki_detail || []).forEach(function (det) {
        if (ids.indexOf(det.id) === -1 || isTidakTersedia(det.item)) return;
        if ((det.kategori === 'Mayor' || det.kategori === 'Minor') && det.jenis === 'Objektif') oObj.push(det.item);
        else if (det.kategori === 'Kondisi Klinis Terkait') oKond.push(det.item);
      });
    });
    var oSentences = [];
    var oHtmlList = [];
    if (oObj.length) {
      oSentences.push('Hasil pemeriksaan objektif menunjukkan ' + joinListId(oObj.map(lowerFirst)) + '.');
      oHtmlList.push('Hasil pemeriksaan objektif menunjukkan ' + joinListId(oObj.map(function (it) { return kalChip('kal-sdki-o', lowerFirst(it)); })) + '.');
    }
    if (oKond.length) {
      oSentences.push('Kondisi klinis terkait yang menyertai yaitu ' + joinListId(oKond.map(lowerFirst)) + '.');
      oHtmlList.push('Kondisi klinis terkait yang menyertai yaitu ' + joinListId(oKond.map(function (it) { return kalChip('kal-kondisi', lowerFirst(it)); })) + '.');
    }
    var oFreeLines = String(payload.sak_o_freeteks || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (oFreeLines.length) {
      var oFreePrefix = oSentences.length ? 'Temuan objektif tambahan: ' : 'Hasil pemeriksaan objektif meliputi ';
      var oFreeJoined = joinListId(oFreeLines.map(lowerFirst));
      oSentences.push(oFreePrefix + oFreeJoined + '.');
      oHtmlList.push(oFreePrefix + esc(oFreeJoined) + '.');
    }

    // 3. (A) Assessment — Rumus Baku PPNI (PES / PR / PS)
    var inf = computeInferredDiagnosesFromIds(ids);
    var priEntries = inf.prioritas || [];
    var tamEntries = inf.tambahan || [];
    var activeEntriesForA = excludeTambahan ? priEntries : priEntries.concat(tamEntries);
    var aSentences = [];
    var aHtmlList = [];
    var aPriSentences = [];
    var aPriHtmlList = [];
    var aTamSentences = [];
    var aTamHtmlList = [];

    var buildAEntryLine = function (entry, idxNum, isPri, totalVisible) {
      var d = entry.diag;
      var gejalaDets = (d.sdki_detail || []).filter(function (det) {
        return (det.kategori === 'Mayor' || det.kategori === 'Minor') && !isTidakTersedia(det.item) && ids.indexOf(det.id) !== -1;
      });
      var gejala = gejalaDets.map(function (det) { return lowerFirst(det.item); });
      var gejalaChips = gejalaDets.map(function (det) {
        return kalChip(det.jenis === 'Subjektif' ? 'kal-sdki-s' : 'kal-sdki-o', lowerFirst(det.item));
      });

      var diagTitleCode = normalizeDiagNameForSentence(d.nama_diagnosa) + ' (' + d.kode_sdki + ')';
      var line = diagTitleCode;
      var hLine = kalBadge(isPri ? 'bg-green' : 'bg-pink', diagTitleCode);
      if (d.jenis_diagnosis === 'Risiko') {
        if (entry.faktorRisiko.length) {
          line += ' dibuktikan dengan faktor risiko ' + joinListId(entry.faktorRisiko.map(function (c) { return lowerFirst(c.item); }));
          hLine += ' dibuktikan dengan faktor risiko ' + joinListId(entry.faktorRisiko.map(function (c) { return kalChip('kal-etiologi', lowerFirst(c.item)); }));
        } else {
          line += ' (faktor risiko belum dilengkapi)';
          hLine += ' (faktor risiko belum dilengkapi)';
        }
      } else if (d.jenis_diagnosis === 'Promosi Kesehatan') {
        if (gejala.length) {
          line += ' dibuktikan dengan ' + joinListId(gejala);
          hLine += ' dibuktikan dengan ' + joinListId(gejalaChips);
        }
      } else {
        if (entry.causes.length) {
          line += ' berhubungan dengan ' + joinListId(entry.causes.map(function (c) { return lowerFirst(c.item); }));
          hLine += ' berhubungan dengan ' + joinListId(entry.causes.map(function (c) { return kalChip('kal-etiologi', lowerFirst(c.item)); }));
        }
        if (gejala.length) {
          line += ' dibuktikan dengan ' + joinListId(gejala);
          hLine += ' dibuktikan dengan ' + joinListId(gejalaChips);
        }
      }
      if (!isPri) {
        line += ' [Diagnosis tambahan, kecocokan mayor ' + entry.pct + '%]';
        hLine += ' ' + kalChip('kal-diag-tam', 'Diagnosis tambahan, kecocokan mayor ' + entry.pct + '%');
      }
      line = ensureDot(line);
      hLine = ensureDotHtml(hLine);
      if (totalVisible > 1) {
        line = (idxNum + 1) + '. ' + line;
        hLine = (idxNum + 1) + '. ' + hLine;
      }
      return { line: line, hLine: hLine };
    };

    priEntries.forEach(function (entry, idx) {
      var resA = buildAEntryLine(entry, idx, true, activeEntriesForA.length);
      aPriSentences.push(resA.line);
      aPriHtmlList.push(resA.hLine);
      aSentences.push(resA.line);
      aHtmlList.push(resA.hLine);
    });
    if (!excludeTambahan) {
      tamEntries.forEach(function (entry, tIdx) {
        var resT = buildAEntryLine(entry, priEntries.length + tIdx, false, activeEntriesForA.length);
        aTamSentences.push(resT.line);
        aTamHtmlList.push(resT.hLine);
        aSentences.push(resT.line);
        aHtmlList.push(resT.hLine);
      });
    }
    var icdList = (payload.penunjang_draft && payload.penunjang_draft.diagnosa_icd && payload.penunjang_draft.diagnosa_icd.length)
      ? payload.penunjang_draft.diagnosa_icd
      : (fb.diagnosa ? String(fb.diagnosa).split(',').map(function (x) { return x.trim(); }).filter(Boolean) : []);
    if (icdList.length) {
      var icdTxt = 'Diagnosis medis pendukung (ICD-10): ' + joinListId(icdList) + '.';
      var icdHtml = 'Diagnosis medis pendukung (ICD-10): ' + joinListId(icdList.map(function (c) { return kalChip('kal-icd', c); })) + '.';
      aPriSentences.push(icdTxt);
      aPriHtmlList.push(icdHtml);
      aSentences.push(icdTxt);
      aHtmlList.push(icdHtml);
    }

    // 4. (P) Plan & Instruksi (SLKI + SIKI O-T-E-K)
    var slkiStMap = payload.slki_state || {};
    var sikiStMap = payload.siki_state || {};
    var pSentences = [];
    var pHtmlList = [];
    var instrSentences = [];
    var instrHtmlList = [];
    var allEntries = excludeTambahan ? priEntries : priEntries.concat(tamEntries);

    var formatSlkiIndLines = function (arr, isHtml) {
      var list = (arr || []).filter(Boolean);
      if (!list.length) return '';
      var mapLine = function (item, idx) {
        var suffix = '.';
        if (list.length === 2) {
          suffix = (idx === 0) ? ' dan' : '.';
        } else if (list.length > 2) {
          if (idx === list.length - 2) suffix = ', dan';
          else if (idx < list.length - 2) suffix = ',';
        }
        return isHtml
          ? ('<span class="kal-slki-ind-line">' + item + suffix + '</span>')
          : (item + suffix);
      };
      if (isHtml) {
        return '<span class="kal-slki-ind-list">' + list.map(mapLine).join('') + '</span>';
      }
      return '\n' + list.map(mapLine).join('\n');
    };

    allEntries.forEach(function (entry) {
      var d = entry.diag;
      var slki = d.slki;
      if (slki) {
        var st = slkiStMap[slki.id_slki] || slkiStMap[String(slki.id_slki)] || {};
        var dur = st.durasi || ((slki.selama && /^\d+$/.test(String(slki.selama))) ? Number(slki.selama) : 1);
        var exp = lowerFirst(slki.ekspektasi || 'membaik');
        var indPhrases = [];
        var indHtmlPhrases = [];
        (slki.indikator || []).forEach(function (ind) {
          var sc = getIndScoreObj(st, ind.id);
          if (sc.awal && sc.target) {
            indPhrases.push(lowerFirst(ind.indikator) + ' Awal (' + sc.awal + '-' + sc.awalLabel + ') menjadi Target (' + sc.target + '-' + sc.targetLabel + ')');
            indHtmlPhrases.push('<span class="kal-ind">' + esc(lowerFirst(ind.indikator)) + '</span> ' +
              kalBadge('badge-awal', 'Awal (' + sc.awal + '-' + sc.awalLabel + ')') + ' menjadi ' +
              kalBadge('badge-target', 'Target (' + sc.target + '-' + sc.targetLabel + ')'));
          } else if (sc.target) {
            indPhrases.push(lowerFirst(ind.indikator) + ' Target (' + sc.target + '-' + sc.targetLabel + ')');
            indHtmlPhrases.push('<span class="kal-ind">' + esc(lowerFirst(ind.indikator)) + '</span> ' +
              kalBadge('badge-target', 'Target (' + sc.target + '-' + sc.targetLabel + ')'));
          } else if (sc.awal) {
            indPhrases.push(lowerFirst(ind.indikator) + ' Awal (' + sc.awal + '-' + sc.awalLabel + ')');
            indHtmlPhrases.push('<span class="kal-ind">' + esc(lowerFirst(ind.indikator)) + '</span> ' +
              kalBadge('badge-awal', 'Awal (' + sc.awal + '-' + sc.awalLabel + ')'));
          }
        });
        var ltIds = st.lt_ids || [];
        var chosenLt = (slki.luaran_tambahan_list || []).filter(function (lt) {
          return ltIds.indexOf(lt.id_luaran_tambahan) !== -1;
        }).map(function (lt) { return lowerFirst(lt.nama_luaran_tambahan); });

        var diagNm = normalizeDiagNameForSentence(d.nama_diagnosa) + ' (' + d.kode_sdki + ')';
        var slkiSent = 'Untuk diagnosis ' + diagNm + ', setelah dilakukan tindakan keperawatan selama ' +
          dur + ' x 24 jam, diharapkan luaran ' + slki.nama_outcome + ' (' + slki.kode_slki + ') ' + exp;
        if (indPhrases.length) slkiSent += ' dengan kriteria hasil:' + formatSlkiIndLines(indPhrases, false);
        else slkiSent = ensureDot(slkiSent);
        if (chosenLt.length) {
          slkiSent += '\nLuaran tambahan yang dipantau meliputi ' + joinListId(chosenLt) + '.';
        }
        pSentences.push(slkiSent);

        var slkiHtml = 'Untuk diagnosis ' + kalChip('kal-diag', diagNm) + ', setelah dilakukan tindakan keperawatan selama ' +
          kalBadge('bg-gray', dur + ' x 24 jam') + ', diharapkan luaran ' +
          kalBadge('bg-yellow', slki.nama_outcome + ' (' + slki.kode_slki + ')') + ' ' +
          kalBadge('bg-blue', exp);
        if (indHtmlPhrases.length) slkiHtml += ' dengan kriteria hasil:' + formatSlkiIndLines(indHtmlPhrases, true);
        else slkiHtml = ensureDotHtml(slkiHtml);
        if (chosenLt.length) {
          slkiHtml += '<span class="kal-slki-lt-line">Luaran tambahan yang dipantau meliputi ' + joinListId(chosenLt.map(function (x) { return kalChip('kal-lt', x); })) + '.</span>';
        }
        pHtmlList.push(slkiHtml);
      }

      (d.siki || []).forEach(function (sk) {
        var skSt = sikiStMap[sk.id_siki] || sikiStMap[String(sk.id_siki)];
        var manualNote = skSt ? String(skSt.manual_note || '').trim() : '';
        var hasChecked = !!(skSt && skSt.checked_ids && skSt.checked_ids.length);
        if (!hasChecked && !manualNote) return;
        if (!(sk.details || []).length && manualNote) {
          pSentences.push('Rencana intervensi ' + sk.nama_intervensi + ' (' + sk.kode_pertemuan + ') mencatat instruksi manual: ' + ensureDot(manualNote));
          pHtmlList.push('Rencana intervensi ' + kalBadge('bg-purple', sk.nama_intervensi + ' (' + sk.kode_pertemuan + ')') + ' mencatat instruksi manual: ' + kalChip('kal-siki-item', manualNote) + '.');
          instrSentences.push('Instruksi ' + sk.nama_intervensi + ' (' + d.kode_sdki + '): ' + ensureDot(manualNote));
          instrHtmlList.push('Instruksi ' + kalBadge('bg-purple', sk.nama_intervensi + ' (' + d.kode_sdki + ')') + ': ' + kalChip('kal-siki-item', manualNote) + '.');
          return;
        }
        if (!hasChecked) return;
        var custMap = skSt.custom_instr || {};
        var pillarClauses = [];
        var pillarHtmlClauses = [];
        var flatInstr = [];
        var flatHtmlInstr = [];
        ['Observasi', 'Terapeutik', 'Edukasi', 'Kolaborasi'].forEach(function (kat) {
          var picked = (sk.details || []).filter(function (det) {
            return det.kategori === kat && skSt.checked_ids.indexOf(det.id) !== -1;
          });
          if (!picked.length) return;
          var parts = [];
          var hParts = [];
          picked.forEach(function (det) {
            var cust = String(custMap[det.id] || custMap[String(det.id)] || '').trim();
            var txtItem = lowerFirst(det.item) + (cust ? ' (' + cust + ')' : '');
            var hItem = kalChip('kal-siki-item', lowerFirst(det.item)) + (cust ? ' (' + esc(cust) + ')' : '');
            flatInstr.push(txtItem);
            flatHtmlInstr.push(hItem);
            parts.push(txtItem);
            hParts.push(hItem);
          });
          pillarClauses.push(kat.toLowerCase() + ' meliputi ' + joinListId(parts));
          pillarHtmlClauses.push('<span class="plan-kat-pill ' + getSikiKatClass(kat) + '">' + esc(kat) + '</span> meliputi ' + joinListId(hParts));
        });
        if (pillarClauses.length) {
          pSentences.push('Rencana intervensi ' + sk.nama_intervensi + ' (' + sk.kode_pertemuan + ') dilaksanakan melalui tindakan ' + pillarClauses.join('; ') + '.');
          pHtmlList.push('Rencana intervensi ' + kalBadge('bg-purple', sk.nama_intervensi + ' (' + sk.kode_pertemuan + ')') + ' dilaksanakan melalui tindakan ' + pillarHtmlClauses.join('; ') + '.');
        }
        if (flatInstr.length) {
          instrSentences.push('Instruksi ' + sk.nama_intervensi + ' (' + d.kode_sdki + '): ' + joinListId(flatInstr) + '.');
          instrHtmlList.push('Instruksi ' + kalBadge('bg-purple', sk.nama_intervensi + ' (' + d.kode_sdki + ')') + ': ' + joinListId(flatHtmlInstr) + '.');
        }
      });
    });

    var defaultEmptyA = excludeTambahan ? '-' : (fb.a || '-');
    var defaultEmptyAHtml = excludeTambahan ? '-' : (fb.a ? esc(fb.a) : '-');
    return {
      s: sSentences.join('\n') || (fb.s || '-'),
      o: oSentences.join('\n') || (fb.o || '-'),
      a: aSentences.join('\n') || defaultEmptyA,
      aPri: aPriSentences.join('\n') || defaultEmptyA,
      aTam: aTamSentences.join('\n'),
      tamCount: excludeTambahan ? 0 : tamEntries.length,
      p: pSentences.join('\n') || (excludeTambahan ? '-' : (fb.p || '-')),
      intruksi: instrSentences.join('\n') || (excludeTambahan ? '' : (fb.intruksi || '')),
      sHtml: sHtmlList.join('\n') || (fb.s ? esc(fb.s) : '-'),
      oHtml: oHtmlList.join('\n') || (fb.o ? esc(fb.o) : '-'),
      aHtml: aHtmlList.join('\n') || defaultEmptyAHtml,
      aPriHtml: aPriHtmlList.join('\n') || defaultEmptyAHtml,
      aTamHtml: aTamHtmlList.join('\n'),
      pHtml: pHtmlList.join('\n') || (excludeTambahan ? '-' : (fb.p ? esc(fb.p) : '-')),
      intruksiHtml: instrHtmlList.join('\n') || (excludeTambahan ? '' : (fb.intruksi ? esc(fb.intruksi) : ''))
    };
  }
  global.buildSakSentencesFromPayload = buildSakSentencesFromPayload;

  function formatKalimatParagraphsHtml(text, isAlreadyHtml) {
    if (!text) return '-';
    var lines = String(text).split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return '-';
    return lines.map(function (l) {
      return '<p class="kalimat-para">' + (isAlreadyHtml ? l : esc(l)) + '</p>';
    }).join('');
  }

  function renderKalimatPreviewBox(content, showTag, isAlreadyHtml) {
    return '<div class="kalimat-preview-box">' +
             (showTag ? '<span class="kalimat-preview-tag">Versi Kalimat Baku PPNI</span>' : '') +
             formatKalimatParagraphsHtml(content, isAlreadyHtml) +
           '</div>';
  }

  function calculateSakInference() {
    var inf = computeInferredDiagnoses();
    var hasAny = inf.prioritas.length > 0 || inf.tambahan.length > 0;
    if (!hasAny) {
      $('sak_a_placeholder').style.display = 'block';
      $('sak_a_result_container').style.display = 'none';
      if ($('sak_a_kalimat_container')) {
        $('sak_a_kalimat_container').style.display = 'none';
        $('sak_a_kalimat_container').innerHTML = '';
      }
      $('cppt_a').value = '';
      return;
    }

    $('sak_a_placeholder').style.display = 'none';

    var renderEntry = function (entry, isPri) {
      var d = entry.diag;
      var cls = isPri ? 'bg-green' : 'bg-pink';
      var extra = [];
      if (entry.causes.length) extra.push('b.d.: ' + entry.causes.map(function (c) { return c.item; }).join(', '));
      if (entry.faktorRisiko.length) extra.push('Faktor Risiko: ' + entry.faktorRisiko.map(function (c) { return c.item; }).join(', '));
      if (entry.kondisi.length) extra.push('Kondisi Klinis: ' + entry.kondisi.map(function (c) { return c.item; }).join(', '));
      var katTag = '<span class="badge ' + (d.kategori_sak === 'JIWA' ? 'bg-blue' : 'bg-yellow') + '" style="font-size:10px; margin-right:4px;">' + esc(d.kategori_sak) + '</span>';
      return '<div style="margin-bottom:8px;">' +
               katTag +
               '<span class="badge ' + cls + ' diagnosa-meta" data-id="' + d.id_diagnosa + '">' +
                 esc(d.kode_sdki) + ' ' + esc(d.nama_diagnosa) + ' (' + entry.pct + '% | ' + esc(d.jenis_diagnosis) + ')' +
               '</span>' +
               '<div style="font-size:11.5px; font-style:italic; color:#555; margin-top:2px;">' + esc(d.definisi || '-') + '</div>' +
               (extra.length ? '<div style="font-size:11.5px; color:#1e40af; margin-top:2px;">' + esc(extra.join(' | ')) + '</div>' : '') +
             '</div>';
    };

    $('list_diagnosa_prioritas').innerHTML = inf.prioritas.map(function (e) { return renderEntry(e, true); }).join('') || '<i class="text-muted" style="font-size:12px;">Belum ada diagnosis mencapai >= 80% Mayor / Faktor Risiko</i>';
    $('list_diagnosa_tambahan').innerHTML = inf.tambahan.map(function (e) { return renderEntry(e, false); }).join('') || '<i class="text-muted" style="font-size:12px;">Tidak ada</i>';

    var plainA = 'Diagnosa Keperawatan (SAK):\n';
    inf.prioritas.concat(inf.tambahan).forEach(function (e) {
      plainA += '- ' + e.diag.kode_sdki + ' ' + e.diag.nama_diagnosa + ' (' + e.pct + '%)\n';
      if (e.diag.definisi) plainA += '  ' + e.diag.definisi + '\n';
    });
    if (penunjang_draft.diagnosa_icd.length) {
      plainA += '- ICD-10 Pendukung: ' + penunjang_draft.diagnosa_icd.join(', ') + '\n';
    }
    $('cppt_a').value = plainA.trim();

    if (form_mode_kalimat && $('sak_a_kalimat_container')) {
      var sentDraftA = buildSakSentencesFromPayload(getCurrentDraftSakPayload());
      $('sak_a_result_container').style.display = 'none';
      $('sak_a_kalimat_container').innerHTML = renderKalimatPreviewBox(sentDraftA.aHtml || esc(sentDraftA.a), true, true);
      $('sak_a_kalimat_container').style.display = 'block';
    } else {
      $('sak_a_result_container').style.display = 'block';
      if ($('sak_a_kalimat_container')) $('sak_a_kalimat_container').style.display = 'none';
    }
  }

  // =========================================================================
  // MODAL SAK P: TAB 1 SLKI (+ 138 LUARAN TAMBAHAN BER-ID) & TAB 2 SIKI O-T-E-K
  // =========================================================================
  global.switchPlanTab = function (tab, el) {
    active_plan_tab = tab;
    document.querySelectorAll('#tabPlanSAK li').forEach(function (li) { li.classList.remove('active'); });
    if (el && el.parentElement) el.parentElement.classList.add('active');
    $('tab_slki_content').style.display = (tab === 'slki') ? 'block' : 'none';
    $('tab_siki_content').style.display = (tab === 'siki') ? 'block' : 'none';
  };

  function getSlkiState(slki) {
    if (!slki_state[slki.id_slki]) {
      var defDur = (slki.selama && /^\d+$/.test(String(slki.selama))) ? Number(slki.selama) : 1;
      slki_state[slki.id_slki] = { durasi: defDur, lt_ids: [], scores: {} };
    }
    return slki_state[slki.id_slki];
  }

  function getIndScoreObj(st, indId) {
    var raw = (st && st.scores) ? st.scores[indId] : null;
    if (!raw) return { awal: null, awalLabel: '', target: null, targetLabel: '' };
    if (raw.val !== undefined && raw.target === undefined) {
      return { awal: null, awalLabel: '', target: Number(raw.val), targetLabel: raw.label || '' };
    }
    return {
      awal: raw.awal ? Number(raw.awal) : null,
      awalLabel: raw.awalLabel || '',
      target: raw.target ? Number(raw.target) : null,
      targetLabel: raw.targetLabel || ''
    };
  }

  function getSlkiById(idSlki) {
    var list = global.SAK_MASTER_28 || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].slki && Number(list[i].slki.id_slki) === Number(idSlki)) return list[i].slki;
    }
    return null;
  }

  function getSlkiIndicatorById(slki, indId) {
    if (!slki || !slki.indikator) return null;
    for (var i = 0; i < slki.indikator.length; i++) {
      if (Number(slki.indikator[i].id) === Number(indId)) return slki.indikator[i];
    }
    return null;
  }

  function refreshIndRowState(idSlki, indId) {
    var tr = $('tr_ind_' + idSlki + '_' + indId);
    if (!tr) return;
    var st = slki_state[idSlki];
    var sc = getIndScoreObj(st, indId);
    tr.classList.remove('slki-row-scored', 'slki-row-warn');
    if (sc.awal && sc.target && sc.target < sc.awal) {
      tr.classList.add('slki-row-warn');
    } else if (sc.awal || sc.target) {
      tr.classList.add('slki-row-scored');
    }

    var selA = $('sel_awal_' + idSlki + '_' + indId);
    if (selA) selA.value = sc.awal ? String(sc.awal) : '';
    var selT = $('sel_target_' + idSlki + '_' + indId);
    if (selT) selT.value = sc.target ? String(sc.target) : '';

    var syncGroup = function (kind, activeVal) {
      var grp = $('grp_' + kind + '_' + idSlki + '_' + indId);
      if (!grp || !grp.querySelectorAll) return;
      grp.querySelectorAll('.slki-pill').forEach(function (btn) {
        var v = Number(btn.getAttribute('data-val'));
        var on = (activeVal && v === Number(activeVal));
        btn.classList.toggle('active', !!on);
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
      });
    };
    syncGroup('awal', sc.awal);
    syncGroup('target', sc.target);
  }

  function getSikiState(siki) {
    if (!siki_state[siki.id_siki]) {
      siki_state[siki.id_siki] = { checked_ids: [], custom_instr: {}, manual_note: '' };
    } else if (siki_state[siki.id_siki].manual_note === undefined) {
      siki_state[siki.id_siki].manual_note = '';
    }
    return siki_state[siki.id_siki];
  }

  function renderSakPModalContent() {
    var modalBdy = document.querySelector('#modal_sak_p .modal-bdy');
    var prevModalScroll = modalBdy ? modalBdy.scrollTop : 0;
    var slkiBox = $('container_sak_p_content');
    var sikiBox = $('container_sak_siki_content');
    var prevSlkiScroll = slkiBox ? slkiBox.scrollTop : 0;
    var prevSikiScroll = sikiBox ? sikiBox.scrollTop : 0;

    var inf = computeInferredDiagnoses();
    var allEntries = inf.prioritas.concat(inf.tambahan);
    var qRaw = (($('search_sak_p').value) || '');
    var q = qRaw.trim().toLowerCase();
    var hasQuery = q.length > 0;

    if (!allEntries.length) {
      var emptyMsg = '<div class="callout-info">Pilih minimal 1 gejala/faktor risiko di <b>(S) Subjective</b> atau <b>(O) Objective</b> terlebih dahulu agar daftar SLKI &amp; SIKI otomatis muncul.</div>';
      slkiBox.innerHTML = emptyMsg;
      sikiBox.innerHTML = emptyMsg;
      return;
    }

    // Tab 1: SLKI + Luaran Tambahan Ber-ID + Indikator Skala 1..5
    var slkiHtml = '';
    var sikiHtml = '';

    allEntries.forEach(function (entry) {
      var d = entry.diag;
      var slki = d.slki;
      var pCollapsed = isDiagCollapsed('p', d.id_diagnosa, hasQuery);

      if (slki) {
        var st = getSlkiState(slki);
        var ketRaw = slki.keterangan_tindakan || ('Setelah dilakukan tindakan keperawatan selama ... x 24 jam, diharapkan ' + slki.nama_outcome + ' ' + (slki.ekspektasi || 'Membaik') + ' dengan kriteria hasil:');
        var ketHtml = esc(ketRaw).replace(/([\._\d ]*)?\s*(x\s*24\s*jam)/i,
          ' <input type="number" min="1" max="30" value="' + esc(st.durasi) + '" style="width:58px; padding:2px 5px; display:inline-block; border:1px solid #f39c12; border-radius:3px;" onchange="window.updateSlkiDurasi(' + slki.id_slki + ', this.value)"> <b>x 24 jam</b>');

        var indRows = (slki.indikator || []).filter(function (ind) {
          return !q || (ind.indikator + ' ' + slki.nama_outcome + ' ' + d.kode_sdki + ' ' + d.nama_diagnosa).toLowerCase().indexOf(q) !== -1;
        }).map(function (ind) {
          var sc = getIndScoreObj(st, ind.id);
          var scales = [ind.skala1, ind.skala2, ind.skala3, ind.skala4, ind.skala5];
          var rowCls = (sc.awal && sc.target && sc.target < sc.awal)
            ? 'slki-row-warn'
            : ((sc.awal || sc.target) ? 'slki-row-scored' : '');
          var optsAwal = '<option value="">-- Belum dinilai --</option>' +
            scales.map(function (lbl, idx) {
              var val = idx + 1;
              return '<option value="' + val + '"' + (sc.awal === val ? ' selected' : '') + '>' + val + '. ' + esc(lbl || '-') + '</option>';
            }).join('');
          var optsTarget = '<option value="">-- Otomatis 5 saat Awal diisi --</option>' +
            scales.map(function (lbl, idx) {
              var val = idx + 1;
              return '<option value="' + val + '"' + (sc.target === val ? ' selected' : '') + '>' + val + '. ' + esc(lbl || '-') + '</option>';
            }).join('');
          var pillsAwal = scales.map(function (lbl, idx) {
            var val = idx + 1;
            var on = sc.awal === val;
            return '<button type="button" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-val="' + val + '" class="slki-pill slki-pill-awal' + (on ? ' active' : '') + '" title="' + val + '. ' + esc(lbl || '-') + '" onclick="window.setSlkiScore(' + slki.id_slki + ',' + ind.id + ',\'awal\',' + val + ')">' + val + '</button>';
          }).join('');
          var pillsTarget = scales.map(function (lbl, idx) {
            var val = idx + 1;
            var on = sc.target === val;
            return '<button type="button" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-val="' + val + '" class="slki-pill slki-pill-target' + (on ? ' active' : '') + '" title="' + val + '. ' + esc(lbl || '-') + '" onclick="window.setSlkiScore(' + slki.id_slki + ',' + ind.id + ',\'target\',' + val + ')">' + val + '</button>';
          }).join('');
          return '<tr id="tr_ind_' + slki.id_slki + '_' + ind.id + '" class="' + rowCls + '">' +
            '<td><b>' + hlText(ind.indikator, qRaw) + '</b><div class="slki-scale-hint">1: ' + esc(ind.skala1 || '-') + ' &rarr; 5: ' + esc(ind.skala5 || '-') + '</div></td>' +
            '<td><select id="sel_awal_' + slki.id_slki + '_' + ind.id + '" class="form-control slki-score-select" onchange="window.setSlkiScore(' + slki.id_slki + ',' + ind.id + ',\'awal\',this)">' + optsAwal + '</select><div id="grp_awal_' + slki.id_slki + '_' + ind.id + '" class="slki-pill-group" role="radiogroup" aria-label="Skor Awal">' + pillsAwal + '</div></td>' +
            '<td><select id="sel_target_' + slki.id_slki + '_' + ind.id + '" class="form-control slki-score-select" onchange="window.setSlkiScore(' + slki.id_slki + ',' + ind.id + ',\'target\',this)">' + optsTarget + '</select><div id="grp_target_' + slki.id_slki + '_' + ind.id + '" class="slki-pill-group" role="radiogroup" aria-label="Skor Target">' + pillsTarget + '</div></td>' +
            '<td style="text-align:center; vertical-align:middle;"><button type="button" class="btn btn-xs btn-default" title="Kosongkan indikator ini" onclick="window.clearSlkiIndicator(' + slki.id_slki + ',' + ind.id + ')">&times;</button></td>' +
          '</tr>';
        }).join('');

        var ltList = (slki.luaran_tambahan_list || []).filter(function (lt) {
          return !q || (lt.nama_luaran_tambahan + ' ' + slki.nama_outcome + ' ' + d.kode_sdki).toLowerCase().indexOf(q) !== -1;
        });
        var ltHtml = (slki.luaran_tambahan_list || []).length
          ? '<div style="margin-top:10px;"><b style="font-size:12px; color:#b45309;">Luaran Tambahan SLKI Terindeks (' + (slki.luaran_tambahan_list || []).length + ' item ber-ID):</b>' +
            '<div class="sak-lt-grid">' +
            (ltList.length ? ltList.map(function (lt) {
              var on = st.lt_ids.indexOf(lt.id_luaran_tambahan) !== -1;
              return '<label class="sak-lt-item ' + (on ? 'checked' : '') + '">' +
                     '<input type="checkbox"' + (on ? ' checked' : '') + ' onchange="window.toggleSlkiLt(' + slki.id_slki + ',' + lt.id_luaran_tambahan + ', this.checked)">' +
                     '<span><small class="text-muted">#' + lt.id_luaran_tambahan + '</small> ' + hlText(lt.nama_luaran_tambahan, qRaw) + '</span></label>';
            }).join('') : '<i class="text-muted" style="font-size:12px;">Tidak ada luaran tambahan cocok dengan kata kunci.</i>') +
            '</div></div>'
          : '';

        slkiHtml +=
          '<div class="sak-p-diag-box">' +
            '<div class="sak-p-diag-hdr" onclick="window.toggleSakDiagCollapse(\'p\',' + d.id_diagnosa + ')">' +
              '<span><span class="badge ' + (d.kategori_sak === 'JIWA' ? 'bg-blue' : 'bg-yellow') + '" style="margin-right:5px;">' + esc(d.kategori_sak) + '</span>' + hlText(d.kode_sdki + ' ' + d.nama_diagnosa, qRaw) + ' &rarr; Luaran: ' + hlText(slki.kode_slki + ' ' + slki.nama_outcome, qRaw) + '</span>' +
              '<span class="sak-hdr-right">' +
                '<span class="badge bg-yellow">Ekspektasi: ' + esc(slki.ekspektasi || 'Membaik') + '</span>' +
                '<button type="button" class="btn-collapse-toggle" onclick="event.stopPropagation(); window.toggleSakDiagCollapse(\'p\',' + d.id_diagnosa + ')">' + (pCollapsed ? '+ Expand' : '&minus; Minimize') + '</button>' +
              '</span>' +
            '</div>' +
            '<div class="sak-group-body' + (pCollapsed ? ' is-collapsed' : '') + '" style="padding:12px;">' +
              '<div class="sak-p-metadata" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                '<div>' + ketHtml + '</div>' +
                '<button type="button" class="btn btn-xs btn-success" onclick="window.autoFillTargetOptimal(' + slki.id_slki + ')">Samakan Target = 5 (Yang Sudah Dinilai)</button>' +
              '</div>' +
              '<table class="sak-ind-table"><thead><tr><th style="width:36%;">Indikator SLKI</th><th style="width:29%;">Skor Awal (Sekarang)</th><th style="width:29%;">Skor Target (Harapan)</th><th style="width:6%; text-align:center;">Reset</th></tr></thead><tbody>' +
                (indRows || '<tr><td colspan="4">Tidak ada indikator cocok.</td></tr>') +
              '</tbody></table>' +
              ltHtml +
            '</div>' +
          '</div>';
      }

      // Tab 2: SIKI O-T-E-K
      var sikis = d.siki || [];
      var sikiBlocks = sikis.map(function (sk) {
        var skSt = getSikiState(sk);
        var details = sk.details || [];
        var pillars = ['Observasi', 'Terapeutik', 'Edukasi', 'Kolaborasi'];
        var pHtml = '';
        if (!details.length) {
          var hayEmpty = (sk.kode_pertemuan + ' ' + sk.nama_intervensi + ' ' + d.kode_sdki + ' ' + d.nama_diagnosa + ' manual kosong').toLowerCase();
          if (q && hayEmpty.indexOf(q) === -1) return '';
          pHtml =
            '<div class="v2-siki-empty-box">' +
              '<div class="v2-siki-empty-note"><b>[MISSING_DOCUMENT / Master SAK Belum Terisi]:</b> Rincian butir Observasi, Terapeutik, Edukasi, &amp; Kolaborasi untuk intervensi <b>' + esc(sk.kode_pertemuan) + ' &mdash; ' + esc(sk.nama_intervensi) + '</b> belum tersedia pada basis data master 28 SAK saat ini (tidak dilakukan fabrikasi item). Anda dapat mengisi catatan instruksi manual dari buku SIKI PPNI (opsional):</div>' +
              '<textarea class="form-control" rows="2" style="margin-top:6px; font-size:12px;" placeholder="Ketik instruksi intervensi manual untuk ' + esc(sk.kode_pertemuan) + ' (opsional)..." oninput="window.setSikiManualNote(' + sk.id_siki + ', this.value)">' + esc(skSt.manual_note || '') + '</textarea>' +
            '</div>';
        } else {
          pillars.forEach(function (kat) {
            var dets = details.filter(function (det) {
              if (det.kategori !== kat) return false;
              return !q || (det.item + ' ' + kat + ' ' + sk.nama_intervensi + ' ' + d.kode_sdki + ' ' + d.nama_diagnosa).toLowerCase().indexOf(q) !== -1;
            });
            if (!dets.length) return;
            pHtml += '<div class="sak-subcat-label" style="color:#008080; margin-top:8px;">KATEGORI: ' + hlText(kat, qRaw) + '</div>';
            dets.forEach(function (det) {
              var chk = skSt.checked_ids.indexOf(det.id) !== -1;
              var cust = skSt.custom_instr[det.id] || '';
              pHtml +=
                '<div style="padding:4px 0; border-bottom:1px dashed #f1f5f9;">' +
                  '<label class="sak-check-row">' +
                    '<input type="checkbox"' + (chk ? ' checked' : '') + ' onchange="window.toggleSikiDetail(' + sk.id_siki + ',' + det.id + ', this.checked)">' +
                    '<span>' + hlText(det.item, qRaw) + '</span>' +
                  '</label>' +
                  (chk ? '<input type="text" class="form-control" style="margin:4px 0 2px 24px; width:calc(100% - 24px); font-size:12px;" placeholder="Catatan instruksi pelaksana (opsional, mis. jadwal/frekuensi)..." value="' + esc(cust) + '" oninput="window.setSikiInstr(' + sk.id_siki + ',' + det.id + ', this.value)">' : '') +
                '</div>';
            });
          });
        }
        if (!pHtml) return '';
        return '<div style="border:1px solid #cbd5e1; border-radius:4px; padding:10px; margin-bottom:10px; background:#fcfcfd;">' +
               '<div style="font-weight:700; color:#605ca8; margin-bottom:6px;">&#10010; ' + hlText(sk.kode_pertemuan + ' — ' + sk.nama_intervensi, qRaw) + ' <span class="badge bg-purple">' + esc(sk.pertemuan) + '</span></div>' +
               pHtml + '</div>';
      }).join('');

      sikiHtml +=
        '<div class="sak-p-diag-box">' +
          '<div class="sak-p-diag-hdr" onclick="window.toggleSakDiagCollapse(\'p\',' + d.id_diagnosa + ')">' +
            '<span><span class="badge ' + (d.kategori_sak === 'JIWA' ? 'bg-blue' : 'bg-yellow') + '" style="margin-right:5px;">' + esc(d.kategori_sak) + '</span>' + hlText(d.kode_sdki + ' ' + d.nama_diagnosa, qRaw) + '</span>' +
            '<span class="sak-hdr-right">' +
              '<span class="badge bg-purple">' + sikis.length + ' Intervensi SIKI</span>' +
              '<button type="button" class="btn-collapse-toggle" onclick="event.stopPropagation(); window.toggleSakDiagCollapse(\'p\',' + d.id_diagnosa + ')">' + (pCollapsed ? '+ Expand' : '&minus; Minimize') + '</button>' +
            '</span>' +
          '</div>' +
          '<div class="sak-group-body' + (pCollapsed ? ' is-collapsed' : '') + '" style="padding:12px;">' + (sikiBlocks || '<i class="text-muted">Tidak ada item SIKI cocok dengan pencarian.</i>') + '</div>' +
        '</div>';
    });

    slkiBox.innerHTML = slkiHtml;
    sikiBox.innerHTML = sikiHtml;
    if (modalBdy) modalBdy.scrollTop = prevModalScroll;
    if (slkiBox) slkiBox.scrollTop = prevSlkiScroll;
    if (sikiBox) sikiBox.scrollTop = prevSikiScroll;
  }

  global.updateSlkiDurasi = function (idSlki, val) {
    if (slki_state[idSlki]) slki_state[idSlki].durasi = Math.max(1, Number(val) || 1);
  };
  global.setSlkiScore = function (idSlki, indId, kind, valOrEl) {
    var slki = getSlkiById(idSlki);
    var st = slki ? getSlkiState(slki) : slki_state[idSlki];
    if (!st) return;
    var cur = getIndScoreObj(st, indId);
    var v = (valOrEl && typeof valOrEl === 'object')
      ? (valOrEl.value ? Number(valOrEl.value) : null)
      : (valOrEl ? Number(valOrEl) : null);
    var ind = getSlkiIndicatorById(slki, indId);
    var scales = ind ? [ind.skala1, ind.skala2, ind.skala3, ind.skala4, ind.skala5] : [];
    var lbl = (v && scales[v - 1]) ? String(scales[v - 1]) : '';
    if (kind === 'awal') {
      cur.awal = v;
      cur.awalLabel = lbl;
      // Smart Auto-Default 5 saat Skor Awal baru diisi & Skor Target belum dipilih perawat
      if (v && !cur.target) {
        cur.target = 5;
        cur.targetLabel = scales[4] ? String(scales[4]) : 'Optimal';
      }
    } else {
      cur.target = v;
      cur.targetLabel = lbl;
    }
    if (!cur.awal && !cur.target) {
      delete st.scores[indId];
    } else {
      st.scores[indId] = cur;
    }
    refreshIndRowState(idSlki, indId);
  };
  global.autoFillTargetOptimal = function (idSlki) {
    var slki = getSlkiById(idSlki);
    if (!slki) return;
    var st = getSlkiState(slki);
    (slki.indikator || []).forEach(function (ind) {
      var sc = getIndScoreObj(st, ind.id);
      if (sc.awal) {
        sc.target = 5;
        sc.targetLabel = ind.skala5 || 'Optimal';
        st.scores[ind.id] = sc;
        refreshIndRowState(idSlki, ind.id);
      }
    });
  };
  global.clearSlkiIndicator = function (idSlki, indId) {
    if (slki_state[idSlki] && slki_state[idSlki].scores) {
      delete slki_state[idSlki].scores[indId];
    }
    refreshIndRowState(idSlki, indId);
  };
  global.toggleSlkiLt = function (idSlki, ltId, checked) {
    if (!slki_state[idSlki]) return;
    var arr = slki_state[idSlki].lt_ids;
    var i = arr.indexOf(ltId);
    if (checked && i === -1) arr.push(ltId);
    if (!checked && i !== -1) arr.splice(i, 1);
    renderSakPModalContent();
  };
  global.toggleSikiDetail = function (idSiki, detId, checked) {
    if (!siki_state[idSiki]) return;
    var arr = siki_state[idSiki].checked_ids;
    var i = arr.indexOf(detId);
    if (checked && i === -1) arr.push(detId);
    if (!checked && i !== -1) arr.splice(i, 1);
    renderSakPModalContent();
  };
  global.setSikiInstr = function (idSiki, detId, val) {
    if (siki_state[idSiki]) siki_state[idSiki].custom_instr[detId] = val;
  };
  global.setSikiManualNote = function (idSiki, val) {
    if (!siki_state[idSiki]) siki_state[idSiki] = { checked_ids: [], custom_instr: {}, manual_note: '' };
    siki_state[idSiki].manual_note = val;
  };
  global.filterSakPItems = function () {
    if (!(($('search_sak_p').value) || '').trim()) {
      manual_override_search.p = {};
    }
    renderSakPModalContent();
  };

  global.openSakPModal = function () {
    snapshot_p = { slki: JSON.parse(JSON.stringify(slki_state)), siki: JSON.parse(JSON.stringify(siki_state)) };
    applySakThemeToModals(current_kategori_sak);
    renderSakPModalContent();
    $('modal_sak_p').classList.add('open');
    var modalBdy = document.querySelector('#modal_sak_p .modal-bdy');
    if (modalBdy) modalBdy.scrollTop = 0;
    if ($('container_sak_p_content')) $('container_sak_p_content').scrollTop = 0;
    if ($('container_sak_siki_content')) $('container_sak_siki_content').scrollTop = 0;
  };

  global.batalSakP = function () {
    if (snapshot_p) {
      slki_state = snapshot_p.slki;
      siki_state = snapshot_p.siki;
    }
    $('modal_sak_p').classList.remove('open');
  };

  function hideAndClearPlanDomOnly() {
    $('sak_p_result_container').style.display = 'none';
    $('sak_p_narrative').innerHTML = '';
    $('cppt_p').value = '';
    $('container_instruksi_editor').innerHTML = '<i class="text-muted">Pilih planning SAK untuk mengisi instruksi otomatis...</i>';
    $('cppt_intruksi').value = '';
  }

  global.clearSakP = function () {
    slki_state = {};
    siki_state = {};
    hideAndClearPlanDomOnly();
  };

  function syncPlanWithActiveDiagnoses(pruneState) {
    var inf = computeInferredDiagnoses();
    var allEntries = inf.prioritas.concat(inf.tambahan);
    if (pruneState) {
      var validSlki = {};
      var validSiki = {};
      allEntries.forEach(function (e) {
        var d = e.diag;
        if (d.slki) validSlki[String(d.slki.id_slki)] = true;
        (d.siki || []).forEach(function (sk) {
          validSiki[String(sk.id_siki)] = true;
        });
      });
      Object.keys(slki_state).forEach(function (k) {
        if (!validSlki[String(k)]) delete slki_state[k];
      });
      Object.keys(siki_state).forEach(function (k) {
        if (!validSiki[String(k)]) delete siki_state[k];
      });
    }
    var pBox = $('sak_p_result_container');
    if (!allEntries.length) {
      hideAndClearPlanDomOnly();
    } else if (pBox && pBox.style.display !== 'none') {
      renderSakPFromState(false);
    }
  }

  function resetSakModalControls() {
    ['s', 'o', 'p'].forEach(function (side) {
      var inp = $('search_sak_' + side);
      if (inp) inp.value = '';
    });
    filter_kat_s = 'ALL';
    filter_kat_o = 'ALL';
    ['modal_s_kat_filters', 'modal_o_kat_filters'].forEach(function (fltId) {
      var grp = $(fltId);
      if (!grp) return;
      var btns = grp.querySelectorAll('button');
      btns.forEach(function (b, idx) {
        b.className = idx === 0 ? 'btn btn-xs btn-primary' : 'btn btn-xs btn-default';
      });
    });
    collapsed_diag = { s: {}, o: {}, p: {} };
    manual_override_search = { s: {}, o: {}, p: {} };
    var firstPlanTab = document.querySelector('#tabPlanSAK li:first-child a');
    if (firstPlanTab) global.switchPlanTab('slki', firstPlanTab);
  }

  function getSikiKatClass(kat) {
    var k = String(kat || '').toLowerCase();
    if (k.indexOf('observasi') !== -1) return 'kat-observasi';
    if (k.indexOf('terapeutik') !== -1) return 'kat-terapeutik';
    if (k.indexOf('edukasi') !== -1) return 'kat-edukasi';
    return 'kat-kolaborasi';
  }

  function renderSakPFromState(closeModal) {
    var inf = computeInferredDiagnoses();
    var allEntries = inf.prioritas.concat(inf.tambahan);
    var pLines = ['Rencana Keperawatan (SAK):', '[ SLKI (Luaran) ]'];
    var sikiLines = ['[ SIKI (Intervensi) ]'];
    var instrLines = [];
    var slkiDiagBlocks = [];
    var sikiDiagBlocks = [];

    allEntries.forEach(function (entry) {
      var d = entry.diag;
      var slki = d.slki;
      if (slki) {
        var st = getSlkiState(slki);
        pLines.push('Diagnosa: ' + d.kode_sdki + ' ' + d.nama_diagnosa);
        pLines.push('- Luaran: ' + slki.nama_outcome + ' (' + slki.kode_slki + ') [Ekspektasi: ' + (slki.ekspektasi || 'Membaik') + ']');
        var ketStr = (slki.keterangan_tindakan || '').replace(/([\._\d ]*)?\s*(x\s*24\s*jam)/i, ' ' + st.durasi + ' x 24 jam');
        if (ketStr) pLines.push('- Keterangan: ' + ketStr);

        var indLiList = [];
        (slki.indikator || []).forEach(function (ind) {
          var sc = getIndScoreObj(st, ind.id);
          if (sc.awal && sc.target) {
            pLines.push('  * ' + ind.indikator + ': Awal (' + sc.awal + '-' + sc.awalLabel + ') -> Target (' + sc.target + '-' + sc.targetLabel + ')');
            indLiList.push(
              '<li>' +
                '<div class="slki-ind-name">' + esc(ind.indikator) + ' :</div>' +
                '<div class="slki-ind-scores">' +
                  '<span class="badge badge-awal">Awal (' + sc.awal + '-' + esc(sc.awalLabel) + ')</span>' +
                  ' &rarr; ' +
                  '<span class="badge badge-target">Target (' + sc.target + '-' + esc(sc.targetLabel) + ')</span>' +
                '</div>' +
              '</li>'
            );
          } else if (sc.target) {
            pLines.push('  * ' + ind.indikator + ': Target (' + sc.target + '-' + sc.targetLabel + ')');
            indLiList.push(
              '<li>' +
                '<div class="slki-ind-name">' + esc(ind.indikator) + ' :</div>' +
                '<div class="slki-ind-scores"><span class="badge badge-target">Target (' + sc.target + '-' + esc(sc.targetLabel) + ')</span></div>' +
              '</li>'
            );
          } else if (sc.awal) {
            pLines.push('  * ' + ind.indikator + ': Awal (' + sc.awal + '-' + sc.awalLabel + ')');
            indLiList.push(
              '<li>' +
                '<div class="slki-ind-name">' + esc(ind.indikator) + ' :</div>' +
                '<div class="slki-ind-scores"><span class="badge badge-awal">Awal (' + sc.awal + '-' + esc(sc.awalLabel) + ')</span></div>' +
              '</li>'
            );
          }
        });

        var chosenLt = (slki.luaran_tambahan_list || []).filter(function (lt) {
          return st.lt_ids.indexOf(lt.id_luaran_tambahan) !== -1;
        });
        if (chosenLt.length) {
          pLines.push('- Luaran Tambahan: ' + chosenLt.map(function (x) { return x.nama_luaran_tambahan; }).join(', '));
        }

        slkiDiagBlocks.push(
          '<div style="margin-bottom:8px;">' +
            '<div class="plan-diag-hdr slki-diag-hdr" onclick="var b=this.nextElementSibling; b.style.display=(b.style.display===\'none\'?\'block\':\'none\');">' +
              '<span>&#9662; ' + esc(d.kode_sdki) + ' ' + esc(d.nama_diagnosa) + '</span>' +
            '</div>' +
            '<div class="plan-slki-body">' +
              '<div class="plan-slki-meta">' +
                '<span class="badge bg-yellow">' + esc(slki.nama_outcome) + ' (' + esc(slki.kode_slki) + ')</span>' +
                '<span class="badge bg-blue">Ekspektasi: ' + esc(slki.ekspektasi || 'Membaik') + '</span>' +
                '<span class="badge bg-gray">' + esc(st.durasi) + ' x 24 jam</span>' +
              '</div>' +
              (indLiList.length ? '<ol class="plan-slki-ol">' + indLiList.join('') + '</ol>' : '<div style="font-size:12px; color:#64748b; font-style:italic;">Belum ada indikator SLKI yang dinilai.</div>') +
              (chosenLt.length ? '<div class="plan-slki-lt"><b>Luaran Tambahan:</b> ' + esc(chosenLt.map(function (x) { return x.nama_luaran_tambahan; }).join(', ')) + '</div>' : '') +
            '</div>' +
          '</div>'
        );
      }

      var hasDiagInstr = false;
      var diagIntervCards = [];
      (d.siki || []).forEach(function (sk) {
        var skSt = getSikiState(sk);
        var details = sk.details || [];
        var mNote = (skSt.manual_note || '').trim();
        if (!details.length) {
          if (!mNote) return;
          sikiLines.push('  Intervensi: ' + sk.kode_pertemuan + ' ' + sk.nama_intervensi);
          sikiLines.push('  KATEGORI: Catatan Manual');
          sikiLines.push('  * ' + mNote);
          if (!hasDiagInstr) {
            instrLines.push('DIAGNOSA: ' + d.kode_sdki + ' ' + d.nama_diagnosa);
            hasDiagInstr = true;
          }
          instrLines.push('  INTERVENSI: ' + sk.kode_pertemuan + ' ' + sk.nama_intervensi);
          instrLines.push('  [SIKI]');
          instrLines.push('  KATEGORI: Catatan Manual');
          instrLines.push('  - Catatan Instruksi Manual:');
          instrLines.push('    ' + mNote);
          diagIntervCards.push(
            '<div class="plan-siki-interv">' +
              '<div class="plan-siki-interv-hdr">' +
                '<span class="badge bg-purple">' + esc(sk.kode_pertemuan) + '</span>' +
                '<span>' + esc(sk.nama_intervensi) + '</span>' +
              '</div>' +
              '<div class="plan-siki-kat-wrap">' +
                '<span class="plan-kat-pill kat-terapeutik">CATATAN MANUAL</span>' +
                '<ul class="plan-siki-list"><li>' + esc(mNote) + '</li></ul>' +
              '</div>' +
            '</div>'
          );
          return;
        }
        if (!skSt.checked_ids.length) return;
        sikiLines.push('  Intervensi: ' + sk.kode_pertemuan + ' ' + sk.nama_intervensi);
        if (!hasDiagInstr) {
          instrLines.push('DIAGNOSA: ' + d.kode_sdki + ' ' + d.nama_diagnosa);
          hasDiagInstr = true;
        }
        instrLines.push('  INTERVENSI: ' + sk.kode_pertemuan + ' ' + sk.nama_intervensi);
        instrLines.push('  [SIKI]');
        var katHtmlArr = [];
        ['Observasi', 'Terapeutik', 'Edukasi', 'Kolaborasi'].forEach(function (kat) {
          var picked = details.filter(function (det) {
            return det.kategori === kat && skSt.checked_ids.indexOf(det.id) !== -1;
          });
          if (!picked.length) return;
          sikiLines.push('  KATEGORI: ' + kat);
          instrLines.push('  KATEGORI: ' + kat);
          var liItems = [];
          picked.forEach(function (det) {
            var cust = (skSt.custom_instr[det.id] || '').trim();
            sikiLines.push('  * ' + det.item + (cust ? ' [' + cust + ']' : ''));
            instrLines.push('  - ' + det.item + ':');
            instrLines.push('    ' + (cust || 'Laksanakan sesuai jadwal asuhan perawat'));
            liItems.push('<li>' + esc(det.item) + (cust ? ' <span class="plan-siki-note">' + esc(cust) + '</span>' : '') + '</li>');
          });
          katHtmlArr.push(
            '<div class="plan-siki-kat-wrap">' +
              '<span class="plan-kat-pill ' + getSikiKatClass(kat) + '">KATEGORI: ' + esc(kat) + '</span>' +
              '<ul class="plan-siki-list">' + liItems.join('') + '</ul>' +
            '</div>'
          );
        });
        if (katHtmlArr.length) {
          diagIntervCards.push(
            '<div class="plan-siki-interv">' +
              '<div class="plan-siki-interv-hdr">' +
                '<span class="badge bg-purple">' + esc(sk.kode_pertemuan) + '</span>' +
                '<span>' + esc(sk.nama_intervensi) + '</span>' +
              '</div>' +
              katHtmlArr.join('') +
            '</div>'
          );
        }
      });
      if (diagIntervCards.length) {
        sikiDiagBlocks.push(
          '<div style="margin-bottom:8px;">' +
            '<div class="plan-diag-hdr siki-diag-hdr" onclick="var b=this.nextElementSibling; b.style.display=(b.style.display===\'none\'?\'block\':\'none\');">' +
              '<span>&#9662; ' + esc(d.kode_sdki) + ' ' + esc(d.nama_diagnosa) + '</span>' +
            '</div>' +
            '<div>' + diagIntervCards.join('') + '</div>' +
          '</div>'
        );
      }
    });

    var fullP = pLines.join('\n') + (sikiLines.length > 1 ? '\n\n' + sikiLines.join('\n') : '');
    $('cppt_p').value = fullP;
    var instrText = instrLines.join('\n');
    $('cppt_intruksi').value = instrText;

    if (form_mode_kalimat) {
      var sentDraft = buildSakSentencesFromPayload(getCurrentDraftSakPayload());
      $('sak_p_narrative').innerHTML = sentDraft.pHtml
        ? renderKalimatPreviewBox(sentDraft.pHtml, true, true)
        : renderKalimatPreviewBox(sentDraft.p || '-', true, false);
      $('container_instruksi_editor').innerHTML = sentDraft.intruksiHtml
        ? renderKalimatPreviewBox(sentDraft.intruksiHtml, false, true)
        : (sentDraft.intruksi ? renderKalimatPreviewBox(sentDraft.intruksi, false, false) : '<i class="text-muted">Belum ada tindakan SIKI yang dicentang.</i>');
    } else {
      var slkiColHtml =
        '<div class="plan-col plan-col-slki">' +
          '<div class="plan-col-title"><span class="badge bg-blue">SLKI (Outcome)</span></div>' +
          (slkiDiagBlocks.length ? slkiDiagBlocks.join('') : '<i class="text-muted">Belum ada diagnosis SLKI terpilih.</i>') +
        '</div>';
      var sikiColHtml =
        '<div class="plan-col plan-col-siki">' +
          '<div class="plan-col-title"><span class="badge bg-purple">SIKI (Intervensi)</span></div>' +
          (sikiDiagBlocks.length ? sikiDiagBlocks.join('') : '<i class="text-muted">Belum ada tindakan SIKI yang dipilih.</i>') +
        '</div>';
      $('sak_p_narrative').innerHTML = '<div class="plan-split-grid">' + slkiColHtml + sikiColHtml + '</div>';
      $('container_instruksi_editor').innerHTML = instrText ? format_instruksi_text(instrText) : '<i class="text-muted">Belum ada tindakan SIKI yang dicentang.</i>';
    }
    $('sak_p_result_container').style.display = 'block';

    if (closeModal) $('modal_sak_p').classList.remove('open');
  }

  global.terapkanSakP = function () {
    renderSakPFromState(true);
  };

  global.toggleFormKalimatMode = function (checked) {
    form_mode_kalimat = !!checked;
    var chk = $('chk_form_mode_kalimat');
    if (chk) chk.checked = form_mode_kalimat;
    renderGroupedSelected('s');
    renderGroupedSelected('o');
    calculateSakInference();
    var pBox = $('sak_p_result_container');
    if (pBox && pBox.style.display !== 'none') {
      var inf = computeInferredDiagnoses();
      if (inf.prioritas.length || inf.tambahan.length) {
        renderSakPFromState(false);
      } else if ($('cppt_p').value) {
        $('sak_p_narrative').innerHTML = form_mode_kalimat
          ? renderKalimatPreviewBox($('cppt_p').value, true)
          : format_cppt_text($('cppt_p').value);
        $('container_instruksi_editor').innerHTML = $('cppt_intruksi').value
          ? (form_mode_kalimat ? renderKalimatPreviewBox($('cppt_intruksi').value, false) : format_instruksi_text($('cppt_intruksi').value))
          : '<i class="text-muted">Pilih planning SAK untuk mengisi instruksi otomatis...</i>';
      }
    }
  };

  global.toggleHistoryKalimatMode = function (checked) {
    history_mode_kalimat = !!checked;
    var chk = $('chk_history_mode_kalimat');
    if (chk) chk.checked = history_mode_kalimat;
    load_cppt();
  };

  // =========================================================================
  // SIMULASI MODAL PENUNJANG (GAMBARAN UTUH SIMRS SAAT UAT)
  // =========================================================================
  global.openPenunjangModal = function (modalId) {
    if (modalId === 'modal_resep') {
      var listEl = $('resep_obat_select');
      if (listEl) {
        listEl.innerHTML = (global.RSJ_OBAT_LIST || []).map(function (o) {
          return '<option value="' + esc(o.nama_obat) + '">' + esc(o.nama_obat) + ' — ' + esc(o.kelas_farmakologi) + '</option>';
        }).join('');
      }
    }
    var m = $(modalId);
    if (m) m.classList.add('open');
  };
  global.closeModalById = function (modalId) {
    var m = $(modalId);
    if (m) m.classList.remove('open');
  };

  global.onChangeLabPaketMode = function (val) {
    if ($('lab_paket_wrap')) $('lab_paket_wrap').style.display = (val === '1') ? 'block' : 'none';
    if ($('lab_manual_wrap')) $('lab_manual_wrap').style.display = (val === '0') ? 'block' : 'none';
  };

  global.applyPenunjangLab = function () {
    var modeEl = $('pasien_lab_is_paket');
    var ketEl = $('lab_kondisi_klinis');
    if (!modeEl) return;
    var mode = modeEl.value;
    var kondisi = ketEl ? (ketEl.value || '').trim() : '';
    var paketEl = $('pasien_lab_paket');
    var manEl = $('pasien_lab_pelayanan_manual');
    var text = mode === '1'
      ? '[Paket] ' + (paketEl ? paketEl.value : '')
      : '[Satuan] ' + (manEl ? Array.from(manEl.selectedOptions).map(function (o) { return o.value; }).join(', ') : '');
    if (kondisi) text += ' (Ket: ' + kondisi + ')';
    if (text) penunjang_draft.lab.push(text);
    renderPenunjangChips();
    closeModalById('modal_lab');
  };

  global.applyPenunjangResep = function () {
    var obEl = $('resep_obat_select');
    var sgEl = $('resep_signa');
    if (!obEl) return;
    var ob = obEl.value;
    var sg = ((sgEl ? sgEl.value : '') || '2x1').trim();
    if (ob) penunjang_draft.resep.push(ob + ' (' + sg + ')');
    renderPenunjangChips();
    closeModalById('modal_resep');
  };

  global.applyPenunjangSimple = function (key, inputId, modalId) {
    var inp = $(inputId);
    if (!inp) return;
    var val = (inp.value || '').trim();
    if (val) {
      if (Array.isArray(penunjang_draft[key])) penunjang_draft[key].push(val);
      else penunjang_draft[key] = val;
    }
    renderPenunjangChips();
    closeModalById(modalId);
  };

  global.removePenunjangItem = function (key, idx) {
    if (Array.isArray(penunjang_draft[key])) penunjang_draft[key].splice(idx, 1);
    else penunjang_draft[key] = '';
    renderPenunjangChips();
    calculateSakInference();
  };

  function renderPenunjangChips() {
    var area = $('penunjang_chips_area');
    if (!area) return;
    var chips = [];
    penunjang_draft.diagnosa_icd.forEach(function (v, i) { chips.push(['diagnosa_icd', i, 'ICD: ' + v]); });
    penunjang_draft.resep.forEach(function (v, i) { chips.push(['resep', i, 'Resep: ' + v]); });
    penunjang_draft.tindakan.forEach(function (v, i) { chips.push(['tindakan', i, 'Tindakan: ' + v]); });
    penunjang_draft.lab.forEach(function (v, i) { chips.push(['lab', i, 'Lab: ' + v]); });
    penunjang_draft.radiologi.forEach(function (v, i) { chips.push(['radiologi', i, 'Radiologi: ' + v]); });
    penunjang_draft.fisioterapi.forEach(function (v, i) { chips.push(['fisioterapi', i, 'Fisioterapi: ' + v]); });
    if (penunjang_draft.poli_lain) chips.push(['poli_lain', 0, 'Poli Lain: ' + penunjang_draft.poli_lain]);
    if (penunjang_draft.reqranap) chips.push(['reqranap', 0, 'Req Ranap: ' + penunjang_draft.reqranap]);
    area.innerHTML = chips.map(function (c) {
      return '<span class="penunjang-chip">' + esc(c[2]) + ' <button type="button" onclick="window.removePenunjangItem(\'' + c[0] + '\',' + c[1] + ')">&times;</button></span>';
    }).join('');
  }

  // =========================================================================
  // SAVE / EDIT / DELETE / DPJP VERIFIKASI & FORMATTER HISTORY (data_cppt.php)
  // =========================================================================
  function getSdkiKatBadgeClass(kat) {
    if (kat === 'Mayor') return 'bg-blue';
    if (kat === 'Minor') return 'bg-gray';
    if (kat === 'Kondisi Klinis Terkait') return 'bg-purple';
    return 'bg-yellow';
  }

  function getSdkiKatTextClass(kat) {
    if (kat === 'Mayor') return 'hist-sak-text-mayor';
    if (kat === 'Minor') return 'hist-sak-text-minor';
    if (kat === 'Kondisi Klinis Terkait') return 'hist-sak-text-kondisi';
    return 'hist-sak-text-etiologi';
  }

  function getSakCategoryByKode(kodeSdki) {
    var diags = global.SAK_MASTER_28 || [];
    for (var i = 0; i < diags.length; i++) {
      if (diags[i].kode_sdki === kodeSdki) return diags[i].kategori_sak || '';
    }
    return '';
  }

  function getSakCategoryBySlkiKode(kodeSlki) {
    var diags = global.SAK_MASTER_28 || [];
    for (var i = 0; i < diags.length; i++) {
      if (diags[i].slki && diags[i].slki.kode_slki === kodeSlki) return diags[i].kategori_sak || '';
    }
    return '';
  }

  function showUatToast(message, type) {
    var box = $('uat_toast_container');
    if (!box || typeof document === 'undefined') return;
    var el = document.createElement('div');
    var cls = type === 'error' ? ' is-error' : (type === 'warn' ? ' is-warn' : (type === 'info' ? ' is-info' : ''));
    var icon = type === 'error' ? '&#10006; ' : (type === 'warn' ? '&#9888; ' : (type === 'info' ? '&#8505; ' : '&#10003; '));
    el.className = 'uat-toast' + cls;
    el.innerHTML = '<span>' + icon + esc(message) + '</span>' +
                   '<button type="button" class="uat-toast-close" aria-label="Tutup">&times;</button>';
    var btn = el.querySelector('.uat-toast-close');
    if (btn) btn.onclick = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    box.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 4200);
  }

  function buildSakPointHtmlFromPayload(payload, cppt) {
    if (!payload) return { sHtml: '', oHtml: '', aHtml: '' };
    var ids = payload.selected_sdki_ids || [];
    var diags = global.SAK_MASTER_28 || [];
    var katOrder = ['Mayor', 'Minor', 'Penyebab', 'Fisiologis', 'Psikologis', 'Situasional', 'Faktor Mekanis', 'Faktor Ekonomi', 'Faktor Lingkungan', 'Faktor Risiko', 'Kondisi Klinis Terkait'];

    var buildSideHtml = function (sideUpper, freeText) {
      var blocks = [];
      diags.forEach(function (d) {
        var picked = (d.sdki_detail || []).filter(function (det) {
          return isItemForSide(det, sideUpper) && ids.indexOf(det.id) !== -1;
        });
        if (!picked.length) return;
        var katBadge = '<span class="badge ' + (d.kategori_sak === 'JIWA' ? 'bg-blue' : 'bg-yellow') + '" style="font-size:10px;">' + esc(d.kategori_sak) + '</span>';
        var diagColorCls = d.kategori_sak === 'FISIK' ? 'sak-text-fisik' : 'sak-text-jiwa';
        var byKat = {};
        var katKeys = [];
        picked.forEach(function (it) {
          var k = it.kategori || 'Lainnya';
          if (!byKat[k]) {
            byKat[k] = [];
            katKeys.push(k);
          }
          byKat[k].push(it);
        });
        katKeys.sort(function (a, b) {
          var ia = katOrder.indexOf(a);
          var ib = katOrder.indexOf(b);
          if (ia === -1 && ib === -1) return 0;
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          return ia - ib;
        });
        var rowsHtml = katKeys.map(function (k) {
          return '<div class="hist-sak-kat-row">' +
                   '<span class="badge ' + getSdkiKatBadgeClass(k) + ' hist-sak-kat-badge">' + esc(k) + '</span>' +
                   renderNumberedChecklistHtml(byKat[k], getSdkiKatTextClass(k)) +
                 '</div>';
        }).join('');
        blocks.push(
          '<div class="hist-sak-group">' +
            '<div class="hist-sak-diag-hdr">' + katBadge + '<span class="' + diagColorCls + '">' + esc(d.kode_sdki + ' ' + d.nama_diagnosa) + '</span></div>' +
            '<div class="hist-sak-kat-list">' + rowsHtml + '</div>' +
          '</div>'
        );
      });
      var freeLines = String(freeText || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (freeLines.length) {
        blocks.push(
          '<div class="hist-sak-group">' +
            '<div class="hist-sak-diag-hdr" style="color:#0f766e;"><span class="badge bg-teal" style="font-size:10px;">Bebas</span><span>Lain-lain (Narasi)</span></div>' +
            renderNumberedChecklistHtml(freeLines, '') +
          '</div>'
        );
      }
      return blocks.join('');
    };

    var inf = computeInferredDiagnosesFromIds(ids);
    var aParts = [];
    var renderACard = function (entry, isPri) {
      var d = entry.diag;
      var extra = [];
      if (entry.causes.length) extra.push('b.d.: ' + entry.causes.map(function (c, i) { return '[' + (i + 1) + '] ' + c.item; }).join(', '));
      if (entry.faktorRisiko.length) extra.push('Faktor Risiko: ' + entry.faktorRisiko.map(function (c, i) { return '[' + (i + 1) + '] ' + c.item; }).join(', '));
      if (entry.kondisi.length) extra.push('Kondisi Klinis: ' + entry.kondisi.map(function (c, i) { return '[' + (i + 1) + '] ' + c.item; }).join(', '));
      var katTag = '<span class="badge ' + (d.kategori_sak === 'JIWA' ? 'bg-blue' : 'bg-yellow') + '" style="font-size:10px; margin-right:4px;">' + esc(d.kategori_sak) + '</span>';
      return '<div class="hist-a-card' + (isPri ? '' : ' is-tambahan') + '">' +
               '<div>' + katTag + '<span class="badge ' + (isPri ? 'bg-green' : 'bg-pink') + '">' +
                 esc(d.kode_sdki) + ' ' + esc(d.nama_diagnosa) + ' (' + entry.pct + '% | ' + esc(d.jenis_diagnosis) + ')' +
               '</span></div>' +
               '<div class="hist-a-def">' + esc(d.definisi || '-') + '</div>' +
               (extra.length ? '<div class="hist-a-extra">' + esc(extra.join(' | ')) + '</div>' : '') +
             '</div>';
    };
    if (inf.prioritas.length) {
      aParts.push('<div class="hist-a-sec-title">Diagnosa Prioritas (&ge; 80% / Faktor Risiko Terpenuhi):</div>' +
        inf.prioritas.map(function (e) { return renderACard(e, true); }).join(''));
    }
    if (inf.tambahan.length) {
      aParts.push(
        '<details class="hist-tambahan-collapse">' +
          '<summary class="hist-tambahan-summary">' +
            '<span class="hist-tambahan-arrow">&#9654;</span>' +
            '<span>Diagnosa Tambahan (&lt; 80%)</span>' +
            '<span class="badge bg-pink" style="font-size:10px;">' + inf.tambahan.length + ' diagnosa</span>' +
            '<small style="font-weight:500; color:#9d174d;">(Klik untuk tampilkan)</small>' +
          '</summary>' +
          '<div class="hist-tambahan-body">' +
            inf.tambahan.map(function (e) { return renderACard(e, false); }).join('') +
          '</div>' +
        '</details>'
      );
    }
    var icdStr = (cppt && cppt.diagnosa)
      ? cppt.diagnosa
      : ((payload.penunjang_draft && payload.penunjang_draft.diagnosa_icd && payload.penunjang_draft.diagnosa_icd.length)
        ? payload.penunjang_draft.diagnosa_icd.join(', ')
        : '');
    if (icdStr) {
      aParts.push('<div style="margin-top:4px;"><span class="kal-chip kal-icd">ICD-10: ' + esc(icdStr) + '</span></div>');
    }

    return {
      sHtml: buildSideHtml('S', payload.sak_s_freeteks),
      oHtml: buildSideHtml('O', payload.sak_o_freeteks),
      aHtml: aParts.join('')
    };
  }

  function format_cppt_text(text) {
    if (!text) return '-';
    var safe = esc(text);
    var lines = safe.split('\n');
    var out = [];
    var currentPlanKat = '';
    lines.forEach(function (line) {
      var trimmed = line.replace(/\s+$/, '');
      if (!trimmed) { out.push('<br>'); return; }
      if (/^\[\s*SLKI\s*\(Luaran\)\s*\]$/.test(trimmed.trim())) {
        out.push('<div class="plan-sec-heading">SLKI (Luaran)</div>');
        return;
      }
      if (/^\[\s*SIKI\s*\(Intervensi\)\s*\]$/.test(trimmed.trim())) {
        out.push('<div style="margin-top:6px;"><span class="badge bg-purple">SIKI (Intervensi)</span></div>');
        return;
      }
      var diagPlanMatch = line.match(/^Diagnosa:\s*(.+)$/i);
      if (diagPlanMatch) {
        var diagText = diagPlanMatch[1].trim();
        var kodeM = diagText.match(/\b(D\.\d{4})\b/);
        currentPlanKat = kodeM ? getSakCategoryByKode(kodeM[1]) : '';
        var diagCls = currentPlanKat === 'FISIK' ? 'sak-text-fisik' : (currentPlanKat === 'JIWA' ? 'sak-text-jiwa' : '');
        out.push('<div style="margin-top:5px;"><b>Diagnosa:</b> ' + (diagCls ? '<span class="' + diagCls + '">' + diagText + '</span>' : '<b>' + diagText + '</b>') + '</div>');
        return;
      }
      trimmed = trimmed.replace(/^-\s*\[FISIK\]/, '<span class="badge bg-yellow" style="font-size:10px;">FISIK</span>');
      trimmed = trimmed.replace(/^-\s*\[JIWA\]/, '<span class="badge bg-blue" style="font-size:10px;">JIWA</span>');
      trimmed = trimmed.replace(/\((\d+)%\)$/, function (m, p) {
        return '<span class="badge ' + (Number(p) >= 80 ? 'bg-green' : 'bg-pink') + '">' + p + '%</span>';
      });
      trimmed = trimmed.replace(/^(Subjektif SAK:|Objektif SAK:|Diagnosa Keperawatan \(SAK\):|Rencana Keperawatan \(SAK\):|Diagnosa: .*|Intervensi: .*|KATEGORI: .*)/, '<b>$1</b>');
      trimmed = trimmed.replace(/(D\.\d{4}\s+[A-Za-z0-9\s,\/-]+?)(?=\s*(?:<|$|:))/g, '<b>$1</b>');

      var indMatch = line.match(/^(\s*-\s+[^:]+:|\s*\*\s+[^:]+:)\s+(.*)$/);
      if (indMatch) {
        var lbl = indMatch[1];
        var val = (indMatch[2] || '').trim();
        if (val === '' || val === '-') return; // sembunyikan indikator bernilai '-'
        if (/-\s*Luaran\s+Tambahan:/i.test(lbl)) {
          out.push('<div class="plan-slki-lt" style="margin-left:10px;"><b>Luaran Tambahan:</b> ' + val + '</div>');
          return;
        }
        if (/-\s*Luaran:/i.test(lbl)) {
          var lKat = currentPlanKat;
          if (!lKat) {
            var slkiM = val.match(/\((L\.\d+)\)/);
            if (slkiM) lKat = getSakCategoryBySlkiKode(slkiM[1]);
          }
          var lCls = lKat === 'FISIK' ? 'sak-text-fisik' : (lKat === 'JIWA' ? 'sak-text-jiwa' : '');
          var eksM = val.match(/^(.*?)(\s*\[Ekspektasi:[^\]]+\])$/i);
          var luaranHtml = eksM
            ? '<span class="' + lCls + '">' + eksM[1].trim() + '</span> <span class="plan-ekspektasi-text">' + eksM[2].trim() + '</span>'
            : '<span class="' + lCls + '">' + val + '</span>';
          out.push('<div style="padding-left:10px;">' + lbl + ' ' + luaranHtml + '</div>');
          return;
        }
        if (/-\s*Keterangan:/i.test(lbl)) {
          var ketHtml = val.replace(/(\b\d+\s*x\s*24\s*jam\b|\b\d+\s*x\s*\d+\s*(?:jam|menit|hari)\b)/gi, '<strong class="plan-durasi-em">$1</strong>');
          out.push('<div style="padding-left:10px;">' + lbl + ' ' + ketHtml + '</div>');
          return;
        }
        if (/^\s*\*\s+/.test(lbl)) {
          var lblTitle = lbl.replace(/^\s*\*\s+/, '').replace(/:$/, '').trim();
          var isAwalVal = /^Awal\s*(?:\(\d+-[^)]+\)|\d+)/i.test(val);
          var isTargetVal = /^Target\s*(?:\(\d+-[^)]+\)|\d+)/i.test(val) || /^\d+\./.test(val);
          if (isAwalVal && val.indexOf('-&gt;') !== -1) {
            var parts2 = val.split('-&gt;');
            out.push(
              '<div style="padding-left:18px; margin-top:3px;">' +
                '<div style="font-weight:700; color:#1e293b;">&bull; ' + lblTitle + ' :</div>' +
                '<div style="padding-left:12px; margin-top:2px;"><span class="badge badge-awal">' + parts2[0].trim() + '</span> &rarr; <span class="badge badge-target">' + parts2[1].trim() + '</span></div>' +
              '</div>'
            );
            return;
          }
          if (isAwalVal) {
            out.push(
              '<div style="padding-left:18px; margin-top:3px;">' +
                '<div style="font-weight:700; color:#1e293b;">&bull; ' + lblTitle + ' :</div>' +
                '<div style="padding-left:12px; margin-top:2px;"><span class="badge badge-awal">' + val + '</span></div>' +
              '</div>'
            );
            return;
          }
          if (isTargetVal) {
            out.push(
              '<div style="padding-left:18px; margin-top:3px;">' +
                '<div style="font-weight:700; color:#1e293b;">&bull; ' + lblTitle + ' :</div>' +
                '<div style="padding-left:12px; margin-top:2px;"><span class="badge badge-target">' + val + '</span></div>' +
              '</div>'
            );
            return;
          }
        }
      }

      var katMatch = line.match(/^\s+KATEGORI:\s*(.*)$/i);
      if (katMatch) {
        out.push('<div style="padding-left:18px; margin-top:3px;"><span class="plan-kat-pill ' + getSikiKatClass(katMatch[1]) + '">KATEGORI: ' + katMatch[1].trim() + '</span></div>');
      } else if (/^\s+Intervensi:/i.test(line)) {
        out.push('<div class="hist-siki-interv">' + trimmed.trim() + '</div>');
      } else if (/^\s*\*\s+/.test(line)) {
        var itemTxt = trimmed.trim().replace(/^\*\s+/, '').replace(/\[([^\]]+)\]$/, '<span class="plan-siki-note">$1</span>');
        out.push('<div class="hist-siki-item">&bull; ' + itemTxt + '</div>');
      } else if (/^\s*-\s+/.test(line)) {
        out.push('<div style="padding-left:10px;">' + trimmed + '</div>');
      } else {
        out.push('<div>' + trimmed + '</div>');
      }
    });
    return out.join('');
  }

  function format_instruksi_text(text) {
    if (!text) return '-';
    var lines = text.split('\n');
    var out = [];
    lines.forEach(function (line) {
      var trimmed = line.replace(/\s+$/, '');
      if (!trimmed) return;
      if (/^DIAGNOSA:\s*(.*)$/.test(trimmed)) {
        out.push('<div style="margin-top:6px; border-bottom:1px solid #ddd; padding-bottom:2px;"><b>' + esc(trimmed) + '</b></div>');
      } else if (/^\s+INTERVENSI:\s*(.*)$/.test(line)) {
        out.push('<div style="margin-left:10px; margin-top:4px; color:#605ca8;"><b>' + esc(trimmed.trim()) + '</b></div>');
      } else if (/^\s+\[.*\]$/.test(line)) {
        out.push('<div style="margin-left:18px; font-size:11px;"><b>' + esc(trimmed.trim()) + '</b></div>');
      } else if (/^\s+KATEGORI:/.test(line)) {
        out.push('<div style="margin-left:26px; color:#237804; font-size:11.5px;"><b>' + esc(trimmed.trim()) + '</b></div>');
      } else if (/^\s+-\s+/.test(line)) {
        out.push('<div style="margin-left:34px; font-weight:600; font-size:12px;">&bull; ' + esc(trimmed.trim().slice(2)) + '</div>');
      } else if (/^\s+/.test(line)) {
        out.push('<div class="hanging-indent" style="margin-left:48px; font-size:12px;">' + esc(trimmed.trim()) + '</div>');
      } else {
        out.push('<div style="font-size:12px;">' + esc(trimmed) + '</div>');
      }
    });
    return out.join('');
  }

  function stripTambahanFromPlainA(text) {
    if (!text) return '-';
    var lines = String(text).split('\n');
    var kept = [];
    var skipIndented = false;
    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (/^Diagnosa Tambahan/i.test(trimmed)) {
        skipIndented = true;
        return;
      }
      if (/\[Diagnosis tambahan/i.test(trimmed)) {
        skipIndented = true;
        return;
      }
      var pctMatch = trimmed.match(/^(?:-|\d+\.)\s*(?:D\.\d{4}|.*)\((\d+(?:\.\d+)?)%\)/);
      if (pctMatch && Number(pctMatch[1]) < 80) {
        skipIndented = true;
        return;
      }
      if (skipIndented) {
        if (/^\s+/.test(line) && !/^(?:-|\d+\.|Diagnosa)/i.test(trimmed)) {
          return;
        }
        skipIndented = false;
      }
      kept.push(line);
    });
    var res = kept.join('\n').trim();
    return res || '-';
  }
  global.stripTambahanFromPlainA = stripTambahanFromPlainA;

  function renderPrintCpptSheet(scope) {
    var sheetEl = $('cppt_print_sheet');
    if (!sheetEl) return;
    var pt = global.UatCpptAdapter.getPatientByReg(currentReg);
    var tglMulai = parseIndoDateToIso($('filter_tgl_mulai') ? $('filter_tgl_mulai').value : '');
    var tglSelesai = parseIndoDateToIso($('filter_tgl_selesai') ? $('filter_tgl_selesai').value : '');
    var rows = (scope === 'norm')
      ? global.UatCpptAdapter.listCpptByRm(pt.no_rm, tglMulai, tglSelesai)
      : global.UatCpptAdapter.listCppt(currentReg, tglMulai, tglSelesai).slice().sort(function (a, b) {
          return String(a.tgl_perawatan).localeCompare(String(b.tgl_perawatan)) || (a.id_soap_dr - b.id_soap_dr);
        });

    var headerHtml =
      '<table class="print-cppt-hdr">' +
        '<tr>' +
          '<td style="width:60%; text-align:center; vertical-align:middle;">' +
            '<b style="font-size:13px;">RS JIWA DAERAH PROVINSI LAMPUNG</b><br>' +
            'Jl. Raya Gedong Tataan KM. 13 | Telp (0721) 271170 | E-mail: rsj@lampungprov.go.id' +
          '</td>' +
          '<td style="width:40%;" rowspan="2">' +
            '<table class="print-cppt-subhdr" style="width:100%; border-collapse:collapse;">' +
              '<tr><td style="width:38%;">Nomor RM</td><td>: <b>' + esc(pt.no_rm) + '</b></td></tr>' +
              '<tr><td>Nama Pasien</td><td>: <b>' + esc(pt.nama_pasien) + '</b></td></tr>' +
              '<tr><td>Tanggal Lahir</td><td>: ' + esc(pt.tempat_lahir) + ', ' + esc(formatDateOnlyIndo(pt.tgl_lahir)) + '</td></tr>' +
              '<tr><td>Ruangan</td><td>: ' + esc(pt.nama_ruangan) + '</td></tr>' +
              '<tr><td>Cakupan Cetak</td><td>: ' + (scope === 'norm' ? 'Seluruh No. RM' : 'No. Reg ' + esc(pt.no_reg)) + '</td></tr>' +
            '</table>' +
          '</td>' +
        '</tr>' +
        '<tr><td style="text-align:center; font-weight:700; font-size:12.5px;">CATATAN PERKEMBANGAN PASIEN TERINTEGRASI (CPPT) &mdash; VERSI KALIMAT BAKU</td></tr>' +
      '</table>';

    var bodyRows = '';
    if (!rows.length) {
      bodyRows = '<tr><td colspan="5" style="text-align:center;"><i>Tidak ada catatan CPPT pada rentang tanggal yang dipilih.</i></td></tr>';
    } else {
      bodyRows = rows.map(function (cppt) {
        var isPr = cppt.ref === 'pr';
        var useSent = isPr && (cppt.sak_payload || cppt.kalimat_soap);
        var sent = useSent
          ? (cppt.sak_payload
              ? buildSakSentencesFromPayload(cppt.sak_payload, cppt, { excludeTambahan: true })
              : cppt.kalimat_soap)
          : null;

        var soapHtml = useSent
          ? '<div class="print-soap-row"><b>S:</b> ' + (sent.sHtml ? formatKalimatParagraphsHtml(sent.sHtml, true) : formatKalimatParagraphsHtml(sent.s)) + '</div>' +
            '<div class="print-soap-row"><b>O:</b> ' + (sent.oHtml ? formatKalimatParagraphsHtml(sent.oHtml, true) : formatKalimatParagraphsHtml(sent.o)) + '</div>' +
            '<div class="print-soap-row"><b>A:</b> ' + (sent.aHtml ? formatKalimatParagraphsHtml(sent.aHtml, true) : formatKalimatParagraphsHtml(sent.a)) + '</div>' +
            '<div class="print-soap-row"><b>P:</b> ' + (sent.pHtml ? formatKalimatParagraphsHtml(sent.pHtml, true) : formatKalimatParagraphsHtml(sent.p)) + '</div>'
          : '<div class="print-soap-row"><b>S:</b> ' + format_cppt_text(cppt.s) + '</div>' +
            '<div class="print-soap-row"><b>O:</b> ' + format_cppt_text(cppt.o) + '</div>' +
            '<div class="print-soap-row"><b>A:</b> ' + format_cppt_text(stripTambahanFromPlainA(cppt.a)) + (cppt.diagnosa ? '<div><b>' + esc(cppt.diagnosa) + '</b></div>' : '') + '</div>' +
            '<div class="print-soap-row"><b>P:</b> ' + format_cppt_text(cppt.p) + '</div>';

        var extrasPrint = [];
        if (cppt.resep_obat) extrasPrint.push('<div class="print-soap-row"><b>Resep Obat:</b> ' + esc(cppt.resep_obat) + '</div>');
        if (cppt.tindakan) extrasPrint.push('<div class="print-soap-row"><b>Tindakan:</b> ' + esc(cppt.tindakan) + '</div>');
        if (cppt.lab) extrasPrint.push('<div class="print-soap-row"><b>Req Lab:</b> ' + esc(cppt.lab) + '</div>');
        if (cppt.radiologi) extrasPrint.push('<div class="print-soap-row"><b>Req Radiologi:</b> ' + esc(cppt.radiologi) + '</div>');
        if (cppt.fisioterapi) extrasPrint.push('<div class="print-soap-row"><b>Req Fisioterapi:</b> ' + esc(cppt.fisioterapi) + '</div>');
        if (cppt.poli_lain) extrasPrint.push('<div class="print-soap-row"><b>Req Poli Lain:</b> ' + esc(cppt.poli_lain) + '</div>');
        if (cppt.reqranap) extrasPrint.push('<div class="print-soap-row"><b>Req Ranap:</b> ' + esc(cppt.reqranap) + '</div>');
        if (cppt.evaluasi) extrasPrint.push('<div class="print-soap-row"><b>Evaluasi:</b> ' + esc(cppt.evaluasi) + '</div>');
        if (cppt.penilaian) extrasPrint.push('<div class="print-soap-row"><b>Penilaian:</b> ' + esc(cppt.penilaian) + '</div>');

        var instrPrint = useSent
          ? (sent.intruksiHtml ? formatKalimatParagraphsHtml(sent.intruksiHtml, true) : (sent.intruksi ? formatKalimatParagraphsHtml(sent.intruksi) : '-'))
          : (cppt.intruksi ? format_instruksi_text(cppt.intruksi) : '-');

        var verifPrint = '-';
        if (Number(cppt.verified_by || 0) > 0) {
          verifPrint = '<b>' + esc(cppt.nama_dpjp_verif || pt.nama_dokter) + '</b><br><small>Terverifikasi: ' + esc(formatTglIndo(cppt.verified_at)) + '</small>' +
            (cppt.feedback_dpjp ? '<br><small>Arahan: ' + esc(cppt.feedback_dpjp) + '</small>' : '');
        } else if (isPr) {
          verifPrint = '<i>Menunggu verifikasi DPJP</i>';
        }

        return '<tr>' +
          '<td style="text-align:center; width:12%;">' + esc(formatTglIndo(cppt.tgl_perawatan)) + '</td>' +
          '<td style="text-align:center; width:14%;"><b>' + esc(cppt.nama_dokter) + '</b><br>' + esc(cppt.nama_profesi) + '</td>' +
          '<td style="width:42%;">' + soapHtml + extrasPrint.join('') + '</td>' +
          '<td style="width:19%;">' + instrPrint + '</td>' +
          '<td style="width:13%;">' + verifPrint + '</td>' +
        '</tr>';
      }).join('');
    }

    sheetEl.innerHTML = headerHtml +
      '<table class="print-cppt-table" style="margin-top:6px;">' +
        '<thead><tr>' +
          '<th>Tgl / Jam</th>' +
          '<th>Profesi / Bagian</th>' +
          '<th>Hasil Pemeriksaan, Analisis, Rencana, dan Penatalaksanaan Pasien</th>' +
          '<th>Instruksi Tenaga Kesehatan</th>' +
          '<th>Verifikasi DPJP</th>' +
        '</tr></thead>' +
        '<tbody>' + bodyRows + '</tbody>' +
      '</table>';
  }

  global.cetakCppt = function (scope) {
    renderPrintCpptSheet(scope || 'noreg');
    if (typeof global.print === 'function') global.print();
  };

  function renderPpaFilterBar(counts) {
    var bar = $('v2_ppa_filter_bar');
    if (!bar) return;
    var defs = [
      { key: 'ALL', label: 'Semua' },
      { key: 'PERAWAT', label: 'Perawat' },
      { key: 'DOKTER', label: 'Dokter' },
      { key: 'APOTEKER', label: 'Apoteker' }
    ];
    bar.innerHTML = '<span class="v2-ppa-filter-label">Filter PPA:</span>' +
      defs.map(function (d) {
        var activeCls = (history_ppa_filter === d.key) ? ' active' : '';
        var cnt = counts[d.key] || 0;
        return '<button type="button" class="v2-ppa-pill' + activeCls + '" data-role="' + d.key + '" onclick="window.setHistoryPpaFilter(\'' + d.key + '\')">' +
               esc(d.label) + ' <span>(' + cnt + ')</span></button>';
      }).join('');
  }

  global.setHistoryPpaFilter = function (role) {
    history_ppa_filter = role || 'ALL';
    load_cppt();
  };

  global.load_cppt = function () {
    var tglMulai = parseIndoDateToIso($('filter_tgl_mulai').value);
    var tglSelesai = parseIndoDateToIso($('filter_tgl_selesai').value);
    var rows = global.UatCpptAdapter.listCppt(currentReg, tglMulai, tglSelesai);
    var pt = global.UatCpptAdapter.getPatientByReg(currentReg);

    var counts = { ALL: rows.length, PERAWAT: 0, DOKTER: 0, APOTEKER: 0 };
    var hasCarryTarget = false;
    rows.forEach(function (r) {
      var roleKey = classifyCpptRole(r);
      counts[roleKey] = (counts[roleKey] || 0) + 1;
      if (roleKey === 'PERAWAT' && r.sak_payload) hasCarryTarget = true;
    });
    renderPpaFilterBar(counts);

    var carryTopBtn = $('btn_carry_forward_top');
    if (carryTopBtn) {
      carryTopBtn.style.display = hasCarryTarget ? 'inline-flex' : 'none';
    }

    var filteredRows = (history_ppa_filter === 'ALL')
      ? rows
      : rows.filter(function (r) { return classifyCpptRole(r) === history_ppa_filter; });

    if (!rows.length) {
      $('ViewDataCPPT').innerHTML = '<div class="callout-info" style="margin:12px;"><b>Riwayat CPPT Masih Kosong</b><br>Belum ada catatan pada rentang tanggal yang dipilih.</div>';
      renderPrintCpptSheet('noreg');
      return;
    }
    if (!filteredRows.length) {
      $('ViewDataCPPT').innerHTML = '<div class="callout-info" style="margin:12px;">Tidak ada catatan CPPT untuk filter PPA <b>' + esc(history_ppa_filter) + '</b> pada pasien ini. <button type="button" class="btn btn-xs btn-primary" style="margin-left:6px;" onclick="window.setHistoryPpaFilter(\'ALL\')">Tampilkan Semua</button></div>';
      renderPrintCpptSheet('noreg');
      return;
    }

    var html = '<div class="cppt-chat-wrap">';
    filteredRows.forEach(function (cppt) {
      var roleType = classifyCpptRole(cppt);
      var isPr = (roleType === 'PERAWAT');
      var isApt = (roleType === 'APOTEKER');
      var isVerifLocked = Number(cppt.verified_by || 0) > 0;
      var isPendingRev = cppt.jenis_aksi_feedback === 'REVISI' && !cppt.status_revisi_selesai;
      var isOwner = Number(cppt.id_pegawai) === global.UatCpptAdapter.CURRENT_NURSE_ID;
      var useKalimatHistory = history_mode_kalimat && isPr && (cppt.sak_payload || cppt.kalimat_soap);
      var sentHist = useKalimatHistory
        ? (cppt.sak_payload ? buildSakSentencesFromPayload(cppt.sak_payload, cppt) : cppt.kalimat_soap)
        : null;

      var acc = function (code, title, bodyHtml) {
        return '<div style="margin-bottom:5px;">' +
                 '<div class="soap-acc-hdr" onclick="var b=this.nextElementSibling; b.style.display=(b.style.display===\'none\'?\'block\':\'none\');"><span><b>(' + code + ')</b> ' + title + '</span><span>&#9662;</span></div>' +
                 '<div class="soap-acc-body">' + bodyHtml + '</div>' +
               '</div>';
      };

      var extras = [];
      if (cppt.resep_obat) extras.push('<div><b>Resep Obat:</b> ' + esc(cppt.resep_obat) + '</div>');
      if (cppt.tindakan) extras.push('<div><b>Tindakan:</b> ' + esc(cppt.tindakan) + '</div>');
      if (cppt.lab) extras.push('<div><b>Req Lab:</b> ' + esc(cppt.lab) + '</div>');
      if (cppt.radiologi) extras.push('<div><b>Req Radiologi:</b> ' + esc(cppt.radiologi) + '</div>');
      if (cppt.fisioterapi) extras.push('<div><b>Req Fisioterapi:</b> ' + esc(cppt.fisioterapi) + '</div>');
      if (cppt.poli_lain) extras.push('<div><b>Req Poli Lain:</b> ' + esc(cppt.poli_lain) + '</div>');
      if (cppt.reqranap) extras.push('<div><b>Req Ranap:</b> ' + esc(cppt.reqranap) + '</div>');

      var dpjpStrip = '';
      if (isPr) {
        if (isVerifLocked) {
          dpjpStrip = '<div class="dpjp-strip-verified">&#10004; <b>Telah Diverifikasi DPJP:</b> ' + esc(cppt.nama_dpjp_verif || pt.nama_dokter) + ' (' + esc(formatTglIndo(cppt.verified_at)) + ')</div>' +
                      (cppt.feedback_dpjp ? '<div class="dpjp-strip-feedback"><b>Catatan Arahan DPJP:</b> ' + esc(cppt.feedback_dpjp) + '</div>' : '');
        } else if (isPendingRev) {
          dpjpStrip = '<div class="dpjp-strip-revisi"><b>Perlu Revisi Asuhan</b> (Diminta ' + esc(cppt.nama_dpjp_feedback || pt.nama_dokter) + ')<br><b>Arahan:</b> ' + esc(cppt.feedback_dpjp) + '</div>';
        } else {
          dpjpStrip = '<div class="dpjp-strip-waiting">' +
                        '<span>&#9201; Menunggu Telaah DPJP (1x24 Jam)</span>' +
                        '<div class="btn-group">' +
                          '<button type="button" class="btn btn-xs btn-warning" onclick="window.simRevisiDpjp(' + cppt.id_soap_dr + ')">Simulasi Minta Revisi</button>' +
                          '<button type="button" class="btn btn-xs btn-success" onclick="window.simVerifDpjp(' + cppt.id_soap_dr + ')">Simulasi Verifikasi DPJP</button>' +
                        '</div>' +
                      '</div>';
        }
      }

      var actionList = [];
      if (isPr && cppt.sak_payload) {
        actionList.push('<button type="button" class="btn btn-xs btn-info" onclick="window.lanjutkanCpptShift(' + cppt.id_soap_dr + ')" title="Salin S/O/SLKI/SIKI catatan ini ke form CPPT baru untuk shift/evaluasi lanjutan">&#8635; Lanjutkan Shift</button>');
      }
      if (isPr && isOwner && !isVerifLocked) {
        actionList.push('<button type="button" class="btn btn-xs btn-success" onclick="window.editCppt(' + cppt.id_soap_dr + ')">&#9998; ' + (isPendingRev ? 'Perbaiki Revisi DPJP' : 'Edit') + '</button>');
        if (!isPendingRev) {
          actionList.push('<button type="button" class="btn btn-xs btn-danger" onclick="window.hapusCppt(' + cppt.id_soap_dr + ')">&#128465; Hapus</button>');
        }
      }
      var actionBtns = actionList.length ? ('<div class="cppt-actions">' + actionList.join('') + '</div>') : '';

      var ptHtml = (!useKalimatHistory && isPr && cppt.sak_payload) ? buildSakPointHtmlFromPayload(cppt.sak_payload, cppt) : null;
      var sBody = useKalimatHistory
        ? (sentHist.sHtml ? formatKalimatParagraphsHtml(sentHist.sHtml, true) : formatKalimatParagraphsHtml(sentHist.s))
        : ((ptHtml && ptHtml.sHtml) || format_cppt_text(cppt.s));
      var oBody = useKalimatHistory
        ? (sentHist.oHtml ? formatKalimatParagraphsHtml(sentHist.oHtml, true) : formatKalimatParagraphsHtml(sentHist.o))
        : ((ptHtml && ptHtml.oHtml) || format_cppt_text(cppt.o));
      var aKalimatBody = '';
      if (useKalimatHistory) {
        if (sentHist.aTamHtml && sentHist.tamCount > 0) {
          aKalimatBody = formatKalimatParagraphsHtml(sentHist.aPriHtml || '-', true) +
            '<details class="hist-tambahan-collapse">' +
              '<summary class="hist-tambahan-summary">' +
                '<span class="hist-tambahan-arrow">&#9654;</span>' +
                '<span>Diagnosa Tambahan (&lt; 80%)</span>' +
                '<span class="badge bg-pink" style="font-size:10px;">' + sentHist.tamCount + ' diagnosa</span>' +
                '<small style="font-weight:500; color:#9d174d;">(Klik untuk tampilkan)</small>' +
              '</summary>' +
              '<div class="hist-tambahan-body">' + formatKalimatParagraphsHtml(sentHist.aTamHtml, true) + '</div>' +
            '</details>';
        } else {
          aKalimatBody = sentHist.aHtml ? formatKalimatParagraphsHtml(sentHist.aHtml, true) : formatKalimatParagraphsHtml(sentHist.a);
        }
      }
      var aBody = useKalimatHistory
        ? aKalimatBody
        : ((ptHtml && ptHtml.aHtml) || (format_cppt_text(cppt.a) + (cppt.diagnosa ? '<div style="margin-top:3px;"><b>' + esc(cppt.diagnosa) + '</b></div>' : '')));
      var pBody = useKalimatHistory ? (sentHist.pHtml ? formatKalimatParagraphsHtml(sentHist.pHtml, true) : formatKalimatParagraphsHtml(sentHist.p)) : format_cppt_text(cppt.p);
      var instrBody = useKalimatHistory
        ? (sentHist.intruksiHtml ? formatKalimatParagraphsHtml(sentHist.intruksiHtml, true) : (sentHist.intruksi ? formatKalimatParagraphsHtml(sentHist.intruksi) : ''))
        : (cppt.intruksi ? format_instruksi_text(cppt.intruksi) : '');

      var rowCls = isPr ? 'is-perawat' : (isApt ? 'is-apoteker' : 'is-dokter');
      if (last_saved_cppt_id && Number(cppt.id_soap_dr) === Number(last_saved_cppt_id)) {
        rowCls += ' v2-card-just-saved';
      }
      var badgeCls = isPr ? 'bg-green' : (isApt ? 'bg-purple' : 'bg-blue');

      html +=
        '<div class="cppt-chat-row ' + rowCls + '" data-role="' + roleType + '">' +
          '<div class="cppt-avatar">' + getPpaAvatarSvg(roleType) + '</div>' +
          '<div class="cppt-bubble-wrap">' +
            '<div class="cppt-meta">' +
              '<span class="cppt-name">' + esc(cppt.nama_dokter) + '</span>' +
              '<span class="badge ' + badgeCls + '">' + esc(cppt.nama_profesi) + '</span>' +
              (useKalimatHistory ? '<span class="badge bg-teal" style="font-size:10px;">Versi Kalimat</span>' : '') +
              '<span class="cppt-time">' + esc(formatTglIndo(cppt.tgl_perawatan)) + (cppt.has_revisi ? ' (Direvisi)' : '') + '</span>' +
            '</div>' +
            '<div class="cppt-bubble">' +
              acc('S', 'Subjective', sBody) +
              acc('O', 'Objective', oBody) +
              acc('A', 'Assessment', aBody) +
              acc('P', 'Plan', pBody) +
              (cppt.evaluasi ? '<hr><div><b>Evaluasi:</b> ' + esc(cppt.evaluasi) + '</div>' : '') +
              (cppt.penilaian ? '<div><b>Penilaian:</b> ' + esc(cppt.penilaian) + '</div>' : '') +
              (instrBody ? '<div style="margin-top:6px;"><b>Instruksi:</b><div style="background:#f9f9f9; padding:7px; border-left:3px solid #00a65a; border-radius:3px; margin-top:3px;">' + instrBody + '</div></div>' : '') +
              (extras.length ? '<hr>' + extras.join('') : '') +
              dpjpStrip +
            '</div>' +
            actionBtns +
          '</div>' +
        '</div>';
    });
    html += '</div>';
    $('ViewDataCPPT').innerHTML = html;
    renderPrintCpptSheet('noreg');
  };

  global.simpan_cppt = function () {
    var pt = global.UatCpptAdapter.getPatientByReg(currentReg);
    var sText = ($('cppt_s').value || '').trim();
    var oText = ($('cppt_o').value || '').trim();
    var aText = ($('cppt_a').value || '').trim();

    if (!sText && !oText) {
      alert('Pilih minimal data (S) Subjective atau (O) Objective SAK sebelum menyimpan CPPT.');
      return;
    }

    syncPlanWithActiveDiagnoses(true);
    var pText = ($('cppt_p').value || '').trim();
    var infCheck = computeInferredDiagnoses();
    var hasDiag = infCheck.prioritas.length > 0 || infCheck.tambahan.length > 0;
    if (!pText) {
      var warnMsg = hasDiag
        ? 'Diagnosis SAK sudah terbentuk. Buka modal (P) Plan (SLKI & SIKI) lalu klik Simpan/Terapkan sebelum menyimpan CPPT.'
        : 'Rencana (P) Plan belum boleh kosong. Lengkapi (P) Plan sebelum menyimpan CPPT.';
      showUatToast(warnMsg, 'error');
      alert(warnMsg);
      if (hasDiag && typeof global.openSakPModal === 'function') global.openSakPModal();
      return;
    }
    if (infCheck.prioritas.length === 0 && infCheck.tambahan.length > 0) {
      showUatToast('Catatan: Gejala Mayor < 80% — diagnosis masuk kelompok Pengamatan Tambahan.', 'warn');
    }

    var isEditMode = (save_method_cppt === 'edit' && editing_cppt_id);
    var confirmActionText = isEditMode
      ? 'Konfirmasi Ubah Data CPPT:\nSimpan perubahan pada catatan CPPT #' + editing_cppt_id + '?'
      : 'Konfirmasi Simpan Data CPPT:\nSimpan catatan CPPT Perawat baru untuk ' + (pt.nama_pasien || 'pasien ini') + '?';
    if (typeof global.confirm === 'function' && !global.confirm(confirmActionText)) {
      return;
    }

    var record = {
      no_rm: pt.no_rm,
      nama_dokter: $('cppt_nama_dokter').value || pt.nama_perawat,
      tgl_perawatan: sqlDateFromLocalInput($('cppt_tgl_perawatan').value),
      s: sText || '-',
      o: oText || '-',
      a: aText || '-',
      diagnosa: penunjang_draft.diagnosa_icd.join(', '),
      p: pText || '-',
      evaluasi: ($('cppt_evaluasi').value || '').trim(),
      penilaian: ($('cppt_penilaian').value || '').trim(),
      intruksi: ($('cppt_intruksi').value || '').trim(),
      resep_obat: penunjang_draft.resep.join(', '),
      tindakan: penunjang_draft.tindakan.join(', '),
      lab: penunjang_draft.lab.join(', '),
      radiologi: penunjang_draft.radiologi.join(', '),
      fisioterapi: penunjang_draft.fisioterapi.join(', '),
      poli_lain: penunjang_draft.poli_lain,
      reqranap: penunjang_draft.reqranap,
      sak_payload: {
        kategori_sak: current_kategori_sak,
        selected_sdki_ids: selected_sdki_ids.slice(),
        sak_s_freeteks: sak_s_freeteks,
        sak_o_freeteks: sak_o_freeteks,
        slki_state: JSON.parse(JSON.stringify(slki_state)),
        siki_state: JSON.parse(JSON.stringify(siki_state)),
        penunjang_draft: JSON.parse(JSON.stringify(penunjang_draft))
      }
    };
    record.kalimat_soap = buildSakSentencesFromPayload(record.sak_payload, record);

    var savedRec = null;
    if (isEditMode) {
      savedRec = global.UatCpptAdapter.updateCppt(currentReg, editing_cppt_id, record);
    } else {
      savedRec = global.UatCpptAdapter.saveCppt(currentReg, record);
    }

    last_saved_cppt_id = savedRec ? savedRec.id_soap_dr : null;
    if (history_ppa_filter !== 'ALL' && history_ppa_filter !== 'PERAWAT') {
      history_ppa_filter = 'ALL';
    }
    resetFormCppt(false);
    global.setFormPanelOpen(false);
    load_cppt();
    var histScroll = $('history_cppt_scroll_area');
    if (histScroll && typeof histScroll.scrollTo === 'function') {
      histScroll.scrollTo({ top: 0, behavior: 'smooth' });
    }
    var okText = isEditMode
      ? 'Perubahan CPPT berhasil diperbarui di History!'
      : 'Catatan CPPT berhasil disimpan ke History!';
    var msg = $('success_simpan_cppt');
    if (msg) {
      msg.textContent = okText;
      msg.style.display = 'inline-block';
      setTimeout(function () { msg.style.display = 'none'; }, 3500);
    }
    showUatToast(okText, 'success');
  };

  function updateCarryBanner(srcRec) {
    var ban = $('v2_carry_banner');
    if (!ban) return;
    if (!srcRec) {
      ban.style.display = 'none';
      ban.innerHTML = '';
      return;
    }
    ban.style.display = 'flex';
    ban.innerHTML =
      '<span><b>Mode Lanjutkan Shift:</b> Menyalin item S/O/SLKI/SIKI dari CPPT <b>#' + esc(srcRec.id_soap_dr) + '</b> (' + esc(formatTglIndo(srcRec.tgl_perawatan)) + ') ke catatan baru (catatan lama tetap aman).</span>' +
      '<button type="button" class="btn btn-xs btn-default" onclick="window.resetFormCppt(false)">Batalkan Salinan</button>';
  }

  global.lanjutkanCpptShift = function (idSoapDr) {
    var rec = global.UatCpptAdapter.getDetailCppt(currentReg, idSoapDr);
    if (!rec || !rec.sak_payload) {
      alert('Catatan ini belum memiliki payload SAK 3S terstruktur untuk disalin.');
      return;
    }
    global.returnToCpptMenu();
    save_method_cppt = 'add';
    editing_cppt_id = null;
    active_carry_from_id = rec.id_soap_dr;
    $('title_forms_cppt').innerHTML = 'Lanjutkan Shift dari CPPT #' + esc(rec.id_soap_dr) + ' (Catatan Baru)';
    $('textSimpanButton_cppt').textContent = 'Simpan CPPT Baru';
    $('btn_batal_edit_cppt').style.display = 'none';
    setIndoDateValue('cppt_tgl_perawatan', formatDatetimeLocalNow(), true);
    $('cppt_evaluasi').value = '';
    $('cppt_penilaian').value = '';

    var recKat = rec.sak_payload.kategori_sak || unit_default_kategori_sak;
    global.switchKategoriSak(recKat, true);
    has_confirmed_cross_sak = (current_kategori_sak !== unit_default_kategori_sak);
    selected_sdki_ids = (rec.sak_payload.selected_sdki_ids || []).slice();
    sak_s_freeteks = rec.sak_payload.sak_s_freeteks || '';
    sak_o_freeteks = rec.sak_payload.sak_o_freeteks || '';
    slki_state = JSON.parse(JSON.stringify(rec.sak_payload.slki_state || {}));
    siki_state = JSON.parse(JSON.stringify(rec.sak_payload.siki_state || {}));
    penunjang_draft = { diagnosa_icd: [], asesmen_awal: '', resep: [], tindakan: [], lab: [], radiologi: [], fisioterapi: [], poli_lain: '', reqranap: '' };

    renderGroupedSelected('s');
    renderGroupedSelected('o');
    calculateSakInference();
    renderSakPFromState(false);
    renderPenunjangChips();
    updateCarryBanner(rec);
    global.setFormPanelOpen(true);
    var sc = $('form_cppt_scroll_area');
    if (sc && typeof sc.scrollTo === 'function') sc.scrollTo({ top: 0, behavior: 'smooth' });
    showUatToast('Pilihan S/O/SLKI/SIKI dari CPPT #' + rec.id_soap_dr + ' disalin ke catatan baru. Silakan perbarui skor evaluasi!', 'info');
  };

  global.lanjutkanCpptTerakhir = function () {
    var rows = global.UatCpptAdapter.listCppt(currentReg, parseIndoDateToIso($('filter_tgl_mulai').value), parseIndoDateToIso($('filter_tgl_selesai').value));
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (classifyCpptRole(rows[i]) === 'PERAWAT' && rows[i].sak_payload) {
        target = rows[i];
        break;
      }
    }
    if (!target) {
      alert('Belum ada CPPT Perawat berstruktur SAK 3S pada kunjungan ini untuk dilanjutkan.');
      return;
    }
    global.lanjutkanCpptShift(target.id_soap_dr);
  };

  global.editCppt = function (idSoapDr) {
    var rec = global.UatCpptAdapter.getDetailCppt(currentReg, idSoapDr);
    if (!rec) return;
    global.returnToCpptMenu();
    active_carry_from_id = null;
    updateCarryBanner(null);
    save_method_cppt = 'edit';
    editing_cppt_id = idSoapDr;
    $('title_forms_cppt').innerHTML = '&#9998; Mode Edit CPPT #' + idSoapDr;
    $('textSimpanButton_cppt').textContent = 'Update CPPT';
    $('btn_batal_edit_cppt').style.display = 'inline-flex';
    setIndoDateValue('cppt_tgl_perawatan', localInputFromSql(rec.tgl_perawatan), true);
    $('cppt_evaluasi').value = rec.evaluasi || '';
    $('cppt_penilaian').value = rec.penilaian || '';

    if (rec.sak_payload) {
      var recKat = rec.sak_payload.kategori_sak || unit_default_kategori_sak;
      global.switchKategoriSak(recKat, true);
      has_confirmed_cross_sak = (current_kategori_sak !== unit_default_kategori_sak);
      selected_sdki_ids = (rec.sak_payload.selected_sdki_ids || []).slice();
      sak_s_freeteks = rec.sak_payload.sak_s_freeteks || '';
      sak_o_freeteks = rec.sak_payload.sak_o_freeteks || '';
      slki_state = JSON.parse(JSON.stringify(rec.sak_payload.slki_state || {}));
      siki_state = JSON.parse(JSON.stringify(rec.sak_payload.siki_state || {}));
      penunjang_draft = JSON.parse(JSON.stringify(rec.sak_payload.penunjang_draft || { diagnosa_icd: [], resep: [], tindakan: [], lab: [], radiologi: [], fisioterapi: [], poli_lain: '', reqranap: '' }));
      renderGroupedSelected('s');
      renderGroupedSelected('o');
      calculateSakInference();
      renderSakPFromState(false);
      renderPenunjangChips();
    } else {
      // Seeded record fallback -> parse free-text into S & O
      selected_sdki_ids = [];
      sak_s_freeteks = rec.s || '';
      sak_o_freeteks = rec.o || '';
      renderGroupedSelected('s');
      renderGroupedSelected('o');
      $('cppt_a').value = rec.a || '';
      $('cppt_p').value = rec.p || '';
      $('sak_p_narrative').innerHTML = form_mode_kalimat
        ? renderKalimatPreviewBox(rec.p || '-', true)
        : format_cppt_text(rec.p || '-');
      $('sak_p_result_container').style.display = 'block';
      $('cppt_intruksi').value = rec.intruksi || '';
      $('container_instruksi_editor').innerHTML = rec.intruksi
        ? (form_mode_kalimat ? renderKalimatPreviewBox(rec.intruksi, false) : format_instruksi_text(rec.intruksi))
        : '<i class="text-muted">Belum ada instruksi.</i>';
    }
    global.setFormPanelOpen(true);
    $('form_cppt_scroll_area').scrollTo({ top: 0, behavior: 'smooth' });
  };

  global.hapusCppt = function (idSoapDr) {
    if (!confirm('Konfirmasi Hapus: Hapus permanen catatan CPPT #' + idSoapDr + '? Data yang dihapus tidak dapat dikembalikan.')) return;
    global.UatCpptAdapter.deleteCppt(currentReg, idSoapDr);
    load_cppt();
  };

  global.simVerifDpjp = function (idSoapDr) {
    var pt = global.UatCpptAdapter.getPatientByReg(currentReg);
    var cat = prompt('Masukkan catatan arahan verifikasi DPJP (opsional):', 'Setuju rencana asuhan keperawatan SAK, lanjutkan monitoring.');
    if (cat === null) return;
    global.UatCpptAdapter.verifyDpjp(currentReg, idSoapDr, pt.nama_dokter, cat);
    load_cppt();
  };

  global.simRevisiDpjp = function (idSoapDr) {
    var pt = global.UatCpptAdapter.getPatientByReg(currentReg);
    var ar = prompt('Masukkan arahan revisi dari DPJP untuk Perawat:', 'Mohon tambahkan indikator target SLKI & detail frekuensi observasi SIKI.');
    if (ar === null) return;
    global.UatCpptAdapter.requestRevisiDpjp(currentReg, idSoapDr, pt.nama_dokter, ar);
    load_cppt();
  };

  function resetFormCppt(keepSakSwitch) {
    save_method_cppt = 'add';
    editing_cppt_id = null;
    active_carry_from_id = null;
    updateCarryBanner(null);
    selected_sdki_ids = [];
    sak_s_freeteks = '';
    sak_o_freeteks = '';
    slki_state = {};
    siki_state = {};
    penunjang_draft = { diagnosa_icd: [], asesmen_awal: '', resep: [], tindakan: [], lab: [], radiologi: [], fisioterapi: [], poli_lain: '', reqranap: '' };
    $('title_forms_cppt').innerHTML = 'Catatan CPPT Baru';
    $('textSimpanButton_cppt').textContent = 'Simpan CPPT';
    $('btn_batal_edit_cppt').style.display = 'none';
    setIndoDateValue('cppt_tgl_perawatan', formatDatetimeLocalNow(), true);
    $('cppt_evaluasi').value = '';
    $('cppt_penilaian').value = '';
    renderGroupedSelected('s');
    renderGroupedSelected('o');
    calculateSakInference();
    clearSakP();
    renderPenunjangChips();
    if (!keepSakSwitch) {
      resetSakModalControls();
      has_confirmed_cross_sak = false;
      unit_default_kategori_sak = resolveDefaultSakByRuangan(global.UatCpptAdapter.getPatientByReg(currentReg));
      global.switchKategoriSak(unit_default_kategori_sak, true);
    } else {
      applySakThemeToModals(current_kategori_sak);
    }
  }
  global.resetFormCppt = resetFormCppt;

  global.confirmResetAllCppt = function () {
    if (!confirm('Reset seluruh centangan SAK (S, O, A, P), penunjang, dan isian form CPPT saat ini?')) return;
    resetFormCppt(false);
  };

  // =========================================================================
  // UAT TOOLS: AUDIT KONSISTENSI OFFLINE, CATATAN UAT & LAPORAN KEMIRIPAN
  // =========================================================================
  global.openOfflineAuditModal = function () {
    var inf = computeInferredDiagnoses();
    var all = inf.prioritas.concat(inf.tambahan);
    var findings = [];
    var score = 100;
    var pedMap = {};
    ((global.KB_MEDIS_UAT && global.KB_MEDIS_UAT.pedoman_resmi) || []).forEach(function (p) { pedMap[p.kode_pedoman] = p; });
    var cite = function (k) { return pedMap[k] ? '[' + k + '] ' + pedMap[k].judul + ' (' + pedMap[k].tahun + ')' : k; };

    if (!all.length) {
      score = 0;
      findings.push({ lvl: 'ERROR', title: 'Belum Ada Diagnosis SAK Terhitung', why: 'S dan O SAK masih kosong.', fix: 'Pilih minimal gejala mayor (Aktual) atau faktor risiko (Risiko) dari modal S/O.', cite: cite('PPNI_SDKI_2017') });
    } else {
      all.forEach(function (e) {
        var d = e.diag;
        if (d.jenis_diagnosis === 'Risiko') {
          if (e.causes.length > 0) {
            score -= 25;
            findings.push({ lvl: 'ERROR', title: 'Pelanggaran SDKI Risiko (' + d.kode_sdki + ')', why: 'Diagnosis Risiko tidak boleh memilih Penyebab (b.d.).', fix: 'Hapus centang Penyebab dan gunakan hanya Faktor Risiko.', cite: cite('PPNI_SDKI_2017') });
          }
        } else {
          if (e.pct < 80) {
            score -= 20;
            findings.push({ lvl: 'WARN', title: 'Gejala Mayor < 80% (' + d.kode_sdki + ': ' + e.pct + '%)', why: 'Diagnosis Aktual mensyaratkan >=80% tanda mayor agar menjadi Diagnosis Prioritas.', fix: 'Lengkapi temuan Mayor S/O atau jadikan hanya pengamatan tambahan.', cite: cite('PPNI_SDKI_2017') });
          }
          var hasCauseMaster = (d.sdki_detail || []).some(function (x) {
            return ['Penyebab', 'Fisiologis', 'Psikologis', 'Situasional', 'Faktor Mekanis', 'Faktor Ekonomi', 'Faktor Lingkungan'].indexOf(x.kategori) !== -1;
          });
          if (hasCauseMaster && e.causes.length === 0) {
            score -= 15;
            findings.push({ lvl: 'WARN', title: 'Penyebab (b.d.) Belum Dipilih (' + d.kode_sdki + ')', why: 'Diagnosis Aktual membutuhkan etiologi pada rumus PES.', fix: 'Pilih Penyebab di modal (S) dengan filter "Penyebab / Faktor Risiko".', cite: cite('PPNI_SDKI_2017') });
          }
        }
        if (d.slki) {
          var slkiSt = slki_state[d.slki.id_slki] || slki_state[String(d.slki.id_slki)] || null;
          if (slkiSt) {
            (d.slki.indikator || []).forEach(function (ind) {
              var sc = getIndScoreObj(slkiSt, ind.id);
              if (sc.awal && sc.target && sc.target < sc.awal) {
                score -= 10;
                findings.push({
                  lvl: 'WARN',
                  title: 'Target SLKI Lebih Rendah dari Skor Awal (' + d.kode_sdki + ' — ' + ind.indikator + ')',
                  why: 'Skor Target (' + sc.target + ') lebih rendah daripada Skor Awal (' + sc.awal + '), padahal angka 5 pada SLKI selalu bermakna kondisi membaik/optimal.',
                  fix: 'Pastikan Skor Target >= Skor Awal (umumnya 5) agar arah evaluasi asuhan konsisten.',
                  cite: cite('PPNI_SLKI_2019')
                });
              }
            });
          }
        }
      });
      var instr = $('cppt_intruksi').value || '';
      if (/\bkaji\b/i.test(instr)) {
        score -= 5;
        findings.push({ lvl: 'WARN', title: 'Terdeteksi Kata "Kaji" pada Instruksi SIKI', why: 'SIKI menganjurkan kata kerja operasional terukur (Identifikasi, Monitor, Observasi).', fix: 'Ubah kata "kaji" menjadi "Monitor" atau "Identifikasi".', cite: cite('PPNI_SIKI_2018') });
      }
    }
    score = Math.max(0, score);
    if (!findings.length) {
      findings.push({ lvl: 'OK', title: 'Konsistensi SAK 3S Optimal (' + score + '/100)', why: 'Tidak ditemukan pelanggaran aturan SDKI-SLKI-SIKI.', fix: 'Siap disimpan ke CPPT dan ditelaah DPJP <= 24 jam.', cite: cite('PMK_24_2022') });
    }
    $('audit_modal_body').innerHTML =
      '<div style="margin-bottom:10px; font-size:14px;"><b>Skor Audit Lokal: ' + score + ' / 100</b></div>' +
      findings.map(function (f) {
        return '<div class="audit-finding ' + f.lvl + '"><b>[' + f.lvl + '] ' + esc(f.title) + '</b><br>' +
               '<b>Kenapa salah/catatan:</b> ' + esc(f.why) + '<br>' +
               '<b>Seharusnya:</b> ' + esc(f.fix) + '<br>' +
               '<small class="text-muted"><b>Sitasi:</b> ' + esc(f.cite) + '</small></div>';
      }).join('');
    $('modal_audit_offline').classList.add('open');
  };

  global.openUatNotesModal = function () {
    renderUatNotesList();
    $('modal_uat_notes').classList.add('open');
  };

  function renderUatNotesList() {
    var notes = global.UatCpptAdapter.listUatNotes();
    $('uat_notes_list').innerHTML = notes.length
      ? notes.map(function (n) { return '<div style="padding:6px 0; border-bottom:1px dashed #ddd;"><b>[' + esc(n.ts) + ' | ' + esc(n.category) + ']</b><br>' + esc(n.text) + '</div>'; }).join('')
      : '<i class="text-muted">Belum ada catatan UAT tersimpan.</i>';
  }

  global.submitUatNote = function () {
    var txt = ($('uat_note_input').value || '').trim();
    if (!txt) return;
    global.UatCpptAdapter.addUatNote($('uat_note_category').value, txt);
    $('uat_note_input').value = '';
    renderUatNotesList();
  };

  global.copyUatNotesMarkdown = function () {
    var notes = global.UatCpptAdapter.listUatNotes();
    var md = notes.map(function (n) { return '- [' + n.ts + '] (' + n.category + ') ' + n.text; }).join('\n') || 'Tidak ada catatan';
    var fallbackCopy = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = md;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        showUatToast(ok ? 'Catatan UAT disalin ke clipboard!' : 'Gagal menyalin otomatis; silakan salin manual dari daftar catatan.', ok ? 'success' : 'error');
      } catch (e) {
        showUatToast('Clipboard diblokir browser; silakan salin catatan secara manual.', 'error');
      }
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(md).then(function () {
        showUatToast('Catatan UAT disalin ke clipboard!', 'success');
      }).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  global.resetUatDemoData = function () {
    if (!confirm('Reset seluruh history simulasi CPPT kembali ke data awal UAT?')) return;
    global.UatCpptAdapter.resetAll();
    onChangeUatPatient(currentReg);
  };

  global.scrollAreaTop = function (elId) {
    var el = $(elId);
    if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Boot
  document.addEventListener('DOMContentLoaded', function () {
    setIndoDateValue('filter_tgl_mulai', '01/01/2026', false);
    var endYear = Math.max(new Date().getFullYear() + 1, 2027);
    setIndoDateValue('filter_tgl_selesai', '31/12/' + endYear, false);
    var initPt = global.UatCpptAdapter.getPatientByReg(currentReg);
    unit_default_kategori_sak = resolveDefaultSakByRuangan(initPt);
    has_confirmed_cross_sak = false;
    history_ppa_filter = 'ALL';
    global.setFormPanelOpen(false, { keepSidebarState: true });
    renderPatientSelectorAndInfo();
    global.switchKategoriSak(unit_default_kategori_sak, true);
    load_cppt();
  });
})(window);
