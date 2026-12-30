# Dubmotion

**Altyazı okuma, Türkçe dinle.**

Dubmotion, İngilizce YouTube videolarını izlerken konuşmaları Türkçe seslendiren ücretsiz bir Chrome eklentisi. Oynatıcıdaki "Türkçe" düğmesine basarsın, kısa bir hazırlıktan sonra Türkçe ses başlar. Ses kendi bilgisayarında üretilir.

Chrome Web Mağazası'nda yakında · [Sorun bildir](https://github.com/cebersaban44-rgb/dubmotion/issues/new/choose) · [English](README.md)

## Bir bakışta

| | |
|---|---|
| **Kime göre** | İngilizce videoları altyazı okumadan izlemek isteyenlere |
| **Diller** | İngilizceden Türkçeye. Diğer kaynak diller deneme aşamasında |
| **Gerekenler** | Windows, Chrome 138 ya da üstü, 6 GB bellek, yeterli bir ekran kartı |
| **Boyut** | Ses ve dil modelleri dahil yaklaşık 250 MB |
| **Ücret ve hesap** | Yok |
| **Dışarı giden veri** | Bulut servisi eklemezsen videonun sesi ve metni bilgisayarından çıkmaz |

## Neler yapar

- Konuşanlara farklı sesler verir ve cümleleri görüntüyle aynı anda söyler.
- Orijinal sesi kısar. Ne kadar kısılacağını oynatıcıdan seçersin.
- İstersen Türkçe altyazı da gösterir. Boyunu seçer, yerini sürükleyerek değiştirirsin.
- Shorts'ta ve canlı yayında da çalışır. Canlı yayını yaklaşık 30 saniye geriden izlersin.
- İstersen seçtiğin kanallarda kendiliğinden başlar.

## Neyi iyi yapmaz

- Çeviri hata yapar; deyimlerde ve özel adlarda daha sık.
- Kalabalık sohbetlerde konuşanların sesleri karışabilir.
- Türkçe cümle uzun gelirse video kısa süreliğine en çok %15 yavaşlar.
- Şarkıları seslendirmez.
- Ekran kartı yetmeyen bilgisayarda ses yerine Türkçe altyazı gösterir.
- Yalnız YouTube'da çalışır.

## YouTube'un kendi dublajı varken neden?

YouTube'un otomatik dublajı İngilizceden 20 dile çeviriyor; Türkçe bu listede yok ([YouTube Yardım](https://support.google.com/youtube/answer/15569972), 30 Aralık 2026). Bazı kanallar kendi Türkçe ses kaydını ekliyor. Videoda böyle bir kayıt varsa Dubmotion önce onu açmayı önerir.

## Nasıl çalışır

1. **Dinler.** Videonun altyazısı varsa onu okur, yoksa oynatıcının önden indirdiği sesi yazıya çevirir.
2. **Çevirir.** Chrome'un kendi çevirmenini kullanır. İstersen kendi anahtarınla Groq, DeepL, Gemini ya da Cloudflare bağlarsın.
3. **Söyler.** Türkçe sesi ekran kartında üretir ve cümleyi konuşmayla aynı ana yerleştirir.

Ayrıntısı: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (İngilizce).

## Gizlilik

Dubmotion'ın sunucusu yok; kullanım bilgisi toplamaz. Bir servis bağlarsan yalnız o servisin işi için gerekenler, bağlarken onayladığın kadarıyla, o servise gider. Tamamı: [PRIVACY.tr.md](PRIVACY.tr.md).

## Kaynaktan derlemek

Node.js 24 gerekir.

```
npm ci
npm run build -- --local
```

Ses ve dil modelleri henüz yayınlanmadı; şimdilik kaynaktan derlenen sürümde Türkçe ses olmaz.

Sonra `chrome://extensions` sayfasında geliştirici modunu aç ve `dist/extension` klasörünü yükle. Katkı için: [CONTRIBUTING.tr.md](CONTRIBUTING.tr.md).

## Yardım

Soru ve öneriler için [SUPPORT.tr.md](SUPPORT.tr.md), güvenlik açıkları için [SECURITY.md](SECURITY.md).

## Lisans

Kodun lisansı, seçimine göre [MIT](LICENSE-MIT) ya da [Apache-2.0](LICENSE-APACHE). **Modeller kendi lisanslarıyla gelir.** Türkçe sesi üreten Supertonic 3'ün lisansı (BigScience Open RAIL-M) bazı kullanımları yasaklar. Liste: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Dubmotion bağımsız bir projedir; YouTube ve Google ile bağlantısı yoktur. Duyduğun Türkçe ses yapay olarak üretilir.
