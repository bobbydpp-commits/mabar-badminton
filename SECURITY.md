# Keamanan

## Laporan review keamanan: v1.2.0 (29 Nov 2026)

**Perubahan yang direview:** fitur kehadiran (centang "Sudah datang", filter, ringkasan, Tandai semua datang, Reset kehadiran), skema data 3 + migrasi.
**Hasil:** tidak ada temuan. Tidak ada izin, dependency, atau akses jaringan baru.

| Cek | Hasil |
|---|---|
| Sink `innerHTML` baru (tombol centang, label "belum datang") | Nama dan ID lewat `esc()`; `aria-checked` hanya `true`/`false` dari boolean. |
| Data baru (`here`) | `sanitize()` hanya memakai nilai boolean; data lama tanpa field dianggap sudah datang (sesi berjalan tidak terputus). Migrasi langsung disimpan saat aplikasi dibuka. |
| Aturan saran | Saran dan pengganti memakai satu fungsi `isAvailable()` (sudah datang + belum selesai) — dites 500 percobaan acak. |
| CSP / inline | Tidak berubah; tidak ada style atau script inline baru (dicek CI). |
| Rantai pasok | `npm audit` 0 kerentanan; 18 test di CI. |

## Laporan review keamanan: v1.1.0 (29 Nov 2026)

**Perubahan yang direview:** orientasi bebas + layout 2 kolom, aturan komposisi cewek, ganti pemain manual, Selesai main, BAYAR/LUNAS, migrasi data skema 2, `src/logic.js`, test.
**Hasil:** tidak ada temuan. Tidak ada izin, dependency, atau akses jaringan baru.

| Cek | Hasil |
|---|---|
| Sink `innerHTML` baru (kartu lapangan, baris selesai/bayar, daftar pengganti) | Semua nama/ID lewat `esc()`; angka berasal dari data yang sudah divalidasi. Toast, dialog, dan rekap memakai `textContent`/teks biasa. |
| CSP | Tidak berubah; `logic.js` dimuat sebagai skrip `'self'`. CI tetap memeriksa tidak ada inline script/style. |
| Data baru (`done`, `paid`) | `sanitize()` hanya menerima `true` persis; `paid` dipaksa `false` bila belum selesai main. Skema 2 dengan migrasi otomatis dari 1.0.0 (dites). |
| Pulihkan backup | Backup 1.0.0 dan 1.1.0 sama-sama diterima dan divalidasi ulang; aturan batas ukuran/jumlah tetap. |
| Ganti pemain | Kandidat divalidasi ulang saat ditekan (data bisa berubah); tidak ada ID dari DOM yang dipakai tanpa dicari ulang di state. |
| Orientasi | Tidak ada `screenOrientation` (dicek CI); `configChanges` mencegah Activity dibuat ulang saat diputar, jadi WebView dan data tidak hilang. |
| Rantai pasok | `npm audit` 0 kerentanan; `npm test` ditambahkan ke CI dan rilis; Actions tetap di-pin SHA. |

## Laporan review keamanan: v1.0.0 (29 Nov 2026)

**Cakupan:** web app (`src/`), proyek Android (`android/`), plugin native `MabarNativePlugin`, workflow GitHub Actions, dependency.
**Hasil:** tidak ada temuan berat yang tersisa. Semua kontrol yang diminta sudah diterapkan; item CI dicek otomatis setiap build.

