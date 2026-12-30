<p align="center">
  <img src="docs/images/logo.svg" width="96" height="96" alt="Dubmotion simgesi: gülen bir ü harfi">
</p>

<h1 align="center">Dubmotion</h1>

<p align="center">
  <b>Altyazı okuma, Türkçe dinle.</b><br>
  İngilizce YouTube videolarını izlerken konuşmaları Türkçe seslendiren ücretsiz bir Chrome eklentisi.<br>
  Oynatıcıdaki “Türkçe” düğmesine basarsın, kısa bir hazırlıktan sonra Türkçe ses başlar. Ses kendi bilgisayarında üretilir.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/dubmotion-turkish-dubbing/neofikkcjkbhlmbfhmnmfjphadbgapak"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/dugme-tr-koyu.svg"><img src="docs/images/dugme-tr-acik.svg" width="250" height="60" alt="Chrome’a ekle"></picture></a>
</p>

<p align="center">
  <a href="https://cebersaban44-rgb.github.io/dubmotion/">Web sitesi</a> ·
  <a href="docs/ENGINEERING.tr.md">Mühendisliği</a> ·
  <a href="https://github.com/cebersaban44-rgb/dubmotion/issues/new/choose">Sorun bildir</a> ·
  <a href="README.md">English</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-tr-koyu.svg">
    <img src="docs/images/hero-tr-acik.svg" width="900" alt="Çizilmiş bir örnek video: gece, içi görünen bir bina; her odada biri bir şey anlatıyor. Işığı yanan odadaki konuşuyor: önce mutfakta hamur yoğuran biri, sonra teleskopla yıldıza bakan biri, sonra gitar yapan usta. Konuşma İngilizce. Türkçe düğmesine basınca kısa bir hazırlıktan sonra aynı cümleler Türkçe sürüyor, İngilizcesi kısılıyor.">
  </picture>
</p>

## Bir bakışta

| | |
|---|---|
| **Kime göre** | İngilizce videoları altyazı okumadan izlemek isteyenlere |
| **Diller** | İngilizceden Türkçeye. Diğer kaynak diller deneme aşamasında |
| **Gerekenler** | Windows; Chrome 138, Edge 148 ya da üstü, ya da güncel Brave; 8 GB bellek, yeterli bir ekran kartı |
| **Boyut** | Ses ve dil modelleri dahil yaklaşık 250 MB. Chrome ve Edge kendi Türkçe çeviri dosyasını bir kez indirir |
| **Ücret ve hesap** | Yok |
| **Dışarı giden veri** | Bulut servisi eklemezsen videonun sesi ve metni bilgisayarından çıkmaz |

## Tarayıcın hangisi?

<table>
  <tr><th width="25%">Chrome</th><th width="25%">Edge</th><th width="25%">Brave</th><th width="25%">Seninki yok mu?</th></tr>
  <tr><td align="center"><img src="docs/images/tarayici-chrome.svg" width="200" alt="Işığı yanan bir mutfak; hamur yoğuran kişi Türkçe konuşuyor."></td><td align="center"><img src="docs/images/tarayici-edge.svg" width="200" alt="Işığı yanan bir atölye; gitar ustası Türkçe konuşuyor."></td><td align="center"><img src="docs/images/tarayici-brave.svg" width="200" alt="Işığı yanan bir oda; lambasına, ucunda anahtar olan bir kablo gidiyor."></td><td align="center"><a href="https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=browser.yml"><img src="docs/images/tarayici-baska.svg" width="200" alt="Bize söyle: ışığı kapalı bir oda, mikrofon seni bekliyor."></a></td></tr>
  <tr><td align="center" valign="top">138 ya da üstü. Başka bir şey gerekmez.</td><td align="center" valign="top">148 ya da üstü. Başka bir şey gerekmez.</td><td align="center" valign="top">Bir kez ücretsiz bir çeviri servisi bağlarsın: Gemini, DeepL ya da Groq.</td><td align="center" valign="top">Firefox, Opera, Vivaldi… <a href="https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=browser.yml">Bize söyle</a></td></tr>
</table>

## Gözün videoda kalır

