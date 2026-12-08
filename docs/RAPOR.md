# Kargo Takip Merkezi — Proje Raporu

> Belge sürümü: 01.00.000 · Son güncelleme: 08.12.2026

> **Ne:** Birden çok kargo firmasındaki gönderileri tek panelden takip eden, telefondan kullanılan web uygulaması.
> **Durum (05.12.2026):** Canlı → https://kargotakipmerkezi.xair.workers.dev · 1. aşama tamam · 45 gönderi / 111 koli
> **Kod büyüklüğü:** ~980 satır (JavaScript, HTML/CSS, SQL, Python) · Dış kütüphane: yalnızca `wrangler` (geliştirme aracı)
> **Görsel anlatım:** [sunum.html](sunum.html): tarayıcıda açın, ok tuşlarıyla ya da kaydırarak ilerleyin.

Bu rapor iki işe yarar: projenin teknik belgesidir, aynı zamanda bir ders notudur. Her bölümde "ne yapıldı" kadar
**"neden böyle yapıldı, başka ne yapılabilirdi"** sorusu da cevaplanıyor. 📘 işaretli kutular kavram tanımıdır.

---

## İçindekiler
1. [Özet ve hikâye](#1-özet-ve-hikâye)
2. [Mimari](#2-mimari)
3. [Teknoloji yığını](#3-teknoloji-yığını)
4. [Veritabanı gerekli mi?](#4-veritabanı-gerekli-mi)
5. [Veri modeli](#5-veri-modeli)
6. [Algoritmalar](#6-algoritmalar)
7. [Mühendislik kararları ve desenler](#7-mühendislik-kararları-ve-desenler)
8. [Güvenlik](#8-güvenlik)
9. [Test ve doğrulama](#9-test-ve-doğrulama)
10. [Dağıtım ve işletim](#10-dağıtım-ve-işletim)
11. [Geliştirme süreci ve AI araçları](#11-geliştirme-süreci-ve-ai-araçları)
12. [Sınırlamalar ve teknik borç](#12-sınırlamalar-ve-teknik-borç)
13. [Öğrenme köşesi: sözlük, alıştırmalar](#13-öğrenme-köşesi)

---

## 1. Özet ve hikâye

Proje üç adımda bugünkü hâline geldi. Bu geçmiş, mühendislikte çok sık görülen bir dersi içeriyor.

| Dönem | Ne oldu | Ders |
|---|---|---|
| **Codex dönemi** | Codex ile masaüstünde çalışan bir takip aracı yazıldı. Buluta taşınınca sorgular hiç çalışmadı. | Belirti: "sorgu zaman aşımı". Kök neden: Yurtiçi'nin `selfservis` sitesi Cloudflare'in çıkış IP'lerini **engelliyordu**. Kod doğruydu, ağ yolu kapalıydı. |
| **kargo_takibi** (04.12) | Sorun teşhis edildi: Yurtiçi'nin ana sitesindeki JSON servisi buluttan erişilebiliyordu. Worker + D1 ile yeniden yazıldı, 45/45 sorgu başarılı oldu. | **Kök neden analizi:** belirtiyi değil nedeni düzelt. "Neden olmuyor?" sorusunu, cevap ağ/kod/veri katmanından birini gösterene kadar sor. |
| **kargo_merkez** (04–05.12) | Bağımsız kopya çıkarıldı, çok firmalı yapıya geçildi, tekil/toplu sorgu ve desi eklendi. Codex'ten kalan tüm dosya ve kod yolları silindi; veri doğrudan Yurtiçi Excel'inden yüklendi. | **Canlı sistemi bozmadan geliştir:** çalışan servis (gonderi-takip) hiç değiştirilmedi; yeni sürüm ayrı adreste, ayrı veritabanıyla yaşıyor. |

---

## 2. Mimari

```
 ┌──────────────┐  HTTPS   ┌──────────────────────── Cloudflare ───────────────────────┐
 │ Telefon /    │ ───────▶ │  Worker "kargotakipmerkezi"  (src/worker.js)                    │
 │ tarayıcı     │ ◀─────── │   ├─ giriş + oturum + güvenlik başlıkları                   │
 │ (app.html)   │  JSON    │   ├─ /api/...  (liste, sorgu, not, durum, ekle, csv)        │
 └──────────────┘          │   ├─ firmalar.js ──▶ yurtici.js ──────────┐                 │
                           │   └─ scheduled() ◀── Cron (2 saatte bir)  │                 │
                           │            │                              │                 │
                           │            ▼                              │                 │
                           │   D1 veritabanı "kargo-merkez" (SQLite)   │                 │
                           └───────────────────────────────────────────┼─────────────────┘
                                                                       ▼
                                             www.yurticikargo.com (resmî JSON servisi)
```

Sistemde **üç çalışan parça** var:

1. **İstemci:** [src/app.html](../src/app.html). Telefondaki tarayıcıda çalışan tek bir HTML dosyası; içinde CSS ve JavaScript var. Ekranı çizer, sunucuya `fetch` ile JSON istekleri gönderir. Desi hesabı tamamen burada yapılır, sunucuya gitmez.
2. **Sunucu:** [src/worker.js](../src/worker.js). Cloudflare'in dünyaya yayılmış sunucularında çalışan bir fonksiyon. Gelen her istek için `fetch()` çağrılır ([satır 244](../src/worker.js#L244)), zamanlayıcı (cron) tetiklendiğinde `scheduled()` çağrılır ([satır 267](../src/worker.js#L267)).
3. **Veritabanı:** D1. Gönderiler, durumlar, geçmiş, oturumlar ve ayarlar burada tutulur.

> 📘 **İstemci–sunucu mimarisi (client–server):** Ekranı çizen taraf (istemci) ile veriyi tutan ve dış dünyayla konuşan taraf (sunucu) ayrıdır. Aradaki sözleşmeye **API** denir. Bu projede API, `/api/` ile başlayan adreslerdir ve JSON konuşur.

> 📘 **Sunucusuz (serverless):** Sunucu kiralamazsınız, işletim sistemi kurmazsınız; yalnızca bir fonksiyon yüklersiniz. Platform her istekte o fonksiyonu çalıştırır. İstek yokken hiçbir şey çalışmaz ve para ödenmez.

### Bir isteğin yolculuğu: "Sorgula" düğmesine basınca

```
Telefon                    Worker                                   D1              Yurtiçi
  │ POST /api/g/7/sorgula    │                                        │                 │
  │ ───────────────────────▶ │ 1. Origin başlığı bizim mi? (CSRF)     │                 │
  │                          │ 2. Çerezdeki oturum geçerli mi? ─────▶ │ SELECT oturum   │
  │                          │ 3. 7 numaralı gönderi var mı? ───────▶ │ SELECT gonderi  │
  │                          │ 4. Firma otomatik mi? Beklemede mi? ─▶ │ SELECT ayar     │
  │                          │ 5. Resmî servise sor ───────────────────────────────────▶│
  │                          │ ◀────────────────────────────────── JSON {ShipmentStatus}│
  │                          │ 6. Yanıtı ortak biçime çevir (cozJson) │                 │
  │                          │ 7. Durum değişti mi? Kaydet ─────────▶ │ UPSERT durum    │
  │                          │                                        │ INSERT gecmis   │
  │ ◀─────────────────────── │ 8. {ok, kayit, degisti}                │                 │
  │ Kartı yeniden çiz        │                                        │                 │
```

---

## 3. Teknoloji yığını

| Katman | Teknoloji | Ne işe yarıyor | Neden seçildi | Alternatifi |
|---|---|---|---|---|
| Çalışma ortamı | **Cloudflare Workers** | Kodu dünyanın her yerindeki sunucularda çalıştırır | Ücretsiz katman yeterli, sunucu yönetimi yok, cron yerleşik, HTTPS otomatik | Bir VPS'te Node.js (bakım gerekir), Vercel/Netlify fonksiyonları |
| Veritabanı | **Cloudflare D1** (SQLite tabanlı) | Kalıcı, ilişkisel veri | Worker'a tek satırla bağlanır; SQL bilgisi her yerde geçerlidir | KV (anahtar–değer, SQL yok), PostgreSQL (Supabase/Neon), Durable Objects |
| Zamanlayıcı | **Cron Triggers** | Gündüz 2 saatte bir otomatik sorgu | Ek servis gerektirmez | GitHub Actions zamanlayıcısı, bilgisayardaki Görev Zamanlayıcı (PC açık olmalı) |
| Sunucu dili | **JavaScript (ES modülleri)** | İş mantığı | Workers'ın ana dili; tarayıcıyla aynı dil | TypeScript (tip güvenliği, derleme adımı gerekir), Python Workers |
| Arayüz | **Saf HTML + CSS + JS** (çerçevesiz) | Mobil ekran | Tek dosya; derleme yok, bağımlılık yok, hızlı yüklenir | React/Vue/Svelte (büyük arayüzlerde düzen sağlar, burada gereksiz yük) |
| Mobil | **PWA** (manifest + ikon) | "Ana ekrana ekle" ile uygulama gibi açılır | Mağaza gerektirmez | Yerel Android/iOS uygulaması |
| Geliştirme aracı | **Wrangler 4** (npm paketi) | Yerelde çalıştırma, veritabanı komutları, yayınlama | Cloudflare'in resmî aracı | `cf` CLI (beta) |
| Yerel çalışma | **workerd / Miniflare** (Wrangler içinde) | Cloudflare'i bilgisayarda taklit eder; D1 yerel bir SQLite dosyasıdır | Buluta dokunmadan deneme | — |
| Veri hazırlama | **Python 3 (yalnızca standart kütüphane)**: `zipfile`, `re`, `datetime` | Excel'i SQL'e çevirir | `.xlsx` aslında ZIP içinde XML'dir; kütüphane kurmaya gerek yok | `openpyxl`, `pandas` (daha rahat ama bağımlılık) |
| Test | **Node.js + `node:assert`** | Çevrimdışı birim testleri | Ek test çatısı gerekmez | Vitest, Jest |
| Tarayıcı API'leri | `fetch`, `crypto.subtle` (SHA-256), `AbortSignal.timeout`, Clipboard, Web Share, `localStorage` | Ağ, şifreleme, panoya kopyalama, paylaşma, cihazda hatırlama | Hepsi standart, kütüphane gerektirmez | — |

> 📘 **Bağımlılık (dependency):** Projenin çalışmak için ihtiyaç duyduğu dış kod. Her bağımlılık güncelleme, güvenlik açığı ve uyumsuzluk riski taşır. Bu projede çalışma anında **sıfır** dış kütüphane var. Bu bilinçli bir sadelik tercihi.

---

## 4. Veritabanı gerekli mi?

Kısa cevap: **evet, bu proje için gerekli.** Bunu bir kuralla değil, sorularla karar verelim:

| Soru | Bu projede cevap | Sonuç |
|---|---|---|
| Veri birden fazla cihazdan görülecek mi? | Evet: telefon, bilgisayar, belki başka biri | Veri cihazda değil, **sunucuda** durmalı |
| Kullanıcı yokken veri değişecek mi? | Evet: cron kimse bakmazken sorgu yapıp sonucu yazıyor | Sunucu tarafında **kalıcı** depo şart |
| Geçmiş tutulacak mı? | Evet: her durum değişikliği ve not | Zamanla büyüyen, sorgulanan kayıtlar |
| Veriler arasında ilişki var mı? | Gönderi → durum → geçmiş; süzme, sayma, sıralama | **İlişkisel** (SQL) yapı rahat eder |
| Güvenlik durumu tutulacak mı? | Oturumlar, yanlış PIN sayacı | Sunucuda saklanmalı |

Seçenekleri karşılaştıralım:

| Seçenek | Ne zaman uygun | Bu projede neden olmadı / oldu |
|---|---|---|
| Veritabanı yok, yalnızca tarayıcıda `localStorage` | Tek cihaz, tek kişi, sunucu işi yok | Cron çalışamaz, telefon ile bilgisayar farklı veri görür |
| Workers **KV** (anahtar → değer) | Çok okunan, az yazılan, ilişkisiz veri (ayar, önbellek) | Yazma sonrası dünyaya yayılması ~60 sn sürebilir; "Konya'daki teslim edilmeyenler" gibi sorgular yazılamaz |
| **D1** (SQLite) ✅ | İlişkili, sorgulanan, orta büyüklükte veri | Seçildi: SQL, birleştirme (JOIN), indeks, işlem (batch), göç (migration) |
| Durable Objects | Gerçek zamanlı ortak durum (sohbet, canlı sayaç) | Gereğinden karmaşık |
| Harici PostgreSQL | Büyük veri, gelişmiş SQL, çok servis | Ek hesap, ek gecikme, ek maliyet |

> 📘 **Mimar bakışı:** "Veritabanı kullanayım mı?" yerine "**veri nerede yaşamalı, kim yazıyor, kim okuyor, ne kadar süre?**" diye sorun. Cevap çoğu zaman teknolojiyi kendiliğinden seçer. Desi hesabı bu yüzden veritabanına hiç dokunmaz: sonucu yalnızca o anki kullanıcı görür, sunucunun bilmesi gerekmez. Son giriş, tarayıcının `localStorage`'ında hatırlanır.

---

## 5. Veri modeli

Şema: [migrations/0001_baslangic.sql](../migrations/0001_baslangic.sql) + [0002_toplu_gonderi.sql](../migrations/0002_toplu_gonderi.sql) (08.12.2026)

```
 parti (toplu gönderi: birlikte yola çıkanlar)
 ┌─────────────────────────────────┐
 │ id PK · ad · olusturma           │
 └─────────────────────────────────┘
                │ 1
                │ 0..n   (gonderi.parti_id; NULL = gruba bağlı değil)
                ▼
 gonderi (her takip edilen gönderi)            durum (son bilinen hâl, gönderi başına 1 satır)
 ┌─────────────────────────────────┐            ┌──────────────────────────────┐
 │ id        PK (otomatik sayı)     │ 1 ──── 0..1│ gid       PK = gonderi.id    │
 │ firma     'yurtici', 'aras'…     │            │ grup      4 gruptan biri      │
 │ kod       gönderi kodu           │            │ detay, birim, teslim         │
 │ belge, alici, il, adet, cikis    │            │ kontrol   son bakış zamanı   │
 │ sira, eklendi, arsiv (0/1)       │
 │ parti_id  → parti.id (boş olabilir)│            │ degisti   son değişim zamanı │
 │ UNIQUE(firma, kod)               │            │ kaynak    sorgu/otomatik/elle│
 └─────────────────────────────────┘            └──────────────────────────────┘
                │ 1
                │
                │ 0..n      gecmis (olay günlüğü, yalnızca eklenir)
                └─────────▶ ┌──────────────────────────────────────────┐
                            │ id PK · gid · zaman · grup · detay ·     │
                            │ kaynak · notu        INDEX(gid, zaman)   │
                            └──────────────────────────────────────────┘
 Yardımcı tablolar: oturum(id=token özeti, bitis) · deneme(anahtar, sayi, bitis) · ayar(ad, deger)
```

Bu şemanın arkasındaki dört karar:

1. **Yapay anahtar (`id`) + doğal tekillik (`UNIQUE(firma, kod)`).** İlk sürümde birincil anahtar gönderi koduydu. Çok firmaya geçince iki firmanın aynı kodu üretme ihtimali doğdu. Çözüm: her satıra anlamsız ama kalıcı bir `id` vermek, iş kuralını (aynı firmada aynı kod bir kez olur) ise `UNIQUE` kısıtıyla veritabanına korutmak.
   > 📘 **Doğal anahtar** iş dünyasından gelen değerdir (TC no, gönderi kodu). **Yapay (surrogate) anahtar** veritabanının verdiği sayıdır. Yapay anahtar değişmez ve kısadır; doğal anahtarı da `UNIQUE` ile korumak en sağlam ikilidir.
2. **`durum` ile `gecmis` ayrı tablolar.** `durum` "şu an ne?" sorusunu tek satırla, hızlıca cevaplar. `gecmis` ise "neler oldu?" sorusunu cevaplar ve **yalnızca eklenir, hiç güncellenmez**. Geçmişe yalnızca durum *değiştiyse* satır yazılır; böylece 2 saatte bir yapılan "hâlâ aynı" sorguları günlüğü şişirmez.
   > 📘 Bu ayrım, **olay kaydı (event log)** ile **anlık görüntü (snapshot)** desenidir. Bankada hesap bakiyesi (anlık görüntü) ile hesap hareketleri (olay kaydı) böyle tutulur.
3. **İki ayrı "kaldırma": arşiv ve kalıcı silme.** "Arşivle" satırı silmez, `arsiv=1` yapıp gizler. Geçmiş korunur, otomatik sorgu artık ona bakmaz, "Arşiv" görünümünden geri alınabilir. Buna **yumuşak silme (soft delete)** denir. "Kalıcı sil" ise gönderiyi, durumunu ve geçmişini gerçekten siler (**sert silme / hard delete**). İkisi bilerek ayrı tutuldu: günlük temizlik için arşiv (geri dönüşlü), yanlış girilmiş ya da hiç gerekmeyen kayıt için silme (geri dönüşsüz, ayrıca onay ister).
4. **Toplu gönderi ayrı bir tablo (`parti`), gönderide yalnızca bir işaretçi (`parti_id`).** Alternatif, her gönderiye grup adını metin olarak yazmaktı. O zaman grubun adını değiştirmek 45 satırı güncellemek demek olurdu ve "Il Jandarma" ile "İl Jandarma" gibi yazım farkları iki ayrı grup yaratırdı. Ayrı tabloda ad tek bir yerde durur, gönderi yalnızca numarayı tutar. Bu, **normalizasyon**un en temel kuralıdır: bir bilgi tek yerde saklanır. `parti_id` boş olabilir (NULL), çünkü her gönderi bir gruba ait olmak zorunda değil. Bir gönderi bu tasarımda en fazla bir grupta olabilir; birden çok gruba üye olabilseydi araya ayrı bir bağlantı tablosu (çoka-çok ilişki) gerekirdi.
   > 📘 **Yabancı anahtar (foreign key):** Bir tablodaki sütunun başka tablonun birincil anahtarını göstermesi (`gonderi.parti_id → parti.id`). **Bire-çok (1-n) ilişki:** bir partide çok gönderi, bir gönderide en fazla bir parti.

> 📘 **Göç (migration):** Şemayı değiştiren, numaralı ve sırayla uygulanan SQL dosyaları. Wrangler hangi göçün uygulandığını veritabanında kaydeder; `0002_...sql` eklerseniz yalnızca o çalışır. Şema da kod gibi sürümlenmiş olur.

---

## 6. Algoritmalar

### 6.1 Durum gruplama: serbest metinden 4 gruba
Kargo firmaları durumu serbest metinle yazar: "TESLİM EDİLEMEDİ(İADE İSTEĞİ)", "GÖNDERİCİYE İADE EDİLDİ"… Panel bunları 4 gruba indirir: **Devam eden · Ulaştırılan · Teslim edilemeyen · İade edilen**. Kod: [`grupBul`, src/yurtici.js:15](../src/yurtici.js#L15)

```
metni küçült (Türkçe kurallarıyla: İ→i, I→ı) ve boşlukları sadeleştir
EĞER "iade" VE ("edildi" VEYA "teslim") VE "süre" YOK VE "isteği" YOK → İade edilen
DEĞİLSE EĞER "edilemedi" VEYA "teslim edilemez"                       → Teslim edilemeyen
DEĞİLSE EĞER "teslim edildi"                                          → Ulaştırılan
DEĞİLSE                                                               → Devam eden
```
**Kuralların sırası önemlidir.** "TESLİM EDİLEMEDİ(İADE İSTEĞİ)" metni hem "iade" hem "edilemedi" içerir. İade kuralı "isteği" kelimesini dışladığı için bu metin doğru gruba, *Teslim edilemeyen*'e düşer. Bu tür kenar durumlar [araclar/test.mjs](../araclar/test.mjs) içinde tek tek test edilir.
> 📘 `toLocaleLowerCase('tr-TR')` olmadan "İADE" küçültüldüğünde "i̇ade" (noktalı i + birleştirici nokta) olur ve eşleşmez. Dil ayarı (locale), metin işlemede gerçek bir hata kaynağıdır.

### 6.2 Tek sorgu ve normalleştirme
[`resmiSorgu` → `sorgula` → `yurticiSorgula` → `cozJson`](../src/worker.js#L112)

1. Firma otomatik değilse dur ("resmî sayfadan bak").
2. Bu firma için **bekleme** süresi dolmadıysa dur (bkz. 6.3).
3. Resmî servise 15 sn zaman aşımıyla istek at.
4. Yanıtı **ortak biçime** çevir: `{ ok, grup, detay, birim, teslim }`. Her firma kendi dilini konuşur; sistemin geri kalanı tek bir dil bilir.
5. Yanıttaki kod, sorulan kodla aynı değilse **reddet**. Yanlış gönderinin durumunu kaydetmek, hiç kaydetmemekten kötüdür.
6. [`durumKaydet`](../src/worker.js#L97): eski durumla karşılaştır. Değiştiyse `degisti` zamanını güncelle ve `gecmis`'e yaz; değişmediyse yalnızca `kontrol` zamanını güncelle. Hepsi tek bir `batch` içinde yapılır, ya hepsi olur ya hiçbiri.

> 📘 **Saf fonksiyon (pure function):** Aynı girdiye hep aynı çıktıyı veren, ağa ve diske dokunmayan fonksiyon. `cozJson` saf olduğu için internet olmadan, örnek bir JSON ile test edilebiliyor. Ağ çağrısını (`yurticiSorgula`) yorumlamadan (`cozJson`) **ayırmak**, test edilebilirliğin anahtarıdır.

### 6.3 Toplu sorgu ve dayanıklılık
45 gönderiyi arka arkaya sorgulamak, karşı sunucuya yük bindirebilir ve sizi engelletebilir. Kullanılan önlemler:

| Önlem | Nasıl | Nerede |
|---|---|---|
| **Sıralı + aralıklı** | Aynı anda değil, birer birer; aralarında 2,5 sn | `toplu()` app.html, `otomatik()` worker.js |
| **Yeniden deneme** | Geçici hatada (bağlantı koptu, 5xx) 8 sn bekleyip 1 kez daha | `tekSorgu()` |
| **Geri çekilme** | 401/403/429 gelirse o firmaya **15 dk hiç sorma** (`ayar` tablosunda `bekleme:yurtici`) | `resmiSorgu()` |
| **Devre kesici** | Üst üste 5 hata ve hiç başarı yoksa turu durdur | `toplu()` |
| **Kullanıcıya kontrol** | İlerleme çubuğu + Durdur düğmesi | arayüz |

> 📘 **Devre kesici (circuit breaker):** Evdeki sigorta gibi: aşırı hata görünce devreyi açar ve bir süre denemeyi keser. Böylece hem karşı taraf hem de siz boşuna yorulmazsınız. **Oran sınırlama (rate limiting)** ise birim zamanda yapılan istek sayısını sınırlamaktır.

### 6.4 Otomatik (cron) sorgu seçimi
[`otomatik()`, src/worker.js:225](../src/worker.js#L225) hangi gönderilere bakacağını şöyle seçer:
- yalnızca otomatik sorgusu olan firmalar,
- yalnızca **nihai olmayan** durumlar (Ulaştırılan ve İade edilen bir daha sorulmaz),
- **en uzun süredir bakılmayan önce** (`ORDER BY kontrol`), en fazla 40 tane.

Cron ifadesi `0 5-17/2 * * *` UTC saatiyle yazılır: 05, 07, … 17 UTC, Türkiye saatiyle 08:00 ile 20:00 arası, 2 saatte bir.

### 6.5 Desi hesabı
[`desiHesapla`, src/app.html:349](../src/app.html#L349)

```
her koli için:  desi = en × boy × yükseklik (cm) ÷ bölen        (yurt içi bölen genelde 3000)
                ücretli = max(desi, gerçek kg)                    ← firma hangisi büyükse onu ücretlendirir
                yuvarlı = ⌈ücretli⌉                               ← çoğu firma bir üst tam sayıya yuvarlar
toplam = Σ (koli değeri × adet)
```
Örnek: 50×40×30 cm, 25 kg, 2 adet → desi 20, ücretli max(20, 25) = 25, toplam **50**.
Hafif ama hacimli bir koli (yastık) desiden, küçük ama ağır bir koli (cıvata) kilodan ücretlenir.

### 6.6 Firma tanıma
[`firmaTahmin` / `firmaBul`, src/firmalar.js:45](../src/firmalar.js#L45)
- **Koddan:** yalnızca biçimi ayırt edici olanlar tahmin edilir: UPS `1Z` + 16 karakter, PTT `AB123456789TR` (evrensel posta biçimi). 12 haneli bir sayı Yurtiçi de olabilir Aras da; bu durumda tahmin **edilmez**, kullanıcı seçer. Yanlış tahmin, hiç tahmin etmemekten kötüdür.
- **Yazıdan:** "MNG Kargo", "aras", "yurtiçi" gibi serbest yazımlar takma ad listesiyle eşlenir. Birden çok eşleşmede **en uzun önek** kazanır ("dhl ecommerce" → DHL eCommerce, "dhl" → DHL Express).

### 6.7 Toplu işlemler: arşivle, geri al, sil, gruba taşı
[`/api/toplu`, src/worker.js](../src/worker.js) tek bir uçtan beş işlem yapar. Arayüz hangi gönderilerin etkileneceğini hesaplar ve sunucuya yalnızca **kimlik listesini** gönderir:

| Arayüzde | Gönderilen kimlikler |
|---|---|
| Kartta "Arşivle" / "Kalıcı sil" | o tek gönderi `[12]` |
| "Seç" modunda işaretlenenler | işaretlenenler `[3, 7, 9]` |
| Toplu gönderi panelinde "Tamamlananları arşivle" | o gruptaki Ulaştırılan + İade edilen gönderiler |
| "Tümünü arşivle" / "Tümünü geri al" | o gruptaki bütün gönderiler |

```
1. kimlikleri temizle: sayıya çevir, tam sayı ve > 0 olanları al, tekrarları at, en fazla 500
2. listeyi tek bir JSON metni olarak SQL'e ver:  ... WHERE id IN (SELECT value FROM json_each(?))
3. silme ise sırayla: gecmis → durum → gonderi  (önce bağımlılar, sonra asıl kayıt)
4. hepsini tek bir batch içinde çalıştır → ya hepsi olur ya hiçbiri
```
> 📘 **Neden `json_each`?** 40 kimlik için `IN (?,?,?,…)` yazmak hem çirkin hem de yer tutucu sınırına takılabilir. `json_each`, SQLite'ın JSON dizisini geçici bir tabloya çeviren fonksiyonudur. Böylece liste ne kadar uzun olursa olsun **tek bir** yer tutucu kullanılır ve SQL enjeksiyonu riski yine sıfır kalır.

> 📘 **Atomiklik (atomicity):** Silme üç tabloya dokunur. Ortada bir hata olsa, geçmişi silinmiş ama kendisi duran "yetim" bir gönderi kalabilirdi. `env.DB.batch([...])` bu üç komutu tek bir **işlem (transaction)** olarak çalıştırır.

Toplu gönderiyi silmenin iki yolu var. **"Grubu kaldır"** yalnızca grubu siler; gönderiler `parti_id = NULL` olarak listede kalır. **"Tamamen sil"** ise içindeki gönderileri de (arşivdekiler dahil) kalıcı siler. Devam eden bir gruba gönderi eklemek (`/api/ekle` + `parti`) ve gruptan çıkarmak (`partidenCikar`) da aynı yapıyı kullanır.

---

## 7. Mühendislik kararları ve desenler

| Karar | Seçilen | Alternatif | Neden |
|---|---|---|---|
| Çok firma desteği | **Adaptör deseni**: her firma `{ok, grup, detay…}` döndüren bir fonksiyon; [`SORGULAYICI`](../src/firmalar.js#L32) tablosu | Her firma için `if/else` dalları | Yeni firma eklemek = 1 dosya + 1 satır. Sistemin geri kalanı değişmez (**açık/kapalı ilkesi**: genişlemeye açık, değişikliğe kapalı) |
| Firma bilgisi nerede | Tek **kayıt (registry)**: [`FIRMALAR`](../src/firmalar.js#L8); arayüz `/api/firmalar`'dan alır | Listeyi hem sunucuya hem arayüze yazmak | **Tek doğruluk kaynağı (single source of truth)**: iki kopya er geç birbirinden ayrılır |
| Doğrulanamayan firmalar | Resmî sayfa bağlantısı + **elle durum** | Tahmini bir kazıyıcı yazıp "çalışıyor" demek | Gerçek gönderi koduyla denenmemiş kod üretimde sessizce yanlış veri üretir. Dürüst eksik, gizli hatadan iyidir |
| Captcha'lı siteler (Sürat, DHL eCommerce) | Otomatik sorgu **yok** | Captcha çözücü | Captcha "insan olmayan girmesin" demektir; aşmak sitenin kurallarını çiğner. Doğru yol resmî API anlaşması (3. aşama) |
| Canlı sisteme dokunma | Ayrı klasör, ayrı Worker, ayrı D1, **ayrı çerez adı** (`kmerkez`) | Var olanı güncellemek | Kullanıcının günlük kullandığı servis risk almaz. Çerez adı farklı olduğu için iki panel aynı tarayıcıda birbirinin oturumunu bozmaz |
| Başlangıç verisi | Excel → SQL üreticisi, **tekrar çalıştırılabilir** (`INSERT OR IGNORE`) | Elle SQL yazmak | **Idempotent:** 10 kez çalıştırmak 1 kez çalıştırmakla aynı sonucu verir; kurulum betiği güvenle tekrarlanır |
| Yapılandırma | `wrangler.jsonc` dosyasında (kodla birlikte) | Panelden tıklayarak ayarlamak | **Yapılandırma kod olarak (configuration as code):** nerede ne çalıştığı dosyadan okunur, kopyalanabilir, geri alınabilir |
| Sırlar | PIN `wrangler secret` ile (bulutta şifreli), yerelde `.dev.vars` (git dışı) | PIN'i koda yazmak | Kod paylaşılabilir; sır paylaşılmamalı |

---

## 8. Güvenlik

Tek kullanıcılı kişisel bir panel bile internete açıktır. Katman katman savunma (**defense in depth**):

| Tehdit | Önlem | Kod |
|---|---|---|
| PIN tahmini (kaba kuvvet) | IP başına 15 dk'da 6, tüm dünyadan 40 deneme | [`girisYap`](../src/worker.js#L60) |
| Zamanlama saldırısı | PIN'ler özetlenip **sabit zamanlı** karşılaştırılır (`esit`): yanlış PIN'in kaçıncı hanede yanlış olduğu yanıt süresinden anlaşılamaz | [`esit`](../src/worker.js#L28) |
| Veritabanı sızarsa oturum çalınması | Çerezdeki rastgele anahtarın kendisi değil, **SHA-256 özeti** saklanır | [`ozet`](../src/worker.js#L24) |
| Çerez çalınması / başka siteden kullanma | `HttpOnly` (JS okuyamaz), `Secure` (yalnız HTTPS), `SameSite=Strict`, `__Host-` öneki | [`cerezYaz`](../src/worker.js#L51) |
| **CSRF** (başka site adına istek) | Her POST'ta `Origin` başlığı bizim adresimiz mi? Değilse 403 | [`fetch`](../src/worker.js#L244) |
| **XSS** (sayfaya kod sokma) | Arayüz veriyi hep `textContent` ile yazar (`innerHTML` yok) + sıkı **CSP** başlığı | [`CSP`](../src/worker.js#L18) |
| Yanlışlıkla toplu silme | Kalıcı silme her zaman onay ister; onayda kaç gönderinin henüz **tamamlanmadığı** yazar ve "yalnızca kaldırmak istiyorsan Arşivle" diye yönlendirir. Sunucu tek istekte en fazla 500 kimlik kabul eder | `silOnay` app.html, `idListesi` worker.js |
| Açılış şifresinin kötüye kullanılması (08.12) | Şifre Ayarlar'dan açılıp kapatılabilir, ama **iki yönde de mevcut PIN** istenir ve bu denemeler girişle aynı kaba kuvvet sayacına yazılır. Şifre kapalıyken adresi bulan biri şifreyi "açıp" sahibini dışarıda bırakamaz. Şifre kapatılınca eski oturumlar silinir. Ayar tablosunda `pin_acik` yoksa şifre **açık** sayılır (güvenli varsayılan) | `pinAcik`, `pinDogru`, `denemeSiniriAsildi` worker.js |
| SQL enjeksiyonu | Tüm sorgular `?` yer tutucu + `bind()` ile; kullanıcı girdisi SQL metnine hiç eklenmez | tüm `prepare()` çağrıları |
| CSV formül enjeksiyonu | `=`, `+`, `-`, `@` ile başlayan hücrelerin önüne `'` eklenir (Excel formül çalıştırmasın) | [`csv`](../src/worker.js#L129) |
| Arama motoru dizinlemesi | `robots.txt` → `Disallow: /` | `fetch` |

> 📘 **En az yetki ve en az bilgi ilkesi:** Saklamak zorunda olmadığınızı saklamayın (anahtarın kendisi yerine özeti). Göstermek zorunda olmadığınızı göstermeyin (hata mesajı "PIN yanlış" der, "3. hane yanlış" demez).

---

## 9. Test ve doğrulama

| Seviye | Ne | Nasıl çalıştırılır | Sonuç (05.12.2026) |
|---|---|---|---|
| Birim (çevrimdışı) | Durum gruplama, JSON çözümleme, firma tanıma, kod doğrulama, desi | `npm test` | ✅ geçti |
| Canlı entegrasyon | Yurtiçi servisine gerçek bir sorgu | `npm run test-canli` | ✅ |
| Uçtan uca (yerel) | Giriş, yanlış Origin=403, liste, ekleme, hatalı satırlar, elle durum, geçmiş, CSV | curl ile, port 8788 | ✅ |
| Duman testi (canlı) | Yayından sonra: giriş sayfası, yanlış PIN=401, doğru PIN=303, 45 gönderi, gerçek sorgu, **eski servis hâlâ 200** | curl ile | ✅ |
| Arayüz | Betik söz dizimi (`node --check`), kullanılan tüm öğe kimlikleri sayfada var mı | betik | ✅ · ekranda gözle deneme **kullanıcıda** |
| Toplu gönderi / arşiv / silme (yerel, 08.12.2026) | Yeni grupla ekleme, var olan gruba ekleme, arşivle, geri al, gruptan çıkar, var olmayan gruba taşıma (404), kalıcı silmede geçmişin de silinmesi, grubu kaldır / tamamen sil, hatalı istekler (400), yanlış Origin (403), CSV'de grup sütunu | curl + görünmez Edge ile tıklama ve ekran görüntüsü | ✅ |
| Yurtiçi dışı firmaların otomatik sorgusu | — | — | ❌ **Yapılmadı:** gerçek gönderi kodu yok, bu yüzden otomatik sorgu eklenmedi |

> 📘 **Test piramidi:** Altta çok sayıda hızlı, ağsız birim testi; ortada daha az entegrasyon testi; tepede birkaç uçtan uca test. Ağa bağlı testler yavaş ve kararsızdır, bu yüzden `npm test` bilerek ağa çıkmaz.

---

## 10. Dağıtım ve işletim

```
 Bilgisayar (yerel)                                       Cloudflare (bulut)
 ─────────────────                                        ──────────────────
 Yerel_Baslat.cmd → wrangler dev --local :8788           https://kargotakipmerkezi.xair.workers.dev
 D1 = .wrangler/ içindeki SQLite dosyası                  D1 kargo-merkez (Doğu Avrupa bölgesi)
 PIN = .dev.vars                                          PIN = wrangler secret (şifreli)
 cron çalışmaz                                            cron 08–20 arası 2 saatte bir
```

İlk yayında atılan adımlar (05.12.2026):
```bash
npx wrangler d1 create kargo-merkez --location eeur      # bulutta veritabanı aç → kimliği wrangler.jsonc'ye yaz
npx wrangler d1 migrations apply kargo-merkez --remote   # tabloları kur
npx wrangler d1 execute kargo-merkez --remote --file=araclar/seed.sql   # 45 gönderiyi yükle
npx wrangler deploy                                      # kodu yayınla + cron'u bağla
npx wrangler secret put PANEL_PIN                        # PIN'i şifreli sakla
```
Sonraki yayınlar: `Cloudflare_Yayinla.cmd` (göçler + deploy).

| İşlem | Komut |
|---|---|
| Canlı günlükleri izle | `npx wrangler tail` |
| Önceki sürüme dön | `npx wrangler rollback` (yalnızca kodu geri alır, veritabanını değil) |
| Canlı veritabanına SQL | `npx wrangler d1 execute kargo-merkez --remote --command "SELECT ..."` |
| Veritabanını bir ana geri sar | D1 **Time Travel**: `npx wrangler d1 time-travel restore kargo-merkez --timestamp=...` |

> 📘 **Ortam ayrımı (environments):** Aynı kod iki yerde, iki ayrı veriyle çalışır: yerel (deneme) ve canlı (gerçek). Denemeler canlı veriyi asla kirletmemeli. Bu projede `--local` ve `--remote` bayrakları bu sınırı çiziyor.

---

## 11. Geliştirme süreci ve AI araçları

| Araç | Rolü |
|---|---|
| **Claude Code** (Anthropic, model Claude Opus 5.5) | VS Code içinde çalışan bir AI kodlama ajanı. Bu projede: eski kodu okudu, siteleri araştırdı, kargo sitelerini `curl` ile yokladı, kodu yazdı, testleri koştu, yerelde ve bulutta denedi, belgeleri yazdı |
| **OpenAI Codex** (önceki dönem) | İlk sürümü yazdı. Ağ engeli teşhis edilemediği için yarım kaldı; kalıntıları bu projeden tamamen çıkarıldı |
| Claude Code araçları | `Read/Write/Edit` (dosya), `Grep/Glob` (arama), `Bash/PowerShell` (komut), `WebFetch/WebSearch` (araştırma) |

İzlenen yöntem. Bunu kendi projelerinizde de uygulayabilirsiniz:
1. **Önce oku, sonra yaz.** Var olan kod, şema ve testler okunmadan tek satır değiştirilmedi.
2. **Keşfi kanıtla yap.** "Aras'ın takip adresi şudur" demeden önce adres sahte bir kodla yoklandı; 200/403/404 ve captcha sonuçlarına göre karar verildi (README'deki tablo).
3. **Küçük adım, hemen doğrula.** Her parçadan sonra test, sonra yerel deneme, en son yayın.
4. **Geri dönüşü zor işlerde onay al.** Buluta yayın, kullanıcı "çalışsın" dedikten sonra yapıldı.
5. **Dürüst raporla.** Doğrulanmayan (DHL Express, Aramex bağlantıları, Yurtiçi dışı otomatik sorgu) açıkça "doğrulanmadı" diye yazıldı.

> 📘 **AI ile çalışırken mühendisin rolü:** AI hızlı yazar; **ne yapılacağına, neyin yeterince doğrulandığına ve hangi riskin kabul edildiğine** karar veren sizsiniz. "Mobil servise dokunma", "Codex'le bağı kes", "buluta yayınla" kararları mimari kararlardır ve sizden geldi.

---

## 12. Sınırlamalar ve teknik borç

- Otomatik sorgu yalnızca Yurtiçi'de var. Diğer 11 firma bağlantı + elle durum ile takip ediliyor.
- DHL Express ve Aramex takip bağlantıları otomatik denemede yanıt vermedi; tarayıcıda çalışması bekleniyor ama doğrulanmadı.
- Tek kullanıcı / tek PIN var; kullanıcı ve yetki yönetimi yok.
- `app.html` 400 satıra yaklaştı. Büyümeye devam ederse sekmeleri ayrı modüllere bölmek gerekecek.
- Desi yuvarlaması "bir üst tam sayı" varsayımıyla yapılıyor; firmaya özel kurallar (0,5'e yuvarlama, en az 1 desi) henüz yok.
- Codex döneminden kalan eski durum geçmişi aktarılmadı (bilinçli karar); geçmiş 05.12.2026'dan başlıyor.

---

## 13. Öğrenme köşesi

### Sözlük
| Terim | Kısaca |
|---|---|
| API | İki yazılımın konuşma sözleşmesi; burada `/api/...` adresleri |
| JSON | Veri taşıma biçimi: `{"grup":"Ulaştırılan"}` |
| HTTP durum kodu | 200 tamam · 303 yönlendir · 401 kimlik yok · 403 yasak · 404 yok · 429 çok istek · 5xx sunucu hatası |
| Edge (kenar) | Kullanıcıya en yakın veri merkezinde çalışmak |
| Cron | Zamanlanmış görev ifadesi: `dakika saat gün ay haftanın-günü` |
| Idempotent | Tekrar çalıştırınca sonucu değişmeyen işlem |
| UPSERT | "Varsa güncelle, yoksa ekle" (`INSERT … ON CONFLICT DO UPDATE`) |
| Batch / işlem | Birden çok SQL'in birlikte yapılması (hep ya da hiç) |
| Hash / özet | Tek yönlü parmak izi (SHA-256); geri çevrilemez |
| CSRF / XSS / CSP | Başka site adına istek / sayfaya kod sokma / tarayıcıya "yalnız bunlara izin ver" listesi |
| PWA | Ana ekrana eklenebilen web uygulaması |
| Adaptör deseni | Farklı arayüzleri tek ortak arayüze çeviren ara katman |

### Alıştırmalar (kolaydan zora)
1. **SQL:** Canlı veritabanında il bazında "Teslim edilemeyen" sayısını bulun.
   İpucu: `SELECT g.il, COUNT(*) FROM gonderi g JOIN durum d ON d.gid=g.id WHERE d.grup='Teslim edilemeyen' GROUP BY g.il`
2. **Okuma:** `grupBul` kurallarının sırasını değiştirirseniz hangi test kırılır? Önce tahmin edin, sonra `npm test` ile deneyin (sonra geri alın).
3. **Tasarım:** Desi hesabına "en az 1 desi" kuralı eklemek için hangi satırı değiştirirdiniz? Hangi testi eklerdiniz?
4. **Mimari:** 2. aşamadaki "durum değişince bildirim" özelliği için `durumKaydet` içinde nereye kanca (hook) koyardınız? Bildirim başarısız olursa sorgu da başarısız sayılmalı mı?
5. **Adaptör:** Elinize gerçek bir Aras kodu geçtiğinde `src/aras.js` için hangi adımları izlersiniz? (İpucu: önce tarayıcının geliştirici araçlarında Ağ/Network sekmesine bakın.)

### Okuma önerileri
- Cloudflare Workers ve D1 resmî belgeleri: developers.cloudflare.com/workers · /d1
- MDN Web Docs (fetch, Clipboard, Web Share, CSP, çerezler): developer.mozilla.org
- OWASP Top 10: web güvenliğinin en yaygın 10 açığı
- *Designing Data-Intensive Applications* (Martin Kleppmann): veri sistemleri mimarisi için temel kitap
