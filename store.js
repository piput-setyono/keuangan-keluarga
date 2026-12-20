/**
 * Store — lapisan data client-side (prototipe multi-keluarga).
 * Data setiap keluarga ada di Google Sheets + folder Drive milik KEPALA KELUARGA.
 * Aplikasi hanya memakai izin `drive.file`: hanya bisa menyentuh file yang dibuat
 * atau dipilih lewat aplikasi ini. Tidak ada server pusat yang menyimpan data keuangan.
 *
 * Antarmuka sama dengan API lama: Store.call(aksi, payload) -> Promise<data>.
 */
'use strict';

const Store = (() => {
  const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.file';
  const SH = 'https://sheets.googleapis.com/v4/spreadsheets';
  const DRV = 'https://www.googleapis.com/drive/v3/files';
  const UPL = 'https://www.googleapis.com/upload/drive/v3/files';

  const KAT_BIAYA_BANK = 'Biaya Bank & Admin';
  const KAT_BUNGA = 'Bunga & Bagi Hasil';
  const KAT_PENYESUAIAN = 'Penyesuaian Saldo';
  const KAT_ACARA = 'Hari Raya & Acara Keluarga';
  const POS = ['Harian', 'Dana Kegiatan', 'Tabungan', 'Dana Darurat', 'Investasi', 'Lainnya'];
  const METODE = ['Tunai', 'QRIS', 'Transfer', 'Debit', 'E-Wallet', 'Auto-debet', 'Lainnya'];
  const JENIS = ['Pengeluaran', 'Pemasukan', 'Transfer'];
  const SHEETS = {
    Pengaturan: ['Kunci', 'Nilai', 'Keterangan'],
    Pengguna: ['ID', 'Email', 'Nama', 'Peran', 'Aktif', 'Dibuat'],
    Akun: ['ID', 'Nama', 'Jenis', 'Bank', 'NoRekening', 'AtasNama', 'SaldoAwal', 'TglSaldoAwal', 'Pemilik', 'Aktif', 'Urutan',
      'Pos', 'TglCocok', 'SaldoCocok', 'Target', 'TglTarget', 'Pecahan'],
    Kategori: ['ID', 'Nama', 'Tipe', 'Anggaran', 'Aktif'],
    Biaya: ['ID', 'Layanan', 'Metode', 'Nominal', 'Otomatis', 'Keterangan', 'Aktif'],
    Transaksi: ['ID', 'Tanggal', 'Jenis', 'Akun', 'AkunTujuan', 'Kategori', 'Nominal', 'Metode',
      'LayananBiaya', 'Biaya', 'Keterangan', 'BuktiURL', 'Pencatat', 'Sumber',
      'DibuatPada', 'DiubahPada', 'Dihapus', 'TakTerduga'],
    Log: ['Waktu', 'Pengguna', 'Aksi', 'Detail']
  };

  let tokenClient = null, token = '', tokenExp = 0, me = null;
  let buku = { id: '', folderId: '', indukId: '', nama: '', url: '' };
  const db = {};             // db[sheet] = { headers:[], rows:[{...}] }

  // ------------------------------------------------------------ util
  const pad = (n) => String(n).padStart(2, '0');
  const hariIni = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const sekarang = () => { const d = new Date(); return hariIni() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const id_ = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(16).slice(2) + Date.now()).replace(/-/g, '').slice(0, 10);
  const bool_ = (v) => v === true || String(v).toUpperCase() === 'TRUE' || v === 1 || String(v) === '1';
  const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const err = (m) => { throw new Error(m); };

  // ------------------------------------------------------------ OAuth
  function siapGoogle() {
    return new Promise((ok) => {
      const cek = () => (window.google && google.accounts && google.accounts.oauth2 ? ok() : setTimeout(cek, 150));
      cek();
    });
  }
  async function init() {
    await siapGoogle();
    tokenClient = google.accounts.oauth2.initTokenClient({ client_id: GOOGLE_CLIENT_ID, scope: SCOPE, callback: () => { } });
    const t = lsGet('kk_tok');
    if (t && t.exp > Date.now()) { token = t.token; tokenExp = t.exp; me = lsGet('kk_me'); }
    return !!token && !!me;
  }
  /** Harus dipanggil dari ketukan pengguna (popup Google). prompt '' = tanpa layar persetujuan bila sudah pernah setuju. */
  function login(prompt) {
    return new Promise((ok, no) => {
      tokenClient.callback = async (r) => {
        if (r.error) return no(new Error('Login gagal: ' + r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/drive.file'))
          return no(new Error('Izin "file yang dibuat aplikasi ini" wajib dicentang agar buku keuangan bisa disimpan di Drive Anda.'));
        token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in) - 60) * 1000;
        lsSet('kk_tok', { token, exp: tokenExp });
        try {
          const u = await gfetch('https://www.googleapis.com/oauth2/v3/userinfo');
          me = { email: String(u.email).toLowerCase(), nama: u.name || u.email, foto: u.picture || '' };
          lsSet('kk_me', me); ok(me);
        } catch (e) { no(e); }
      };
      tokenClient.error_callback = (e) => no(new Error(e && e.type === 'popup_closed' ? 'Login dibatalkan.' : 'Login gagal (' + (e && e.type) + '). Izinkan popup lalu coba lagi.'));
      tokenClient.requestAccessToken({ prompt: prompt === undefined ? '' : prompt, login_hint: me ? me.email : undefined });
    });
  }
  function logout() {
    try { if (token) google.accounts.oauth2.revoke(token, () => { }); } catch (e) { }
    token = ''; me = null; buku = { id: '', folderId: '', indukId: '', nama: '', url: '' };
    ['kk_tok', 'kk_me'].forEach((k) => localStorage.removeItem(k));
  }

  async function gfetch(url, opt = {}) {
    if (!token || Date.now() > tokenExp) err('AUTH');
    const h = Object.assign({ Authorization: 'Bearer ' + token }, opt.headers || {});
    let body = opt.body;
    if (body && typeof body === 'object' && !(body instanceof Blob) && !opt.raw) { body = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
    let res;
    try { res = await fetch(url, { method: opt.method || (body ? 'POST' : 'GET'), headers: h, body }); }
    catch (e) { err('Tidak bisa terhubung ke Google. Periksa internet.'); }
    if (res.status === 401) { localStorage.removeItem('kk_tok'); err('AUTH'); }
    if (res.status === 204) return {};
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const m = (j.error && (j.error.message || j.error.status)) || ('HTTP ' + res.status);
      if (res.status === 404) err('NOT_FOUND: ' + m);
      if (res.status === 403) err('Akses ditolak Google: ' + m);
      if (res.status === 429) err('Terlalu banyak permintaan ke Google, tunggu sebentar.');
      err(m);
    }
    return j;
  }

  // ------------------------------------------------------------ Picker (untuk anggota & spreadsheet lama)
  function muatPicker() {
    return new Promise((ok, no) => {
      if (window.google && google.picker) return ok();
      const s = document.createElement('script');
      s.src = 'https://apis.google.com/js/api.js';
      s.onload = () => gapi.load('picker', { callback: ok, onerror: () => no(new Error('Picker gagal dimuat.')) });
      s.onerror = () => no(new Error('Picker gagal dimuat.'));
      document.head.appendChild(s);
    });
  }
  /** ids: 'idSheet,idFolder' dari link undangan (opsional). Mengembalikan daftar dokumen yang dipilih. */
  async function pilihFile(ids) {
    await muatPicker();
    return new Promise((ok, no) => {
      const view = new google.picker.DocsView(google.picker.ViewId.DOCS)
        .setMimeTypes('application/vnd.google-apps.spreadsheet,application/vnd.google-apps.folder')
        .setIncludeFolders(true).setSelectFolderEnabled(true).setMode(google.picker.DocsViewMode.LIST);
      if (ids) view.setFileIds(ids);
      const p = new google.picker.PickerBuilder()
        .addView(view)
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(token).setDeveloperKey(GOOGLE_API_KEY).setAppId(GOOGLE_APP_ID)
        .setLocale('id').setTitle(ids ? 'Pilih buku keuangan & folder bukti (centang keduanya)' : 'Pilih spreadsheet keuangan')
        .setCallback((d) => {
          if (d.action === google.picker.Action.PICKED) ok(d.docs || []);
          else if (d.action === google.picker.Action.CANCEL) no(new Error('Pemilihan dibatalkan.'));
        }).build();
      p.setVisible(true);
    });
  }

  /** Ambil ID folder dari link Google Drive (atau ID polos). */
  function idDariLink(teks) {
    const t = String(teks || '').trim();
    const m = t.match(/\/folders\/([-\w]{15,})/) || t.match(/[?&]id=([-\w]{15,})/) || t.match(/^([-\w]{15,})$/);
    return m ? m[1] : '';
  }
  /**
   * Kepala keluarga memilih folder lokasi buku keuangan lewat Google Picker.
   * Dengan izin drive.file, memilih di Picker inilah yang memberi aplikasi akses ke folder tsb.
   * idAwal (opsional, dari link yang ditempel) membuat Picker langsung menampilkan folder itu.
   */
  async function pilihFolder(idAwal) {
    await muatPicker();
    return new Promise((ok, no) => {
      const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
        .setMimeTypes('application/vnd.google-apps.folder').setIncludeFolders(true).setSelectFolderEnabled(true);
      if (idAwal) view.setFileIds(idAwal);
      const shared = new google.picker.DocsView(google.picker.ViewId.FOLDERS).setEnableDrives(true)
        .setMimeTypes('application/vnd.google-apps.folder').setIncludeFolders(true).setSelectFolderEnabled(true);
      const b = new google.picker.PickerBuilder().addView(view);
      if (!idAwal) b.addView(shared);
      b.enableFeature(google.picker.Feature.SUPPORT_DRIVES)
        .setOAuthToken(token).setDeveloperKey(GOOGLE_API_KEY).setAppId(GOOGLE_APP_ID).setLocale('id')
        .setTitle(idAwal ? 'Konfirmasi folder lokasi buku keuangan' : 'Pilih folder lokasi buku keuangan')
        .setCallback((d) => {
          if (d.action === google.picker.Action.PICKED) {
            const f = (d.docs || [])[0];
            if (!f || f.mimeType !== 'application/vnd.google-apps.folder') return no(new Error('Yang dipilih harus berupa folder.'));
            ok({ id: f.id, nama: f.name || 'Folder pilihan' });
          } else if (d.action === google.picker.Action.CANCEL) no(new Error('Pemilihan folder dibatalkan.'));
        }).build().setVisible(true);
    });
  }

  // ------------------------------------------------------------ Sheets helper
  const rng = (s) => encodeURIComponent(s);
  async function bacaSemua() {
    const names = Object.keys(SHEETS);
    const meta = await gfetch(`${SH}/${buku.id}?fields=properties.title,sheets.properties.title`);
    buku.nama = meta.properties.title;
    const ada = (meta.sheets || []).map((s) => s.properties.title);
    const kurang = names.filter((n) => ada.indexOf(n) < 0);
    if (kurang.length) {
      await gfetch(`${SH}/${buku.id}:batchUpdate`, { body: { requests: kurang.map((t) => ({ addSheet: { properties: { title: t } } })) } });
    }
    const q = names.map((n) => 'ranges=' + rng(n)).join('&');
    const r = await gfetch(`${SH}/${buku.id}/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
    const tulisHeader = [];
    names.forEach((n, i) => {
      const v = (r.valueRanges[i] && r.valueRanges[i].values) || [];
      let headers = (v[0] || []).map(String);
      const miss = SHEETS[n].filter((k) => headers.indexOf(k) < 0);
      if (miss.length) { headers = headers.concat(miss); tulisHeader.push({ range: `${n}!A1`, values: [headers] }); }
      const rows = v.slice(1).map((row) => { const o = {}; headers.forEach((k, j) => (o[k] = row[j] === undefined ? '' : row[j])); return o; })
        .filter((o) => (n === 'Pengaturan' ? o.Kunci !== '' : n === 'Log' ? true : o.ID !== ''));
      db[n] = { headers, rows };
    });
    if (tulisHeader.length) await gfetch(`${SH}/${buku.id}/values:batchUpdate`, { body: { valueInputOption: 'RAW', data: tulisHeader } });
    await migrasiData();
  }
  const sel = (v) => (v === undefined || v === null ? '' : v);
  async function tambahBaris(name, objs) {
    if (!objs.length) return;
    const h = db[name].headers;
    await gfetch(`${SH}/${buku.id}/values/${rng(name + '!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { body: { values: objs.map((o) => h.map((k) => sel(o[k]))) } });
    if (name !== 'Log') db[name].rows.push(...objs.map((o) => Object.assign({}, o)));
  }
  /** Perbarui baris berdasarkan ID. Nomor baris dicari ulang dari kolom A agar aman bila anggota lain menambah baris. */
  async function ubahBaris(name, obj, kunci = 'ID') {
    const h = db[name].headers;
    const col = String.fromCharCode(65 + h.indexOf(kunci));
    const r = await gfetch(`${SH}/${buku.id}/values/${rng(`${name}!${col}:${col}`)}?valueRenderOption=UNFORMATTED_VALUE`);
    const idx = (r.values || []).findIndex((x) => String(x[0]) === String(obj[kunci]));
    if (idx < 1) err('Data tidak ditemukan di spreadsheet (mungkin dihapus manual).');
    const lama = db[name].rows.find((x) => String(x[kunci]) === String(obj[kunci])) || {};
    const baru = Object.assign({}, lama, obj);
    await gfetch(`${SH}/${buku.id}/values/${rng(`${name}!A${idx + 1}`)}?valueInputOption=RAW`,
      { method: 'PUT', body: { values: [h.map((k) => sel(baru[k]))] } });
    const i = db[name].rows.indexOf(lama);
    if (i >= 0) db[name].rows[i] = baru; else db[name].rows.push(baru);
    return baru;
  }
  async function log_(aksi, detail) {
    try { await tambahBaris('Log', [{ Waktu: sekarang(), Pengguna: me.nama, Aksi: aksi, Detail: String(detail).slice(0, 200) }]); } catch (e) { }
  }
  const conf = () => Object.fromEntries((db.Pengaturan ? db.Pengaturan.rows : []).map((r) => [r.Kunci, r.Nilai]));
  async function setConf(k, v, ket) {
    if (db.Pengaturan.rows.some((r) => r.Kunci === k)) await ubahBaris('Pengaturan', { Kunci: k, Nilai: v }, 'Kunci');
    else await tambahBaris('Pengaturan', [{ Kunci: k, Nilai: v, Keterangan: ket || '' }]);
  }

  // ------------------------------------------------------------ data awal & migrasi
  function dataAwal(emailAdmin, namaAdmin) {
    const k = [];
    ['Makan & Minum', 'Belanja Dapur', 'Transportasi & BBM', 'Listrik, Air & Internet', 'Pulsa & Paket Data', 'Pendidikan', 'Kesehatan',
      'Rumah Tangga', 'Cicilan & Kredit', 'Sedekah & Zakat', 'Hiburan', 'Pakaian', KAT_ACARA, KAT_BIAYA_BANK, KAT_PENYESUAIAN, 'Lain-lain']
      .forEach((n) => k.push({ ID: id_(), Nama: n, Tipe: 'Pengeluaran', Anggaran: 0, Aktif: true }));
    ['Gaji', 'Honor & Tunjangan', 'Usaha', 'Hadiah', KAT_BUNGA, KAT_PENYESUAIAN + ' (Masuk)', 'Lain-lain (Masuk)']
      .forEach((n) => k.push({ ID: id_(), Nama: n, Tipe: 'Pemasukan', Anggaran: 0, Aktif: true }));
    return {
      Pengaturan: [{ Kunci: 'GEMINI_MODEL', Nilai: '', Keterangan: 'Kosongkan = otomatis memilih model yang tersedia. Isi (boleh beberapa, pisahkan koma) untuk mendahulukan model tertentu.' },
        { Kunci: 'GEMINI_API_KEY', Nilai: '', Keterangan: 'Kunci Gemini keluarga (terlihat oleh anggota)' },
        { Kunci: 'FOLDER_BUKTI_ID', Nilai: buku.folderId, Keterangan: 'Folder Drive bukti transaksi' },
        { Kunci: 'FOLDER_UTAMA_ID', Nilai: buku.indukId || '', Keterangan: 'Folder induk buku keuangan (berisi spreadsheet & folder bukti)' }],
      Pengguna: [{ ID: id_(), Email: emailAdmin, Nama: namaAdmin, Peran: 'admin', Aktif: true, Dibuat: sekarang() }],
      Akun: [{ ID: id_(), Nama: 'Dompet Tunai', Jenis: 'Tunai', Bank: '', NoRekening: '', AtasNama: '', SaldoAwal: 0, TglSaldoAwal: hariIni(),
        Pemilik: emailAdmin, Aktif: true, Urutan: 1, Pos: 'Harian' }],
      Kategori: k,
      Biaya: [
        ['Sesama bank', 'Transfer', 0, 'Sesama bank', 'Transfer ke bank yang sama'],
        ['BI-FAST', 'Transfer', 2500, 'Antar bank', 'Transfer antar bank via BI-FAST'],
        ['Online antar bank', 'Transfer', 6500, '', 'Jaringan ATM Bersama/Prima'],
        ['Top up e-wallet', 'E-Wallet', 1000, '', 'Biaya isi saldo dompet digital'],
        ['QRIS', 'QRIS', 0, 'Selalu', 'Pembeli umumnya tidak dikenai biaya'],
        ['Tarik tunai ATM bank lain', 'Debit', 7500, '', '']
      ].map(([l, m, n, o, k2]) => ({ ID: id_(), Layanan: l, Metode: m, Nominal: n, Otomatis: o, Keterangan: k2, Aktif: true }))
    };
  }
  async function migrasiData() {
    const nama = db.Kategori.rows.map((r) => r.Nama);
    const baru = [];
    if (nama.indexOf(KAT_PENYESUAIAN) < 0) baru.push({ ID: id_(), Nama: KAT_PENYESUAIAN, Tipe: 'Pengeluaran', Anggaran: 0, Aktif: true });
    if (nama.indexOf(KAT_PENYESUAIAN + ' (Masuk)') < 0) baru.push({ ID: id_(), Nama: KAT_PENYESUAIAN + ' (Masuk)', Tipe: 'Pemasukan', Anggaran: 0, Aktif: true });
    if (nama.indexOf(KAT_ACARA) < 0) baru.push({ ID: id_(), Nama: KAT_ACARA, Tipe: 'Pengeluaran', Anggaran: 0, Aktif: true });
    if (baru.length && db.Kategori.rows.length && peranSaya() === 'admin') await tambahBaris('Kategori', baru);
  }

  // ------------------------------------------------------------ buku: buat / buka / daftar
  /** Kepala keluarga membuat buku baru di Drive-nya sendiri. */
  async function buatBuku(namaKeluarga, lokasi) {
    if (!lokasi || !lokasi.id) err('Pilih dulu folder lokasi buku keuangan.');
    const nk = (namaKeluarga || me.nama).trim();
    const judul = /^keluarga\b/i.test(nk) ? 'Keuangan ' + nk : 'Keuangan Keluarga ' + nk;
    const ss = await gfetch(SH, { body: { properties: { title: judul, locale: 'id_ID', timeZone: 'Asia/Jakarta' },
      sheets: Object.keys(SHEETS).map((t, i) => ({ properties: { title: t, index: i, gridProperties: { frozenRowCount: 1 } } })) } });
    buku.id = ss.spreadsheetId;
    // Struktur: 📁 <folder pilihan pengguna> / 📁 <judul> / { 📊 spreadsheet, 📁 Bukti Transaksi }
    // Selalu dibuat subfolder khusus aplikasi, sehingga hanya subfolder ini yang dibagikan ke anggota;
    // file lain di folder pilihan pengguna tidak ikut terbagi.
    const induk = await gfetch(DRV + '?fields=id&supportsAllDrives=true', { body: { name: judul, mimeType: 'application/vnd.google-apps.folder',
      ...(lokasi.id === 'root' ? {} : { parents: [lokasi.id] }) } });
    buku.indukId = induk.id;
    const f = await gfetch(DRV + '?fields=id&supportsAllDrives=true', { body: { name: 'Bukti Transaksi', mimeType: 'application/vnd.google-apps.folder', parents: [buku.indukId] } });
    buku.folderId = f.id;
    const asal = await gfetch(`${DRV}/${buku.id}?fields=parents&supportsAllDrives=true`);
    await gfetch(`${DRV}/${buku.id}?fields=id&supportsAllDrives=true&addParents=${buku.indukId}&removeParents=${(asal.parents || []).join(',')}`,
      { method: 'PATCH', body: { appProperties: { kk: 'buku', folder: buku.folderId, induk: buku.indukId } } });
    const awal = dataAwal(me.email, me.nama);
    const data = Object.keys(SHEETS).map((n) => ({ range: `${n}!A1`, values: [SHEETS[n]].concat((awal[n] || []).map((o) => SHEETS[n].map((k) => sel(o[k])))) }));
    await gfetch(`${SH}/${buku.id}/values:batchUpdate`, { body: { valueInputOption: 'RAW', data } });
    simpanPilihan();
    daftarRegistry(namaKeluarga).catch(() => { });
    return buku.id;
  }
  /** Catat email kepala keluarga ke registry pusat (tanpa data keuangan). Opsional. */
  async function daftarRegistry(namaKeluarga) {
    if (typeof REGISTRY_URL === 'undefined' || !REGISTRY_URL || REGISTRY_URL.includes('PASTE')) return;
    await fetch(REGISTRY_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ accessToken: token, keluarga: namaKeluarga || '' }) });
  }
  function simpanPilihan() { lsSet('kk_buku_' + me.email, { id: buku.id, folderId: buku.folderId }); }
  /** Cari buku yang sudah pernah dibuat/dipilih lewat aplikasi ini. */
  async function cariBuku() {
    const simpan = lsGet('kk_buku_' + me.email);
    if (simpan && simpan.id) { buku.id = simpan.id; buku.folderId = simpan.folderId || ''; return true; }
    const q = encodeURIComponent("appProperties has { key='kk' and value='buku' } and trashed=false");
    const r = await gfetch(`${DRV}?q=${q}&fields=files(id,name,appProperties,ownedByMe)&pageSize=10`);
    const f = (r.files || []).sort((a, b) => (b.ownedByMe ? 1 : 0) - (a.ownedByMe ? 1 : 0))[0];
    if (!f) return false;
    buku.id = f.id; buku.folderId = (f.appProperties && f.appProperties.folder) || ''; buku.indukId = (f.appProperties && f.appProperties.induk) || '';
    simpanPilihan(); return true;
  }
  /** Buka lewat Picker (undangan anggota / spreadsheet versi lama). */
  async function bukaDariPicker(ids) {
    const docs = await pilihFile(ids);
    const sheet = docs.find((d) => d.mimeType === 'application/vnd.google-apps.spreadsheet');
    const folder = docs.find((d) => d.mimeType === 'application/vnd.google-apps.folder');
    if (!sheet) err('Pilih file spreadsheet buku keuangannya.');
    buku.id = sheet.id;
    if (folder) buku.folderId = folder.id;
    simpanPilihan();
    return buku.id;
  }
  function lupakanBuku() { localStorage.removeItem('kk_buku_' + me.email); buku = { id: '', folderId: '', indukId: '', nama: '', url: '' }; }

  // ------------------------------------------------------------ hak akses (dijaga di aplikasi; anggota punya hak edit file)
  const sayaRow = () => (db.Pengguna ? db.Pengguna.rows.find((r) => String(r.Email).toLowerCase() === me.email) : null);
  const peranSaya = () => { const u = sayaRow(); return u ? u.Peran : ''; };
  function wajibAdmin() { if (peranSaya() !== 'admin') err('Hanya kepala keluarga/admin yang boleh mengubah bagian ini.'); }
  const linkUndangan = () => `${location.origin}${location.pathname}?buku=${buku.id}${buku.folderId ? '&folder=' + buku.folderId : ''}`;

  // ------------------------------------------------------------ aksi (port dari Code.gs)
  function clean(o) {
    const r = Object.assign({}, o);
    ['Aktif', 'Dihapus', 'TakTerduga'].forEach((k) => { if (k in r) r[k] = bool_(r[k]); });
    ['Tanggal', 'TglSaldoAwal', 'TglCocok', 'TglTarget'].forEach((k) => { if (r[k]) r[k] = String(r[k]).slice(0, 10); });
    if ('NoRekening' in r) r.NoRekening = String(r.NoRekening);
    return r;
  }
  async function bootstrap() {
    if (!buku.id) err('BUKU_KOSONG');
    try { await bacaSemua(); }
    catch (e) {
      if (/NOT_FOUND|Akses ditolak/.test(e.message)) { lupakanBuku(); err('BUKU_TIDAK_BISA_DIBUKA'); }
      throw e;
    }
    const u = sayaRow();
    if (!u) err('BUKAN_ANGGOTA');
    if (!bool_(u.Aktif)) err('Akun Anda dinonaktifkan oleh kepala keluarga.');
    const c = conf();
    if (!buku.folderId && c.FOLDER_BUKTI_ID) buku.folderId = c.FOLDER_BUKTI_ID;
    if (!buku.indukId && c.FOLDER_UTAMA_ID) buku.indukId = c.FOLDER_UTAMA_ID;
    buku.url = `https://docs.google.com/spreadsheets/d/${buku.id}/edit`;
    return {
      user: { nama: u.Nama || me.nama, email: me.email, peran: u.Peran },
      akun: db.Akun.rows.map(clean), kategori: db.Kategori.rows.map(clean), biaya: db.Biaya.rows.map(clean),
      transaksi: db.Transaksi.rows.filter((r) => !bool_(r.Dihapus)).map(clean),
      pengguna: db.Pengguna.rows.map((r) => ({ ID: r.ID, Email: r.Email, Nama: r.Nama, Peran: r.Peran, Aktif: bool_(r.Aktif) })),
      pengaturan: {
        namaAplikasi: buku.nama || 'Keuangan Keluarga', model: modelAktif || (c.GEMINI_MODEL && c.GEMINI_MODEL !== MODEL_LAMA_DEFAULT ? c.GEMINI_MODEL : 'otomatis'), aiAktif: !!c.GEMINI_API_KEY,
        urlSheet: buku.url, katBiayaBank: KAT_BIAYA_BANK, katBunga: KAT_BUNGA, katPenyesuaian: KAT_PENYESUAIAN, pos: POS,
        buku: { id: buku.id, folderId: buku.folderId, indukId: buku.indukId, nama: buku.nama, undangan: linkUndangan(),
          urlSheet: buku.url,
          urlBukti: buku.folderId ? 'https://drive.google.com/drive/folders/' + buku.folderId : '',
          urlInduk: buku.indukId ? 'https://drive.google.com/drive/folders/' + buku.indukId : '' }
      },
      metode: METODE
    };
  }

  function validasiTx(t) {
    const namaAkun = db.Akun.rows.map((r) => String(r.Nama));
    if (JENIS.indexOf(t.Jenis) < 0) err('Jenis transaksi tidak valid.');
    const nominal = Math.round(Number(t.Nominal));
    if (!(nominal > 0)) err('Nominal harus lebih dari 0.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.Tanggal))) err('Tanggal tidak valid.');
    if (namaAkun.indexOf(t.Akun) < 0) err('Akun "' + t.Akun + '" tidak ditemukan.');
    if (t.Jenis === 'Transfer') {
      if (namaAkun.indexOf(t.AkunTujuan) < 0) err('Akun tujuan tidak ditemukan.');
      if (t.AkunTujuan === t.Akun) err('Akun asal dan tujuan tidak boleh sama.');
    }
    return {
      Tanggal: t.Tanggal, Jenis: t.Jenis, Akun: t.Akun, AkunTujuan: t.Jenis === 'Transfer' ? t.AkunTujuan : '',
      Kategori: t.Jenis === 'Transfer' ? '' : String(t.Kategori || ''), Nominal: nominal,
      Metode: METODE.indexOf(t.Metode) >= 0 ? t.Metode : 'Lainnya', LayananBiaya: String(t.LayananBiaya || ''),
      Biaya: Math.max(0, Math.round(Number(t.Biaya) || 0)), Keterangan: String(t.Keterangan || '').slice(0, 300),
      TakTerduga: t.Jenis === 'Pengeluaran' && bool_(t.TakTerduga)
    };
  }

  async function unggahFile(b, dasarNama) {
    const mime = b.mime || 'image/jpeg';
    const ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
    const kirim = async (parents) => {
      const meta = { name: dasarNama + ext, ...(parents ? { parents } : {}) };
      const bd = 'kk' + Date.now();
      const body = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\n` +
        `Content-Type: ${mime}\r\nContent-Transfer-Encoding: base64\r\n\r\n${String(b.base64).replace(/^data:[^,]+,/, '')}\r\n--${bd}--`;
      return gfetch(`${UPL}?uploadType=multipart&fields=id,webViewLink`, { method: 'POST', raw: true, body, headers: { 'Content-Type': 'multipart/related; boundary=' + bd } });
    };
    try {
      if (!buku.folderId) err('tanpa folder');
      return (await kirim([buku.folderId])).webViewLink;
    } catch (e) {
      if (e.message === 'AUTH') throw e;
      // Cadangan: simpan di Drive sendiri lalu bagikan ke admin keluarga agar tetap bisa dilihat.
      const f = await kirim(null);
      const admins = db.Pengguna.rows.filter((r) => r.Peran === 'admin' && bool_(r.Aktif) && String(r.Email).toLowerCase() !== me.email);
      for (const a of admins) {
        try { await gfetch(`${DRV}/${f.id}/permissions?sendNotificationEmail=false`, { body: { role: 'reader', type: 'user', emailAddress: a.Email } }); } catch (x) { }
      }
      return f.webViewLink;
    }
  }

  async function simpanTransaksi(p) {
    const t = p.tx || {};
    const v = validasiTx(t);
    let lama = null;
    if (t.ID) {
      lama = db.Transaksi.rows.find((r) => String(r.ID) === String(t.ID));
      if (!lama) err('Transaksi tidak ditemukan.');
      if (peranSaya() !== 'admin' && lama.Pencatat !== (sayaRow().Nama)) err('Anda hanya bisa mengubah catatan sendiri.');
    }
    let url = lama ? lama.BuktiURL : '';
    if (p.hapusBukti) url = '';
    if (p.bukti && p.bukti.base64) url = await unggahFile(p.bukti, v.Tanggal + '_' + v.Jenis + '_' + v.Nominal);
    const row = Object.assign({ ID: t.ID || id_() }, v, {
      BuktiURL: url, Pencatat: lama ? lama.Pencatat : sayaRow().Nama, Sumber: lama ? lama.Sumber : (t.Sumber || 'Manual'),
      DibuatPada: lama ? lama.DibuatPada : sekarang(), DiubahPada: sekarang(), Dihapus: false
    });
    if (lama) await ubahBaris('Transaksi', row); else await tambahBaris('Transaksi', [row]);
    log_(lama ? 'ubah' : 'tambah', row.ID + ' ' + row.Jenis + ' ' + row.Nominal);
    return clean(row);
  }
  async function simpanBanyak(p) {
    const list = p.rows || [];
    if (!list.length) err('Tidak ada baris yang dipilih.');
    if (list.length > 200) err('Maksimal 200 baris sekali impor.');
    const valid = list.map((t, i) => { try { return validasiTx(t); } catch (e) { err('Baris ' + (i + 1) + ': ' + e.message); } });
    const url = p.bukti && p.bukti.base64 ? await unggahFile(p.bukti, 'mutasi_' + hariIni()) : '';
    const now = sekarang();
    const out = valid.map((v) => Object.assign({ ID: id_() }, v, { BuktiURL: url, Pencatat: sayaRow().Nama, Sumber: p.sumber || 'Mutasi', DibuatPada: now, DiubahPada: now, Dihapus: false }));
    await tambahBaris('Transaksi', out);
    log_('impor', out.length + ' baris');
    return out.map(clean);
  }
  async function hapusTransaksi(p) {
    const r = db.Transaksi.rows.find((x) => String(x.ID) === String(p.id));
    if (!r) err('Transaksi tidak ditemukan.');
    if (peranSaya() !== 'admin' && r.Pencatat !== sayaRow().Nama) err('Anda hanya bisa menghapus catatan sendiri.');
    await ubahBaris('Transaksi', { ID: r.ID, Dihapus: true, DiubahPada: sekarang() });
    log_('hapus', p.id);
    return true;
  }

  async function simpanMaster(p) {
    const sheet = p.sheet;
    if (['Akun', 'Kategori', 'Biaya'].indexOf(sheet) < 0) err('Sheet tidak valid.');
    if (sheet !== 'Akun') wajibAdmin();
    const d = p.data || {};
    const kunci = sheet === 'Biaya' ? 'Layanan' : 'Nama';
    const nama = String(d[kunci] || '').trim();
    if (!nama) err(kunci + ' wajib diisi.');
    const semua = db[sheet].rows;
    if (semua.some((r) => String(r[kunci]).toLowerCase() === nama.toLowerCase() && String(r.ID) !== String(d.ID || ''))) err('Nama "' + nama + '" sudah dipakai.');
    const lama = d.ID ? semua.find((r) => String(r.ID) === String(d.ID)) : null;
    if (d.ID && !lama) err('Data tidak ditemukan.');
    if (sheet === 'Akun' && lama && peranSaya() !== 'admin' && String(lama.Pemilik).toLowerCase() !== me.email)
      err('Akun ini milik ' + lama.Pemilik + '. Hanya pemilik atau admin yang bisa mengubah.');
    const row = { ID: d.ID || id_() };
    SHEETS[sheet].forEach((k) => { if (k !== 'ID' && d[k] !== undefined) row[k] = d[k]; });
    row[kunci] = nama;
    if (row.Aktif === undefined) row.Aktif = true;
    if (sheet === 'Akun') {
      row.SaldoAwal = Math.round(Number(row.SaldoAwal) || 0);
      row.NoRekening = String(row.NoRekening || '').replace(/[^\d\-\s]/g, '').trim();
      if (!row.TglSaldoAwal) row.TglSaldoAwal = hariIni();
      if (POS.indexOf(row.Pos) < 0) row.Pos = 'Harian';
      delete row.TglCocok; delete row.SaldoCocok; delete row.Pecahan;
      row.Target = Math.max(0, Math.round(Number(row.Target) || 0));
      if (!row.Target) row.TglTarget = '';
      if (!lama) { row.Pemilik = me.email; row.Urutan = semua.length + 1; } else delete row.Pemilik;
    }
    if (sheet === 'Kategori') row.Anggaran = Math.round(Number(row.Anggaran) || 0);
    if (sheet === 'Biaya') row.Nominal = Math.round(Number(row.Nominal) || 0);
    const hasil = lama ? await ubahBaris(sheet, row) : (await tambahBaris(sheet, [row]), row);
    if (lama && String(lama[kunci]) !== nama) await gantiNamaDiTransaksi({ Akun: ['Akun', 'AkunTujuan'], Kategori: ['Kategori'], Biaya: ['LayananBiaya'] }[sheet], String(lama[kunci]), nama);
    log_('master ' + sheet, nama);
    return clean(hasil);
  }
  async function gantiNamaDiTransaksi(kolom, lama, baru) {
    const h = db.Transaksi.headers;
    const r = await gfetch(`${SH}/${buku.id}/values/Transaksi?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
    const v = r.values || [];
    const data = [];
    kolom.forEach((k) => {
      const c = h.indexOf(k); if (c < 0) return;
      const L = String.fromCharCode(65 + c);
      const col = v.slice(1).map((row) => [String(row[c] === undefined ? '' : row[c]) === lama ? baru : (row[c] === undefined ? '' : row[c])]);
      if (col.length) data.push({ range: `Transaksi!${L}2:${L}${col.length + 1}`, values: col });
    });
    if (data.length) await gfetch(`${SH}/${buku.id}/values:batchUpdate`, { body: { valueInputOption: 'RAW', data } });
    db.Transaksi.rows.forEach((t) => kolom.forEach((k) => { if (String(t[k]) === lama) t[k] = baru; }));
  }

  // ---- anggota: daftar email + bagikan file (hak edit, karena anggota menulis langsung ke spreadsheet)
  async function bagikan(email, beri) {
    const pesan = [];
    for (const fid of [buku.indukId, buku.id, buku.folderId].filter(Boolean)) {
      try {
        if (beri) {
          const msg = `Anda diundang ke buku keuangan keluarga. Buka: ${linkUndangan()}`;
          await gfetch(`${DRV}/${fid}/permissions?sendNotificationEmail=true&emailMessage=${encodeURIComponent(msg)}`, { body: { role: 'writer', type: 'user', emailAddress: email } });
        } else {
          const l = await gfetch(`${DRV}/${fid}/permissions?fields=permissions(id,emailAddress)`);
          const p = (l.permissions || []).find((x) => String(x.emailAddress).toLowerCase() === email);
          if (p) await gfetch(`${DRV}/${fid}/permissions/${p.id}`, { method: 'DELETE' });
        }
      } catch (e) { pesan.push(e.message); }
    }
    return pesan.join('; ');
  }
  async function kelolaPengguna(p) {
    wajibAdmin();
    let catatan = '';
    if (p.aksi === 'tambah') {
      const email = String(p.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) err('Format email tidak valid.');
      if (db.Pengguna.rows.some((r) => String(r.Email).toLowerCase() === email)) err('Email sudah terdaftar.');
      await tambahBaris('Pengguna', [{ ID: id_(), Email: email, Nama: String(p.nama || '').trim() || email.split('@')[0], Peran: p.peran === 'admin' ? 'admin' : 'anggota', Aktif: true, Dibuat: sekarang() }]);
      catatan = await bagikan(email, true);
    } else {
      const u = db.Pengguna.rows.find((r) => String(r.ID) === String(p.id));
      if (!u) err('Pengguna tidak ditemukan.');
      const diri = String(u.Email).toLowerCase() === me.email;
      if (p.aksi === 'ubah') {
        if (diri && p.peran && p.peran !== u.Peran) err('Tidak bisa mengubah peran diri sendiri.');
        await ubahBaris('Pengguna', { ID: u.ID, Nama: String(p.nama || u.Nama).trim(), Peran: p.peran === 'admin' ? 'admin' : 'anggota' });
      } else if (p.aksi === 'aktif') {
        if (diri && !p.aktif) err('Tidak bisa menonaktifkan diri sendiri.');
        await ubahBaris('Pengguna', { ID: u.ID, Aktif: !!p.aktif });
        catatan = await bagikan(String(u.Email).toLowerCase(), !!p.aktif);
      } else err('Aksi tidak dikenal.');
    }
    log_('pengguna ' + p.aksi, p.email || p.id);
    return { pengguna: db.Pengguna.rows.map((r) => ({ ID: r.ID, Email: r.Email, Nama: r.Nama, Peran: r.Peran, Aktif: bool_(r.Aktif) })), catatan };
  }

  // ---- cocokkan saldo
  function efek(t) {
    const n = Number(t.Nominal) || 0, b = Number(t.Biaya) || 0;
    if (t.Jenis === 'Pemasukan') return [[t.Akun, n - b]];
    if (t.Jenis === 'Pengeluaran') return [[t.Akun, -(n + b)]];
    if (t.Jenis === 'Transfer') return [[t.Akun, -(n + b)], [t.AkunTujuan, n]];
    return [];
  }
  async function cocokkanSaldo(p) {
    const akun = db.Akun.rows.find((a) => String(a.Nama) === String(p.akun));
    if (!akun) err('Akun tidak ditemukan.');
    await bacaSemua();                       // pakai data terbaru agar selisih akurat
    const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(String(p.tanggal)) ? p.tanggal : hariIni();
    const bank = Math.round(Number(p.saldoBank));
    if (!isFinite(bank)) err('Saldo tidak valid.');
    const mulai = String(akun.TglSaldoAwal || '0000-00-00').slice(0, 10);
    let app = Number(akun.SaldoAwal) || 0;
    db.Transaksi.rows.forEach((r) => {
      if (bool_(r.Dihapus)) return;
      const t = clean(r);
      if (t.Tanggal < mulai || t.Tanggal > tanggal) return;
      efek(t).forEach(([a, d]) => { if (a === akun.Nama) app += d; });
    });
    const selisih = bank - app;
    let tx = null;
    if (p.penyesuaian && selisih !== 0) {
      tx = { ID: id_(), Tanggal: tanggal, Jenis: selisih > 0 ? 'Pemasukan' : 'Pengeluaran', Akun: akun.Nama, AkunTujuan: '',
        Kategori: selisih > 0 ? KAT_PENYESUAIAN + ' (Masuk)' : KAT_PENYESUAIAN, Nominal: Math.abs(selisih), Metode: 'Lainnya',
        LayananBiaya: '', Biaya: 0, Keterangan: String(p.keterangan || 'Penyesuaian ke saldo sebenarnya'), BuktiURL: '',
        Pencatat: sayaRow().Nama, Sumber: 'Pencocokan', DibuatPada: sekarang(), DiubahPada: sekarang(), Dihapus: false, TakTerduga: false };
      await tambahBaris('Transaksi', [tx]);
    }
    let ak = akun;
    if (selisih === 0 || p.penyesuaian) {
      const upd = { ID: akun.ID, TglCocok: tanggal, SaldoCocok: bank };
      if (p.pecahan && typeof p.pecahan === 'object') upd.Pecahan = JSON.stringify(p.pecahan).slice(0, 500);
      ak = await ubahBaris('Akun', upd);
    }
    log_('cocokkan saldo', `${akun.Nama} bank=${bank} app=${app}`);
    return { saldoApp: app, saldoBank: bank, selisih, tx: tx ? clean(tx) : null, akun: clean(ak) };
  }

  // ---- pengaturan keluarga (admin)
  async function simpanPengaturan(p) {
    wajibAdmin();
    if (p.geminiKey !== undefined) await setConf('GEMINI_API_KEY', String(p.geminiKey).trim(), 'Kunci Gemini keluarga');
    if (p.model) await setConf('GEMINI_MODEL', String(p.model).trim(), 'Model Gemini');
    return true;
  }

  // ------------------------------------------------------------ Gemini (langsung dari browser, kunci milik keluarga)
  // Urutan model yang dicoba. Model yang sudah dihentikan Google, tidak tersedia untuk kunci ini,
  // atau sedang kehabisan kuota otomatis dilewati dan model berikutnya dicoba.
  const DEFAULT_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-3.8-flash',
    'gemini-3.6-flash', 'gemini-3-flash', 'gemini-2.5-flash', 'gemini-4-hydrogen'];
  const MODEL_LAMA_DEFAULT = 'gemini-2.5-flash';           // nilai bawaan versi lama di sheet Pengaturan; bukan pilihan pengguna
  let modelAktif = lsGet('kk_gemini_model') || '';
  const GEM = 'https://generativelanguage.googleapis.com/v1beta/models';

  /** Daftar model yang benar-benar tersedia untuk kunci ini (disimpan 24 jam). null bila tidak bisa dicek. */
  async function modelTersedia(key) {
    const cache = lsGet('kk_gemini_tersedia');
    if (cache && cache.k === key.slice(-6) && Date.now() - cache.t < 864e5) return cache.list;
    try {
      const r = await fetch(`${GEM}?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
      if (!r.ok) return null;
      const j = await r.json();
      const list = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name).replace(/^models\//, ''));
      lsSet('kk_gemini_tersedia', { k: key.slice(-6), t: Date.now(), list });
      return list;
    } catch (e) { return null; }
  }
  async function urutanModel(c) {
    const pilihan = String(c.GEMINI_MODEL || '').trim();
    const pref = pilihan && pilihan !== MODEL_LAMA_DEFAULT ? pilihan.split(',').map((x) => x.trim()).filter(Boolean) : [];
    let urut = [...new Set([...pref, modelAktif, ...DEFAULT_GEMINI_MODELS].filter(Boolean))];
    const ada = await modelTersedia(c.GEMINI_API_KEY);
    if (ada && ada.length) {
      const saring = urut.filter((m) => ada.includes(m));
      if (saring.length) urut = saring;   // bila tak ada yang cocok, tetap coba semuanya
    }
    return urut;
  }
  /** Kesalahan yang berarti "coba model lain", bukan kesalahan kunci/permintaan. */
  function cobaLain(status, pesan) {
    if (status === 404 || status === 429 || status >= 500) return true;
    if (/api key|api_key|permission denied for api key|billing/i.test(pesan) && !/model/i.test(pesan)) return false;
    return /not found|not supported|deprecat|no longer|retired|discontinued|unavailable|not available|is not supported for generateContent|model/i.test(pesan);
  }
  async function gemini(parts) {
    const c = conf();
    if (!c.GEMINI_API_KEY) err('Kunci Gemini keluarga belum diisi (menu Atur).');
    const daftar = await urutanModel(c);
    let terakhir = '', kuota = false;
    for (const model of daftar) {
      let res;
      try {
        res = await fetch(`${GEM}/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.GEMINI_API_KEY },
          body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } })
        });
      } catch (e) { err('Tidak bisa menghubungi Gemini. Periksa internet.'); }
      const j = await res.json().catch(() => ({}));
      const pesan = (j.error && j.error.message) || '';
      if (!res.ok) {
        if (res.status === 429) kuota = true;
        terakhir = `${model}: ${res.status} ${pesan.slice(0, 120)}`;
        if (cobaLain(res.status, pesan)) { console.warn('[Gemini] lewati', terakhir); continue; }
        if (res.status === 400 && /api key/i.test(pesan)) err('Kunci Gemini tidak valid. Periksa kembali di menu Atur.');
        err('Gemini error ' + res.status + ': ' + pesan.slice(0, 160));
      }
      if (model !== modelAktif) { modelAktif = model; lsSet('kk_gemini_model', model); }
      const txt = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map((x) => x.text || '').join('');
      try { return JSON.parse(txt.replace(/^\s*```(json)?/, '').replace(/```\s*$/, '').trim()); }
      catch (e) { err('Jawaban AI tidak bisa dibaca. Coba ulangi.'); }
    }
    localStorage.removeItem('kk_gemini_model'); modelAktif = '';
    if (kuota) err('Kuota Gemini gratis sedang habis di semua model. Tunggu beberapa menit atau isi manual.');
    err('Tidak ada model Gemini yang bisa dipakai dengan kunci ini (terakhir: ' + terakhir + ').');
  }
  function konteks() {
    const akun = db.Akun.rows.filter((r) => bool_(r.Aktif)), kat = db.Kategori.rows.filter((r) => bool_(r.Aktif)), biaya = db.Biaya.rows.filter((r) => bool_(r.Aktif));
    const hari = new Date().toLocaleDateString('id-ID', { weekday: 'long' });
    return {
      akun, namaAkun: akun.map((a) => String(a.Nama)), namaKat: kat.map((k) => String(k.Nama)), namaBiaya: biaya.map((b) => String(b.Layanan)),
      teks: [
        `Hari ini: ${hariIni()} (${hari}), zona Asia/Jakarta.`,
        'DAFTAR AKUN (nama | jenis | bank | pos | 4 digit akhir rek): ' + akun.map((a) => `${a.Nama} | ${a.Jenis} | ${a.Bank || '-'} | ${a.Pos || 'Harian'} | ${String(a.NoRekening || '').replace(/\D/g, '').slice(-4) || '-'}`).join('; '),
        'KATEGORI PENGELUARAN: ' + kat.filter((k) => k.Tipe === 'Pengeluaran').map((k) => k.Nama).join('; '),
        'KATEGORI PEMASUKAN: ' + kat.filter((k) => k.Tipe === 'Pemasukan').map((k) => k.Nama).join('; '),
        'LAYANAN BIAYA (nama | metode | tarif): ' + biaya.map((b) => `${b.Layanan} | ${b.Metode} | ${b.Nominal}`).join('; '),
        'METODE: ' + METODE.join(', ')
      ].join('\n')
    };
  }
  function cocok(nama, daftar) {
    if (!nama) return '';
    const n = String(nama).toLowerCase().trim();
    const ex = daftar.find((d) => d.toLowerCase() === n); if (ex) return ex;
    const part = daftar.filter((d) => d.toLowerCase().includes(n) || n.includes(d.toLowerCase()));
    return part.length === 1 ? part[0] : '';
  }
  function angka(x) {
    if (x === null || x === undefined || x === '') return 0;
    if (typeof x === 'number') return Math.round(Math.abs(x));
    let t = String(x).replace(/[^\d.,]/g, '');
    const iK = t.lastIndexOf(','), iT = t.lastIndexOf('.');
    let des = '';
    if (iK >= 0 && iT >= 0) des = iK > iT ? ',' : '.';
    else if (iK >= 0 || iT >= 0) { const s = iK >= 0 ? ',' : '.'; const b = t.split(s); if (b.length === 2 && b[1].length !== 3) des = s; }
    if (des) { const p = t.lastIndexOf(des); t = t.slice(0, p).replace(/[.,]/g, '') + '.' + t.slice(p + 1); } else t = t.replace(/[.,]/g, '');
    return Math.round(Number(t) || 0);
  }
  const b64 = (s) => String(s).replace(/^data:[^,]+,/, '');

  async function prosesAI(p) {
    const c = konteks();
    const prompt = ['Kamu asisten pencatat keuangan keluarga di Indonesia. Ubah input menjadi data transaksi JSON.', c.teks,
      p.jenisHint ? `Jenis yang sedang dipilih di formulir: "${p.jenisHint}" (pakai bila input tidak jelas).` : '',
      'ATURAN:',
      '- jenis: "Pengeluaran", "Pemasukan", atau "Transfer". Transfer = memindah dana antar akun MILIK SENDIRI di daftar (tarik tunai ke dompet, top up e-wallet sendiri, menyisihkan ke celengan/tabungan). Bayar/kirim ke orang lain = Pengeluaran.',
      '- akun: akun sumber (Pengeluaran/Transfer) atau penerima (Pemasukan); akun_tujuan hanya untuk Transfer. Nilai HARUS persis nama di DAFTAR AKUN, atau "" bila tidak pasti.',
      '- kategori: persis dari daftar sesuai jenis; "" untuk Transfer atau bila ragu.',
      '- nominal: bilangan bulat rupiah TANPA biaya admin ("50rb"=50000, "1,5 juta"=1500000). Struk belanja: TOTAL yang dibayar.',
      '- biaya: biaya admin yang tertulis/disebut, atau null bila tidak ada.',
      '- layanan_biaya: nama dari LAYANAN BIAYA yang paling cocok, atau "".',
      '- metode: salah satu METODE. Slip QRIS -> QRIS; bukti transfer -> Transfer; uang tunai -> Tunai.',
      '- tanggal yyyy-mm-dd; hitung "kemarin"/"Senin lalu" dari hari ini; bila tidak ada pakai hari ini.',
      '- tak_terduga: true hanya untuk Pengeluaran mendadak/di luar rutinitas (sakit, darurat, kendaraan rusak, musibah); selain itu false.',
      '- keterangan singkat; catatan: hal yang perlu dicek pengguna, atau "".',
      '- Jika ada beberapa transaksi sekaligus, kembalikan semuanya.',
      'KELUARAN JSON: {"transaksi":[{"jenis":"","tanggal":"","akun":"","akun_tujuan":"","kategori":"","nominal":0,"metode":"","layanan_biaya":"","biaya":null,"keterangan":"","tak_terduga":false,"catatan":""}]}'
    ].filter(Boolean).join('\n');
    const parts = [{ text: prompt }];
    if (p.teks) parts.push({ text: 'INPUT PENGGUNA (teks/suara): ' + String(p.teks).slice(0, 2000) });
    if (p.gambar && p.gambar.base64) parts.push({ text: 'INPUT PENGGUNA: foto slip/struk/kwitansi berikut.' }, { inline_data: { mime_type: p.gambar.mime || 'image/jpeg', data: b64(p.gambar.base64) } });
    if (parts.length === 1) err('Tidak ada teks atau foto untuk diproses.');
    const h = await gemini(parts);
    const list = Array.isArray(h) ? h : (h.transaksi || [h]);
    return list.slice(0, 10).map((x) => {
      const jenis = JENIS.indexOf(x.jenis) >= 0 ? x.jenis : (p.jenisHint || 'Pengeluaran');
      return { Jenis: jenis, Tanggal: /^\d{4}-\d{2}-\d{2}$/.test(x.tanggal) ? x.tanggal : hariIni(),
        Akun: cocok(x.akun, c.namaAkun), AkunTujuan: jenis === 'Transfer' ? cocok(x.akun_tujuan, c.namaAkun) : '',
        Kategori: jenis === 'Transfer' ? '' : cocok(x.kategori, c.namaKat), Nominal: angka(x.nominal),
        Metode: METODE.indexOf(x.metode) >= 0 ? x.metode : '', LayananBiaya: cocok(x.layanan_biaya, c.namaBiaya),
        Biaya: x.biaya === null || x.biaya === undefined || x.biaya === '' ? null : angka(x.biaya),
        Keterangan: String(x.keterangan || ''), TakTerduga: jenis === 'Pengeluaran' && x.tak_terduga === true, Catatan: String(x.catatan || '') };
    });
  }

  async function prosesMutasi(p) {
    const c = konteks();
    const akun = c.akun.find((a) => String(a.Nama) === String(p.akun));
    if (!akun) err('Pilih akun bank untuk mutasi ini.');
    if (!p.file || !p.file.base64) err('File mutasi belum dipilih.');
    const prompt = [`Kamu membaca MUTASI / REKENING KORAN bank Indonesia milik akun "${akun.Nama}" (bank: ${akun.Bank || '-'}).`, c.teks,
      'Ekstrak SETIAP baris transaksi. Untuk tiap baris:',
      '- tanggal yyyy-mm-dd (lengkapi tahun dari periode dokumen).',
      '- deskripsi: keterangan baris (dipersingkat bila sangat panjang).',
      '- debit: uang KELUAR (angka, 0 bila tidak ada). kredit: uang MASUK (angka, 0 bila tidak ada). Perhatikan DB/CR, D/K, minus, atau kolom.',
      '- tipe: "bunga", "biaya_admin", "pajak", "transfer_masuk", "transfer_keluar", "belanja", "tarik_tunai", "setoran", atau "lainnya".',
      '- akun_lawan: nama akun di DAFTAR AKUN bila pemindahan ke/dari akun sendiri, selain itu "".',
      '- kategori: nama kategori yang paling cocok dari daftar, atau "".',
      'Juga baca periode, saldo_akhir (angka) dan tanggal_saldo_akhir. JANGAN mengarang baris. Abaikan baris saldo awal/akhir/total.',
      'KELUARAN JSON: {"periode":"","saldo_akhir":null,"tanggal_saldo_akhir":"","baris":[{"tanggal":"","deskripsi":"","debit":0,"kredit":0,"tipe":"","akun_lawan":"","kategori":""}]}'
    ].join('\n');
    const h = await gemini([{ text: prompt }, { inline_data: { mime_type: p.file.mime || 'image/jpeg', data: b64(p.file.base64) } }]);
    const ada = db.Transaksi.rows.filter((r) => !bool_(r.Dihapus) && (r.Akun === akun.Nama || r.AkunTujuan === akun.Nama)).map(clean);
    const hari = (s) => Math.round(new Date(s + 'T00:00:00Z').getTime() / 864e5);
    const terpakai = {};
    const cariDobel = (tgl, jml, arah) => {
      for (const t of ada) {
        if (terpakai[t.ID] || Math.abs(hari(t.Tanggal) - hari(tgl)) > 2) continue;
        const n = +t.Nominal, b = +t.Biaya || 0;
        const keluar = t.Akun === akun.Nama && t.Jenis !== 'Pemasukan';
        const masuk = (t.Jenis === 'Pemasukan' && t.Akun === akun.Nama) || (t.Jenis === 'Transfer' && t.AkunTujuan === akun.Nama);
        const ok = (arah === 'debit' && keluar && (jml === n || jml === n + b || (b > 0 && jml === b))) ||
          (arah === 'kredit' && masuk && (jml === n || (t.Jenis === 'Pemasukan' && jml === n - b)));
        if (ok) { terpakai[t.ID] = 1; return `${t.Tanggal} · ${t.Keterangan || t.Kategori || t.Jenis} · ${n}`; }
      }
      return '';
    };
    const PENTING = ['bunga', 'biaya_admin', 'pajak'];
    const MET = { bunga: 'Auto-debet', biaya_admin: 'Auto-debet', pajak: 'Auto-debet', transfer_masuk: 'Transfer', transfer_keluar: 'Transfer', belanja: 'Debit', tarik_tunai: 'Debit', setoran: 'Tunai' };
    const baris = (h.baris || []).slice(0, 200).map((x) => {
      const debit = angka(x.debit), kredit = angka(x.kredit);
      if (!debit && !kredit) return null;
      const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(x.tanggal) ? x.tanggal : hariIni();
      const tipe = String(x.tipe || 'lainnya');
      const lawan = cocok(x.akun_lawan, c.namaAkun);
      let tx;
      if (lawan && lawan !== akun.Nama) tx = debit ? { Jenis: 'Transfer', Akun: akun.Nama, AkunTujuan: lawan, Kategori: '' } : { Jenis: 'Transfer', Akun: lawan, AkunTujuan: akun.Nama, Kategori: '' };
      else {
        let kat = cocok(x.kategori, c.namaKat);
        if (tipe === 'bunga') kat = KAT_BUNGA;
        if (tipe === 'biaya_admin' || tipe === 'pajak') kat = KAT_BIAYA_BANK;
        tx = { Jenis: debit ? 'Pengeluaran' : 'Pemasukan', Akun: akun.Nama, AkunTujuan: '', Kategori: kat };
      }
      const dobel = cariDobel(tanggal, debit || kredit, debit ? 'debit' : 'kredit');
      return Object.assign(tx, { Tanggal: tanggal, Nominal: debit || kredit, Metode: MET[tipe] || 'Lainnya', LayananBiaya: '', Biaya: 0,
        Keterangan: String(x.deskripsi || '').slice(0, 120), _tipe: tipe, _arah: debit ? 'debit' : 'kredit',
        _penting: PENTING.includes(tipe), _dobel: dobel, _pilih: !dobel && PENTING.includes(tipe) });
    }).filter(Boolean);
    return { akun: akun.Nama, periode: String(h.periode || ''),
      saldoAkhir: h.saldo_akhir === null || h.saldo_akhir === undefined || h.saldo_akhir === '' ? null : angka(h.saldo_akhir),
      tanggalSaldoAkhir: /^\d{4}-\d{2}-\d{2}$/.test(h.tanggal_saldo_akhir) ? h.tanggal_saldo_akhir : '', baris };
  }

  async function lihatBukti(p) {
    const r = db.Transaksi.rows.find((x) => String(x.ID) === String(p.id));
    if (!r || !r.BuktiURL) err('Bukti tidak ada.');
    return { url: r.BuktiURL };
  }

  // ------------------------------------------------------------ router
  const ROUTES = { bootstrap, simpanTransaksi, simpanBanyak, hapusTransaksi, simpanMaster, kelolaPengguna, cocokkanSaldo,
    prosesAI, prosesMutasi, lihatBukti, simpanPengaturan, logout: async () => { logout(); return true; } };
  async function call(aksi, payload) {
    const fn = ROUTES[aksi];
    if (!fn) err('Aksi tidak dikenal: ' + aksi);
    return fn(payload || {});
  }

  return { init, login, logout, call, buatBuku, pilihFolder, idDariLink, cariBuku, bukaDariPicker, lupakanBuku,
    get me() { return me; }, get modelAktif() { return modelAktif; }, get buku() { return buku; }, _db: db, _angka: angka };
})();
