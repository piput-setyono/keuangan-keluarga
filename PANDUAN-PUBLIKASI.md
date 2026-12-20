# Panduan Publikasi: Keuangan Keluarga (gratis, untuk publik)

Panduan ini untuk **Anda sebagai pengembang/pengelola**. Panduan untuk pengguna ada di dalam aplikasi: `bantuan.html`.

## Isi paket
```
web/
  index.html        Beranda publik (syarat verifikasi Google: menjelaskan aplikasi + link privasi)
  app.html          Aplikasi
  privasi.html      Kebijakan Privasi
  ketentuan.html    Ketentuan Layanan
  bantuan.html      Panduan pengguna
  config.js         ← SATU-SATUNYA file yang perlu Anda isi
  store.js app.js style.css page.css isi.js sw.js manifest.json icon-*.png logo-120.png
registry/registry.gs  (opsional) pencatat email kepala keluarga
```

Waktu yang dibutuhkan: sekitar 1–2 jam kerja, lalu menunggu verifikasi brand Google (umumnya beberapa menit sampai 2–3 hari kerja).

---

## Langkah 1: Domain GitHub Pages
Google mewajibkan domain aplikasi **diverifikasi kepemilikannya** lewat Search Console. Untuk `github.io`, domain yang diverifikasi adalah `USERNAME.github.io`, dan file verifikasinya harus berada di **akar** domain itu.

1. Buat repo bernama **`USERNAME.github.io`** (situs pengguna). Repo ini dipakai untuk file verifikasi Search Console, dan aplikasinya juga boleh langsung ditaruh di sini.
2. Pilihan penempatan aplikasi:
   - **A (paling sederhana):** unggah isi folder `web/` ke repo `USERNAME.github.io`. Alamatnya `https://USERNAME.github.io/`.
   - **B:** repo terpisah, mis. `keuangan`. Alamatnya `https://USERNAME.github.io/keuangan/`. Repo `USERNAME.github.io` tetap diperlukan untuk file verifikasi.
3. Repo → **Settings → Pages** → Deploy from a branch → `main` / root.
4. (Opsional) Domain sendiri, mis. `keuangankeluarga.id`. Domain ini diverifikasi di Search Console lewat DNS.

## Langkah 2: Verifikasi domain di Google Search Console
1. Buka https://search.google.com/search-console → **Add property → URL prefix** → `https://USERNAME.github.io/`.
2. Pilih metode **HTML file**, unduh file `googleXXXX.html`, unggah ke akar repo `USERNAME.github.io`, tunggu Pages terbit, lalu tekan **Verify**.
3. Gunakan **akun Google yang sama** dengan pemilik project Google Cloud di langkah 3.

## Langkah 3: Project Google Cloud
Gunakan akun Gmail pribadi, bukan akun kampus yang dibatasi.

1. https://console.cloud.google.com → **New project**, mis. `keuangan-keluarga`. Catat **Project number** di Dashboard untuk `GOOGLE_APP_ID`.
2. **APIs & Services → Library** → aktifkan:
   - Google Sheets API
   - Google Drive API
   - Google Picker API
3. **Google Auth Platform / OAuth consent screen**
   - User type: **External**
   - **Branding:** nama aplikasi `Keuangan Keluarga`, logo `web/logo-120.png`, email dukungan, **App home page** `https://piput-setyono.github.io/keuangan-keluarga/index.html` (contoh untuk repo ini), **Privacy policy** `…/privasi.html`, **Terms of service** `…/ketentuan.html`, **Authorized domain** `USERNAME.github.io`, email kontak pengembang.
   - **Data access (Scopes):** hanya `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`, `.../auth/drive.file`. **Jangan** menambah scope lain, karena scope `spreadsheets` atau `drive` penuh akan memicu verifikasi yang berat.
   - **Audience:** selama uji coba biarkan status *Testing* dan tambahkan email keluarga Anda sebagai **Test users** (maks. 100). Saat siap rilis, tekan **Publish app** (*In production*).
4. **Credentials → Create credentials → OAuth client ID** → *Web application*
   - Authorized JavaScript origins: `https://USERNAME.github.io` (tanpa path, tanpa `/` di akhir). Untuk uji lokal, tambahkan `http://localhost:8000`.
   - Salin **Client ID** untuk `GOOGLE_CLIENT_ID`.
5. **Credentials → Create credentials → API key** → **Edit**:
   - Application restrictions: *Websites* → `https://USERNAME.github.io/*`
   - API restrictions: hanya **Google Picker API**
   - Salin kunci untuk `GOOGLE_API_KEY`. Kunci ini memang terlihat publik, dan pembatasan di atas yang mengamankannya.

