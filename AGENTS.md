# Aturan Proyek `SAK-standar-PPNI` & Integrasi UAT v3 (`uat_cppt_simrs_v2`)

Dokumen ini wajib dipatuhi oleh setiap AI dan pengembang yang memodifikasi repositori **`SAK-standar-PPNI`**.

## 1. Pemisahan Ketat: Domain Core CPPT vs Protected UAT v3 Overlay (`OPT-14`)

Untuk mencegah pembaruan fitur klinis CPPT menimpa atau merusak cangkang UAT v3, tanggung jawab file pada `uat_cppt_simrs_v2/` dipisahkan secara tegas:

1. **Domain Core CPPT (Boleh diperbarui untuk fitur klinis CPPT + SAK 3S):**
   - `uat_cppt_simrs_v2/app.js`
   - `uat_cppt_simrs_v2/sak_master_28.js`
   - `uat_cppt_simrs_v2/uat_adapter.js` *(hanya data & metode adapter simulasi)*
   - `uat_cppt_simrs_v2/styles.css`
   - **Catatan:** Overlay UAT v3 pada `assets/cppt-uat-v3-overrides.css` dan `assets/cppt-perawat-uat-app.js` bersifat *non-invasive* (bekerja lewat CSS cascade & Runtime Adapter Decorator tanpa mengharuskan modifikasi pada `app.js` atau `styles.css`).

2. **Protected UAT v3 Overlay & Keamanan (DILARANG ditimpa dengan template standalone v2):**
   - `uat_cppt_simrs_v2/index.html` *(shell AdminLTE, gate login Kode Uji, `#uatSimRibbon` Evaluasi UAT, `<link>` overlay `assets/cppt-uat-v3-overrides.css`)*
   - `uat_cppt_simrs_v2/assets/*` *(`cppt-perawat-uat-app.js`, `cppt-uat-v3-overrides.css`, `uat-accounts-engine.js`, `uat-crypto-client.js`, `uat-evaluation-form.js`, `uat-feedback-widget.js`, `uat-print-helpers.js`, `uat-base-styles.css`, `feedback-config.js`, serta aset kop/logo)*
   - `uat_cppt_simrs_v2/data/*.enc` *(dataset terenkripsi `AES-256-GCM`)*
   - `.gitignore` & `uat_cppt_simrs_v2/.gitignore` *(wajib memblokir `*_demo.local.json`, `*.secret.json`, `*.tmp`, `*.bak`)*

## 2. Aturan Zero-PII pada `uat_adapter.js` & File Publik

- **DILARANG** menulis properti literal berpola PII pada `uat_adapter.js` maupun file JS publik lainnya, seperti `tgl_lahir`, `tanggal_lahir`, `no_kartu_jaminan`, `no_bpjs`, `no_ktp`, `nik`, atau `alamat: 'Jl. ...'`.
- Gunakan field non-PII baku: `usia_label`, `domisili_simulasi`, dan `kode_jaminan_sim`.
- `sync_cppt_perawat_demo.php` secara otomatis men-sanitasi `uat_adapter.js` dan menaikkan *content-hash cache-buster* (`?v=<hash>`) di `index.html`, lalu `uat_verify.php` (`CHK-09`) akan **memblokir (`FAIL`)** jika ada literal PII yang lolos.

## 3. Verifikasi Wajib Sebelum Commit / Push

Setelah setiap perubahan pada `uat_cppt_simrs_v2/`, pengembang/AI **WAJIB** menjalankan (dari `C:\xampp\htdocs\sim-rsj-new`):
1. `C:\xampp\php\php.exe ai_simrs\tools\sync_cppt_perawat_demo.php --no-push`
2. `C:\xampp\php\php.exe ai_simrs\tools\uat_verify.php --repo="C:\xampp\htdocs\SAK-standar-PPNI\uat_cppt_simrs_v2" --sync-script="C:\xampp\htdocs\sim-rsj-new\ai_simrs\tools\sync_cppt_perawat_demo.php" --format=both` *(wajib `status: PASS`, `failed: 0`)*
3. Jangan pernah melakukan `git push` sebelum user memberi persetujuan eksplisit atau menjalankan `--push` atas izin user.
