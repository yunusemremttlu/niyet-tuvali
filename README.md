# Niyet Tuvali

Boş başlayan, söylediklerinle şekillenen kişisel web sayfası. Ne istediğini yazarsın ya da söylersin; yapay zekâ bir kutu önerir, tuvalde önizlemesini gösterir ve sorar: **"Saklayayım mı?"**

- **Canlı link:** _(yayınlayınca buraya ekle)_
- **Demo videosu:** _(YouTube linkini buraya ekle)_

| Boş tuval | Dolu tuval |
|---|---|
| ![Boş tuval](docs/bos-tuval.png) | ![Sekiz kutulu tuval](docs/dolu-tuval.png) |

| Önizleme ve onay | Telefon |
|---|---|
| ![Önizleme](docs/onizleme.png) | <img src="docs/telefon.png" width="260" alt="Telefonda tek sütun"> |

Görüntüler otomatik testten alındı; tarih ve hava durumu değerleri testte sabitlenmiş örnek verilerdir.

## Neler yapabiliyor?

- 10 kutu tipi: not, yapılacaklar, geri sayım, bağlantı, saat, hava durumu, grafik, sayaç, zamanlayıcı, haftalık program.
- **Eksik bilgiyi uydurmaz, sorar.** "Final sınavıma geri sayım koy" dersen "Hangi güne sayayım?" diye sorar; yanıtın ilk istekle birleşir.
- **Önizlemeyi konuşarak düzeltirsin.** Soru ekrandayken "daha büyük olsun" yazarsan öneri değişir, "evet" yazarsan saklanır.
- **Her kutu nasıl oluştuğunu hatırlar.** "Geçmiş" düğmesi kutuyu şekillendiren cümleleri gösterir ve önceki hâle döndürür.
- Sesli giriş (Web Speech API, destekleyen tarayıcılarda), klavyeyle taşıma (ok tuşları) ve boyutlandırma (Shift + ok tuşları).

## Zorunlu özellikler

| # | Nasıl karşılandı? |
|---|---|
| Z1 Giriş | Kullanıcı adı ve parola ile yerel oturum. Parola PBKDF2 özeti olarak durur. Her kullanıcının tuvali ayrıdır. |
| Z2 Boş tuval | İlk girişte hiç kutu yoktur, yalnızca "Burada ne olsun?" sorusu vardır. |
| Z3 Niyetten kutu | Cümle, LLM tarafından JSON kutu tanımına çevrilir. |
| Z4 Onay | Kutu kesik çizgili önizleme olarak gelir. Evet saklar, Hayır siler. |
| Z5 Pin, taşı, boyutlandır | Başlığından sürüklenir, köşesinden boyutlandırılır (760 pikselden geniş ekranda). |
| Z6 Düzenle ve sil | "Geri sayıma ilerleme çubuğu ekle" gibi bir cümleyle ya da kutudaki "Düzelt" ve "Sil" ile. Silme geri alınabilir. |
| Z7 Kalıcılık | `localStorage`; yer, boyut, içerik ve geçmiş saklanır. |
| Z8 Canlı yayın | Vercel (önerilen) ya da GitHub Pages. |
| Z9 Hata yönetimi | Zaman aşımı, kota, ağ, geçersiz anahtar, bozuk JSON ve şema dışı çıktı için ayrı mesaj. Tuval etkilenmez, yazdığın cümle kaybolmaz. |

## Mimari

```mermaid
flowchart LR
  N[Niyet: yazı ya da ses] --> E{Motor}
  E -->|site anahtarı| P[Vercel fonksiyonu<br>api/intent.js] --> G[OpenRouter ya da Gemini]
  E -->|kullanıcının anahtarı| G2[Gemini ya da OpenRouter]
  E -->|anahtar yok| L[Yerel kurallar]
  G --> J[JSON karar]
  G2 --> J
  L --> J
  J --> V{Şema doğrulaması}
  V -->|uymuyor| H[Anlaşılır hata]
  V -->|eksik bilgi| S[Kullanıcıya soru]
  V -->|uyuyor| O[Önizleme: Saklayayım mı?]
  O -->|evet| K[Hazır bileşen çizer, kaydedilir]
  O -->|hayır| X[Kaybolur]
```

**Karar ver, üretme.** LLM HTML ya da JS yazmaz. `create`, `update`, `delete` ya da `clarify` kararlarından birini verir, katalogdan bir tip seçer ve alanlarını doldurur:

```json
{ "action": "create", "message": "Finale kadar sayıyorum.",
  "widget": { "type": "countdown", "title": "Final", "target": "2027-01-15T09:00", "progress": true } }
```

Çıktı `js/schema.js` içinde yeniden doğrulanır; bilinmeyen tip, geçersiz tarih ya da `javascript:` adresi reddedilir. Metinler her zaman `textContent` ile yazılır, sayfada ayrıca Content Security Policy vardır.