## Langkah 4: Isi `web/config.js`
```js
const GOOGLE_CLIENT_ID = '1234-abc.apps.googleusercontent.com';
const GOOGLE_API_KEY  = 'AIza...';
const GOOGLE_APP_ID   = '123456789012';
const REGISTRY_URL    = '';   // isi setelah langkah 5 (opsional)
const INFO_APLIKASI = { nama: 'Keuangan Keluarga', pengembang: 'Nama Anda', email: 'kontak@...', berlakuSejak: '…' };
```
`INFO_APLIKASI` otomatis tampil di beranda, privasi, ketentuan, dan bantuan.

## Langkah 5 (opsional): Registry kepala keluarga
1. Buat spreadsheet baru di Drive Anda → **Ekstensi → Apps Script** → tempel `registry/registry.gs` → isi `CLIENT_ID`.
2. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone** → salin URL ke `REGISTRY_URL`.
3. Sheet `KepalaKeluarga` akan berisi email, nama keluarga, dan waktu. Isinya sesuai yang dijelaskan di Kebijakan Privasi. Jangan menambah data lain tanpa memperbarui kebijakan.

## Langkah 6: Uji sebelum rilis (status *Testing*)
Gunakan dua akun Gmail (kepala keluarga + anggota) di dua HP:
- [ ] Beranda publik terbuka, link Privasi/Ketentuan/Bantuan berfungsi, nama dan email kontak tampil
- [ ] Masuk → izin `drive.file` dicentang → **Buat buku** → spreadsheet & folder muncul di Drive
- [ ] Tambah rekening, catat transaksi manual, foto bukti tersimpan di folder
- [ ] Isi kunci Gemini → suara, foto slip, dan mutasi PDF berfungsi
- [ ] Tambah anggota → email undangan diterima → anggota membuka link → memilih **spreadsheet + folder** → bisa mencatat
- [ ] Nonaktifkan anggota → akses spreadsheet dicabut
- [ ] Biarkan >1 jam → layar **Lanjutkan** muncul dan berfungsi
- [ ] Pasang ke layar utama (Android & iPhone)
- [ ] Pilih spreadsheet versi lama (bila ada) → data lama terbaca

## Langkah 7: Rilis & verifikasi brand
1. Consent screen → **Publish app** → **Verification Center** → ajukan verifikasi brand. Karena semua scope non-sensitif, yang diperiksa adalah nama, logo, beranda, kebijakan privasi, dan domain.
2. Hal yang sering membuat verifikasi ditolak:
   - beranda hanya berisi halaman login (sudah diatasi oleh `index.html`)
   - kebijakan privasi berada di domain berbeda atau tidak di-link di beranda
   - nama aplikasi memakai merek Google ("Google", "Gmail", "Drive")
   - logo atau nama di consent screen berbeda dengan yang tampil di beranda
3. Setelah disetujui, layar izin menampilkan nama dan logo aplikasi Anda tanpa peringatan "aplikasi belum diverifikasi".

## Pemeliharaan
- **Memperbarui aplikasi:** ubah file di GitHub, lalu **naikkan nama cache** di `sw.js` (mis. `keuangan-rilis-2`) agar HP pengguna mengambil versi baru.
- **Kolom/sheet baru:** tambahkan di `SHEETS` (store.js). Kolom yang belum ada ditambahkan otomatis saat buku dibuka. Jangan mengganti atau menghapus nama kolom lama.
- **Kuota Google API:** pemakaian per keluarga kecil (1 baca besar saat dibuka + 1–2 tulis per catatan), dan kuota Sheets API dihitung per project serta per pengguna. Bila pengguna bertambah banyak, pantau di *APIs & Services → Quotas*.
- **Kontak & dukungan:** email di `INFO_APLIKASI` dipakai pengguna untuk meminta bantuan dan penghapusan data registry (dijanjikan maks. 14 hari di Kebijakan Privasi).
- **Mengubah kebijakan:** perbarui `berlakuSejak` dan isi halaman. Untuk perubahan penting, kirim email ke daftar di registry.

## Batasan yang sengaja diterima (sudah dijelaskan ke pengguna)
1. Anggota mendapat akses **edit** spreadsheet. Pembatasan peran hanya dijaga di aplikasi.
2. Tidak ada penguncian bersamaan untuk mengedit baris yang sama.
3. Login berlaku ±1 jam, lalu muncul tombol "Lanjutkan".
4. Kunci Gemini keluarga terlihat oleh anggota. Konten AI pada tingkat gratis dapat dipakai Google untuk pengembangan produk.
5. Teks Kebijakan Privasi dan Ketentuan Layanan adalah **templat**. Sebaiknya ditinjau pihak yang paham hukum, termasuk kesesuaiannya dengan UU Pelindungan Data Pribadi.
