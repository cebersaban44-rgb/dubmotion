# Değişiklik listesi

Dubmotion'da fark edeceğin değişiklikler. English: [CHANGELOG.md](CHANGELOG.md).

Biçim [Keep a Changelog](https://keepachangelog.com/tr-TR/1.1.0/), sürüm numaraları [Semantic Versioning](https://semver.org/lang/tr/) düzenindedir. Her sürümü Chrome Web Mağazası'na çıkmadan önce Google inceler; bu genellikle birkaç gün sürer. Bu yüzden buradaki son sürüm sana henüz gelmemiş olabilir. Sendeki sürüm **Ayarlar › Yardım** bölümünde yazar.

## [1.0.2] - Yayınlanmadı

### Düzeltilenler

- 1.0.1'de Dubmotion konuşanları birbirinden ayıramıyordu: erkek konuşmacıya kadın sesi verilebiliyor, birkaç kişinin konuştuğu videolarda herkes aynı sesle konuşuyordu. Artık herkes yine kendi sesiyle konuşuyor.
- Video alkış, müzik ya da sessizlikle başlıyorsa ses rastgele seçilip yanlış kalabiliyordu. Artık ilk sözler duyulunca doğru ses veriliyor.

## [1.0.1] - 2026-12-31

### Düzeltilenler

- Yeni video artık önceki videonun ya da reklamın sözleriyle başlamıyor.
- Chrome'u yeni açıp düğmeye hemen basınca ara sıra çıkan "Türkçe başlatılamadı" artık çıkmıyor.
- Kurulumun sonundaki **İlk videoyu Türkçe izle** düğmesi, YouTube sayfayı kendiliğinden yenilediğinde de Türkçeyi başlatıyor.
- Düğmeye video dururken basarsan artık Türkçenin hazırlandığını görüyorsun. Oynat'a basarsan video, Türkçesi hazır olunca başlar. Beklemek istemezsen oynat'a bir kez daha bas.
- Sekmeyi Chrome'da susturunca artık Türkçe ses de susuyor. Sayfayı yenileyince ya da sayfadan ayrılınca duruyor.
- Türkçe ses video ortasında bozulursa Dubmotion onu bir kez kendisi onarıyor. Olmazsa bunu söylüyor ve **Yeniden başlat** düğmesini gösteriyor. Eskiden düğme "açık" yazarken ses gelmeyebiliyordu.
- Düğmedeki ipucu artık sende gerçekten geçerli olan kısayolu gösteriyor; kısayolun yoksa hiçbir şey yazmıyor.
- Bulut servislerini kapatmak ya da bir anahtarı silmek artık o anda geçerli oluyor, video sürerken de: başka hiçbir şey gönderilmiyor, işin kalanını bilgisayarın yapıyor.
- Çeviri servisine artık yalnız videonun adı gidiyor, sayfaya ait başka bir şey gitmiyor. Eskiden YouTube'da aradığın sözler de gidebiliyordu.

### Değişenler

- Ses ve dil dosyaları artık eklentinin içinde değil. Kurulumda bir kez iniyor, yaklaşık 255 MB. Dubmotion'ı zaten kullanıyorsan bu, güncellemeden sonra kendiliğinden olur: "Ses dosyaları yenileniyor" yazısını ve yüzdeyi görürsün, ayarların ve anahtarların olduğu gibi durur. Bu sırada düğmeye basarsan Türkçe, dosyalar inince başlar. Bundan sonraki güncellemeler küçük olacak.
- Bir servis anahtarını artık kabul etmiyorsa Dubmotion bunu bir kez söylüyor; Türkçe sürüyor.
- Dubmotion çok daha az bellek kullanıyor.
- Dubmotion artık Brave'de ve kendi çevirmeninin kullanılamadığını bildiren Chrome'da da anahtarsız çalışıyor: kurulumda yaklaşık 200 MB'lık bir çeviri modeli de iniyor. Kör denememizde Chrome'un çevirmeniyle aynı düzeyde çıktı. Microsoft Edge'i de denedik, orada başka bir şey gerekmiyor.
- Olağan ses ekran kartında çalışmazsa Dubmotion kendiliğinden eski kartların sesine geçiyor.
- Türkçe ses artık GTX 900 ve 1000 serisi gibi eski ekran kartlarında da çalışmalı; bu kartlarda önceden yalnız altyazı vardı. Böyle bir kartta henüz deneyemedik. Sende varsa [nasıl gittiğini yaz](https://github.com/cebersaban44-rgb/dubmotion/discussions).
- Kurulum artık çeviriyi kimin yapacağını soruyor: **Hibrit**, yani önce ücretsiz bir bulut servisi, sonra bilgisayarın; ya da yalnız bilgisayarın. Dört servisi de, ne iş yaptıklarını, ne kadarının ücretsiz olduğunu ve kendi denememizdeki sonuçlarını görüyorsun. Aynısı ayarlarda da var; "Daha iyi çeviri" bölümünün adı "Bulut servisleri" oldu.
- Sorun bildirirken ekleyebildiğin teknik kayda artık oynatma listelerin, aramaların ve seçtiğin kanallar girmiyor. Kaydı bir video Türkçe sürerken silersen geri gelmiyor.

### Eklenenler

- Güncellemeden sonra neyin yeni olduğu, pencerede ve ayarlarda bir kez gösteriliyor.
- İndirme durursa Dubmotion nedenini söylüyor (bağlantı yok, site yanıt vermiyor, diskte yer yok), inen kısmı saklıyor ve kendiliğinden sürdürüyor.
- Sorunu artık e-postayla da bildirebilirsin. E-posta kendi uygulamanda açılır, sen göndermeden hiçbir şey gitmez.
- Dubmotion'ı kaldırınca Chrome bir sayfa açıyor; istersen neyin ters gittiğini orada söyleyebilirsin. Adresinde yalnız sürüm numarası var.
- Dubmotion'ın artık bir [web sitesi](https://cebersaban44-rgb.github.io/dubmotion/) var.

### Güvenlik

- Eklenti artık yalnız ekleyebildiğin dört servise ve ses ile dil dosyalarının geldiği Hugging Face'e bağlanabiliyor. Chrome başka her adresi engelliyor. Her dosya, eklentinin içindeki listeyle karşılaştırılıyor.
- Eklenti, YouTube sayfasından gelenlerin yalnız beklediği bölümlerini alıyor.

## [1.0.0] - 2026-12-30

Chrome Web Mağazası'ndaki ilk sürüm.

- **İzlerken Türkçe seslendirme.** Oynatıcıdaki "Türkçe" düğmesine ya da Alt+T'ye basarsın; kısa bir hazırlıktan sonra İngilizce video Türkçe konuşur. Ses kendi bilgisayarında üretilir. Hesap ve günlük sınır yok.
- **Görüntüyle aynı anda.** Her cümleyi, konuşanın söylediği yerde duyarsın. Türkçesi uzun gelirse video kısa süreliğine en çok %15 yavaşlar.
- **Farklı sesler.** Videodaki kişiler ayrı seslerle konuşur; istersen hepsi için tek ses seçersin.
- **Orijinal ses** Türkçe konuşulurken kısılır. Ne kadar kısılacağını oynatıcıdan seçersin.
- **Türkçe altyazı,** sesle birlikte ya da sesin yerine. Boyunu seçer, yerini sürükleyerek değiştirirsin. Ekran kartı sese yetmezse altyazı gösterilir.
- **Shorts ve canlı yayın.** Canlı yayını yaklaşık 30 saniye geriden izlersin.
- **Kendiliğinden başlama,** istersen: seçtiğin kanallarda ya da her videoda.
- **Video seslendirilmiyorsa kısa bir açıklama:** zaten Türkçedir, müziktir ya da dilini henüz çeviremiyoruzdur. Videonun kendi Türkçe sesi varsa önce onu açmayı önerir.
- **Bulut servisleri, yalnız istersen.** Groq, DeepL, Gemini ya da Cloudflare'i kendi anahtarınla bağlarsın. Anahtarlar bilgisayarında şifreli durur.
- **Başka diller, deneme aşamasında.** Rusça ve Ukraynaca bilgisayarında çalışır. İspanyolca, Almanca, Fransızca, İtalyanca, Portekizce ve Lehçe için dinleyen bir servis gerekir.
- Oynatıcı, ayarlar ve kurulum Türkçe ve İngilizcedir.
