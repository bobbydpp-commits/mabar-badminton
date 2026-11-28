# Mabar Badminton

Pencatat mabar badminton: daftar pemain, skill A/B/C, cowok/cewek, hitung jumlah main, dan saran pasangan untuk tiap lapangan (pemain yang paling jarang main, skill mirip, tim seimbang).

- **100% offline**: font dibundel, tanpa CDN.
- **Data hanya di HP**: tidak dikirim ke mana pun, tanpa iklan atau tracker.
- Tersedia sebagai **APK Android** (sideload) dan **PWA**.

## Pasang

- **Android (APK):** unduh `mabar-badminton-vX.Y.Z.apk` dari [Releases](https://github.com/bobbydpp-commits/mabar-badminton/releases/latest), buka filenya, lalu izinkan "Instal aplikasi tidak dikenal" untuk browser/Files bila diminta.
- **PWA:** buka https://bobbydpp-commits.github.io/mabar-badminton/ di Chrome, lalu menu ⋮ → *Tambahkan ke layar utama* / *Instal aplikasi*.

## Fitur

- Saran 4 pemain per lapangan, otomatis dibagi 2 tim seimbang. "Mulai" menambah +1 ke keempatnya.
- Jumlah lapangan, judul, tanggal, dan jam bisa diatur lewat ⚙ Pengaturan.
- **Sesi baru**: hitungan kembali ke 0, daftar pemain tetap.
- **Backup data / Pulihkan data** ke file JSON (divalidasi saat dipulihkan).
- Update: APK memeriksa `version.json` dan mengunduh dari GitHub Releases dengan verifikasi SHA-256; PWA menampilkan banner "Versi baru tersedia - Perbarui".

## Pengembangan

```
npm ci
npm run build      # src/ -> dist/
npm run serve      # http://localhost:5173
npx cap sync android
```

Cara rilis, aturan keystore, dan checklist keamanan ada di [UPGRADE.md](UPGRADE.md). Ringkasan review keamanan ada di [SECURITY.md](SECURITY.md).

Font Barlow & Barlow Condensed: SIL Open Font License 1.1.
