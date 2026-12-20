# Panduan Lengkap Pemasangan: Keuangan Keluarga

Panduan ini mencakup **semua langkah di luar GitHub**. Bagian GitHub sudah selesai:

| Sudah jadi | Alamat |
|---|---|
| Repo kode | https://github.com/piput-setyono/keuangan-keluarga |
| Situs (GitHub Pages) | https://piput-setyono.github.io/keuangan-keluarga/ |

Yang masih perlu Anda kerjakan (±1 jam):

| Bagian | Isi | Wajib? |
|---|---|---|
| **A** | Membuat project Google Cloud & mengaktifkan API | Wajib |
| **B** | Layar izin (consent screen) & pengguna uji | Wajib |
| **C** | OAuth Client ID, API key, nomor project | Wajib |
| **D** | Mengisi `config.js` | Wajib |
| **E** | Registry kepala keluarga (Apps Script) | Opsional |
| **F** | Uji coba bersama keluarga | Wajib |
| **G** | Rilis publik & verifikasi Google | Saat siap dibuka ke umum |
| **H** | Pemecahan masalah | Bila ada error |
| **I** | Memperbaiki kesalahan / mulai ulang | Bila ada langkah yang keliru |

> Gunakan **satu akun yang sama, yaitu `naredu.solusi@gmail.com`**, untuk semua langkah A–E dan G (Google Cloud, Apps Script registry, Search Console). Dengan begitu kepemilikan aplikasi melekat pada akun usaha, bukan akun pribadi atau kampus. Catat setiap nilai di **Lembar Isian** pada bagian akhir.

---

## A. Project Google Cloud & API

1. Buka https://console.cloud.google.com dan masuk dengan Gmail pribadi Anda. Setujui ketentuan bila diminta.
2. Di bagian atas, klik **pemilih project** › **New Project** (Project baru).
   - Project name: `keuangan-keluarga`
   - Location: *No organization*
   - Klik **Create**, lalu pastikan project ini yang **terpilih** di bagian atas.
3. Buka menu ☰ › **APIs & Services** › **Library**. Cari dan klik **Enable** untuk ketiga API ini:
   - **Google Sheets API**
   - **Google Drive API**
   - **Google Picker API**
4. Buka ☰ › **Cloud overview** › **Dashboard** (atau ⚙ *Project settings*) dan catat **Project number**, yaitu deretan angka seperti `123456789012`. Nilai ini adalah `GOOGLE_APP_ID`.

## B. Layar izin (consent screen) & pengguna uji

Menu ini bernama **Google Auth Platform**. Di tampilan lama namanya *APIs & Services › OAuth consent screen*.

1. ☰ › **Google Auth Platform** › **Get started**.
   - App name: `Keuangan Keluarga`
   - User support email: `naredu.solusi@gmail.com`
   - Audience: **External**
   - Contact information: `naredu.solusi@gmail.com` › setujui kebijakan › **Create**
2. **Branding**: isi lalu **Save**.
   | Kolom | Isi |
   |---|---|
   | App logo | `logo-120.png` (ada di paket) |
   | Application home page | `https://piput-setyono.github.io/keuangan-keluarga/` |
   | Privacy policy link | `https://piput-setyono.github.io/keuangan-keluarga/privasi.html` |
   | Terms of service link | `https://piput-setyono.github.io/keuangan-keluarga/ketentuan.html` |
   | Authorized domains | `piput-setyono.github.io` |
3. **Data Access** › **Add or remove scopes**. Centang **hanya** empat scope berikut, lalu **Update** › **Save**:
   - `openid`
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`
   - `.../auth/drive.file`

   Jangan menambah scope `spreadsheets` atau `drive` penuh. Keduanya tergolong sensitif atau terbatas dan butuh verifikasi Google yang berat.
4. **Audience**: biarkan status **Testing**. Di *Test users* klik **Add users**, lalu masukkan email Gmail Anda dan anggota keluarga yang akan mencoba (maksimal 100).

## C. Kredensial

### C1. OAuth Client ID
1. **Google Auth Platform › Clients** › **Create client** (atau *APIs & Services › Credentials › Create credentials › OAuth client ID*).
2. Application type: **Web application**, nama: `Keuangan Keluarga Web`.
3. **Authorized JavaScript origins** › Add URI: `https://piput-setyono.github.io`
   - Tanpa `/keuangan-keluarga`, tanpa garis miring di akhir, dan harus `https`.
