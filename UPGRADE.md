# UPGRADE.md: cara merilis versi baru

Dokumen ini untuk pemilik repo. Rilis dibuat otomatis oleh GitHub Actions saat kamu push tag `v*`.

## Ringkas: rilis versi baru (mis. 1.0.1)

1. Ubah kode di `src/` (web) atau `android/` (native).
2. Naikkan versi di **`package.json`** (`"version": "1.0.1"`). Ini satu-satunya sumber versi:
   versi di Pengaturan, `versionName`, dan `versionCode` (= mayor×10000 + minor×100 + patch) diambil dari sini.
3. Tulis ringkasan perubahan di **`release-notes.txt`** (satu-dua kalimat; tampil di aplikasi).
4. Uji lokal: `npm ci`, `npm test`, `npm run build`, `npm run serve`, lalu buka http://localhost:5173.
   Logika murni (aturan cewek, saran, pengganti, migrasi data) ada di `src/logic.js` dan dites di `test/logic.test.js`.
   Fitur baru yang mengubah aturan wajib punya test di sana.
5. Jalankan **checklist keamanan** di bawah.
6. Commit dan push ke `main`, lalu tunggu workflow **CI** hijau.
7. Buat tag dan push:
   ```
   git tag v1.0.1
   git push origin v1.0.1
   ```
8. Workflow **Release** akan:
   build APK bertanda tangan → cek tanda tangan sama dengan `android/signing-cert-sha256.txt` → cek izin/manifest →
   upload `mabar-badminton-v1.0.1.apk` + `.sha256` ke GitHub Releases → deploy PWA + `version.json` ke GitHub Pages.
9. Hasilnya:
   - Aplikasi Android menemukan versi baru dari `version.json`, lalu muncul "Unduh update". APK diverifikasi SHA-256,
     nama paket, versi, dan tanda tangannya sebelum penginstal dibuka.
   - PWA menampilkan banner "Versi baru tersedia - Perbarui".

Tag harus sama persis dengan `package.json` (`v` + versi). Kalau beda, rilis gagal dengan sengaja.

## Aturan yang tidak boleh dilanggar (agar data pengguna tidak hilang)

| Jangan ubah | Alasan |
|---|---|
| `appId` / `applicationId` `com.mabar.badminton` | Android menganggapnya aplikasi lain, jadi data tidak ikut. |
| Keystore rilis (file + alias + password) | APK dengan kunci lain tidak bisa dipasang di atas versi lama; pengguna harus uninstall dan datanya hilang. |
| `server.androidScheme` `https` + `hostname` `localhost` di `capacitor.config.json` | localStorage terikat ke origin `https://localhost`. |
| Kunci penyimpanan `mabar-app-v1` di `src/app.js` | Data lama dibaca dari kunci ini. Untuk mengubah format data, naikkan `SCHEMA` dan tambahkan migrasi di `sanitize()` (`src/logic.js`) beserta test-nya; jangan ganti kuncinya. |
| URL GitHub Pages / nama repo | URL `version.json` dan prefix rilis dikunci di `MabarNativePlugin.java`. Kalau repo dipindah, rilis dulu versi yang menunjuk ke URL baru. |
| `versionCode` hanya boleh naik | Android menolak downgrade. |

## Keystore

- Satu keystore untuk semua versi: `mabar-release.keystore` (PKCS12, RSA 4096, berlaku 100 tahun, alias `mabar`).
- Sidik sertifikat (publik) disimpan di `android/signing-cert-sha256.txt`. CI menolak APK yang ditandatangani kunci lain.
- Tersimpan di GitHub Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- Backup offline di 2 tempat (password manager + media terpisah). **Jangan pernah** commit keystore; `.gitignore` sudah memblokir `*.keystore`, `*.jks`, `*.p12`.
- Mengisi ulang secret dari backup (PowerShell):
  ```
  gh secret set ANDROID_KEYSTORE_BASE64 --repo bobbydpp-commits/mabar-badminton --body ([Convert]::ToBase64String([IO.File]::ReadAllBytes("mabar-release.keystore")))
  ```

## Memperbarui dependency

- Dependabot membuka PR mingguan (npm, GitHub Actions, Gradle). Merge hanya kalau CI hijau.
- Versi npm dikunci persis (`.npmrc save-exact`, `package-lock.json`, `npm ci`); `ignore-scripts=true` mencegah skrip install.
- Capacitor: update `@capacitor/core`, `@capacitor/android`, dan `@capacitor/cli` **ke versi yang sama**, lalu `npx cap sync android`.
  Setelah upgrade mayor, cek lagi `MainActivity.java` (penguncian WebView) dan `AndroidManifest.xml`.