| Altyazı okurken | Türkçe dinlerken |
|:---:|:---:|
| <img src="docs/images/bakis-okurken-tr.svg" width="420" alt="Ocaktaki süt taşıyor ama izleyenin bakışı altyazının üstünde, onu görmüyor."> | <img src="docs/images/bakis-dinlerken-tr.svg" width="420" alt="Aynı süt kabarıyor, altyazı yok; izleyenin bakışı tencerede ve ocağın altı kısılıyor."> |
| Süt taştı, gözün alttaki satırdaydı. | Kabardığını gördün, ne yapacağını da duydun. |

## Neler yapar

| | |
|---|---|
| <img src="docs/images/ozellik-sesler.svg" width="260" alt="Koltuklarda iki kişi sırayla konuşuyor, her birinin ses dalgası farklı."> | **Her konuşana ayrı ses**<br>Konuşanlara farklı sesler verir ve cümleleri görüntüyle aynı anda söyler. |
| <img src="docs/images/ozellik-kisma.svg" width="260" alt="Aynı kişi iki odada: kaydırıcı çekilince soldaki İngilizce sesin odası kararıyor, sağdaki Türkçe ses aynı kalıyor."> | **Orijinal ses geri çekilir**<br>Orijinal sesi kısar. Ne kadar kısılacağını oynatıcıdan seçersin. |
| <img src="docs/images/ozellik-altyazi.svg" width="260" alt="Teleskopla bakan biri; altyazı kutusu yukarı sürükleniyor, sonra yazısı büyüyor."> | **Altyazı da istersen**<br>Türkçe altyazı da gösterir. Boyunu seçer, yerini sürükleyerek değiştirirsin. |
| <img src="docs/images/ozellik-canli.svg" width="260" alt="Gitar ustasının dik bir Shorts videosu ve 30 saniye geriden izlenen bir canlı yayın."> | **Shorts ve canlı yayın**<br>İkisinde de çalışır. Canlı yayını yaklaşık 30 saniye geriden izlersin. |
| <img src="docs/images/ozellik-kanal.svg" width="260" alt="Gece bir binanın altı penceresi; seçilen ikisinin ışığı ve Türkçesi kendiliğinden yanıyor."> | **Kendiliğinden başlar**<br>İstersen seçtiğin kanallarda düğmeye basman gerekmez. |

## Neyi iyi yapmaz

- Çeviri hata yapar; deyimlerde ve özel adlarda daha sık.
- Kalabalık sohbetlerde konuşanların sesleri karışabilir.
- Türkçe cümle uzun gelirse video kısa süreliğine en çok %15 yavaşlar.
- Şarkıları seslendirmez.
- Ekran kartı yetmeyen bilgisayarda ses yerine Türkçe altyazı gösterir.
- Yalnız YouTube’da çalışır.

## Nasıl çalışır

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/nasil-tr-koyu.svg">
    <img src="docs/images/nasil-tr-acik.svg" width="900" alt="Bir cümlenin yolu: videonun sesinden yazıya dökülür, parçaları Türkçenin sırasına girer, Türkçe ses aynı ana, 1:20’ye yerleşir ve orijinal ses kısılır">
  </picture>
</p>

1. **Dinler.** Videonun altyazısı varsa onu okur, yoksa oynatıcının önden indirdiği sesi yazıya çevirir.
2. **Çevirir.** Tarayıcının kendi çevirmenini kullanır. İstersen kendi anahtarınla bir bulut servisi bağlarsın.
3. **Söyler.** Türkçe sesi ekran kartında üretir ve cümleyi konuşmayla aynı ana yerleştirir.

Ayrıntısı: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (İngilizce).

## Buraya nasıl geldi

İlk motor çalışıyordu ama izlenmiyordu. Ölçtük, tutmayan fikirleri attık, motoru baştan yazdık. Kendi denemelerimizde:

| | Önce | Şimdi |
|---|---|---|
| Altyazısız videoda Türkçe ne zaman başlıyor | 11,2 saniye sonra | aynı anda |
| Videodaki kelimelerin ne kadarı Türkçe duyuluyor | %87 | %99,5 |
| Eklentinin belleği, en yüksek anında | 2,8 GB | 0,7 GB |

Neyi nasıl ölçtük, hangi fikirler tutmadı, hangi testler bizi yanılttı: **[Dubmotion’ın mühendisliği](docs/ENGINEERING.tr.md)**.

## Önce bulut, sonra bilgisayarın

