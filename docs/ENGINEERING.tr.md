# Dubmotion'ın mühendisliği

English: [ENGINEERING.md](ENGINEERING.md)

Dubmotion, İngilizce bir YouTube videosu oynarken konuşmaları Türkçe seslendirir. Ses, izleyenin kendi bilgisayarında, bir Chrome eklentisinin içinde üretilir; bize ait bir sunucu yok. Bu sayfada yol boyunca neyi ölçtüğümüzü, neyin tutmadığını ve neyin işe yaradığını anlatıyoruz. Kodun düzeni için: [ARCHITECTURE.md](ARCHITECTURE.md) (İngilizce).

## Kısaca

| | Önce | Şimdi |
|---|---|---|
| Altyazısız videoda Türkçe, İngilizce cümleden ne kadar sonra başlıyor | 11,2 sn | aynı anda; 100 klibin 99'u 0,3 sn içinde |
| Videodaki kelimelerin ne kadarı Türkçe duyuluyor, 12 deneme videosu | %87, en kötü video %0 | %99,5, en kötü video %94 |
| Türkçe seste yanlış okunan kelime, 40 cümle | %2,7 | %0,2 |
| Eklenti sürecinin belleği, en yüksek anında | 2,8 GB | 0,7 GB |
| Eklenti ve indirdiği dosyalar | en büyük hâlinde 1.061 MB | 306 MB |

Hepsi tek bir dizüstü bilgisayarda ölçüldü: Intel i5-10300H, 8 GB bellek, 4 GB'lık GeForce GTX 1650. Son tam test 29 Aralık 2026 gecesi yapıldı; dinleme ve çeviri için ücretsiz bulut servislerini kullandı. Yalnız bilgisayarla çalışan biçim henüz tam testten geçmedi. "Aynı anda" derken altyazının ya da tanıyıcının verdiği zamanı esas alıyoruz, onların da kendi hatası var. Öbür eksikler [aşağıda](#hâlâ-zayıf-olan-yerler).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/muh-kapsam-tr-koyu.svg">
  <img src="images/muh-kapsam-tr-acik.svg" width="900" alt="12 videoda İngilizce kelimelerin Türkçe duyulan payı. İlk motor: 11 videoda yüzde 85 ile 100 arası, hızlı ürün incelemesinde 0. Son tam test, iki turun kötüsü: on videoda yüzde 100, sokak röportajında 99, yayın kaydında 94.">
</picture>

## Nasıl karar verdik

Hep aynı 12 videoyu gerçek bir Chrome'da, gerçek zamanlı, ikişer dakika oynatıyoruz: konuşma, ders, haber, podcast, sokak röportajı, hızlı bir ürün incelemesi. Set iki kez koşuyor, çünkü aynı video bir turda %78, ötekinde %97 alabiliyordu.

Her değişiklik için iki kural geçerli. Hiçbir şey tek bir videoya göre ayarlanmaz. Bir değişiklik ancak setin tamamı kötüleşmiyorsa kalır. Hedefler çatışırsa sıra belli: görüntüyle aynı anda olmak, anlamın tamamı, her kelime, doğal hız.

## 1. On bir saniye geriden

**Sorun.** Türkçede yüklem sonda. İngilizce cümle bitmeden iyi çevrilemez, yani canlı dinleyen bir dublaj beklemek zorunda.

**Ölçüm.** Türkçe, İngilizceden 11,2 saniye sonra geliyordu (ortanca). Oysa modellerin bir parça için harcadığı süre 1,4 saniye kadardı. Vakit hesaba değil, beklemeye gidiyordu.

**Tutmayan.** Parçaları küçültünce gecikme 5,5 saniyeye indi, ama video sürenin %47'sinde yavaş oynadı. Yayın sırasında canlı yazılan altyazılar da konuşmanın 3,5 ile 6,1 saniye gerisinden geliyor ve bu fark her cümlede değişiyor. Hepsini aynı miktarda kaydırınca Türkçe kimi yerde erken, kimi yerde geç kaldı.

