// Çevrimdışı testler (ağ kullanmaz): firma kaydı, kod doğrulama, durum grupları, desi hesabı.
// Canlı Yurtiçi testi için: npm run test-canli
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { grupBul, cozJson } from '../src/yurtici.js';
import { FIRMALAR, firmaBul, firmaTahmin, kodGecerli, kodDuzelt, firmaListesi, sorgula } from '../src/firmalar.js';

// Durum grupları
const ornek = { 'TESLİM EDİLDİ': 'Ulaştırılan', 'TESLİM EDİLEMEDİ': 'Teslim edilemeyen', 'TESLİM EDİLEMEDİ(İADE İSTEĞİ)': 'Teslim edilemeyen',
  'GÖNDERİCİYE İADE EDİLDİ': 'İade edilen', 'İADE EDİLDİ': 'İade edilen', 'İADE SÜRECİNDE': 'Devam eden', 'TAŞIMA DURUMUNDA': 'Devam eden', 'Dağıtıma çıktı': 'Devam eden' };
for (const [d, g] of Object.entries(ornek)) assert.equal(grupBul(d), g, d);

// Yurtiçi JSON çözümleyici (ağsız, örnek yanıtla)
let c = cozJson({ Id: 600000000001, ShipmentStatus: 'TESLİM EDİLDİ', ShipmentStatusDescription: '', DeliveryDate: '3 Aralık 2026 14:41', DeliveryUnitName: 'ORNEK SUBE', DeliveryUnitTel: '03120000000' }, '600000000001');
assert.deepEqual(c, { ok: true, grup: 'Ulaştırılan', detay: 'TESLİM EDİLDİ · Teslim: 3 Aralık 2026 14:41', birim: 'ORNEK SUBE · 03120000000', teslim: '3 Aralık 2026 14:41' });
c = cozJson({ Id: 1, ShipmentStatus: 'TAŞIMA DURUMUNDA', LastProcessDate: '20261203144100' }, '1');
assert.equal(c.detay, 'TAŞIMA DURUMUNDA · Son işlem: 03.12.2026 14:41');
assert.equal(cozJson({ Id: 2, ShipmentStatus: 'X' }, '3').ok, false, 'kod uyuşmazlığı reddedilir');
assert.equal(cozJson({ ErrorMessage: 'Bulunamadı' }, '3').hata, 'Yurtiçi: Bulunamadı');
assert.equal(cozJson(null, '3').ok, false);

// Firma kaydı
assert.equal(new Set(FIRMALAR.map(f => f.id)).size, FIRMALAR.length, 'firma kimlikleri benzersiz');
for (const f of FIRMALAR) assert.ok(/^https:\/\//.test(f.link), f.id + ' link https');
assert.deepEqual(firmaListesi().filter(f => f.otomatik).map(f => f.id), ['yurtici']);
const yazim = { 'Yurtiçi': 'yurtici', 'yurtiçi kargo': 'yurtici', 'ARAS KARGO': 'aras', 'mng': 'dhlecom', 'MNG Kargo': 'dhlecom', 'dhl ecommerce': 'dhlecom',
  'DHL Express': 'dhlexpress', 'dhl': 'dhlexpress', 'Sürat': 'surat', 'surat kargo': 'surat', 'PTT': 'ptt', 'Trendyol Express': 'trendyol', 'hepsijet': 'hepsijet', 'ups': 'ups', 'xyz': null, '': null };
for (const [y, id] of Object.entries(yazim)) assert.equal(firmaBul(y), id, 'firmaBul ' + y);

// Kod
assert.equal(kodDuzelt(' 1z 999aa1 '), '1Z999AA1');
assert.equal(firmaTahmin('1Z999AA10123456784'), 'ups');
assert.equal(firmaTahmin('RR123456789TR'), 'ptt');
assert.equal(firmaTahmin('600000000001'), null);
assert.ok(kodGecerli('yurtici', '600000000001'));
assert.ok(!kodGecerli('yurtici', 'ABC123456'));
assert.ok(kodGecerli('aras', 'ABC123456'));
assert.ok(!kodGecerli('aras', '12<3>'));
assert.ok(!kodGecerli('yok', '600000000001'));
const r = await sorgula('aras', '1234567890');
assert.equal(r.ok, false); assert.match(r.hata, /otomatik sorgu yok/);

// Desi (app.html içindeki fonksiyon)
const html = readFileSync(new URL('../src/app.html', import.meta.url), 'utf8');
const kaynak = html.split('//DESI-BASLA')[1].split('//DESI-BITIS')[0];
const desiHesapla = new Function(kaynak + '; return desiHesapla;')();
let d = desiHesapla([{ en: 30, boy: 20, yuk: 10, kg: 1, adet: 1 }], 3000);
assert.equal(d.desi, 2); assert.equal(d.ucretli, 2); assert.equal(d.yuvarli, 2);
d = desiHesapla([{ en: 50, boy: 40, yuk: 30, kg: 25, adet: 2 }, { en: 10, boy: 10, yuk: 10, kg: '', adet: 1 }], 3000);
assert.equal(d.desi, 40 + 1 / 3); assert.equal(d.kg, 50); assert.equal(d.ucretli, 50 + 1 / 3); assert.equal(d.yuvarli, 51); assert.equal(d.adet, 3);
d = desiHesapla([{ en: 50, boy: 40, yuk: 30, kg: 1 }], 5000);
assert.equal(d.desi, 12);
d = desiHesapla([{ en: '', boy: 10, yuk: 10 }], 3000);
assert.equal(d.adet, 0); assert.equal(d.satirlar[0], null);

console.log('Tüm çevrimdışı testler geçti.');