Dubmotion tek başına çalışır. Ücretsiz bir bulut servisi bağlarsan **hibrit** olur: çeviri daha doğru olur, servisin hakkı bitince işi bilgisayarın sürdürür. Süre sınırı gelmez.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hibrit-tr-koyu.svg">
    <img src="docs/images/hibrit-tr-acik.svg" width="900" alt="Çeviriyi önce bulut servisi yapıyor, günlük hakkı bitince bilgisayar devralıyor. Türkçe ses baştan sona bilgisayarda üretiliyor ve hiç kesilmiyor">
  </picture>
</p>

| | Hibrit (önerilen)<br>Önce bulut, sonra bilgisayarın | Yalnız bilgisayarım<br>Hep bilgisayarın |
|---|---|---|
| **Çeviri** | Daha doğru. Denememizde puanı %13–20 daha yüksek çıktı | Anlaşılır, ama deyimlerde ve özel adlarda daha sık yanılır |
| **Süre** | Sınır yok. Servisin ücretsiz hakkı bitince bilgisayarın devam eder | Sınır yok |
| **Dışarı giden** | Konuşmanın metni ve videonun adı. Bazı servislerde videonun sesi de | Videoya ait hiçbir şey |
| **Türkçe ses** | Bilgisayarında üretilir. Servisler ses üretmez | Bilgisayarında üretilir |

### Hangisi ne kadar iyi?

Kendi denememizin sonuçları. Yüzdeler, bilgisayarınla aradaki farktır.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/kalite-tr-koyu.svg">
    <img src="docs/images/kalite-tr-acik.svg" width="900" alt="Çeviri puanı: Gemini 89 ile 91 arası, DeepL 88, Groq 86, bilgisayarın 76. 100 kelimede yanlış: Groq 5, Cloudflare 6, bilgisayarın 9">
  </picture>
</p>

<details>
<summary><b>Bu sayılar nereden geliyor?</b></summary>
<br>

| | Çeviri puanı, 100 üzerinden | 100 kelimede yanlış yazılan |
|---|---|---|
| **Gemini** | 89–91 | çeviri yapar, dinlemez |
| **DeepL** | 88 | çeviri yapar, dinlemez |
| **Groq** | 86 | 5 |
| **Cloudflare** | dinler, çeviri yapmaz | 6 |
| **Bilgisayarın** | 76 | 9 |

Kendi denememizden. Aynı 72 İngilizce cümleyi hepsine çevirttik. Çevirinin kime ait olduğunu bilmeyen yapay zekâ hakemler her birine 100 üzerinden puan verdi. %20 yüksek puan, cümlelerin %20’si daha doğru demek değildir; yalnız iki puanın farkıdır. Cümle sayısı az, senin videolarında fark değişebilir.

Konuşmayı yazıya dökmede 8 İngilizce videodaki yanlış kelimeleri saydık. Cloudflare’i bunların 5’inde denedik.

</details>

<details>
<summary><b>Hangi servis ne yapar, ne kadar yeter?</b></summary>
<br>

| Servis | İşi | Ücretsiz hak |
|---|---|---|
| **Gemini** | Çevirir | Elle yazılmış altyazısı olan videolarda günde yaklaşık 9 saat, öbürlerinde tahminen 20 dakika |
| **DeepL** | Çevirir | Ayda yaklaşık 9 saat (500 bin karakter) |
| **Groq** | Konuşmayı yazıya döker, gerekince çevirir | Günde yaklaşık 105 dakika |
| **Cloudflare** | Konuşmayı yazıya döker, çeviri yapmaz | Hesabımıza göre günde yaklaşık 3,5 saat |

Servisi kendi ücretsiz anahtarınla bağlarsın, istediğin zaman kapatırsın. Bir istisna var: tarayıcının çevirmeni yoksa (Brave) ya da bilgisayarında çalışmıyorsa çeviri için bir servis gerekir. O zaman servisin hakkı bitince Türkçe de durur.

</details>

## Gizlilik

**Yalnız bilgisayarım:** videoya ait hiçbir şey dışarı gitmez.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/gizlilik-tr-koyu.svg">
    <img src="docs/images/gizlilik-tr-acik.svg" width="900" alt="Dinleme, çeviri ve ses üretme bilgisayarın içinde. Bulut servisine giden yol kapalı.">
  </picture>
</p>