**Tutan.** YouTube'un oynatıcısı önündeki 30-40 saniyenin sesini zaten indirmiş oluyor. Oynatıcı her parçayı tarayıcıya verirken bir kopyasını alıyor, kesin zamanını WebM ya da MP4 dosyasının içinden okuyor, daha duyulmadan yazıya çeviriyoruz. Fazladan bir şey indirmiyoruz. ([`yt-mse.js`](../extension/yt-mse.js))

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/muh-gecikme-tr-koyu.svg">
  <img src="images/muh-gecikme-tr-acik.svg" width="900" alt="Türkçe, İngilizce cümle başladıktan ne kadar sonra başlıyor: cümlenin bitmesi beklenince 11,2 saniye, küçük parçalar ve yavaşlayan videoyla 5,5 saniye, ses önden okununca aynı anda.">
</picture>

**Sonra yine bozuldu.** Aynı sekmede reklamların, önceki videonun ve sıradaki Shorts'un sesi de duruyor. Kuralımız "en uzununu al" idi. Bir denemede video değişince motor 20 saniyelik bir reklamı okudu, yeni videonun ilk 16 saniyesi Türkçesiz geçti. Artık her sesi, uzunluğuna bakıp ait olduğu videoyla eşliyoruz. YouTube bu uzunluğu milisaniyesine kadar yazıyor, ses dosyasında da aynı sayı var: örneğin ikisinde de 489,281 saniye. Canlı yayının uzunluğu olmadığı için orada oynatıcıya bağlı olan sesi alıyoruz.

## 2. Türkçesi daha uzun sürüyor

**Sorun.** İlk denemede cümlelerin %85'inden fazlası ancak hızlandırılınca yerine sığdı. Hızlı sohbette 1,3 kat bile yetmedi.

**Ölçüm.** İlk motor, birkaç videoya bakarak oluşmuş eşiklerle çalışıyordu. Hızlı ürün incelemesinde hiçbir cümleyi zamanında hazırlayamadı: %0.

**Tutan.** Motoru eşikler yerine kurallarla baştan yazdık ([`dub-engine.js`](../engine/dub-engine.js)). Her cümlenin tek bir sonu var: ya çalar, ya sonrakine katılır, ya da nedeni kaydedilip atlanır. Motor bir cümlenin bu bilgisayarda kaça mal olduğunu ölçer, tahminini her cümlede düzeltir. Yetişmeyecek cümleye emek harcamaz, metnini sonrakine ekler.

Türkçe sığmazsa şunları sırayla dener; en az fark edilen önce gelir:

1. Cümlenin önündeki sessizlikten en çok 0,3 saniye alıp erken başlar.
2. En çok 1,2 kat hızlı konuşur.
3. Videoyu yumuşakça, en çok %15 yavaşlatır.
4. Metni kısaltır.
5. Sonraki cümleyle birleştirir.

**Tutmayan.** Ölçene kadar iyi görünen üç fikir:

| Fikir | Sonuç |
|---|---|
| Tahmin "yetişmez" dese de cümleyi dene | Yavaş bir bilgisayarın benzetiminde duyulan kelimeler %83,6'dan %77,6'ya düştü |
| Baştaki beklemeyi kısalt: büyük dinleme modelini sonra, video oynarken yükle | Yükleme canlı işin önünü kesti. Haber videosunda kelimelerin yalnız %48'i duyuldu |
| Sığmayanı bir dil modeline kısalttır | Taşma 30,8 saniyeden 2,1'e indi, ama anlam puanı 100 üzerinden 7,2 düştü. Daha temkinli sürüm de 3,5 kaybettirdi |

## 3. Modelden gelmeyen 2,8 GB

**Sorun.** Türkçe açıkken eklenti 3 GB'a yakın bellek kullanıyordu. 8 GB'lık bir bilgisayar için çok fazla.

**İlk tahmin.** Ses modelinin 200 MB ağırlığı var. Bunlar model dosyasının içindeyken önce WebAssembly belleğine kopyalanıyor, o bellek de bir daha küçülmüyor. Ağırlıkları ayrı dosyalara aldık, artık doğrudan ekran kartına gidiyorlar. Bu değişiklik kaldı, ama tepe yine 2,8 GB'tı.

