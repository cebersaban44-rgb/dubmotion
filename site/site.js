// Dubmotion sitesi. Çerçeve, izleyici ve çerez yok; hiçbir yere istek göndermez.
// Sayfa bu dosya olmadan da okunur: sahne "Türkçe açık" hâliyle durur, bütün metinler yerindedir.
(() => {
  'use strict';

  /* Örnek sesler, cümle sırasıyla. arac/sesler.py ürünün ses modeliyle (Supertonic 3) üretir; süreleri sayfadaki sahne-bilgi'de durur.
     Dosyalar ancak bir düğmeye basılınca iner ve çalar. Listeler boş kalırsa sayfa sessiz çalışır. */
  const SES = { klasor: new URL('ses/', document.currentScript.src), en: ['en-1.mp3', 'en-2.mp3', 'en-3.mp3'], tr: ['tr-1.mp3', 'tr-2.mp3', 'tr-3.mp3'] };
  const KISIK = 0.1; // Türkçe konuşurken orijinalin düzeyi: üründeki "Kısık" (-20 dB)

  const CUMLELER = JSON.parse(document.getElementById('sahne-bilgi')?.textContent || '[]'); // cümleler ve süreleri: arac/sahne.py ve üretilen sesler
  const ARA = 1.2; // cümleler arasındaki sessizlik, sn
  const HAZIRLIK = 1600; // gerçekte birkaç saniye sürer; burada kısaltıldı

  const bul = (s, k = document) => k.querySelector(s);
  const hepsi = (s, k = document) => [...k.querySelectorAll(s)];
  const kok = document.documentElement;
  const azHareket = matchMedia('(prefers-reduced-motion: reduce)');

  /* ------------------------------------------------------------ açılış sahnesi */
  const acilis = bul('#acilis');
  if (acilis && CUMLELER.length) sahne(acilis);

  function sahne(a) {
    const dugme = bul('.kapsul', a), ad = bul('.kapsul .ad span', a), oynat = bul('.oynat', a), duyuru = bul('.duyuru', a);
    const soz = { en: bul('.soz.en', a), tr: bul('.soz.tr', a) };
    const cizgi = bul('.cizgi-ilerle i', a), sure = bul('.sure span', a);
    const tuval = bul('.dalga', a), c = tuval.getContext('2d');
    let sira = 0, t = 0, durum = 'kapali', oynuyor = !azHareket.matches, gorunur = true, once = 0, dongu = 0, bekle = 0, gen = 0, yuk = 0;
    const sesDugme = bul('.ses-dugme', a);
    const ses = { ctx: null, ana: null, parca: {}, calan: [], acik: null }; // acik: null = daha düğmeye basılmadı

    const kur = (dil) => {
      soz[dil].replaceChildren(...CUMLELER[sira][dil].split(' ').flatMap((k, i) => {
        const e = document.createElement('i');
        e.textContent = k;
        return i ? [' ', e] : [e];
      }));
    };
    // Kelimelerin belirme anları: harf sayısıyla orantılı
    const goster = (dil, oran) => {
      const p = hepsi('i', soz[dil]);
      const top = p.reduce((n, e) => n + e.textContent.length + 1, 0);
      let n = 0;
      for (const e of p) {
        e.classList.toggle('var', oran >= n / top);
        n += e.textContent.length + 1;
      }
    };
    const dil = () => (durum === 'acik' ? 'tr' : 'en');
    const uzunluk = () => CUMLELER[sira][dil() + 'Sn'];

    const cumle = (i) => {
      sira = (i + CUMLELER.length) % CUMLELER.length;
      t = 0;
      a.dataset.cumle = sira;
      kur('en');
      kur('tr');
      dalgaKur();
    };
    const ata = (yeni) => {
      durum = yeni;
      a.dataset.durum = yeni;
      const acik = yeni === 'acik';
      dugme.setAttribute('aria-pressed', String(acik));
      ad.textContent = yeni === 'hazirlaniyor' ? dugme.dataset.hazir : dugme.dataset.dugme;
      if (acik) kok.dataset.turkce = 'acik';
      else delete kok.dataset.turkce;
      duyuru.textContent = a.dataset[acik ? 'duyuruAcik' : yeni === 'kapali' ? 'duyuruKapali' : 'duyuruHazir'];
    };

    dugme.addEventListener('click', () => {
      a.dataset.denendi = '';
      clearTimeout(bekle);
      sustur();
      if (ses.acik === null) sesiAc(true);
      if (durum !== 'kapali') {
        ata('kapali');
        cumle(sira);
        cal(tekSefer());
      } else {
        ata('hazirlaniyor');
        bekle = setTimeout(() => {
          ata('acik');
          cumle(sira);
          cal(tekSefer());
          ciz();
        }, HAZIRLIK);
      }
      ciz();
    });
    oynat.addEventListener('click', () => {
      oynuyor = !oynuyor;
      oynatYaz();
      if (oynuyor) cal();
      else sustur();
      basla();
    });
    const oynatYaz = () => {
      oynat.classList.toggle('durdu', !oynuyor);
      oynat.setAttribute('aria-label', oynuyor ? oynat.dataset.dur : oynat.dataset.sur);
    };

    // --- ses: ilk basışta açılır, dosyalar o zaman iner; sahnenin saatiyle aynı yerden çalar
    const sesiAc = (ac) => {
      ses.acik = ac;
      sesDugme.classList.toggle('duyuluyor', ac);
      sesDugme.setAttribute('aria-label', ac ? sesDugme.dataset.kapat : sesDugme.dataset.ac);
      if (ac && !ses.ctx && SES.tr.length && window.AudioContext) {
        ses.ctx = new AudioContext();
        ses.ana = ses.ctx.createGain();
        ses.ana.connect(ses.ctx.destination);
        Promise.all(['en', 'tr'].flatMap((d) => SES[d].map(async (f, i) => {
          const r = await fetch(new URL(f, SES.klasor));
          if (!r.ok) throw new Error(f);
          ses.parca[d + i] = await ses.ctx.decodeAudioData(await r.arrayBuffer());
        }))).then(() => cal(tekSefer())).catch(() => {}); // inmezse sahne sessiz sürer
      }
      if (ses.ctx) {
        if (ac) ses.ctx.resume().catch(() => {});
        ses.ana.gain.setTargetAtTime(ac ? 1 : 0, ses.ctx.currentTime, 0.02);
      }
    };
    const sustur = () => {
      for (const k of ses.calan) k.stop();
      ses.calan = [];
    };
    const tekSefer = () => azHareket.matches && !oynuyor;
    /** Sıradaki cümleyi sahnenin bulunduğu yerden çalar. bastan: hareket istemeyende sahne durur; düğmeye basınca cümle bir kez baştan duyulur. */
    const cal = (bastan = false) => {
      sustur();
      if (!ses.acik || !ses.ctx || durum === 'hazirlaniyor' || !gorunur || document.hidden || (!oynuyor && !bastan)) return;
      const yer = bastan ? 0 : t;
      for (const [d, duzey] of durum === 'acik' ? [['tr', 1], ['en', KISIK]] : [['en', 1]]) {
        const p = ses.parca[d + sira];
        if (!p || yer >= p.duration) continue;
        const k = ses.ctx.createBufferSource(), g = ses.ctx.createGain();
        k.buffer = p;
        g.gain.value = duzey;
        k.connect(g).connect(ses.ana);
        k.start(0, yer);
        ses.calan.push(k);
      }
    };
    sesDugme.addEventListener('click', () => {
      sesiAc(!ses.acik);
      if (ses.acik) cal(tekSefer());
    });

    // --- dalga: konuşmaya benzeyen çubuklar; geçen kısım parlak, geçtiği yer canlı
    let cubuk = [];
    const rastgele = (tohum) => () => {
      tohum = (tohum + 0x6d2b79f5) | 0;
      let x = Math.imul(tohum ^ (tohum >>> 15), 1 | tohum);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    const dalgaKur = () => {
      const n = Math.max(24, Math.floor(gen / 8.5));
      const r = rastgele(sira * 97 + (dil() === 'tr' ? 40 : 5));
      const f1 = r() * 6.28, f2 = r() * 6.28, hece = dil() === 'tr' ? 5 : 6;
      cubuk = Array.from({ length: n }, (_, i) => {
        const u = i / (n - 1);
        const zarf = Math.min(1, u * 12) * Math.min(1, (1 - u) * 9);
        const h = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(u * hece * 6.28 + f1)) * (0.62 + 0.38 * Math.sin(u * hece * 14.4 + f2));
        return Math.max(0.07, zarf * h * (0.72 + 0.5 * r()));
      });
      const m = Math.max(...cubuk);
      cubuk = cubuk.map((v) => v / m);
    };
    const boyutla = () => {
      const k = Math.min(devicePixelRatio || 1, 2);
      const b = tuval.getBoundingClientRect();
      if (!b.width) return;
      gen = b.width;
      yuk = b.height;
      tuval.width = Math.round(gen * k);
      tuval.height = Math.round(yuk * k);
      c.setTransform(k, 0, 0, k, 0, 0);
      c.lineCap = 'round';
      dalgaKur();
      ciz();
    };
    const ciz = () => {
      if (!gen) return;
      const n = cubuk.length, aralik = gen / n, kalin = aralik * 0.5;
      const yer = Math.min(1, t / uzunluk());
      const sessiz = t > uzunluk();
      c.clearRect(0, 0, gen, yuk);
      c.lineWidth = kalin;
      for (const gecen of [false, true]) {
        c.globalAlpha = gecen ? 1 : 0.3;
        c.strokeStyle = gecen && durum === 'acik' ? '#55D3C9' : '#F2F4F4';
        c.beginPath();
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n;
          if (u <= yer !== gecen) continue;
          const yakin = sessiz || durum === 'hazirlaniyor' ? 0 : Math.max(0, 1 - Math.abs(u - yer) * 22);
          const b = Math.max(kalin, Math.min(yuk, cubuk[i] * yuk * (0.82 + yakin * 0.36 * Math.sin(t * 26 + i))));
          const x = aralik * (i + 0.5);
          c.moveTo(x, (yuk - b + kalin) / 2);
          c.lineTo(x, (yuk + b - kalin) / 2 + 0.01);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
    };

    const TOPLAM = CUMLELER.reduce((s, x) => s + x.enSn + ARA, 0);
    const kare = (simdi) => {
      dongu = 0;
      if (!oynuyor || !gorunur || document.hidden) return;
      const dt = Math.max(0, Math.min(0.05, (simdi - once) / 1000));
      once = simdi;
      if (durum !== 'hazirlaniyor') {
        t += dt;
        if (t > uzunluk() + ARA) {
          cumle(sira + 1);
          cal();
        }
        const oran = t / uzunluk();
        goster('en', durum === 'acik' ? 1 : oran);
        if (durum === 'acik') goster('tr', oran);
        const gecen = CUMLELER.slice(0, sira).reduce((s, x) => s + x.enSn + ARA, 0) + Math.min(1, t / (uzunluk() + ARA)) * (CUMLELER[sira].enSn + ARA);
        cizgi.style.transform = `scaleX(${(0.24 + 0.09 * (gecen / TOPLAM)).toFixed(4)})`;
        const s = 80 + Math.floor(gecen);
        const yazi = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        if (sure.textContent !== yazi) sure.textContent = yazi;
      }
      ciz();
      dongu = requestAnimationFrame(kare);
    };
    const basla = () => {
      a.toggleAttribute('data-duruyor', !oynuyor || !gorunur || document.hidden); // odadaki hareketler de durur
      if (dongu || !oynuyor || !gorunur || document.hidden) return;
      once = performance.now();
      dongu = requestAnimationFrame(kare);
    };

    ata('kapali');
    cumle(0);
    oynatYaz();
    if (!oynuyor) {
      // Hareket istemeyen için: cümle tamam, sahne duruyor. Düğme yine çalışır.
      t = uzunluk();
      new MutationObserver(() => {
        if (oynuyor) return;
        t = uzunluk();
        goster('en', 1);
        goster('tr', 1);
        ciz();
      }).observe(a, { attributes: true, attributeFilter: ['data-durum', 'data-cumle'] });
      goster('en', 1);
    }
    new ResizeObserver(boyutla).observe(tuval);
    new IntersectionObserver(([e]) => {
      if (gorunur === e.isIntersecting) return basla();
      gorunur = e.isIntersecting;
      cal();
      basla();
    }).observe(a);
    document.addEventListener('visibilitychange', () => {
      cal();
      basla();
    });
    basla();
  }

  /* ------------------------------------------------------------ nasıl çalışır: levha görününce üç adımı bir kez sırayla oynar, tamam hâlinde durur.
     Adımlar ve levhanın son hâli betiksiz de sayfadadır; adı tıklanan adımdan yeniden oynar. */
  const levha = bul('.levha');
  if (levha) {
    const SURE = 2200;
    const adimlar = hepsi('.adim');
    let sayac = 0, oynadi = false;
    levha.closest('.yol').style.setProperty('--adim-sn', `${SURE / 1000}s`);
    const sec = (i, sur) => {
      clearTimeout(sayac);
      levha.dataset.adim = i + 1;
      adimlar.forEach((e, k) => {
        e.toggleAttribute('data-gecti', k < i);
        e.toggleAttribute('data-su-an', k === i);
        e.toggleAttribute('data-bekliyor', k > i);
      });
      if (sur && i < adimlar.length - 1) sayac = setTimeout(() => sec(i + 1, true), SURE);
    };
    const tamam = () => {
      clearTimeout(sayac);
      levha.dataset.adim = adimlar.length;
      adimlar.forEach((e) => ['data-gecti', 'data-su-an', 'data-bekliyor'].forEach((o) => e.removeAttribute(o)));
    };
    adimlar.forEach((e, i) => {
      const ad = bul('.ad-adim', e), d = document.createElement('button');
      d.type = 'button';
      d.textContent = ad.textContent;
      d.addEventListener('click', () => {
        oynadi = true;
        sec(i, !azHareket.matches);
      });
      ad.replaceChildren(d);
    });
    if (!azHareket.matches) {
      const goz = new IntersectionObserver(([e]) => {
        if (oynadi) return goz.disconnect();
        if (!e.isIntersecting) return tamam();
        if (e.intersectionRatio < 0.5) return void (levha.dataset.adim = 1); // yaklaşırken ilk hâlinde bekler
        oynadi = true;
        sec(0, true);
      }, { threshold: [0, 0.5] });
      goz.observe(levha);
    }
  }

  /* ------------------------------------------------------------ gizlilik: iki hâl görününce sırayla oynar.
     Sırayı etkin adın altındaki çizgi sayar: çizginin CSS hareketi bitince öbür hâle geçilir. Üstüne gelince ve odaktayken çizgi durur,
     sahne sonuna kadar oynar; pencere dışında her şey durur. Tıklanan hâl kalır. Hareket istemeyende iki hâl yan yana durur (stil.css). */
  const giz = bul('#gizlilik');
  if (giz && !azHareket.matches) {
    const haller = hepsi('.hal', giz), canli = bul('.sinir', giz);
    const neden = { uzeri: false, odak: false };
    const sec = (li) => {
      canli.removeAttribute('data-hal');
      void canli.offsetWidth; // aynı hâl yeniden seçilince de baştan oynasın
      canli.dataset.hal = li.dataset.hal;
      for (const h of haller) {
        h.toggleAttribute('data-su-an', h === li);
        bul('button', h).setAttribute('aria-pressed', String(h === li));
      }
    };
    const bekle = () => giz.toggleAttribute('data-bekle', !('secildi' in giz.dataset) && (neden.uzeri || neden.odak));
    for (const li of haller) {
      const ad = bul('h3', li), d = document.createElement('button');
      d.type = 'button';
      d.textContent = ad.textContent;
      d.addEventListener('click', () => {
        giz.dataset.secildi = '';
        bekle();
        sec(li);
      });
      ad.replaceChildren(d);
    }
    addEventListener('beforeprint', () => (canli.dataset.hal = 'yerel')); // kâğıtta iki hâl yan yana durur
    giz.dataset.disi = '';
    sec(haller[0]);
    giz.addEventListener('animationend', (e) => {
      if (e.animationName === 'hal-dol' && !('secildi' in giz.dataset)) sec(haller.find((h) => !h.hasAttribute('data-su-an')));
    });
    for (const k of [bul('.haller', giz), bul('.sahneler', giz)]) {
      k.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && ((neden.uzeri = true), bekle()));
      k.addEventListener('pointerleave', () => ((neden.uzeri = false), bekle()));
      k.addEventListener('focusin', () => ((neden.odak = true), bekle()));
      k.addEventListener('focusout', () => ((neden.odak = false), bekle()));
    }
    new IntersectionObserver(([e]) => giz.toggleAttribute('data-disi', !(e.isIntersecting && e.intersectionRatio > 0.34)), { threshold: 0.35 }).observe(bul('.sahneler', giz));
  }

  /* ------------------------------------------------------------ dar ekranda üstteki kurma düğmesi: sayfadaki büyük düğmelerden biri görünürken çekilir */
  const buyukler = hepsi('[data-ana-dugme]');
  if (buyukler.length) {
    const gorunen = new Set();
    const goz = new IntersectionObserver((liste) => {
      for (const e of liste) gorunen[e.isIntersecting ? 'add' : 'delete'](e.target);
      kok.toggleAttribute('data-dugme-var', gorunen.size > 0);
    }, { rootMargin: '-68px 0px 0px 0px' });
    buyukler.forEach((e) => goz.observe(e));
  }

  /* ------------------------------------------------------------ kapanıştaki yüz imleci izler */
  const gozler = bul('.kapanis .gozler');
  if (gozler && !azHareket.matches && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const yuz = gozler.ownerSVGElement; // gözleri hep turkuaz: yanında "Türkçe dinle" yazıyor
    let bekleyen = 0, yakin = false;
    new IntersectionObserver(([e]) => (yakin = e.isIntersecting)).observe(yuz);
    addEventListener('pointermove', (e) => {
      if (!yakin || bekleyen) return;
      bekleyen = requestAnimationFrame(() => {
        bekleyen = 0;
        const k = yuz.getBoundingClientRect();
        const x = e.clientX - (k.left + k.width / 2), y = e.clientY - (k.top + k.height / 4);
        const u = Math.hypot(x, y) || 1, g = Math.min(1, u / 320);
        gozler.style.transform = `translate(${((x / u) * g * 1.9).toFixed(2)}px, ${((y / u) * g * 1.3).toFixed(2)}px)`;
      });
    }, { passive: true });
  }
})();
