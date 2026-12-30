# Gizlilik politikası

*English: [PRIVACY.md](PRIVACY.md).*

Son değişiklik: 30 Aralık 2026 (taslak, ilk sürümden önce).

Dubmotion, YouTube videolarını Türkçe seslendiren bir Chrome eklentisidir. Dinleme, çeviri ve konuşma sizin bilgisayarınızda yapılır. Hesap yok, kullanım istatistiği yok, bize ait bir sunucu yok: sizden bize hiçbir şey gelmez. İzlediğiniz şey, ancak kendi anahtarınızla bir bulut servisi bağlarsanız bilgisayarınızdan çıkar.

## Dubmotion ne zaman internete bağlanır?

| Ne zaman | Ne gider | Nereye |
|---|---|---|
| Kurulumda ve yeni paket eklediğinizde | Paketin dosyalarını isteyen bir istek. GitHub, her indirmede olduğu gibi IP adresinizi görür; hangi videoyu izlediğinizi bilemez | GitHub |
| Chrome'un Türkçe çeviri paketini indiren düğmeye bastığınızda | Paketi Chrome kendisi indirir | Google (Chrome üzerinden) |
| Altyazısı olan bir videoyu dublajladığınızda | Açık olan YouTube sayfasından o videonun altyazısı istenir; YouTube'un kendi oynatıcısı da aynısını yapar | YouTube |
| **Yalnız kendi anahtarınızla** | Aşağıdaki tabloya bakın | Bağladığınız servis |
| **Sorun bildir** bölümünde **GitHub'da gönder**i seçtiğinizde | Formda gördüğünüz metin. GitHub'da **Create** düğmesine basana kadar hiçbir şey gönderilmez. Oradaki kayıtları herkes görür | GitHub |

Başka hiçbir yere bağlanmaz.

### Kendinizin bağladığı bulut servisleri

Siz kendi anahtarınızı yapıştırana kadar hepsi kapalıdır; tek anahtarla yeniden kapatabilirsiniz.

| Servis | Video dublajlanırken ne alır |
|---|---|
| **Groq** | Videoda insan eliyle yazılmış altyazı yoksa videonun sesinden parçalar. Çeviriyi de o yapıyorsa: konuşmanın metni, önceki cümleler ve Türkçeleri, videonun adı |
| **DeepL** | Konuşmanın metni, önceki cümleler ve videonun adı |
| **Gemini** (Google) | Konuşmanın metni, önceki cümleler ve Türkçeleri, videonun adı |
| **Cloudflare** | Videoda insan eliyle yazılmış altyazı yoksa videonun sesinden parçalar |

- Giden ses videonun sesidir. Dubmotion mikrofonunuzu hiç kullanmaz.
- Anahtarınız yalnız ait olduğu servise gider: her istekte, anahtarı denediğinizde ve DeepL'de aylık hakkınızdan ne kaldığını sormak için.
- Servisler Dubmotion'dan videonun adresini ya da sizin adınızı almaz. Anahtarın kime ait olduğunu bilir ve IP adresinizi görürler.
- Her servisin kendi gizlilik politikası vardır. Bazı ücretsiz planlar, gönderdiklerinizin şirketin modellerini geliştirmek için kullanılmasına izin verir.

## Bilgisayarınızda ne durur?

Aşağıdakilerin hepsi Chrome'un bu eklentiye ayırdığı depoda kalır. YouTube dahil hiçbir site okuyamaz.

- **Ayarlarınız**, hep dublajlanmasını istediğiniz kanalların adları ve her servisi kullanmayı ne zaman kabul ettiğiniz.
- **Anahtarlarınız, şifreli.** Dubmotion'ın kendi sayfaları da yalnız son dört karakteri gösterir. Şifreyi açan değer aynı Chrome profilinde durur; yani anahtarlar ortada düz yazı olarak durmaz, ama bilgisayar hesabınızı yöneten ya da bu profilin kopyasını alan biri yine de ulaşabilir.
- Kalan hakkı göstermek için **sayaçlar**: her servisi ne kadar kullandığınız.
- **Dublajladığınız son beş videonun teknik kaydı:** videonun adresi ve adı, söylenenler ve çevirisi, zamanlamalar, hatalar, tarayıcı sürümünüz, belleğiniz ve işlemci sayınız. Kendiliğinden hiçbir yere gönderilmez. Dosya olarak kaydedip paylaşıp paylaşmamaya siz karar verirsiniz. Anahtarlarınız bu kayıtta yer almaz.
- **İnen paketler.**

Videonun sesi gerektiği sürece bellekte tutulur, kaydedilmez. Dubmotion video, ses ya da dublajı dosya olarak kaydedemez.

## Silmek

**Ayarlar › Gizlilik ve depolama** bölümünde her biri için ayrı düğme var: teknik kaydı sil, servis anahtarlarını sil, ayarları sıfırla (kanallarınız da silinir). Oradaki **Dubmotion'ı kaldır** ya da eklentiyi Chrome'dan kaldırmak, paketler dahil her şeyi siler.

## Bu izinleri neden istiyor?

| İzin | Neden |
|---|---|
| `www.youtube.com` | Kurulumda istenir. Düğmeyi eklemek, dublajladığınız videonun altyazısını ve sesini okumak, orijinal sesi kısmak |
| `github.com`, `release-assets.githubusercontent.com` | Paketleri indirmek |
| `api.groq.com`, `api-free.deepl.com`, `api.cloudflare.com` | Yalnız o servisi bağlarken istenir. Servise ulaşmak. Gemini izin gerektirmez |
| `offscreen` | Türkçe sesi arka planda üretip çalmak |
| `storage`, `unlimitedStorage` | Ayarlarınızı ve paketleri saklamak |
| `system.memory` | Bilgisayarınızın belleği yetiyor mu diye bakmak |

Dubmotion'ın bilgi kullanımı, Sınırlı Kullanım şartları dahil [Chrome Web Mağazası Kullanıcı Verileri Politikası](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)'na uyar. Veri satmayız, reklam için kullanmayız, kimseye okutmayız: elimizde hiç veri yok.

## Değişiklikler ve sorular

Bu metindeki değişiklikler [değişiklik listesinde](CHANGELOG.tr.md) yazar; [geçmişi](https://github.com/cebersaban44-rgb/dubmotion/commits/main/PRIVACY.tr.md) herkese açıktır. Sorularınızı [Tartışmalar](https://github.com/cebersaban44-rgb/dubmotion/discussions/categories/q-a) bölümünde sorabilirsiniz; özel bir konu için [gizli bildirim formunu](https://github.com/cebersaban44-rgb/dubmotion/security/advisories/new) kullanın.
