// Kargo firmaları kaydı.
// link: resmî takip sayfası; {kod} varsa kod adrese yerleştirilir, yoksa arayüz kodu panoya kopyalar.
// Otomatik sorgu yalnızca SORGULAYICI içinde fonksiyonu olan firmalarda yapılır.
// Yeni firmaya otomatik sorgu eklemek: src/<firma>.js yaz, { ok, grup, detay, birim, teslim } döndür, aşağıya ekle.
import { yurticiSorgula } from './yurtici.js';
export { GRUPLAR, NIHAI } from './yurtici.js';   // ortak durum grupları (NIHAI: otomatik sorguda tekrar sorulmaz)

export const FIRMALAR = [
  { id: 'yurtici', ad: 'Yurtiçi Kargo', renk: '#1f4e9a', takma: ['yurtiçi', 'yurtici', 'yk'], desen: '^\\d{8,14}$',
    link: 'https://selfservis.yurticikargo.com/reports/SSWDocumentDetail.aspx?DocId={kod}' },
  { id: 'aras', ad: 'Aras Kargo', renk: '#c8102e', takma: ['aras'],
    link: 'https://kargotakip.araskargo.com.tr/mainpage.aspx?code={kod}' },
  { id: 'dhlecom', ad: 'DHL eCommerce (MNG)', renk: '#d40511', takma: ['mng', 'dhl ecommerce', 'dhlecom'],
    link: 'https://www.dhlecommerce.com.tr/gonderitakip', uyari: 'Sayfada doğrulama kodu (captcha) var.' },
  { id: 'ptt', ad: 'PTT Kargo', renk: '#e2a100', takma: ['ptt'],
    link: 'https://www.ptt.gov.tr/' },
  { id: 'surat', ad: 'Sürat Kargo', renk: '#0a3d91', takma: ['sürat', 'surat'],
    link: 'https://www.suratkargo.com.tr/KargoTakip/?kargotakipno={kod}', uyari: 'Sayfada doğrulama kodu (captcha) var.' },
  { id: 'trendyol', ad: 'Trendyol Express', renk: '#f27a1a', takma: ['trendyol', 'tex'],
    link: 'https://kargotakip.trendyol.com/?orderNumber={kod}' },
  { id: 'hepsijet', ad: 'HepsiJET', renk: '#ff6000', takma: ['hepsijet', 'hepsi jet'],
    link: 'https://www.hepsijet.com/gonderi-takibi' },
  { id: 'kolaygelsin', ad: 'Kolay Gelsin', renk: '#5b2a86', takma: ['kolay gelsin', 'kolaygelsin'],
    link: 'https://www.kolaygelsin.com/tracking' },
  { id: 'ups', ad: 'UPS', renk: '#5c3d1e', takma: ['ups'], link: 'https://www.ups.com/track?tracknum={kod}&loc=tr_TR' },
  { id: 'fedex', ad: 'FedEx', renk: '#4d148c', takma: ['fedex'], link: 'https://www.fedex.com/fedextrack/?trknbr={kod}' },
  { id: 'dhlexpress', ad: 'DHL Express', renk: '#b8860b', takma: ['dhl express', 'dhl'],
    link: 'https://www.dhl.com/tr-tr/home/tracking.html?tracking-id={kod}&submit=1' },
  { id: 'aramex', ad: 'Aramex', renk: '#e31b23', takma: ['aramex'], link: 'https://www.aramex.com/tr/en/track/results?ShipmentNumber={kod}' },
];

const SORGULAYICI = { yurtici: yurticiSorgula };

export const firma = id => FIRMALAR.find(f => f.id === id) || null;
export const otomatikMi = id => !!SORGULAYICI[id];
export const kodDuzelt = s => String(s || '').replace(/\s+/g, '').toUpperCase();

export function kodGecerli(firmaId, kod) {
  if (!/^[A-Z0-9-]{6,40}$/.test(kod)) return false;
  const f = firma(firmaId);
  return !!f && (!f.desen || new RegExp(f.desen).test(kod));
}

// Biçimi ayırt edici olan kodlarda firmayı tahmin et (emin değilse null)
export function firmaTahmin(kod) {
  if (/^1Z[0-9A-Z]{16}$/.test(kod)) return 'ups';
  if (/^[A-Z]{2}\d{9}TR$/.test(kod)) return 'ptt';
  return null;
}

// "Aras", "mng", "yurtiçi kargo" gibi yazımları firma kimliğine çevir
export function firmaBul(yazi) {
  const y = String(yazi || '').toLocaleLowerCase('tr-TR').trim();
  if (!y) return null;
  if (firma(y)) return y;
  const uygun = FIRMALAR.filter(f => f.ad.toLocaleLowerCase('tr-TR') === y || f.takma.some(t => y === t || y.startsWith(t + ' ')));
  return uygun.length ? uygun.sort((a, b) => Math.max(...b.takma.map(t => y.startsWith(t) ? t.length : 0)) - Math.max(...a.takma.map(t => y.startsWith(t) ? t.length : 0)))[0].id : null;
}

export async function sorgula(firmaId, kod) {
  const fn = SORGULAYICI[firmaId];
  if (!fn) return { ok: false, hata: (firma(firmaId)?.ad || 'Bu firma') + ' için otomatik sorgu yok; resmî sayfadan bakıp durumu elle güncelleyebilirsin.' };
  return fn(kod);
}

// Arayüze gönderilecek özet
export const firmaListesi = () => FIRMALAR.map(({ id, ad, renk, link, uyari, desen }) => ({ id, ad, renk, link, uyari: uyari || '', desen: desen || '', otomatik: otomatikMi(id) }));
