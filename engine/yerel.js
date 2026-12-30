// Modeller iki yerde olabilir: eklenti paketinin içinde ya da ilk açılışta indirilmiş (Cache Storage). Bu modül /models/ isteklerini önce
// inmiş dosyalardan, yoksa paketten karşılar; model yükleyen kodun hiçbiri değişmez. Her çalışanda ve offscreen'de ilk satırda içe aktarılır.
export const CACHE = 'dubmotion-paketler';
export const keyOf = (path) => 'https://paket.invalid' + path; // Cache Storage chrome-extension:// anahtarını kabul etmiyor; adres hiç aranmaz
const real = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  let u = null;
  try {
    u = new URL(typeof input === 'string' ? input : input?.url || String(input), location.href);
  } catch {}
  if (!u || u.origin !== location.origin || !u.pathname.startsWith('/models/')) return real(input, init);
  const r = await caches.open(CACHE).then((c) => c.match(keyOf(u.pathname))).catch(() => null);
  if (r) return init?.method === 'HEAD' ? new Response(null, { status: 200, headers: r.headers }) : r;
  return real(input, init).catch(() => new Response(null, { status: 404 })); // eklentide olmayan dosya istisna atıyor
};
