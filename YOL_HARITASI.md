# Kargo Takip Merkezi · Yol haritası

> Belge sürümü: 01.00.000 · Son güncelleme: 08.12.2026

İlham: [shipink.io/tr](https://shipink.io/tr/) ve [kargom.com](https://www.kargom.com/) (2026-12-04'te incelendi).
1. aşama tamamlandı (bkz. README). Aşağıdakiler önerilen sıradır; her madde ayrı onayla başlar.

## 2. aşama — takibi derinleştirme (dış anlaşma / API anahtarı gerektirmez)
| # | Özellik | İlham | Not |
|---|---|---|---|
| 2.1 | **Diğer firmalara otomatik sorgu** | shipink "tek yerden takip" | Her firma için gerçek bir gönderi koduyla deneme gerekir. Captcha olanlar (Sürat, DHL eCommerce) hariç: Aras, Trendyol Express, PTT, Kolay Gelsin adayları |
| 2.2 | **Durum değişince bildirim** | shipink bildirimleri | Web Push (PWA) veya Telegram botu; e-posta için Cloudflare Email |
| 2.3 | **Gecikme uyarısı** | kargom "geciken siparişleri öne çıkar" | X gündür hareketsiz / teslim edilemeyen gönderiler en üstte, rozetli |
| 2.4 | **Teslim süresi analizi** | shipink analiz, kargom teslim süreleri | Firma ve il bazında ortalama teslim süresi, zamanında teslim oranı, grafik |
| 2.5 | **Alıcıya paylaşılabilir takip sayfası** | shipink markalı takip | PIN'siz, tek gönderiye özel, süreli ve tahmin edilemez bağlantı |
| 2.6 | **Excel (.xlsx) içe/dışa aktarma** | kargom toplu işlemler | Şu an CSV + yapıştırma var |
| 2.7 | **Etiket / grup** | — | Gönderilere proje, müşteri veya kampanya etiketi; etikete göre süzme ve rapor |
| 2.8 | **Desi → tahmini fiyat** | kargom fiyat karşılaştırma, desi hesaplama | Kullanıcının girdiği firma tarifeleri (desi aralığı → TL) tablosundan fiyat karşılaştırma. Resmî tarifeler değiştiği için elle güncellenir |

## 3. aşama — gönderi oluşturma ve entegrasyon (firma anlaşması / API anahtarı gerekir)
| # | Özellik | İlham | Ön koşul |
|---|---|---|---|
| 3.1 | Kargo firması API'siyle **gönderi oluşturma + barkod/etiket yazdırma** | shipink, kargom | Firmayla kurumsal anlaşma, API kullanıcı bilgileri |
| 3.2 | **Canlı fiyat karşılaştırma** (firma API'lerinden) | shipink, kargom | Aynı |
| 3.3 | **Kolay iade**: alıcının iade talebi açması, iade kodu, iade takibi | shipink kolay iade | Herkese açık iade formu + iade kodu üretimi |
| 3.4 | **E-ticaret / pazar yeri siparişlerini çekme** (Trendyol, Hepsiburada, Shopify, ikas…) | kargom, shipink | Mağaza API anahtarları |
| 3.5 | **Adres düzeltme / doğrulama** | shipink otomasyon | İl–ilçe–mahalle veri seti |
| 3.6 | **Kargo faturası / kesinti takibi** | kargom kesinti kartı | Firma faturalarının içe aktarımı |
| 3.7 | **E-fatura bağlantısı** (teslimde fatura kesme) | shipink e-fatura | e-Arşiv entegratörü — fatura projeleriyle karıştırılmamalı, ayrı onay |
| 3.8 | **Yapay zekâ asistanı** ile sorgu ("Konya'ya giden teslim edilemeyenler?") | shipink AI asistanları | API anahtarı ve maliyet onayı |

## Kapsam dışı / bilinçli olarak yapılmayanlar
- Captcha'lı sayfaların otomatik okunması (Sürat, DHL eCommerce): captcha aşılmaz; resmî API veya elle güncelleme kullanılır.
- Üçüncü taraf takip toplayıcı sitelerinden (17track vb.) veri kazıma.
