// Kaldırdıktan sonra açılan sayfa. Kendiliğinden hiçbir şey göndermez.

const E_POSTA = 'cebersaban44@gmail.com'; // Geri bildirim adresi. Boşken e-posta bağlantıları görünmez.

(() => {
  'use strict';
  // Chrome adrese yalnız sürümü ekler (?v=1.0.1). GitHub formundaki sürüm alanı bununla dolar.
  const v = new URLSearchParams(location.search).get('v') || '';
  const surum = /^\d{1,4}(\.\d{1,5}){1,3}$/.test(v) ? v : '';
  if (surum) {
    for (const a of document.querySelectorAll('a[data-form]')) {
      const u = new URL(a.href);
      if (u.searchParams.has('version')) u.searchParams.set('version', `Dubmotion ${surum}`);
      a.href = u.href.replace(/\+/g, '%20');
    }
  }
  if (!E_POSTA) return;
  for (const a of document.querySelectorAll('a[data-posta]')) {
    const konu = `Dubmotion${surum ? ' ' + surum : ''}: ${a.dataset.posta}`;
    a.href = `mailto:${E_POSTA}?subject=${encodeURIComponent(konu)}`;
    a.hidden = false;
  }
})();
