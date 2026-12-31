# Gizlilik politikası

*English: [PRIVACY.md](PRIVACY.md).*

Son değişiklik: 31 Aralık 2026.

Dubmotion, YouTube videolarını Türkçe seslendiren bir tarayıcı eklentisidir. Dinleme, çeviri ve konuşma senin bilgisayarında yapılır. Hesap yok, kullanım istatistiği yok, bize ait bir sunucu yok: sen bize yazmadıkça senden bize hiçbir şey gelmez. İzlediğin şey, ancak kendi anahtarınla bir bulut servisi bağlarsan bilgisayarından çıkar.

## Dubmotion ne zaman internete bağlanır?

| Ne zaman | Ne gider | Nereye |
|---|---|---|
| Kurulumda ve yeni ses ya da dil dosyası getiren bir güncellemeden sonra (1.0.1 sürümünden başlayarak). | Olağan bir dosya isteği: IP adresin, tarayıcının sürümü ve isteğin Dubmotion'dan geldiği. Senin ya da izlediğin videolar hakkında hiçbir şey gitmez, çerez de gitmez | Ses ve dil modellerinin yayınlandığı Hugging Face ([gizlilik politikası](https://huggingface.co/privacy)) |
| Tarayıcının Türkçe çeviri paketini indiren düğmeye bastığında | Paketi tarayıcı kendisi indirir | Tarayıcının üreticisi; Chrome'da Google |
| Altyazısı olan bir videoyu dublajladığında | Açık olan YouTube sayfasından o videonun altyazısı istenir; YouTube'un kendi oynatıcısı da aynısını yapar | YouTube |
| **Yalnız kendi anahtarınla** | Aşağıdaki tabloya bak | Bağladığın servis |
| **Sorun bildir** bölümünde **GitHub'da gönder**i seçtiğinde | Formda gördüğün metin. Form açılınca GitHub'a ulaşır, orada **Create** düğmesine basınca herkese açılır | GitHub |
| Orada **E-postayla gönder**i seçtiğinde | Kendi e-posta uygulamanda bir ileti açılır. İçinde neyin ters gittiği, notun, formda bıraktıysan videonun adresi, Dubmotion ve tarayıcı sürümün, ekran kartın ve belleğin yazar. Okur, istersen değiştirir, kendin gönderirsin | Gönderirsen bize. O zaman e-posta adresini de görürüz |
| Dubmotion'ı kaldırdığında (1.0.1 sürümünden başlayarak) | Tarayıcı bizim bir sayfamızı açar; istersen neyin ters gittiğini orada söyleyebilirsin. Adresinde Dubmotion'ın sürüm numarası vardır, başka hiçbir şey yoktur. Sayfa kendiliğinden bir şey göndermez | Sayfayı barındıran GitHub. Her site gibi IP adresini görür |

Başka hiçbir yere bağlanmaz.

### Kendinin bağladığı bulut servisleri

Sen kendi anahtarını yapıştırana kadar hepsi kapalıdır; tek ayarla yeniden kapatabilirsin.

| Servis | Video dublajlanırken ne alır |
|---|---|
| **Groq** | Dubmotion'ın kullanabildiği, insan eliyle yazılmış İngilizce altyazı yoksa videonun sesinden parçalar. Çeviriyi de o yapıyorsa: konuşmanın metni, önceki cümleler ve Türkçeleri, videonun adı |
| **DeepL** | Konuşmanın metni, önceki cümleler ve videonun adı |
| **Gemini** (Google) | Konuşmanın metni, önceki cümleler ve Türkçeleri, videonun adı |
| **Cloudflare** | Dubmotion'ın kullanabildiği, insan eliyle yazılmış İngilizce altyazı yoksa videonun sesinden parçalar |

- Giden ses videonun sesidir. Dubmotion mikrofonunu hiç kullanmaz.
- Anahtarın yalnız ait olduğu servise gider: her istekte, anahtarı denediğinde ve DeepL'de aylık hakkından ne kaldığını sormak için.
- Servisler Dubmotion'dan videonun adresini ya da senin adını almaz. Anahtarın kime ait olduğunu bilir ve IP adresini görürler.
- Her servisin kendi gizlilik politikası vardır. Bazı ücretsiz planlar, gönderdiklerinin şirketin modellerini geliştirmek için kullanılmasına izin verir.

