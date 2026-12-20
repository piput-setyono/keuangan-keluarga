// Mengisi nama aplikasi, pengembang, dan kontak dari config.js ke halaman statis.
document.querySelectorAll('[data-info]').forEach((el) => {
  const k = el.dataset.info, v = (typeof INFO_APLIKASI !== 'undefined' ? INFO_APLIKASI : {})[k] || '';
  if (!v) return;
  if (k === 'email') { el.textContent = v; el.href = 'mailto:' + v; } else el.textContent = v;
});
document.querySelectorAll('[data-tahun]').forEach((el) => (el.textContent = new Date().getFullYear()));
