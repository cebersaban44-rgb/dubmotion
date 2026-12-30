# Dubmotion'a katkı

*English: [CONTRIBUTING.md](CONTRIBUTING.md).*

Yardımın için teşekkürler. Kayıtları, tartışmaları ve değişiklik isteklerini (pull request) Türkçe ya da İngilizce yazabilirsin. Commit mesajları İngilizcedir. Koddaki açıklamalar bugün Türkçe; yenileri iki dilden biriyle olabilir.

## Nasıl yardım edebilirsin?

- **Dinle, kulağa yanlış geleni söyle.** En çok bu işe yarar, kod da gerekmez: [çeviri formu](https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=translation.yml).
- **Kendi ekran kartında dene.** Kartının adını, **Ayarlar › Yardım** bölümündeki bilgisayar denemesinin ne dediğini ve sesin yetişip yetişmediğini [Tartışmalar](https://github.com/cebersaban44-rgb/dubmotion/discussions) bölümüne yaz.
- **Hata bildir:** **Ayarlar › Yardım › Sorun bildir** ya da [hata formu](https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=bug.yml).
- **Güvenlik sorunları** gizli bildirilir: [SECURITY.md](SECURITY.md).

## Önce konuşalım, sonra kod yaz

- Yazım hatası, metin ya da küçük bir hata düzeltmesi için **doğrudan değişiklik isteği aç**.
- Başka her şey için **önce bir [öneri](https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=idea.yml) aç**: yeni özellik ya da dil, başka model ya da servis, zamanlama ve seslerde değişiklik. Nasıl yapılacağında anlaşana kadar bekle. Hiç konuşulmamış büyük bir istek, nedeni yazılarak kapatılabilir.

## Burada önemli olan kurallar

1. **Önce görüntüyle aynı anda olması.** Sonra anlamın tamamı, sonra her sözcük, sonra doğal hız. Birini iyileştiren değişiklik, ondan önce geleni bozmamalı.
2. **Tek videoya ya da kanala özel kural yok.** Bir videodaki sorun, hepsinde yanlış olan bir kuralı gösterir. O kuralı düzelt ve farklı türde videolarda dene: kameraya konuşan biri, söyleşi, haber, belgesel, Short.
3. **Hiç anahtar olmadan da çalışır.** Bulut servisleri ektir. Biri durursa dublaj sürer.
4. **Sessizce durmaz.** İzleyene ne olduğu ve ne yapacağı tek cümleyle, teknik sözcük kullanmadan söylenir.
5. **Kullanıcı seçmedikçe bilgisayardan hiçbir şey çıkmaz.** Yeni bir adres ya da izin, aynı istekte [PRIVACY.tr.md](PRIVACY.tr.md) dosyasını da değiştirir.
6. **Kaydetme yok.** Dubmotion video, ses ya da dublaj indirmez, dışa aktarmaz; bunu ekleyen istekler kabul edilmez.

## Kurulum

Chrome, Node.js 24, 8 GB bellek ve yeterli bir ekran kartı gerekir.

```
npm ci
npm run build   # dist/extension klasörünü yapar
```

`chrome://extensions` sayfasında **Geliştirici modu**nu aç, **Paketlenmemiş öğe yükle**ye bas ve `dist/extension` klasörünü seç. Kurulumda ses ve dil modellerini mağazadaki sürüm gibi [Hugging Face](https://huggingface.co/dubmotion/dubmotion-models)'ten indirir, yaklaşık 255 MB ([ayrıntısı](docs/MODELS.md), İngilizce). Aşağıdaki testler model istemez. İlk okunacak belge: [parçalar birlikte nasıl çalışıyor](docs/ARCHITECTURE.md) (İngilizce). Değişiklikten sonra yeniden derle ve eklentinin kartındaki yenile okuna bas.

```
npm run check          # dosyalarda özel bir şey yok, sürümler tutuyor
npm test               # model gerektirmeyen kurallar: dil seçimi, doğru videonun sesi, sarma, servisler
```

| Klasör | İçinde ne var |
|---|---|
| `extension/` | Pakete olduğu gibi girenler: manifest, servis çalışanı, YouTube sayfasındaki betikler, ayar ve karşılama sayfaları |
| `engine/` | Dinleme, çeviri, konuşma ve zamanlama. Derlenir |
| `vendor/` | Başkalarının değiştirmeden dağıttığımız kodu, lisansıyla |
| `tools/` | Derleme, denetimler, sürüm |
| `tests/` | Tarayıcı gerektirmeyen testler |
| `docs/` | Parçaların birbiriyle nasıl konuştuğu, sürümler, modeller |
| `site/`, `docs/images/` | Web sitesi ve README'nin çizimleri. Burada henüz olmayan betiklerle üretiliyorlar; orada bir değişiklik için lütfen kayıt aç |

## Değişiklik istekleri

- `main` dalına aç. Her biri tek bir değişiklik olsun, okunabilecek kadar küçük olsun.
- Nasıl denediğini yaz: hangi videolar, hangi ekran kartı, anahtarlı mı anahtarsız mı.
- Yazarı sensin. Yapay zekâ araçları kullanabilirsin, ama her satırı okumuş, açıklayabilir ve kendin denemiş olmalısın.
- Anahtar, model, ses kaydı ya da başkasının videosunu ekleme. `npm run check` bunları arar.
- Kullanıcının gördüğü metinler Türkçe ve İngilizcedir. Yalnız birini yazdıysan belirt.
- Kullanıcı farkı görecekse `CHANGELOG.md` ve `CHANGELOG.tr.md` dosyalarında **Unreleased / Yayınlanmadı** yazan sürümün altına bir satır ekle.

Değişikliği proje sahibi inceler, düzeltme isteyebilir ve denetimler geçince birleştirir. İlk isteğinde GitHub, denetimleri başlatmak için proje sahibini bekler.

### Kütüphaneler ve modeller

Yeni kütüphanenin lisansı MIT / Apache-2.0 bir projede kullanılmaya izin vermeli (MIT, BSD, ISC, Apache-2.0; dosyaları değişmeden kalacaksa MPL-2.0). Yeni model yeniden dağıtılabilmeli ve [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) dosyasına yazılmalı. Yalnız ticari olmayan kullanıma açık modeller kabul edilmez. Modeller nasıl yayınlanır: [docs/MODELS.md](docs/MODELS.md).

## Lisans

Dubmotion'ın kodu, senin seçimine göre MIT ya da Apache-2.0 lisanslıdır. Aksini belirtmezsen gönderdiğin katkı da ek şart olmadan aynı lisansla yayınlanır.

Katılarak [davranış kurallarını](CODE_OF_CONDUCT.md) kabul etmiş olursun.