**Yerel kurallar yapay zekâ değildir.** API anahtarı yokken sayfa çalışmaya devam etsin diye basit Türkçe kalıpları tanır. Hangi motorun çalıştığı sağ üstte yazar.

| Dosya | Görev |
|---|---|
| `js/schema.js` | Kutu kataloğu, LLM şeması, doğrulama |
| `js/llm.js` | Sistem yönergesi, Gemini ve OpenRouter çağrısı |
| `js/engine.js` | Motor seçimi, zaman aşımı, hata mesajları |
| `js/local.js` | Yerel kurallar |
| `js/layout.js` | Boş yer bulma, çakışma çözme |
| `js/widgets.js` | 10 hazır bileşen |
| `js/store.js` | Oturum ve kalıcılık |
| `js/app.js` | Arayüz ve onay akışı |
| `api/intent.js` | Anahtarı gizleyen Vercel fonksiyonu |

**Teknolojiler:** HTML, CSS, JavaScript (derleme adımı yok), GridStack 14, OpenRouter (GLM 5.3), Open-Meteo, Vercel Functions, Playwright, Node test runner.

## Kurulum

Node 22.13 ya da üstü gerekir.

```bash
npm install
npm start          # http://localhost:3000
```

Yapay zekâ için `.env.example` dosyasını `.env` olarak kopyala ve [OpenRouter](https://openrouter.ai/settings/keys)'dan aldığın anahtarı `OPENROUTER_API_KEY` satırına yaz. Gemini de desteklenir (`GEMINI_API_KEY`). `.env` repoya girmez.

**Vercel:** Repoyu içe aktar, Environment Variables bölümüne `OPENROUTER_API_KEY` ekle, yayınla. Framework "Other", derleme komutu boş kalır.

**GitHub Pages:** Settings > Pages > Deploy from a branch > `main` / root. Burada sunucu fonksiyonu çalışmaz; kullanıcı kendi anahtarını sağ üstteki ayarlardan girer.

## Testler

```bash
npm test                    # birim testleri + golden set (yerel kurallar, ağ yok)
npm run test:golden:live    # golden set, gerçek LLM ile
npx playwright install chromium
npm run test:e2e            # tarayıcıda uçtan uca + ekran görüntüsü karşılaştırma
```

| Test | Sonuç |
|---|---|
| Birim testleri ve golden set (yerel kurallar) | 23/23 geçti; golden set'te 10/10 doğru `type` |
| Uçtan uca (Playwright, Chrome, Linux) | 14/14 geçti; 3 ekran görüntüsü karşılaştırması dahil |
| Golden set, gerçek LLM | _Henüz çalıştırılmadı._ Komut, sonucu `docs/golden-canli.md` dosyasına yazar. |

- **Determinizm:** `temperature: 0`, sabit `seed`, sabit model adı, sabit yönerge ve şema. LLM yine de her zaman birebir aynı yanıtı garanti etmez; bu yüzden her çıktı şemadan geçer.
- **Golden set:** `tests/golden.json`, 10 niyet ve beklenen kutu tanımı. "Şimdi" değeri sabittir, göreli tarihler hep aynı çıkar.
- **Ekran görüntüsü:** Taban çizgileri işletim sistemine göre ayrıdır. Windows'ta ilk çalıştırma kendi tabanını oluşturur, karşılaştırma ikinci çalıştırmada başlar.

## Maliyet

Varsayılan model OpenRouter'daki `z-ai/glm-5.3:free`; **sorgu başına maliyet $0**, karşılığında istek sayısı sınırlıdır. Karşılaştırma için: `gemini-3.1-flash-lite` ücretli katmanda 1M token başına $0,25 giriş ve $1,50 çıkıştır ([fiyatlar](https://ai.google.dev/gemini-api/docs/pricing)); kabaca 2.000 giriş ve 100 çıkış tokenlık bir istek **tahminî $0,0007** eder. Son isteğin gerçek token sayısı ayarlar penceresinde görünür.

## Bilinen sınırlar

- Oturum ve tuval yalnızca o tarayıcıda durur, cihazlar arasında taşınmaz. Aynı bilgisayarı kullanan biri geliştirici araçlarından verileri görebilir.
- İstek gönderildiğinde tuvaldeki kutuların içeriği de seçili yapay zekâ sağlayıcısına gider.
- Vercel fonksiyonundaki hız sınırı bellekte tutulur; kotayı korur ama kesin bir engel değildir.
- Dar ekranda kutular tek sütuna dizilir; taşıma ve boyutlandırma geniş ekranda yapılır.

## Lisanslar

GridStack (MIT), Bricolage Grotesque (OFL), hava durumu verisi [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Uygulama Claude ile birlikte geliştirildi.
