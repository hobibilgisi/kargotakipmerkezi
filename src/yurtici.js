// Yurtiçi Kargo gönderi sorgusu.
// Kaynak: Yurtiçi'nin kendi web sitesindeki takip kutusunun arka planda çağırdığı JSON servisi.
// Yanıt örneği (kısaltılmış): { Id, ShipmentStatus, ShipmentStatusDescription, DeliveryDate,
//   LastProcessDate:"20261203144100", DeliveryUnitName, DeliveryUnitTel, ErrorMessage }
export const SERVIS = 'https://www.yurticikargo.com/service/shipmentstracking?language=tr&id=';

// Tüm firmalarda ortak kullanılan durum grupları
export const GRUPLAR = ['Devam eden', 'Ulaştırılan', 'Teslim edilemeyen', 'İade edilen'];
export const NIHAI = ['Ulaştırılan', 'İade edilen'];   // bunlar otomatik sorguda tekrar sorulmaz

const kucuk = s => s.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();

// Firmanın serbest metin durumunu 4 gruptan birine eşler. Sıra önemlidir:
// "TESLİM EDİLEMEDİ(İADE İSTEĞİ)" hem "iade" hem "edilemedi" içerir → önce iade kuralı (süreç/istek hariç) denenir.
export function grupBul(durum) {
  const d = kucuk(durum);
  if (!d) return null;
  if (d.includes('iade') && (d.includes('edildi') || d.includes('teslim')) && !d.includes('süre') && !d.includes('isteği')) return 'İade edilen';
  if (d.includes('edilemedi') || d.includes('teslim edilemez')) return 'Teslim edilemeyen';
  if (d.includes('teslim edildi')) return 'Ulaştırılan';
  return 'Devam eden';
}

// "20261203144100" → "03.12.2026 14:41"
const islemZamani = s => /^\d{12,14}$/.test(s || '') ? `${s.slice(6, 8)}.${s.slice(4, 6)}.${s.slice(0, 4)} ${s.slice(8, 10)}:${s.slice(10, 12)}` : '';

// Saf fonksiyon (ağ yok): JSON yanıtını ortak sonuç biçimine çevirir → test edilebilir
export function cozJson(j, kod) {
  if (!j || typeof j !== 'object') return { ok: false, hata: 'Yanıt okunamadı.' };
  if (j.ErrorMessage) return { ok: false, hata: 'Yurtiçi: ' + j.ErrorMessage };
  if (String(j.Id) !== kod) return { ok: false, hata: 'Yanıtta gönderi kodu doğrulanamadı.' };
  const durum = String(j.ShipmentStatus || '').trim();
  const grup = grupBul(durum);
  if (!grup) return { ok: false, hata: 'Gönderi durumu okunamadı.' };
  const aciklama = String(j.ShipmentStatusDescription || '').replace(/\s+/g, ' ').trim();
  const teslim = String(j.DeliveryDate || '').trim();
  const son = islemZamani(j.LastProcessDate);
  return {
    ok: true, grup,
    detay: [durum, aciklama, teslim ? 'Teslim: ' + teslim : (son ? 'Son işlem: ' + son : '')].filter(Boolean).join(' · '),
    birim: [j.DeliveryUnitName, j.DeliveryUnitTel].filter(Boolean).join(' · '),
    teslim,
  };
}

// Ağ çağrısı. Dönüş: { ok, grup, detay, birim, teslim } ya da { ok:false, hata, gecici?, bekle?, bekleSn? }
//  gecici: kısa süre sonra yeniden denenebilir · bekle: servis bizi sınırladı, bir süre hiç sorma
export async function yurticiSorgula(kod) {
  let r;
  try {
    r = await fetch(SERVIS + kod, {
      signal: AbortSignal.timeout(15000),
      headers: { 'x-requested-with': 'XMLHttpRequest', 'accept': 'application/json' },
    });
  } catch {
    return { ok: false, gecici: true, hata: 'Yurtiçi servisine bağlanılamadı.' };
  }
  if (!r.ok) {
    const bekle = [401, 403, 429].includes(r.status);
    return { ok: false, gecici: !bekle, bekle, bekleSn: Number(r.headers.get('retry-after')) || 0, hata: 'Yurtiçi servisi · HTTP ' + r.status };
  }
  return cozJson(await r.json().catch(() => null), kod);
}