4. *Authorized redirect URIs*: **kosongkan**.
5. **Create**, lalu salin **Client ID** (diakhiri `.apps.googleusercontent.com`). Nilai ini adalah `GOOGLE_CLIENT_ID`.

### C2. API key (untuk jendela pemilih file Google)
1. **APIs & Services › Credentials** › **Create credentials** › **API key**, lalu salin kuncinya.
2. Klik nama kunci tersebut untuk mengedit:
   - Application restrictions: **Websites** › Add: `https://piput-setyono.github.io/*`
   - API restrictions: **Restrict key** › centang hanya **Google Picker API**
   - **Save**. Perubahan bisa butuh hingga 5 menit untuk berlaku.
3. Kunci ini adalah `GOOGLE_API_KEY`. Kunci ini memang akan terlihat publik di situs, dan pembatasan di atas yang mengamankannya.

## D. Mengisi `config.js`

Pilih salah satu cara:

- **Cara 1 (termudah):** kirim nilai-nilai di Lembar Isian ke Claude, lalu Claude yang mengisi dan mengunggahnya.
- **Cara 2 (lewat browser):** buka https://github.com/piput-setyono/keuangan-keluarga/blob/main/config.js › ikon ✏️ (Edit) › ganti nilainya › **Commit changes**.

```js
const GOOGLE_CLIENT_ID = '1234567890-abcdefg.apps.googleusercontent.com';
const GOOGLE_API_KEY  = 'AIzaSy...';
const GOOGLE_APP_ID   = '123456789012';
const REGISTRY_URL    = '';   // diisi setelah bagian E (boleh kosong)

const INFO_APLIKASI = {
  nama: 'Keuangan Keluarga',
  pengembang: 'PT Naredu Futura Prima Solusi (dalam proses pendirian)',
  email: 'naredu.solusi@gmail.com',
  berlakuSejak: '20 Desember 2026'
};
```
Situs akan diperbarui sekitar 1–2 menit setelah disimpan. Di HP, tutup lalu buka lagi aplikasinya (atau tarik layar untuk memuat ulang) agar memakai versi terbaru.

## E. Registry kepala keluarga (opsional)

Registry mencatat email kepala keluarga yang membuat buku. Aplikasi tetap berjalan tanpa registry.

1. Di Google Drive Anda, buat spreadsheet baru: **Registry Keuangan Keluarga**.
2. Dari spreadsheet itu: **Ekstensi › Apps Script**. Hapus isi `Code.gs`, lalu tempel seluruh isi `registry/registry.gs`.
3. Isi `CLIENT_ID` di baris atas dengan nilai yang sama seperti `GOOGLE_CLIENT_ID`, lalu simpan (💾).
4. **Deploy › New deployment** › ⚙ **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - **Deploy**, lalu izinkan akses (*Advanced › Go to … (unsafe)* wajar muncul untuk script milik sendiri).
5. Salin **Web app URL** (berakhiran `/exec`) dan isikan ke `REGISTRY_URL` di `config.js`.
6. Setiap kali kode `registry.gs` diubah: **Deploy › Manage deployments › ✏️ › Version: New version › Deploy** (URL tidak berubah).

Sheet `KepalaKeluarga` dibuat otomatis saat pendaftaran pertama.

## F. Uji coba (status Testing)

Gunakan **dua akun Gmail yang sudah terdaftar sebagai test users**, sebaiknya di dua HP.