**Ölçüm.** Ölçerimiz iki saniyede bir baktığı için sıçramayı kaçırıyordu. Bir başkası motorun işçilerine bağlanıyor, motoru takıyordu. Üçüncüsü sürece dışarıdan, saniyede beş kez kadar bakıyor ve hangi modelin ne zaman yüklendiğini de yazıyor.

**Neden.** Konuşmayı algılayan ve konuşanı tanıyan iki küçük model yalnız işlemcide çalışıyor. Ama ekran kartı için yapılmış 29 MB'lık çalıştırıcıyla yükleniyorlardı. Chrome bu çalıştırıcıyı yükledikten hemen sonra bir kez daha derliyordu; belleği yiyen buydu.

**Tutan.** İki dosyada birer satır değişti: ikisi de artık yalnız işlemci için olan küçük çalıştırıcıyı yüklüyor. Aynı video ve aynı ayarlarla tepe 2.808 MB'tan 670 MB'a indi. İki modelin çıktısı eskisiyle aynı, algılayan model yaklaşık iki kat hızlı.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/muh-bellek-tr-koyu.svg">
  <img src="images/muh-bellek-tr-acik.svg" width="900" alt="Eklenti sürecinin belleği, 35 saniye boyunca. Önce: iki küçük model yüklenince 2,8 GB'a çıkıyor, 2,2 GB'ta kalıyor. Sonra: 0,7 GB'ın altında kalıyor.">
</picture>

**Açık.** Sonraki iki denemede tepe 640 ve 710 MB oldu. Biri ise 1.520 MB'a çıkıp 691'e indi; nedenini bulamadık.

## 4. Bir sayının biçimi

**8 bitlik ses.** İlk Türkçe sesimizin ağırlıkları 8 bitti. Çalıştırıcıda bu işlemlerin ekran kartı karşılığı yoktu; iş işlemciye düşüyor, ses gerçek zamanın ancak 1,4 katı hızla üretiliyordu. Ağırlıkları açan bir dönüştürücü yazdık, aynı ses 18,9 kata çıktı.

**16 bitlik ses.** Şimdiki sesin ağırlıkları 16 bit. GTX 900 ve 1000 serisi gibi eski kartlar bunlarla hesap yapamıyor; aynı ağırlıkların 32 bitlik hâli ise 401 MB daha demek. Bunun yerine 1,4 MB daha indiriyoruz: ağın ağırlıksız 32 bitlik hâli ve bir harita. Tarayıcı 16 bitlik dosyayı okurken [`f16-buyut.js`](../engine/f16-buyut.js) her sayıyı genişletip haritadaki yerine yazıyor. Sonucun özeti, önceden dönüştürülmüş dosyanınkiyle aynı.