**Hibrit:** bağladığın servise yalnız işi için gerekenler gider.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/gizlilik-hibrit-tr-koyu.svg">
    <img src="docs/images/gizlilik-hibrit-tr-acik.svg" width="900" alt="Yol açık: konuşmanın metni, videonun adı, bazı servislerde videonun sesi servise gidiyor. Türkçe ses yine bilgisayarda üretiliyor.">
  </picture>
</p>

Dubmotion’ın sunucusu yok; kullanım bilgisi toplamaz. Bir servis bağlarsan yalnız o servisin işi için gerekenler, bağlarken onayladığın kadarıyla, o servise gider. Tamamı: [PRIVACY.tr.md](PRIVACY.tr.md).

## Sık sorulanlar

<details>
<summary><b>YouTube’un kendi dublajı varken neden?</b></summary>
<br>

YouTube’un otomatik dublajı İngilizceden 20 dile çeviriyor; Türkçe bu listede yok ([YouTube Yardım](https://support.google.com/youtube/answer/15569972), 30 Aralık 2026). Bazı kanallar kendi Türkçe ses kaydını ekliyor. Videoda böyle bir kayıt varsa Dubmotion önce onu açmayı önerir.

</details>

<a name="chrome-uyarisi"></a>
<details>
<summary><b>Kurarken Chrome neden uyarıyor?</b></summary>
<br>

Chrome’da Gelişmiş koruma açıksa şunu görürsün: “Dikkatli bir şekilde ilerleyin. Bu, Gelişmiş Güvenli Tarama tarafından güvenilmeyen bir uzantıdır.” Uyarı, geliştiricinin yeni olmasıyla ilgili. Google, mağaza kurallarına uyan geliştiricileri zamanla güvenilir sayıyor ve yeniler için bunun genellikle birkaç ay sürdüğünü yazıyor.

Uyarıda Dubmotion’da bulunmuş bir sorundan söz edilmiyor. Yine de karar senin: kodu burada, bakabilirsin. Kurmak istersen “Yüklemeye devam et”i seçersin. [Google’ın açıklaması](https://support.google.com/chrome/answer/2664769?hl=tr).

</details>

<details>
<summary><b>Ekran kartım yetmezse ne olur?</b></summary>
<br>

Kurulum bilgisayarına bakar ve sonucu söyler. Türkçe ses akıcı üretilemiyorsa aynı videoları Türkçe altyazıyla izlersin.

</details>

<details>
<summary><b>Başka dillerdeki videolar?</b></summary>
<br>

İngilizce hazır, öbürleri deneme aşamasında. Rusça ve Ukraynaca bilgisayarında çalışır. İspanyolca, Almanca, Fransızca, İtalyanca, Portekizce ve Lehçe, Groq ya da Cloudflare bağlayınca açılır.

</details>

<details>
<summary><b>Türkçe ses kimin sesi?</b></summary>
<br>

Kimsenin. Yapay olarak üretilir ve hazır Türkçe seslerden seçilir; konuşanın kendi sesi kopyalanmaz.

</details>

<details>
<summary><b>Kaldırınca geriye ne kalır?</b></summary>
<br>

Modeller, ayarların ve anahtarların eklentiyle birlikte silinir. Tarayıcının kendi çeviri dosyası tarayıcıda kalır.

</details>

## Kaynaktan derlemek

Node.js 24 gerekir.

```
npm ci
npm run build -- --local
```

Ses ve dil modelleri henüz yayınlanmadı; şimdilik kaynaktan derlenen sürümde Türkçe ses olmaz.

Sonra `chrome://extensions` sayfasında geliştirici modunu aç ve `dist/extension-local` klasörünü yükle. Katkı için: [CONTRIBUTING.tr.md](CONTRIBUTING.tr.md).

## Yardım

Soru ve öneriler için [SUPPORT.tr.md](SUPPORT.tr.md), güvenlik açıkları için [SECURITY.md](SECURITY.md).

## Lisans

Kodun lisansı, seçimine göre [MIT](LICENSE-MIT) ya da [Apache-2.0](LICENSE-APACHE). **Modeller kendi lisanslarıyla gelir.** Türkçe sesi üreten Supertonic 3’ün lisansı (BigScience Open RAIL-M) bazı kullanımları yasaklar. Liste: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Dubmotion bağımsız bir projedir; YouTube ve Google ile bağlantısı yoktur. Duyduğun Türkçe ses yapay olarak üretilir.
