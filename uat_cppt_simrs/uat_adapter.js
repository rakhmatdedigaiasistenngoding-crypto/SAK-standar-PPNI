/**
 * uat_adapter.js
 * Lapisan Data Adapter untuk UAT CPPT Perawat SIMRS (Standalone Offline)
 * Menggunakan pasien fiktif (0% PII pasien nyata) dan localStorage.
 * Saat diterapkan ke SIMRS, cukup ganti method pada window.UatCpptAdapter ke AJAX CodeIgniter.
 * Catatan Migrasi Backend SIMRS (Sb_cppt_layanan.php): Karena mode SAK kini mendukung
 * campuran non-destruktif (FISIK + JIWA dalam 1 CPPT), query calculate_sak_inference dan
 * get_planning_options pada SIMRS perlu mengevaluasi selected_ids lintas kedua kategori
 * (tanpa mengunci WHERE kategori_sak = ? secara eksklusif).
 * Catatan Default SAK & Konfirmasi 1x Lintas Jenis: Role/Unit/Ruangan menentukan SAK default
 * otomatis (unit jiwa -> SAK JIWA; unit non-jiwa -> SAK FISIK), tetap menampilkan opsi
 * pindah kategori secara non-destruktif disertai notifikasi konfirmasi 1x per sesi form.
 * Catatan Skala SLKI 2 Kolom (sb_sak_soap_pr_slki_detail): tambahkan kolom aditif
 * `nilai_awal TINYINT(1) NULL` berdampingan dengan `nilai` (sebagai `nilai_target`).
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'simrs_uat_cppt_perawat_v1';
  var NOTES_KEY = 'simrs_uat_cppt_notes_v1';

  var PATIENTS = [
    {
      no_rm: '00-99-01',
      no_reg: 'REG-UAT-2026-001',
      nama_pasien: 'Tn. Budi Santoso (Simulasi UAT)',
      tempat_lahir: 'Bandar Lampung',
      tgl_lahir: '1986-05-14',
      umur: '40 Tahun 6 Bulan',
      agama: 'Islam',
      jk: 'L',
      gol_darah: 'O',
      status_merital: 'Kawin',
      pekerjaan: 'Wiraswasta',
      alamat: 'Jl. Simulasi UAT No. 12, Bandar Lampung',
      nama_ibu_kandung: 'Ny. Aminah (Fiktif)',
      jenis_pasien: 'Rawat Inap (UAT)',
      cara_bayar: 'BPJS Kesehatan',
      jenis_jaminan: 'BPJS PBI',
      no_kartu_jaminan: '0009990001112',
      nama_ruangan: 'Ruang Rawat Inap Kutilang (Kelas 2)',
      unit_jenis: 'JIWA',
      role_unit: 'Perawat Rawat Inap Jiwa',
      nama_dokter: 'dr. Hendra Wijaya, Sp.KJ',
      default_kategori_sak: 'JIWA',
      nama_perawat: 'Ns. Rina Kartika, S.Kep',
      roundtime_group: 'RT-UAT-001'
    },
    {
      no_rm: '00-99-02',
      no_reg: 'REG-UAT-2026-002',
      nama_pasien: 'Ny. Siti Rahmawati (Simulasi UAT)',
      tempat_lahir: 'Metro',
      tgl_lahir: '1993-09-21',
      umur: '33 Tahun 2 Bulan',
      agama: 'Islam',
      jk: 'P',
      gol_darah: 'A',
      status_merital: 'Belum Kawin',
      pekerjaan: 'Karyawan Swasta',
      alamat: 'Jl. Contoh Uji Coba No. 45, Metro',
      nama_ibu_kandung: 'Ny. Sulastri (Fiktif)',
      jenis_pasien: 'Rawat Jalan (UAT)',
      cara_bayar: 'BPJS Kesehatan',
      jenis_jaminan: 'BPJS Non-PBI',
      no_kartu_jaminan: '0009990002223',
      nama_ruangan: 'Poliklinik Jiwa Dewasa',
      unit_jenis: 'JIWA',
      role_unit: 'Perawat Poliklinik Jiwa',
      nama_dokter: 'dr. Ahmad Fauzi, Sp.KJ',
      default_kategori_sak: 'JIWA',
      nama_perawat: 'Ns. Dewi Lestari, S.Kep',
      roundtime_group: 'RT-UAT-002'
    },
    {
      no_rm: '00-99-03',
      no_reg: 'REG-UAT-2026-003',
      nama_pasien: 'Tn. Agus Pratama (Simulasi UAT)',
      tempat_lahir: 'Pringsewu',
      tgl_lahir: '1979-03-11',
      umur: '47 Tahun 9 Bulan',
      agama: 'Islam',
      jk: 'L',
      gol_darah: 'B',
      status_merital: 'Kawin',
      pekerjaan: 'Pegawai Swasta',
      alamat: 'Jl. Simulasi Non-Jiwa No. 8, Bandar Lampung',
      nama_ibu_kandung: 'Ny. Murniati (Fiktif)',
      jenis_pasien: 'Rawat Jalan (UAT)',
      cara_bayar: 'BPJS Kesehatan',
      jenis_jaminan: 'BPJS Non-PBI',
      no_kartu_jaminan: '0009990003334',
      nama_ruangan: 'Poliklinik Penyakit Dalam (Non-Jiwa)',
      unit_jenis: 'NON_JIWA',
      role_unit: 'Perawat Poliklinik Non-Jiwa',
      nama_dokter: 'dr. Hendra Pratama, Sp.PD',
      default_kategori_sak: 'FISIK',
      nama_perawat: 'Ns. Ratna Sari, S.Kep',
      roundtime_group: 'RT-UAT-003'
    }
  ];

  function createSeedData() {
    return {
      'REG-UAT-2026-001': [
        {
          id_soap_dr: 9001,
          no_rm: '00-99-01',
          no_reg: 'REG-UAT-2026-001',
          id_pegawai: 101,
          ref: 'dr',
          nama_dokter: 'dr. Hendra Wijaya, Sp.KJ',
          nama_profesi: 'DOKTER DPJP',
          tgl_perawatan: '2026-12-07 08:15:00',
          has_revisi: 0,
          tgl_revisi_disimpan: null,
          status_rawat: 'AKTIF',
          s: 'Pasien mengeluh demam sejak kemarin malam, badan terasa panas dan lemah, sesekali masih mendengar suara bisikan saat malam.',
          o: 'KU: Sedang, Kesadaran: CM. TD: 120/80 mmHg, N: 96 x/mnt, S: 38.4 C, RR: 20 x/mnt. Kulit teraba hangat & kemerahan.',
          a: 'Febris et causa infeksi saluran napas ringan + Skizofrenia Paranoid (F20.0)',
          diagnosa: 'F20.0 Paranoid schizophrenia | R50.9 Fever, unspecified',
          p: 'Lanjutkan terapi antipsikotik, antipiretik sesuai suhu, monitor TTV tiap 4 jam, cek darah rutin.',
          resep_obat: 'RISPERIDONE 2 MG (2x1), TRIHEXIPHENIDYL 2 MG (THP) (2x1), PARACETAMOL 500 MG (3x1 kp demam)',
          tindakan: 'Visite Dokter Spesialis Jiwa, Observasi Ketat Suhu & Gejala EPS',
          lab: '[Paket] Darah Rutin Lengkap, Glukosa Sewaktu, Elektrolit',
          radiologi: 'Foto Thorax PA (Evaluasi Fokus Infeksi)',
          fisioterapi: '',
          poli_lain: '',
          reqranap: '',
          evaluasi: 'Kondisi stabil, pantau penurunan suhu dalam 24 jam.',
          penilaian: 'Respons obat dipantau.',
          intruksi: 'Berikan Paracetamol 500 mg bila suhu >= 38 C; lapor DPJP bila leukosit meningkat.',
          verified_by: 0,
          nama_dpjp_verif: null,
          verified_at: null,
          jenis_aksi_feedback: null,
          feedback_dpjp: null,
          nama_dpjp_feedback: null,
          status_revisi_selesai: 0,
          sak_payload: null
        },
        {
          id_soap_dr: 9002,
          no_rm: '00-99-01',
          no_reg: 'REG-UAT-2026-001',
          id_pegawai: 201,
          ref: 'pr',
          nama_dokter: 'Ns. Rina Kartika, S.Kep',
          nama_profesi: 'PERAWAT',
          tgl_perawatan: '2026-12-07 09:30:00',
          has_revisi: 0,
          tgl_revisi_disimpan: null,
          status_rawat: 'AKTIF',
          s: 'Subjektif SAK:\n- Lain-lain (Bebas):\n  * Pasien mengatakan badan terasa panas dan agak lemas.',
          o: 'Objektif SAK:\n- D.0130 HIPERTERMIA:\n  * Suhu tubuh diatas nilai normal\n  * Kulit merah\n  * Kulit terasa hangat',
          a: 'Diagnosa Keperawatan (SAK):\n- D.0130 HIPERTERMIA (100%)\n  Suhu tubuh meningkat di atas rentang normal tubuh',
          diagnosa: '',
          p: 'Rencana Keperawatan (SAK):\n[ SLKI (Luaran) ]\nDiagnosa: D.0130 HIPERTERMIA\n- Luaran: Termoregulasi (L.14134) [Ekspektasi: Membaik]\n- Keterangan: Setelah dilakukan tindakan keperawatan selama 2 x 24 jam, diharapkan termoregulasi membaik dengan kriteria hasil:\n  * Kulit merah: Awal (2-Cukup Menurun) -> Target (5-Meningkat)\n  * Suhu tubuh: Awal (2-Cukup memburuk) -> Target (5-Membaik)\n  * Suhu kulit: Awal (2-Cukup memburuk) -> Target (5-Membaik)\n- Luaran Tambahan: Status cairan, Status kenyamanan\n\n[ SIKI (Intervensi) ]\n  Intervensi: I.15506 Manajemen Hipertermia\n  KATEGORI: Observasi\n  * Monitor suhu tubuh\n  KATEGORI: Terapeutik\n  * Berikan cairan oral\n  * Lakukan pendinginan eksternal (mis. selimut hipotermia atau kompres dingin pada dahi, dada, abdomen, aksila)',
          resep_obat: '',
          tindakan: '',
          lab: '',
          radiologi: '',
          fisioterapi: '',
          poli_lain: '',
          reqranap: '',
          evaluasi: 'S: Badan masih hangat | O: Suhu 38.1 C | A: Hipertermia belum teratasi | P: Lanjutkan kompres hangat/dingin & monitor suhu.',
          penilaian: 'Skala Termoregulasi awal 2 -> target 5 dalam 2 x 24 jam.',
          intruksi: 'DIAGNOSA: D.0130 HIPERTERMIA\n  INTERVENSI: I.15506 Manajemen Hipertermia\n  [SIKI]\n  KATEGORI: Observasi\n  - Monitor suhu tubuh: Periksa suhu aksila setiap 2 jam\n  KATEGORI: Terapeutik\n  - Berikan cairan oral: Anjurkan minum air putih 1500-2000 ml/hari',
          verified_by: 101,
          nama_dpjp_verif: 'dr. Hendra Wijaya, Sp.KJ',
          verified_at: '2026-12-07 10:15:00',
          jenis_aksi_feedback: 'VERIFIKASI',
          feedback_dpjp: 'Setuju rencana manajemen hipertermia dan pantau asupan cairan pasien.',
          nama_dpjp_feedback: 'dr. Hendra Wijaya, Sp.KJ',
          status_revisi_selesai: 1,
          sak_payload: {
            kategori_sak: 'FISIK',
            selected_sdki_ids: [1245, 1254, 1255, 1259],
            sak_s_freeteks: 'Pasien mengatakan badan terasa panas dan agak lemas.',
            sak_o_freeteks: '',
            slki_state: {
              221: {
                durasi: 2,
                lt_ids: [97, 98],
                scores: {
                  1066: { awal: 2, awalLabel: 'Cukup Menurun', target: 5, targetLabel: 'Meningkat' },
                  1079: { awal: 2, awalLabel: 'Cukup memburuk', target: 5, targetLabel: 'Membaik' },
                  1080: { awal: 2, awalLabel: 'Cukup memburuk', target: 5, targetLabel: 'Membaik' }
                }
              }
            },
            siki_state: {
              2221: {
                checked_ids: [854, 861, 863],
                custom_instr: {
                  854: 'Periksa suhu aksila setiap 2 jam',
                  861: 'Anjurkan minum air putih 1500-2000 ml/hari'
                }
              }
            },
            penunjang_draft: { diagnosa_icd: [], asesmen_awal: '', resep: [], tindakan: [], lab: [], radiologi: [], fisioterapi: [], poli_lain: '', reqranap: '' }
          }
        }
      ],
      'REG-UAT-2026-002': [
        {
          id_soap_dr: 9011,
          no_rm: '00-99-02',
          no_reg: 'REG-UAT-2026-002',
          id_pegawai: 102,
          ref: 'dr',
          nama_dokter: 'dr. Ahmad Fauzi, Sp.KJ',
          nama_profesi: 'DOKTER DPJP',
          tgl_perawatan: '2026-12-07 09:00:00',
          has_revisi: 0,
          tgl_revisi_disimpan: null,
          status_rawat: 'AKTIF',
          s: 'Pasien kontrol poli mengeluh masih mendengar suara bisikan menyuruh menyendiri bila lupa minum obat malam.',
          o: 'Kontak mata minimal, sesekali tampak menoleh ke samping, afek tumpul, TD 110/70 mmHg, N 80 x/mnt.',
          a: 'Skizofrenia Residual / Paranoid (F20.0)',
          diagnosa: 'F20.0 Paranoid schizophrenia',
          p: 'Lanjutkan Risperidone 2 mg dan THP 2 mg, psikoedukasi kepatuhan minum obat ke keluarga.',
          resep_obat: 'RISPERIDONE 2 MG (2x1), TRIHEXIPHENIDYL 2 MG (THP) (2x1)',
          tindakan: 'Psikoterapi Suportif Poli Jiwa',
          lab: '',
          radiologi: '',
          fisioterapi: '',
          poli_lain: '',
          reqranap: '',
          evaluasi: 'Edukasi kepatuhan terapi.',
          penilaian: 'Stabil rawat jalan.',
          intruksi: 'Jadwalkan kontrol ulang 14 hari lagi dan pantau gejala halusinasi di rumah.',
          verified_by: 0,
          nama_dpjp_verif: null,
          verified_at: null,
          jenis_aksi_feedback: null,
          feedback_dpjp: null,
          nama_dpjp_feedback: null,
          status_revisi_selesai: 0,
          sak_payload: null
        }
      ],
      'REG-UAT-2026-003': [
        {
          id_soap_dr: 9021,
          no_rm: '00-99-03',
          no_reg: 'REG-UAT-2026-003',
          id_pegawai: 103,
          ref: 'dr',
          nama_dokter: 'dr. Hendra Pratama, Sp.PD',
          nama_profesi: 'DOKTER DPJP',
          tgl_perawatan: '2026-12-10 09:20:00',
          has_revisi: 0,
          tgl_revisi_disimpan: null,
          status_rawat: 'AKTIF',
          s: 'Pasien kontrol poli penyakit dalam mengeluh nyeri ulu hati ringan dan pusing hilang timbul sejak 3 hari lalu.',
          o: 'KU: Baik, Kesadaran: CM. TD: 145/90 mmHg, N: 84 x/mnt, S: 36.7 C, RR: 18 x/mnt. Nyeri tekan epigastrium minimal.',
          a: 'Hipertensi Derajat I (I10) + Dispepsia Fungsional (K30)',
          diagnosa: 'I10 Essential (primary) hypertension | K30 Functional dyspepsia',
          p: 'Lanjutkan Amlodipine 5 mg 1x1 pagi, Omeprazole 20 mg 1x1 sebelum makan, edukasi diet rendah garam & hindari makan pedas.',
          resep_obat: 'AMLODIPINE 5 MG (1x1), OMEPRAZOLE 20 MG (1x1 ac)',
          tindakan: 'Konsultasi Dokter Spesialis Penyakit Dalam',
          lab: '',
          radiologi: '',
          fisioterapi: '',
          poli_lain: '',
          reqranap: '',
          evaluasi: 'Tekanan darah terkontrol sebagian, keluhan nyeri epigastrium berkurang.',
          penilaian: 'Stabil rawat jalan.',
          intruksi: 'Kontrol ulang 30 hari lagi dan catat pengukuran tekanan darah harian di rumah.',
          verified_by: 0,
          nama_dpjp_verif: null,
          verified_at: null,
          jenis_aksi_feedback: null,
          feedback_dpjp: null,
          nama_dpjp_feedback: null,
          status_revisi_selesai: 0,
          sak_payload: null
        }
      ]
    };
  }

  function loadStore() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        var seed = createSeedData();
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      var parsed = JSON.parse(raw);
      // Migrasi non-destruktif: lengkapi sak_payload record 9002 & tambahkan pasien simulasi REG-UAT-2026-003 bila belum ada
      var seedFallback = createSeedData();
      var seed9002 = seedFallback['REG-UAT-2026-001'][1];
      var changed = false;
      if (parsed['REG-UAT-2026-001'] && Array.isArray(parsed['REG-UAT-2026-001'])) {
        parsed['REG-UAT-2026-001'].forEach(function (row) {
          if (Number(row.id_soap_dr) === 9002 && !row.sak_payload && seed9002 && seed9002.sak_payload) {
            row.sak_payload = JSON.parse(JSON.stringify(seed9002.sak_payload));
            changed = true;
          }
        });
      }
      if (!parsed['REG-UAT-2026-003'] && seedFallback['REG-UAT-2026-003']) {
        parsed['REG-UAT-2026-003'] = JSON.parse(JSON.stringify(seedFallback['REG-UAT-2026-003']));
        changed = true;
      }
      if (changed) saveStore(parsed);
      return parsed;
    } catch (e) {
      return createSeedData();
    }
  }

  function saveStore(store) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (e) {}
  }

  function formatNowSql() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
           pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  global.UatCpptAdapter = {
    CURRENT_NURSE_ID: 201,
    getPatients: function () {
      return PATIENTS;
    },
    getPatientByReg: function (noReg) {
      for (var i = 0; i < PATIENTS.length; i++) {
        if (PATIENTS[i].no_reg === noReg) return PATIENTS[i];
      }
      return PATIENTS[0];
    },
    listCppt: function (noReg, tglMulai, tglSelesai) {
      var store = loadStore();
      var list = (store[noReg] || []).slice();
      if (tglMulai || tglSelesai) {
        list = list.filter(function (row) {
          var dPart = (row.tgl_perawatan || '').slice(0, 10);
          if (tglMulai && dPart && dPart < tglMulai) return false;
          if (tglSelesai && dPart && dPart > tglSelesai) return false;
          return true;
        });
      }
      list.sort(function (a, b) {
        return String(b.tgl_perawatan).localeCompare(String(a.tgl_perawatan)) || (b.id_soap_dr - a.id_soap_dr);
      });
      return list;
    },
    listCpptByRm: function (noRm, tglMulai, tglSelesai) {
      var store = loadStore();
      var all = [];
      Object.keys(store).forEach(function (regKey) {
        (store[regKey] || []).forEach(function (row) {
          if (row.no_rm !== noRm) return;
          var dPart = (row.tgl_perawatan || '').slice(0, 10);
          if (tglMulai && dPart && dPart < tglMulai) return;
          if (tglSelesai && dPart && dPart > tglSelesai) return;
          all.push(row);
        });
      });
      all.sort(function (a, b) {
        return String(a.tgl_perawatan).localeCompare(String(b.tgl_perawatan)) || (a.id_soap_dr - b.id_soap_dr);
      });
      return all;
    },
    getDetailCppt: function (noReg, idSoapDr) {
      var store = loadStore();
      var list = store[noReg] || [];
      for (var i = 0; i < list.length; i++) {
        if (Number(list[i].id_soap_dr) === Number(idSoapDr)) {
          return JSON.parse(JSON.stringify(list[i]));
        }
      }
      return null;
    },
    saveCppt: function (noReg, record) {
      var store = loadStore();
      if (!store[noReg]) store[noReg] = [];
      var maxId = 9050;
      Object.keys(store).forEach(function (k) {
        (store[k] || []).forEach(function (it) {
          if (Number(it.id_soap_dr) > maxId) maxId = Number(it.id_soap_dr);
        });
      });
      var newRec = Object.assign({}, record, {
        id_soap_dr: maxId + 1,
        no_reg: noReg,
        id_pegawai: this.CURRENT_NURSE_ID,
        ref: 'pr',
        nama_profesi: 'PERAWAT',
        status_rawat: 'AKTIF',
        has_revisi: 0,
        tgl_revisi_disimpan: null,
        verified_by: 0,
        nama_dpjp_verif: null,
        verified_at: null,
        jenis_aksi_feedback: null,
        feedback_dpjp: null,
        nama_dpjp_feedback: null,
        status_revisi_selesai: 0
      });
      store[noReg].push(newRec);
      saveStore(store);
      return newRec;
    },
    updateCppt: function (noReg, idSoapDr, patch) {
      var store = loadStore();
      var list = store[noReg] || [];
      for (var i = 0; i < list.length; i++) {
        if (Number(list[i].id_soap_dr) === Number(idSoapDr)) {
          var prev = list[i];
          var wasRevisi = prev.jenis_aksi_feedback === 'REVISI';
          list[i] = Object.assign({}, prev, patch, {
            has_revisi: 1,
            tgl_revisi_disimpan: formatNowSql(),
            status_revisi_selesai: wasRevisi ? 1 : prev.status_revisi_selesai,
            jenis_aksi_feedback: wasRevisi ? null : prev.jenis_aksi_feedback
          });
          saveStore(store);
          return list[i];
        }
      }
      return null;
    },
    deleteCppt: function (noReg, idSoapDr) {
      var store = loadStore();
      var list = store[noReg] || [];
      store[noReg] = list.filter(function (it) {
        return Number(it.id_soap_dr) !== Number(idSoapDr);
      });
      saveStore(store);
    },
    verifyDpjp: function (noReg, idSoapDr, dpjpName, catatan) {
      var store = loadStore();
      var list = store[noReg] || [];
      for (var i = 0; i < list.length; i++) {
        if (Number(list[i].id_soap_dr) === Number(idSoapDr)) {
          list[i].verified_by = 101;
          list[i].nama_dpjp_verif = dpjpName || 'Dokter DPJP';
          list[i].verified_at = formatNowSql();
          list[i].jenis_aksi_feedback = 'VERIFIKASI';
          list[i].feedback_dpjp = catatan || '';
          list[i].nama_dpjp_feedback = dpjpName || 'Dokter DPJP';
          list[i].status_revisi_selesai = 1;
          saveStore(store);
          return list[i];
        }
      }
      return null;
    },
    requestRevisiDpjp: function (noReg, idSoapDr, dpjpName, arahan) {
      var store = loadStore();
      var list = store[noReg] || [];
      for (var i = 0; i < list.length; i++) {
        if (Number(list[i].id_soap_dr) === Number(idSoapDr)) {
          list[i].verified_by = 0;
          list[i].jenis_aksi_feedback = 'REVISI';
          list[i].feedback_dpjp = arahan || 'Mohon lengkapi data objektif dan intervensi SIKI.';
          list[i].nama_dpjp_feedback = dpjpName || 'Dokter DPJP';
          list[i].status_revisi_selesai = 0;
          saveStore(store);
          return list[i];
        }
      }
      return null;
    },
    resetAll: function () {
      var seed = createSeedData();
      saveStore(seed);
      return seed;
    },
    listUatNotes: function () {
      try {
        return JSON.parse(global.localStorage.getItem(NOTES_KEY) || '[]');
      } catch (e) {
        return [];
      }
    },
    addUatNote: function (category, text) {
      var notes = this.listUatNotes();
      notes.unshift({
        id: Date.now(),
        ts: new Date().toLocaleString('id-ID'),
        category: category || 'UI/Alur CPPT',
        text: text
      });
      try {
        global.localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
      } catch (e) {}
      return notes;
    },
    clearUatNotes: function () {
      try {
        global.localStorage.removeItem(NOTES_KEY);
      } catch (e) {}
    }
  };
})(window);