**Nasıl denedik.** Chrome'u bir geliştirici anahtarıyla açınca kendi kartımız için de "16 bit yok" diyor. Bu durumda kurulumdan ilk Türkçe cümleye kadar her şey çalıştı; 1.0.0 ise "Hazır" deyip başlamıyordu. Gerçek bir GTX 900 ya da 1000'de hâlâ çalıştırılmadı. Bu yol yakında daha çok kişiye gerekecek: Google, sürücü çökmesi yüzünden Chrome 161'de Windows'taki bütün AMD kartlarda 16 bit desteğini kapatıyor ([değişiklik](https://github.com/google/dawn/commit/d13cac883b)).

## 5. Yarışmayla seçilen, sonra değiştirilen parçalar

Bir işe aday olan modelleri aynı malzemeyle denedik.

| İş | Deneme | Sonuç |
|---|---|---|
| Ses | 40 cümle bir tanıyıcıyla denetlendi, sonra kör dinleme yapıldı | Supertonic 3 ilk sesimizi 7'ye 2 yendi. Onun kadar az hata yapan başka bir model ona 9'a 1 kaybetti; demek ki ses yalnız hata sayısıyla seçilmiyor |
| Dinleme | 8 video, 100 kelimede yanlış | Bulutta Whisper large 5,2, Whisper small 6,1, tinyasr 8,9, eski Moonshine düzenimiz 17,3. tinyasr'ı aldık: 33 MB kadar, ekran kartı da istemiyor. Whisper small tarayıcıda belleği üçe katladı (0,7'den 2,1 GB'a), o yüzden almadık |
| Çeviri | 72 cümle; puanı, çevirinin kime ait olduğunu bilmeyen yapay zekâ hakemleri verdi | Gemini 3 Flash 90,9, DeepL 88,0, Chrome 75,8. Kendi bilgisayarımızda çalışan en iyi küçük model 80,5 aldı, ama 15 cümle için iki dakika istedi |

Çoğu, geldiği hâliyle işimize uymadı:

| Parça | Ne yaptık |
|---|---|
| Supertonic 3 | Python kodunu tarayıcı için yeniden yazdık, ağırlıklarını dönüştürdük. Önüne sayıları ve kısaltmaları yazıya çeviren bir adım koyduk: 8 zor cümlenin bu adım olmadan 3'ünü yanlış okuyordu, adımla hiçbirini |
| WeSpeaker | Verdiği ses izini aldık. Üstündeki takip ve sınıflandırıcı bizim (sonraki bölüm) |
| CMU Pronouncing Dictionary | 126 bin İngilizce kelimeyi Türkçe harflerle yazdık; "Manchester City" artık "mençestır siti" diye okunuyor |
| QuickMT | Kendi çevirmeni olmayan tarayıcılar için (Brave). Tarayıcıda çalışan sürümü yoktu; motorunu biz yazdık. 240 cümlelik kör denemede Chrome'unkiyle aynı düzeyde (72,9'a 72,1), işlemcide cümle başına 0,2 saniye |
| Chrome'un çevirmeni | Ona bütün cümle verdik. Cümlenin ortasında biten klipler %17 dolayından %4-8'e indi |

## 6. Bir kişiye bir ses

İlk sürüm sesi her cümlede yeniden seçiyordu. Sesli kitap kayıtlarından kurduğumuz 44 konuşmada bir kişiye ortalama 2,06 ses düştü; 88 kişinin yalnız 14'ü baştan sona aynı sesle konuştu.

Artık ses cümleye değil kişiye ait ([`speakers.js`](../engine/speakers.js)). Yeni kanıt geldikçe cümleler yeniden gruplanıyor, kısa bir cümle yeni bir kişi oluşturamıyor, verilen ses ancak güçlü bir kanıtla değişiyor. Aynı denemede kişi başına 1,08-1,09 ses düştü, 88 kişinin 80-81'i tek sesle kaldı.

Kadın sesi mi erkek sesi mi sorusuna, sesli kitaplardan öğrenmiş bir sınıflandırıcı karar veriyordu. Kısa YouTube kesitlerinde %64 doğru bildi. YouTube röportajlarıyla da eğitince %92,4'e, küçük bir sinir ağıyla %97,0'a çıktı. Sesin perdesini eklemek kısa kesitlerde 3 puan kazandırdı, ama gerçek videolarda heyecanlı erkekleri kadın sandı; o yüzden koymadık.

## 7. Hak bitince ya da ekran kartı çökünce

Ücretsiz bir bulut servisi bağlarsan Dubmotion hibrit çalışır: önce servis, olmazsa bilgisayarın. Cevap 1,2 ile 2,5 saniye içinde gelmezse sıradaki servise de sorulur. En çok 3,5 saniye sonra cümleyi bilgisayarındaki çevirmen alır.

**En yüksek puan her zaman en iyi seçim değil.** Gemini Flash-Lite, DeepL'den biraz yüksek puan almıştı. Altyazısız videolardan alınan 72 gerçek istekte DeepL hiç hata vermedi, Flash-Lite 39 denemenin 14'ünde verdi. Vaktin dar olduğu yerde önce DeepL'e soruyoruz.

**Hakların nasıl yenilendiğini ölçmek gerekti.** Groq bir yenilenme süresi bildiriyor. Biz bunu "bu kadar bekle" diye okuyorduk, bu da bir günü bulabiliyordu. 100 isteğin 51'i dururken süre 11 saat 45 dakikaydı, yani 49 kere 14,4 dakika: hakkın tamamının dolacağı an. Demek ki 14,4 dakikada bir istek geri geliyor; artık o kadar bekliyoruz. Cloudflare'in belgesinde hak gece yarısı (UTC) yenilenir yazıyor. Bir saatten fazla geçtiği hâlde bizi yine geri çevirdi, nedenini bilmiyoruz.

**Ses kendini bir kez onarıyor.** Bir video Türkçe sürerken Chrome'un ekran kartı sürecini kapattık. Motor sesi yeniden kurdu, Türkçe 20 saniye kadar sonra geri geldi. İkinci kez kapatınca izleyene durum bildirildi ve "Yeniden başlat" düğmesi çıktı.

## 8. Bizi yanıltan testler

- **Hiç yaşanmamış bir çökme.** Ekran kartı için yazdığımız ilk test geçti. Meğer Chrome'un çökertme sayfası otomatik tarayıcıda açılmıyormuş, yani çöken bir şey yokmuş. Test artık gerçek süreci kapatıyor, numarasını önce ve sonra yazıyor.
- **Kör noktası olan bir puan.** Puanımız yalnız motorun bildiği cümleleri sayıyordu. Cümle olamadan kaybolan kelimeler görünmüyordu: altyazısız videolarda konuşmanın %2-4'ü, bulutla dinlenen bir turda %6,2'si. Artık tanıyıcının ham kelimelerinden de sayıyoruz.
- **Yavaş sanılan bir model.** Geliştirme sunucumuz deneme tarayıcısının dosyalarını izlerken bir işlemci çekirdeğini dolduruyormuş. Whisper bu yüzden yavaş görünüyordu.
- **Bir yarış.** Chrome her eklentiye tek bir gizli sayfa izni veriyor. Sayfa önden yüklenirken düğmeye basılırsa ikisi de o sayfayı istiyor, dublaj bazen başlamıyordu. Yeni test 0 ile 100 ms arayla iki istek gönderiyor. Eski paketler kalıyor, şimdiki geçiyor.

## Hâlâ zayıf olan yerler

- **Tek bilgisayar.** İşlemciyle gelen ekran kartları ve eski kartlar ölçülmedi.
- **Küçük denemeler.** 12 video, dinleme için 8 video, çeviri için 72 cümle. Kör dinlemeyi bir kişi yaptı. Çeviriyi puanlayanlar yapay zekâ modelleriydi.
- **Yalnız bilgisayarla çalışma.** Kısa bir denemede altı videonun dördü %100 aldı. Bilgisayar meşgulken bir vlog %69'da kaldı, bir oturum da ilk seferde başlamadı.
- **En yeni değişiklikler.** Bellek, eski kartlar ve onarım (1.0.1 sürümü) kısa canlı denemelerden geçti, tam testten geçmedi.
- **Aynı anda olmanın bedeli.** Son tam testte video sürenin %13-15'inde yavaşladı. Türkçe başlamadan önce görüntü 8-9 saniye bekledi (ortanca), en çok 15.
- **Chrome'un çevirisi.** Yarışmamızda cümlelerinin %31'inde ciddi bir hata vardı.

## Baştan başlasak

- Belleği ilk haftadan izlerdik. 1.0.0 sürümü 2,8 GB'lık tepeyle yayınlandı.
- Kaybolan kelimeleri en baştan tanıyıcının ham çıktısından sayardık.
- İnsanların izlediği gibi denerdik: tek sekme, çok video, arada reklamlar. Setimiz her videoyu yeni açılmış bir tarayıcıda oynattığı için 1. bölümdeki yanlış sesi yakalayamazdı.
- Her arıza testine, arızanın gerçekten yaşandığını kanıtlatırdık.
- Eski ekran kartını taklit etmenin yolunu kodu yazmadan önce arardık.