- Actions di-pin ke commit SHA (komentar `# vX.Y.Z` di sebelahnya). Dependabot memperbarui SHA-nya.
- Gradle wrapper diverifikasi dengan `distributionSha256Sum` + `gradle/actions/wrapper-validation`.

## Mengubah ikon

`python scripts/icons.py` (butuh Pillow) membuat ulang semua ikon PWA dan Android. Commit hasilnya.

## Checklist keamanan sebelum rilis

Centang semua sebelum push tag. Item bertanda **(CI)** dicek otomatis dan rilis gagal kalau tidak lolos.

**Izin & build Android**
- [ ] (CI) Orientasi tidak dikunci (`screenOrientation` tidak ada); `manifest.webmanifest` `orientation: "any"`.
- [ ] (CI) Izin APK hanya `INTERNET` dan `REQUEST_INSTALL_PACKAGES`.
- [ ] (CI) Tidak `debuggable`; `allowBackup=false`; `usesCleartextTraffic=false`; `networkSecurityConfig` ada.
- [ ] (CI) Tanda tangan APK = sertifikat di `android/signing-cert-sha256.txt`.
- [ ] (CI) `minSdk` 24, `applicationId` `com.mabar.badminton`, `versionName` = `package.json`.
- [ ] `minifyEnabled true` dan `shrinkResources true` masih aktif di `android/app/build.gradle`.
- [ ] `MainActivity.lockWebView()` masih: tanpa file/content access, tanpa multi-window, navigasi selain `https://localhost` diblokir.
- [ ] `capacitor.config.json`: `webContentsDebuggingEnabled:false`, `allowMixedContent:false`, tanpa `allowNavigation`, tanpa `server.url`.

**Web / CSP**
- [ ] (CI) CSP ada di `index.html`, tanpa `unsafe-inline`/`unsafe-eval`; tanpa `style="..."` atau `<script>` inline.
- [ ] Semua teks dari pengguna/berkas lewat `esc()` atau `textContent`; tidak ada `innerHTML` dengan data mentah, `eval`, atau `new Function`.
- [ ] Data dari localStorage/backup tetap lewat `sanitize()` (whitelist field, batas panjang/jumlah, skill & jenis kelamin divalidasi).
- [ ] Tidak ada request ke domain luar dari web (`connect-src 'self'`), tidak ada iklan, analytics, atau tracker.

**Update**
- [ ] URL `version.json` dan prefix rilis di `MabarNativePlugin.java` masih benar; host redirect masih dalam allowlist.
- [ ] APK diverifikasi: SHA-256 sama dengan `version.json`, nama paket sama, versi lebih baru, penandatangan sama.

**Rantai pasok & rahasia**
- [ ] (CI) `npm audit --audit-level=high` bersih.
- [ ] (CI) `npm test` lulus (aturan cewek, urutan pengganti, migrasi).
- [ ] Semua `uses:` di workflow di-pin ke SHA 40 karakter; `permissions:` minimum per job; `persist-credentials: false`.
- [ ] Tidak ada rahasia di repo: `git grep -nI -E "BEGIN (RSA|PRIVATE)|password\s*=|gho_|ghp_"` kosong, tidak ada file keystore.
- [ ] Data pemain contoh tidak ikut (repo Public): `SEED` kosong, tidak ada nama asli di commit.

**Uji manual singkat**
- [ ] Pasang APK baru di atas versi lama: data pemain dan hitungan tetap ada.
- [ ] Mode pesawat: aplikasi tetap jalan normal; "Cek update" menampilkan pesan tidak ada internet.
- [ ] Backup → Sesi baru → Pulihkan: data kembali. File JSON acak atau rusak ditolak.
- [ ] PWA: setelah deploy, banner "Versi baru tersedia - Perbarui" muncul dan data tetap ada setelah diperbarui.
- [ ] Putar HP portrait ↔ landscape: tidak ada yang terpotong, posisi daftar dan data tetap.
- [ ] Kehadiran: hanya pemain "Sudah datang" yang masuk saran & daftar pengganti; batal datang mengosongkan saran yang belum Mulai; Tandai semua / Reset kehadiran bisa dibatalkan.
- [ ] Saran tidak pernah membuat game 1/3 cewek atau 2 cewek satu tim vs 2 cowok; pesan muncul bila tidak ada susunan sah.
- [ ] Selesai main → BAYAR → LUNAS → batal LUNAS (konfirmasi); Sesi baru mereset hitungan, selesai, dan bayar.
