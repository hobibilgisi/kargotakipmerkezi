# Kargo Takip Merkezi (çok firmalı gönderi takibi)

> Belge sürümü: 01.00.000 · Son güncelleme: 08.12.2026

`kargo_takibi` projesinin **tamamen bağımsız** kopyasından geliştirildi (2026-12-04).
Ayrı klasör, ayrı `node_modules`, ayrı Worker adı (`kargotakipmerkezi`), ayrı D1 veritabanı, ayrı oturum çerezi. (Veritabanının adı `kargo-merkez` olarak kaldı: D1 veritabanları yeniden adlandırılamaz ve bu ad dışarıdan görünmez.)
Mobilde kullanılan canlı **gonderi-takip** servisine ve veritabanına hiçbir bağlantısı yoktur.
Codex döneminden kalan hiçbir dosya, veri ya da kod yolu içermez (2026-12-05'te temizlendi).

- **Canlı:** https://kargotakipmerkezi.xair.workers.dev (2026-12-05'ten beri)
- **Giriş:** 4 haneli PIN (`.dev.vars` → `PANEL_PIN`; bulutta `wrangler secret`). Ayarlar'dan kapatılabilir.
- **Gizlilik:** Gerçek gönderi verisi (Excel, `seed.sql`, `.dev.vars`) depoda yoktur. Excel yoksa yerel kurulum boş bir listeyle başlar; gönderiler uygulamadan eklenir.
- **📘 Öğrenme belgeleri:** [docs/RAPOR.md](docs/RAPOR.md) (mimari, algoritmalar, kararlar, güvenlik, alıştırmalar) · [docs/sunum.html](docs/sunum.html) (16 slaytlık görselli sunum, tarayıcıda açılır)

## 1. aşama özellikleri (tamamlandı)
| Özellik | Açıklama |
|---|---|
| **Çok firma** | Yurtiçi, Aras, DHL eCommerce (MNG), PTT, Sürat, Trendyol Express, HepsiJET, Kolay Gelsin, UPS, FedEx, DHL Express, Aramex |
| **Otomatik sorgu** | Yurtiçi Kargo (doğrulandı). Diğer firmalar: resmî takip sayfası açılır (kod adrese yerleşir ya da panoya kopyalanır), durum kartta **elle** güncellenir |
| **Tekil / toplu sorgu** | "Sorgu" sekmesi: bir veya 100'e kadar kod, listeye eklemeden sorgulanır; tek tek veya toplu listeye eklenir |
| **Toplu takip listesi** | "Takip" sekmesi: firma süzgeci, durum grupları, arama, toplu sorgu (yalnızca otomatik firmalar), özeti paylaş |
| **Desi hesaplama** | Çoklu koli + adet, bölen 3000/4000/5000/6000, koli bazında ücretli ağırlık = max(desi, kg), yuvarlanmış toplam, sonucu kopyala; son giriş cihazda hatırlanır |
| **Firma tanıma** | UPS (`1Z…`) ve PTT (`AB123456789TR`) kodları otomatik tanınır; diğerleri seçilir. Toplu eklemede firma adı serbest yazılabilir (`Aras`, `MNG Kargo`, `yurtiçi`) |
| **Toplu gönderi** (08.12) | Birlikte yola çıkan gönderiler adlı bir grupta toplanır (ör. "İl Jandarma · 02.12.2026"). Takip sekmesinde gruba göre süzme; devam eden gruba yeni gönderi ekleme, gruptan çıkarma, başka gruba taşıma, ad değiştirme |
| **Arşiv** (08.12) | Tek tek (kartta), seçerek ("Seç" modu) ya da grup halinde ("Tamamlananları arşivle", "Tümünü arşivle"). Arşivdekiler otomatik sorgulanmaz, "Arşiv" görünümünden geri alınır |
| **Kalıcı silme** (08.12) | Tamamlanmış ya da devam eden gönderi; geçmişi ve notlarıyla birlikte silinir, onay ister. Grup için iki seçenek: "Grubu kaldır" (gönderiler kalır) / "Tamamen sil" |
| **Ayarlar** (08.12) | Başlıktaki ⚙️: açılış şifresini (PIN) aç/kapat, otomatik sorguyu aç/kapat, çıkış. Şifre varsayılan olarak **açık**; açmak da kapatmak da mevcut PIN'i ister. Şifre kapalıyken adresi bilen herkes verileri görüp değiştirebilir |
| Önceki özellikler | Geçmiş, not, CSV (firma sütunlu), PIN + kaba kuvvet koruması, cron ile otomatik sorgu, PWA |

### Firmaların takip yöntemi (2026-12-04 itibarıyla denendi)
| Firma | Yöntem | Not |
|---|---|---|
| Yurtiçi | Otomatik (JSON servis) | `www.yurticikargo.com/service/shipmentstracking` |
| Aras | Resmî sayfa, kod hazır | `kargotakip.araskargo.com.tr/mainpage.aspx?code=` |
| Sürat | Resmî sayfa, kod hazır | Sayfada captcha → otomatik sorgu yapılamaz |
| DHL eCommerce (MNG) | Resmî sayfa, kod kopyalanır | Captcha → otomatik sorgu yapılamaz |
| Trendyol Express, UPS, FedEx | Resmî sayfa, kod hazır | |
| DHL Express, Aramex | Resmî sayfa, kod hazır | Otomatik isteklere yanıt vermedi/403; tarayıcıda açılması bekleniyor, **gerçek kodla doğrulanmadı** |
| PTT, HepsiJET, Kolay Gelsin | Resmî sayfa, kod kopyalanır | HepsiJET otomatik isteklere 403 veriyor |

Bir firmaya otomatik sorgu eklemek için: `src/<firma>.js` yaz (`{ ok, grup, detay, birim, teslim }` döndürsün), `src/firmalar.js` içindeki `SORGULAYICI`'ya ekle. **Gerçek bir gönderi koduyla doğrulanmadan eklenmez.**

## Klasör yapısı
| Yol | Açıklama |
|---|---|
| `src/worker.js` | Sunucu: giriş, oturum, API, cron |
| `src/firmalar.js` | Firma kaydı, kod doğrulama, firma tanıma, sorgu yönlendirme |
| `src/yurtici.js` | Yurtiçi sorgusu ve durum gruplama |
| `src/app.html` | Mobil arayüz (Takip · Sorgu · Desi · Diğer) |
| `migrations/` | D1 şeması (`gonderi`: `id` + `firma` + `kod`, koli `adet`, `cikis` tarihi; `0002`: `parti` tablosu ve `gonderi.parti_id`) |
| `kaynak/IL_JANDARMA_GONDERI_KODLARI.xlsx` | Yurtiçi'den alınan 45 gönderilik liste (tek veri kaynağı) |
| `araclar/seed_olustur.py` | Excel'i başlangıç SQL'ine çevirir, yalnızca standart kütüphane (`python -I araclar/seed_olustur.py`) |
| `docs/` | Eğitici rapor ve sunum ([BELGELEME_STANDARDI](../BELGELEME_STANDARDI.md)) |
| `araclar/test.mjs` | Çevrimdışı testler (`npm test`) |
| `araclar/test-cozumleyici.mjs` | Canlı Yurtiçi testi (`npm run test-canli`) |
| `YOL_HARITASI.md` | 2. ve 3. aşama planı |

## Kullanım
- **Yerelde çalıştır:** `Yerel_Baslat.cmd` → http://127.0.0.1:8788 (eski panel 8787'de; ikisi aynı anda çalışabilir)
- **Testler:** `npm test`

## Buluta yayınlama
İlk kurulum 2026-12-05'te yapıldı (D1 `kargo-merkez`, Doğu Avrupa; şema + 45 gönderi; PIN secret).
Sonraki güncellemeler: `Cloudflare_Yayinla.cmd` (yeni göçleri uygular + kodu yayınlar).
Geri alma: `npx wrangler rollback` (kod) · D1 Time Travel (veri). Ayrıntı: [docs/RAPOR.md §10](docs/RAPOR.md#10-dağıtım-ve-işletim).

Bağımlılıklar yalnızca bu klasörde (`node_modules`, wrangler). Python yalnızca seed üretimi için, standart kütüphane.