## Bilgisayarında ne durur?

Aşağıdakilerin hepsi tarayıcının bu eklentiye ayırdığı depoda kalır. YouTube dahil hiçbir site okuyamaz.

- **Ayarların**, hep dublajlanmasını istediğin kanalların adları, her servisi kullanmayı ne zaman kabul ettiğin ve bilgisayarının ölçüm sonucu (ekran kartı, bellek, hız).
- **Anahtarların, şifreli.** Dubmotion'ın kendi sayfaları da yalnız son dört karakteri gösterir. Şifreyi açan değer aynı tarayıcı profilinde durur; yani anahtarlar ortada düz yazı olarak durmaz, ama bilgisayar hesabını yöneten ya da bu profilin kopyasını alan biri yine de ulaşabilir.
- Kalan hakkı göstermek için **sayaçlar**: her servisi ne kadar kullandığın.
- **Dublajladığın son beş videonun teknik kaydı:** videonun adresi ve adı, söylenenler ve çevirisi, zamanlamalar, hatalar, ayarların ve hangi servislerin bağlı olduğu, tarayıcı sürümün, ekran kartın, belleğin ve işlemci sayın. Kendiliğinden hiçbir yere gönderilmez. Bildirimine eklersen bilgisayarına dosya olarak iner ve ancak o dosyayı kendin iliştirirsen gider. Anahtarların bu kayıtta yer almaz.
- **Sayfalar için küçük notlar:** hangi ipuçlarını ve hangi yenilik haberini gördüğün.
- **Ses ve dil modelleri.** Kurulumda bir kez iner. 1.0.0 sürümünde eklentinin içinde geliyordu.

Videonun sesi gerektiği sürece bellekte tutulur, kaydedilmez. Dubmotion video, ses ya da dublajı dosya olarak kaydedemez.

## Silmek

**Ayarlar › Gizlilik ve depolama** bölümünde her biri için ayrı düğme var: teknik kaydı sil, servis anahtarlarını sil, ayarları sıfırla (kanalların da silinir). Oradaki **Dubmotion'ı kaldır** ya da eklentiyi tarayıcıdan kaldırmak, ses ve dil modelleri dahil her şeyi siler. Yalnız tarayıcının kendi çeviri paketi tarayıcıda kalır.

## Bu izinleri neden istiyor?

| İzin | Neden |
|---|---|
| `www.youtube.com` | Kurulumda istenir. Düğmeyi eklemek, dublajladığın videonun altyazısını ve sesini okumak, orijinal sesi kısmak |
| `api.groq.com`, `api-free.deepl.com`, `api.cloudflare.com` | Yalnız o servisi bağlarken istenir. Servise ulaşmak. Gemini izin gerektirmez |
| `offscreen` | Türkçe sesi arka planda üretip çalmak |
| `storage`, `unlimitedStorage` | Ayarlarını ve ses ve dil modellerini saklamak: yaklaşık 255 MB, kendi çevirmeni olmayan tarayıcıda (Brave) 454 MB |
| `system.memory` | Bilgisayarının belleği yetiyor mu diye bakmak |

Dubmotion'ın bilgi kullanımı, Sınırlı Kullanım şartları dahil [Chrome Web Mağazası Kullanıcı Verileri Politikası](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)'na uyar. Veri satmayız, reklam için kullanmayız, kimseye okutmayız: Dubmotion onu bize hiç vermez. E-postayla gönderdiklerini yalnız sana cevap vermek ve sorunu düzeltmek için kullanırız.

## Değişiklikler ve sorular

Bu metindeki değişiklikler [değişiklik listesinde](CHANGELOG.tr.md) yazar; [geçmişi](https://github.com/cebersaban44-rgb/dubmotion/commits/main/PRIVACY.tr.md) herkese açıktır. Sorularını [Tartışmalar](https://github.com/cebersaban44-rgb/dubmotion/discussions/categories/q-a) bölümünde sorabilirsin; özel bir konu için cebersaban44@gmail.com adresine yaz.