| Area | Kontrol | Status |
|---|---|---|
| Izin | Hanya `INTERNET` + `REQUEST_INSTALL_PACKAGES`. Izin internal androidx `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` dibuang. | ✅ dicek CI (aapt2) |
| Build release | `debuggable=false`, R8 (`minifyEnabled` + `shrinkResources`), metadata dependency tidak disisipkan | ✅ dicek CI |
| Backup sistem | `allowBackup=false`, `fullBackupContent=false`, `dataExtractionRules` mengecualikan semuanya (Android 12+) | ✅ dicek CI |
| Jaringan | `usesCleartextTraffic=false`, network security config: tanpa cleartext, hanya CA sistem | ✅ dicek CI |
| WebView | Tanpa file/content access, tanpa multi-window/popup, mixed content diblokir, debugging mati, navigasi selain `https://localhost` diblokir total | ✅ |
| CSP | `default-src 'none'`; script/style/font/img/connect hanya `'self'`; tanpa `unsafe-inline`/`unsafe-eval`; `base-uri`/`form-action` `'none'` | ✅ dicek CI |
| Input | Nama dan teks lewat `esc()`/`textContent`; karakter kontrol & bidi dibuang; panjang maks 60; skill/jenis kelamin di-whitelist | ✅ diuji (nama `<img onerror>` tampil sebagai teks) |
| Pulihkan data | Maks 1 MB; wajib `app`/`format` cocok; objek dibangun ulang dari whitelist (aman dari prototype pollution); maks 300 pemain, 8 lapangan; ID lapangan harus menunjuk pemain yang ada | ✅ diuji dengan file rusak & berbahaya |
| Update APK | URL `version.json` & prefix rilis dikunci di kode native; redirect manual dengan allowlist host + wajib https; batas ukuran; SHA-256 diverifikasi; nama paket, versi lebih baru, dan tanda tangan dicek sebelum penginstal dibuka; FileProvider hanya untuk `cache/updates/` | ✅ |
| Penandatanganan | Satu keystore (RSA 4096) di GitHub Secrets; CI menolak APK bila sertifikat ≠ `android/signing-cert-sha256.txt` | ✅ |
| Privasi | Tanpa iklan, analytics, tracker, atau font/CDN eksternal. Satu-satunya akses jaringan: cek `version.json` + unduh APK (GitHub) | ✅ |
| Rantai pasok | Versi npm exact + lockfile + `npm ci`; `ignore-scripts=true`; `npm audit` (high) di CI; Dependabot (npm, Actions, Gradle) + alert & security update; Actions di-pin SHA; `permissions: {}` default, per job minimum; `persist-credentials: false`; checksum Gradle wrapper + wrapper-validation | ✅ |
| Rahasia | Keystore/password tidak ada di repo (`.gitignore` memblokir), hanya di Secrets dan backup offline pemilik | ✅ |

### Risiko sisa (diterima)

1. **Satu akar kepercayaan.** `version.json` dan APK sama-sama dari GitHub. Kalau akun GitHub dibobol, hash bisa ikut diganti. Penahan utamanya adalah tanda tangan: Android dan aplikasi menolak APK yang ditandatangani kunci lain, dan kunci hanya ada di Secrets + backup offline. **Wajib aktifkan 2FA di akun GitHub.**
2. **WebView sangat lama** (belum mendukung `DOCUMENT_START_SCRIPT`, kira-kira < v87): CSP memblokir skrip jembatan Capacitor yang disisipkan inline. Aplikasi tetap jalan normal, tetapi tombol native (update, backup/pulihkan via pemilih file, salin) tidak berfungsi. Solusinya: perbarui *Android System WebView* dari Play Store.
3. **PWA di GitHub Pages** tidak bisa mengirim header HTTP, jadi `frame-ancestors` (anti-clickjacking) tidak berlaku. Dampaknya rendah: tidak ada data rahasia, dan aksi penting memakai konfirmasi + Batalkan.
4. **File backup** berupa JSON tanpa enkripsi berisi nama pemain. Simpan di tempat yang kamu percaya.
5. Sideload membutuhkan izin "Instal aplikasi tidak dikenal" untuk aplikasi ini. Izin ini hanya dipakai untuk APK yang lolos semua pemeriksaan di atas.

## Melaporkan masalah keamanan

Buka *Security → Report a vulnerability* di repo ini (private advisory). Jangan buat issue publik.