**Kepala keluarga**
- [ ] Buka situs › **Mulai gratis** › **Masuk dengan Google**. Muncul layar *"Google hasn't verified this app"*, yang wajar selama Testing: pilih **Continue**.
- [ ] Di layar izin, **centang** izin file Google Drive › Continue
- [ ] Isi nama keluarga › pilih/tempel link folder lokasi › **Buat buku keuangan**
- [ ] Di Drive: muncul folder *Keuangan Keluarga …* berisi spreadsheet & *Bukti Transaksi*
- [ ] Tambah rekening, catat transaksi, lampirkan foto bukti
- [ ] Atur › isi **Kunci Gemini** ([cara membuat](https://piput-setyono.github.io/keuangan-keluarga/bantuan.html#gemini)) › coba Suara, Foto slip, Mutasi
- [ ] Atur › **Anggota** › tambah email anggota

**Anggota**
- [ ] Buka link undangan dari email › Masuk › **Buka buku keluarga** › centang spreadsheet & folder › Pilih
- [ ] Catat transaksi dan tombol **+ Sisihkan**, lalu cek bahwa catatannya muncul di HP kepala keluarga (tekan ⟳)

**Lainnya**
- [ ] Nonaktifkan anggota → aksesnya ke folder hilang
- [ ] Biarkan >1 jam → muncul layar **Lanjutkan** dan berfungsi
- [ ] Pasang ke layar utama HP (Android: ⋮ › Tambahkan ke layar utama; iPhone: Bagikan › Tambahkan ke Layar Utama)

## G. Rilis publik & verifikasi Google

Lakukan setelah uji coba lancar.

1. **Domain milik Anda harus diverifikasi di Google Search Console.** Untuk GitHub Pages, file verifikasinya harus berada di akar `https://piput-setyono.github.io/`. Karena itu dibutuhkan repo kedua bernama **`piput-setyono.github.io`** (minta Claude membuatkannya).
   1. Buka https://search.google.com/search-console › **Add property** › **URL prefix** › `https://piput-setyono.github.io/`
   2. Metode **HTML file**: unduh file `googleXXXX.html`, unggah ke repo `piput-setyono.github.io` (atau kirim ke Claude), tunggu 1–2 menit, lalu **Verify**.
2. **Google Auth Platform › Audience** › **Publish app** › Confirm (status menjadi *In production*).
3. **Verification Center** › ajukan **verifikasi brand**. Karena semua scope non-sensitif, yang diperiksa hanya nama, logo, beranda, kebijakan privasi, dan domain. Prosesnya biasanya beberapa menit sampai 2–3 hari kerja.
4. Penyebab umum penolakan:
   - nama aplikasi memakai kata "Google", "Gmail", atau "Drive"
   - logo atau nama berbeda antara consent screen dan beranda
   - link privasi di consent screen berbeda dengan link di beranda
5. Sebelum rilis, **tinjau teks privasi & ketentuan**. Teks itu adalah templat, jadi sesuaikan, termasuk dengan UU Pelindungan Data Pribadi.

## H. Pemecahan masalah

| Gejala / pesan | Penyebab | Solusi |
|---|---|---|
| Aplikasi menampilkan *"GOOGLE_CLIENT_ID di config.js belum diisi"* | `config.js` belum diisi atau HP masih memakai versi lama | Isi `config.js` (bagian D), tunggu 2 menit, tutup lalu buka lagi aplikasi |
| **Error 400: origin_mismatch** atau *redirect_uri_mismatch* | Origin di OAuth Client tidak persis sama | C1 langkah 3: harus `https://piput-setyono.github.io`, tanpa path, tanpa `/` di akhir |
| **Error 403: access_denied**, *"…has not completed the Google verification process"* | Email belum terdaftar sebagai test user | B langkah 4: tambahkan email, atau rilis (G) |
| *"Google hasn't verified this app"* | Wajar selama Testing atau sebelum verifikasi brand | Klik **Continue** (atau *Advanced › Go to …*) |
| *"Izin file … wajib dicentang"* | Kotak izin Drive tidak dicentang di layar persetujuan | Login lagi, lalu centang izin file Google Drive |
| Popup login tidak muncul | Popup diblokir browser | Izinkan popup untuk situs ini, lalu coba lagi |
| Jendela pemilih file kosong atau error *"The API developer key is invalid"* / *"origin not allowed"* | API key salah, batasan website salah, atau Picker API belum aktif | C2: periksa referrer `https://piput-setyono.github.io/*`, batasi hanya ke Picker API, aktifkan Picker API (A3), tunggu 5 menit |
| Error *"Google Sheets API has not been used in project … or it is disabled"* | API belum diaktifkan | A3: aktifkan Sheets/Drive API |
| Pesan *"Pilih dulu folder lokasi…"* / tombol Buat tidak aktif | Lokasi belum dipilih | Pilih folder atau tempel link › **Pakai** › **Pilih** di jendela Google |
| Anggota melihat *"Belum terdaftar"* | Login dengan email berbeda dari yang didaftarkan | Ganti akun Google, atau daftarkan email yang benar |
| Anggota bisa login tapi buku tidak terbuka | Belum mencentang spreadsheet (dan folder) di jendela Picker | Buka lagi link undangan › **Buka buku keluarga** › centang keduanya |
| Fitur AI: *"Kuota Gemini…"* | Batas tingkat gratis tercapai | Tunggu beberapa menit, atau isi manual |
| Fitur AI: model sudah tidak bisa dipakai (mis. *gemini-2.5-flash*) | Google menghentikan atau membatasi model tersebut | Tidak perlu tindakan: aplikasi otomatis mencoba daftar model (3.5-flash-lite → 3.1-flash-lite → 2.5-flash-lite → 3.8-flash → 3.6-flash → 3-flash → 2.5-flash → 4-hydrogen) dan mengingat yang berhasil. Untuk mendahulukan model tertentu, isi `GEMINI_MODEL` di sheet *Pengaturan* (boleh beberapa, pisahkan koma). Daftar bawaan ada di `store.js` (`DEFAULT_GEMINI_MODELS`). |
| Fitur AI: *"Gemini error 400/403"* | Kunci Gemini salah atau tidak aktif | Buat ulang kunci di aistudio.google.com/apikey, lalu simpan di Atur |
| Registry tidak mencatat | `CLIENT_ID` di registry berbeda, akses bukan *Anyone*, atau lupa *New version* | Bagian E langkah 3–4 & 6 |
| Perubahan kode tidak muncul di HP | Cache aplikasi | Tutup aplikasi sepenuhnya lalu buka lagi. Bila masih, hapus data situs di pengaturan browser |

## I. Bila ada langkah yang keliru: memperbaiki atau mulai ulang

| Kesalahan | Cara memperbaiki |
|---|---|
| Salah memilih project saat membuat kredensial | Pilih project yang benar di bagian atas console, lalu buat ulang Client ID/API key di sana. Hapus yang salah (Credentials › 🗑). |
| Origin/redirect salah ketik | Clients › klik client › perbaiki **Authorized JavaScript origins** › Save (tunggu ±5 menit) |
| Terlanjur menambah scope sensitif (`spreadsheets`, `drive`) | Data Access › hapus scope tersebut › Save. Sisakan 4 scope di B3. |
| Terlanjur memilih **Internal** sebagai audience | Pilihan Internal hanya ada untuk akun Workspace. Bila ini terjadi, Anda memakai akun kampus/kantor: buat project baru dengan Gmail pribadi. |
| Terlanjur **Publish** sebelum siap | Audience › **Back to testing** |
| Ingin mulai dari nol | ⚙ Project settings › **Shut down** project (terhapus permanen setelah 30 hari), lalu ulangi dari A dengan nama project baru. |
| Buku uji coba ingin dihapus | Hapus folder *Keuangan Keluarga …* di Google Drive. Di aplikasi: Atur › **Ganti akun / buku**. |
| Kunci (API key/Gemini) bocor ke tempat yang salah | Credentials › kunci › **Regenerate key** / hapus, lalu perbarui `config.js` atau kolom Kunci Gemini |
| Registry salah deploy | Apps Script › Deploy › Manage deployments › **Archive** deployment lama › New deployment, lalu perbarui `REGISTRY_URL` |

---

## Lembar Isian (catat di sini)

| Nilai | Dari | Isi |
|---|---|---|
| Project number → `GOOGLE_APP_ID` | A4 | |
| Client ID → `GOOGLE_CLIENT_ID` | C1 | |
| API key → `GOOGLE_API_KEY` | C2 | |
| Registry URL → `REGISTRY_URL` | E5 | |
| Nama pengembang | – | PT Naredu Futura Prima Solusi (dalam proses pendirian) ✔ sudah diisi |
| Email kontak | – | naredu.solusi@gmail.com ✔ sudah diisi |

Nilai-nilai di atas **tidak rahasia** (semua akan tampil di situs), jadi aman dikirim ke Claude untuk diisikan. Yang **rahasia** dan tidak boleh dibagikan adalah **password akun Google** dan **kunci Gemini keluarga**.

## Lampiran: isi paket

| File | Fungsi |
|---|---|
| `index.html` | Beranda publik (syarat verifikasi Google) |
| `app.html`, `app.js`, `store.js`, `style.css` | Aplikasi (berjalan di browser, akses Google Sheets/Drive langsung) |
| `privasi.html`, `ketentuan.html` | Kebijakan Privasi & Ketentuan Layanan (templat) |
| `bantuan.html` | Panduan untuk pengguna/keluarga |
| `config.js` | **Satu-satunya file yang perlu diisi** |
| `page.css`, `isi.js` | Tampilan & pengisi info halaman publik |
| `manifest.json`, `sw.js`, `icon-*.png`, `logo-120.png` | Pemasangan di HP (PWA) & logo consent screen |
| `registry/registry.gs` | Apps Script registry (opsional, dipasang di GAS, bukan di GitHub) |
| `PANDUAN-LENGKAP.md` | Panduan ini |
