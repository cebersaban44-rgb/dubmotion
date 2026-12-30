// Telefon ve tablet: Chrome orada eklenti kuramaz. Kurma düğmesinin yerindeki düğme, mağaza bağlantısını paylaşma penceresiyle
// bilgisayara gönderir; pencere yoksa bağlantıyı kopyalar ve bunu düğmenin üstünde söyler. Hangi düğmenin görüneceğini stil.css (html.tasinir) seçer.
for (const d of document.querySelectorAll('.tasi')) {
  const yazi = d.textContent, etiket = d.getAttribute('aria-label');
  let sayac = 0;
  d.setAttribute('aria-live', 'polite');
  d.addEventListener('click', async () => {
    const { adres, metin, tamam } = d.dataset;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Dubmotion', text: metin, url: adres });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // pencereyi kapattı
      }
    }
    try {
      await navigator.clipboard.writeText(adres);
    } catch {
      location.href = adres; // kopyalanamadı: bağlantının kendisi açılır, oradan gönderilebilir
      return;
    }
    d.textContent = tamam;
    d.removeAttribute('aria-label');
    clearTimeout(sayac);
    sayac = setTimeout(() => {
      d.textContent = yazi;
      if (etiket) d.setAttribute('aria-label', etiket);
    }, 3000);
  });
}
