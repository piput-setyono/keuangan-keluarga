# Keuangan Keluarga

Aplikasi web **gratis** untuk mencatat keuangan keluarga. Data setiap keluarga tersimpan di **Google Spreadsheet & Drive milik kepala keluarga sendiri**, bukan di server aplikasi.

- 🌐 Aplikasi: https://piput-setyono.github.io/keuangan-keluarga/
- 📖 Panduan pengguna: [`bantuan.html`](bantuan.html)
- 🛠️ Panduan publikasi/pengembang: [`PANDUAN-PUBLIKASI.md`](PANDUAN-PUBLIKASI.md)

## Fitur
Banyak rekening, e-wallet & uang tunai · transfer dengan biaya admin otomatis · input suara, foto struk & impor mutasi (Gemini, kunci milik keluarga) · Pos (harian, tabungan, dana darurat, dana kegiatan) & celengan bertarget · cocokkan saldo (hitung per pecahan) · laporan boros/hemat, tak terduga, siapa paling boros · multi-anggota keluarga · PWA.

## Struktur
| File | Isi |
|---|---|
| `index.html` | Beranda publik |
| `app.html`, `app.js`, `store.js`, `style.css` | Aplikasi (berjalan sepenuhnya di browser; Google Sheets/Drive API, izin `drive.file`) |
| `privasi.html`, `ketentuan.html`, `bantuan.html` | Kebijakan privasi, ketentuan layanan, panduan pengguna |
| `config.js` | **Satu-satunya file konfigurasi** (Client ID, API key, App ID, kontak) |
| `registry/registry.gs` | Opsional: Apps Script pencatat email kepala keluarga |

Konfigurasi lengkap ada di [`PANDUAN-PUBLIKASI.md`](PANDUAN-PUBLIKASI.md).
