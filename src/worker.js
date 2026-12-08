// Kargo Takip Merkezi — Cloudflare Worker + D1 (çok firmalı gönderi takibi)
// Giriş: 4 haneli PIN (wrangler secret PANEL_PIN). Oturum çerezi D1'de (özeti) tutulur.
import APP_HAM from './app.html';
import SURUM_HAM from '../SURUM';   // tek satır: AA.BB.CCC (VERSIYONLAMA_STANDARDI.md)
const SURUM = SURUM_HAM.trim();
const APP = APP_HAM.replaceAll('{{SURUM}}', SURUM);
import { GRUPLAR, NIHAI, firma, otomatikMi, kodDuzelt, kodGecerli, firmaTahmin, firmaBul, sorgula, firmaListesi, FIRMALAR } from './firmalar.js';

const OTURUM_SN = 30 * 24 * 3600;            // 30 gün açık kalsın (mobil kullanım)
const DENEME_LIMIT = 6, DENEME_SURE = 15 * 60 * 1000;
const GENEL_LIMIT = 40;                      // tüm IP'ler toplamı / 15 dk
const BEKLEME_MIN = 15 * 60 * 1000;          // 403/429/503 sonrası bekleme
const SORGU_ARALIK = 2500;                   // ardışık resmî sorgular arası (ms)

const GUVENLIK = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
};
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const json = (x, status = 200) => Response.json(x, { status, headers: GUVENLIK });
const html = (s, status = 200, extra = {}) => new Response(s, { status, headers: { ...GUVENLIK, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP, ...extra } });
const simdi = () => new Date().toISOString();

async function ozet(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function esit(a, b) { // sabit zamanlı karşılaştırma
  if (a.length !== b.length) return false;
  let f = 0; for (let i = 0; i < a.length; i++) f |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return f === 0;
}
const kac = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Giriş ekranı ----------
const girisSayfasi = (uyari = '') => `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#1b2d4f"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/ikon.svg"><title>Kargo Takip Merkezi · Giriş</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;background:#eef1f7;color:#1b2d4f;font:16px system-ui,sans-serif}main{width:min(92%,360px);padding:28px;background:#fff;border-radius:22px;box-shadow:0 10px 40px #1b2d4f1c}small{color:#c4572a;font-weight:700;letter-spacing:2px}h1{font-size:26px;margin:10px 0 22px}input,button{width:100%;padding:14px;border-radius:12px;font-size:22px;margin-top:10px}input{border:1px solid #8f9bb3;text-align:center;letter-spacing:12px}button{background:#1b2d4f;color:#fff;border:0;font-weight:600}p{color:#953822;min-height:1.4em}</style>
<main><small>KARGO TAKİP MERKEZİ</small><h1>Gönderi takibi</h1><form method="post" action="/giris"><label for="pin">Şifre</label><input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" pattern="[0-9]{4}" maxlength="4" required autofocus><button>Giriş yap</button></form><p role="status">${kac(uyari)}</p><p style="margin:0;text-align:center;font-size:11px;color:#8f9bb3">sürüm ${SURUM}</p></main></html>`;

const MANIFEST = JSON.stringify({
  name: 'Kargo Takip Merkezi', short_name: 'Kargo Takip', start_url: '/', display: 'standalone',
  background_color: '#f3f5f9', theme_color: '#1b2d4f',
  icons: [{ src: '/ikon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
});
const IKON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1b2d4f"/><path d="M14 24l18-9 18 9v18l-18 9-18-9z" fill="#ffb36b"/><path d="M14 24l18 9 18-9M32 33v18" stroke="#1b2d4f" stroke-width="3" fill="none"/></svg>`;

// ---------- Oturum ----------
// Çerez adı eski panelden farklı (aynı alan adında çakışmasın)
function cerez(req) { return req.headers.get('cookie')?.match(/(?:^|;\s*)(?:__Host-)?kmerkez=([a-f0-9]{64})(?:;|$)/)?.[1]; }
function cerezAdi(url) { return url.protocol === 'https:' ? '__Host-kmerkez' : 'kmerkez'; }
function cerezYaz(url, deger, sure) {
  return `${cerezAdi(url)}=${deger}; ${url.protocol === 'https:' ? 'Secure; ' : ''}HttpOnly; SameSite=Strict; Path=/; Max-Age=${sure}`;
}
async function oturumVar(req, env) {
  const t = cerez(req); if (!t) return false;
  const r = await env.DB.prepare('SELECT bitis FROM oturum WHERE id=?').bind(await ozet(t)).first();
  return !!r && r.bitis > Date.now();
}

// Kaba kuvvet koruması: IP başına ve genel deneme sayacı. Sınır aşıldıysa true döner.
async function denemeSiniriAsildi(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || 'yerel', t = Date.now();
  const say = async anahtar => {
    const r = await env.DB.prepare(`INSERT INTO deneme VALUES(?,1,?) ON CONFLICT(anahtar) DO UPDATE SET
      sayi=CASE WHEN bitis<=? THEN 1 ELSE sayi+1 END, bitis=CASE WHEN bitis<=? THEN excluded.bitis ELSE bitis END RETURNING sayi`)
      .bind(anahtar, t + DENEME_SURE, t, t).first();
    return r.sayi;
  };
  return await say('ip:' + ip) > DENEME_LIMIT || await say('genel') > GENEL_LIMIT;
}
async function pinDogru(env, pin) {
  return !!env.PANEL_PIN && /^\d{4}$/.test(pin) && esit(await ozet('pin:' + pin), await ozet('pin:' + env.PANEL_PIN));
}
// Açılış şifresi ayarı: varsayılan AÇIK. Yalnızca ayar tablosunda açıkça '0' yazıyorsa kapalıdır.
async function pinAcik(env) { return (await ayarOku(env, 'pin_acik')) !== '0'; }

async function girisYap(req, env, url) {
  const ip = req.headers.get('cf-connecting-ip') || 'yerel', t = Date.now();
  if (!(await pinAcik(env))) return new Response(null, { status: 303, headers: { ...GUVENLIK, Location: '/' } });
  if (await denemeSiniriAsildi(req, env))
    return html(girisSayfasi('Çok fazla deneme. 15 dakika sonra tekrar dene.'), 429);
  if (!env.PANEL_PIN) return html(girisSayfasi('Sunucuda PIN tanımlı değil.'), 503);
  const pin = String((await req.formData().catch(() => null))?.get('pin') || '');
  if (!(await pinDogru(env, pin))) return html(girisSayfasi('Şifre yanlış.'), 401);
  const token = await ozet(crypto.randomUUID() + crypto.randomUUID());
  await env.DB.batch([
    env.DB.prepare('DELETE FROM deneme WHERE anahtar=?').bind('ip:' + ip),
    env.DB.prepare('DELETE FROM oturum WHERE bitis<=?').bind(t),
    env.DB.prepare('INSERT INTO oturum VALUES(?,?)').bind(await ozet(token), t + OTURUM_SN * 1000),
  ]);
  return new Response(null, { status: 303, headers: { ...GUVENLIK, Location: '/', 'Set-Cookie': cerezYaz(url, token, OTURUM_SN) } });
}

// ---------- Veri ----------
async function ayarOku(env, ad) { return (await env.DB.prepare('SELECT deger FROM ayar WHERE ad=?').bind(ad).first())?.deger ?? null; }
const ayarYaz = (env, ad, deger) => env.DB.prepare('INSERT OR REPLACE INTO ayar VALUES(?,?)').bind(ad, String(deger)).run();

async function liste(env, arsiv = 0) {
  const { results } = await env.DB.prepare(`SELECT g.id,g.firma,g.kod,g.belge,g.alici,g.il,g.adet,g.cikis,g.parti_id,d.grup,d.detay,d.birim,d.teslim,d.kontrol,d.degisti,d.kaynak,
    (SELECT notu FROM gecmis h WHERE h.gid=g.id AND notu IS NOT NULL AND notu<>'' ORDER BY zaman DESC, id DESC LIMIT 1) AS son_not
    FROM gonderi g LEFT JOIN durum d ON d.gid=g.id WHERE g.arsiv=? ORDER BY g.sira, g.id`).bind(arsiv ? 1 : 0).all();
  const bekleme = {};
  for (const f of FIRMALAR) if (otomatikMi(f.id)) bekleme[f.id] = Number(await ayarOku(env, 'bekleme:' + f.id) || 0);
  return { gonderiler: results, partiler: await partiler(env), bekleme, otomatik: await ayarOku(env, 'otomatik_son') };
}

// ---------- Toplu gönderi (parti) ----------
// Her partinin listede (aktif) ve arşivde kaç gönderisi olduğu
async function partiler(env) {
  const { results } = await env.DB.prepare(`SELECT p.id, p.ad, p.olusturma,
      COALESCE(SUM(g.arsiv=0),0) AS aktif, COALESCE(SUM(g.arsiv=1),0) AS arsivde
    FROM parti p LEFT JOIN gonderi g ON g.parti_id=p.id GROUP BY p.id ORDER BY p.id DESC`).all();
  return results;
}
const partiAdi = b => String(b || '').trim().replace(/\s+/g, ' ').slice(0, 80);
async function partiOlustur(env, ad) {
  return (await env.DB.prepare('INSERT INTO parti(ad,olusturma) VALUES(?,?) RETURNING id').bind(ad, simdi()).first()).id;
}
async function partiVar(env, id) { return !!(await env.DB.prepare('SELECT 1 FROM parti WHERE id=?').bind(id).first()); }

// Gönderi kimlik listesi: tam sayı, tekil, en fazla 500. SQL'e tek bir JSON dizisi olarak gider (json_each).
function idListesi(x) {
  if (!Array.isArray(x)) return [];
  return [...new Set(x.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 500);
}
// Kalıcı silme: geçmiş + durum + gönderi, tek atomik toplu işlemde (batch)
function silIslemleri(env, idJson) {
  const IN = 'IN (SELECT value FROM json_each(?))';
  return [
    env.DB.prepare(`DELETE FROM gecmis WHERE gid ${IN}`).bind(idJson),
    env.DB.prepare(`DELETE FROM durum WHERE gid ${IN}`).bind(idJson),
    env.DB.prepare(`DELETE FROM gonderi WHERE id ${IN}`).bind(idJson),
  ];
}

// Durumu kaydet; değiştiyse geçmişe yaz. s: { grup, detay, birim?, teslim? }
async function durumKaydet(env, gid, s, kaynak) {
  const t = simdi();
  const eski = await env.DB.prepare('SELECT grup,detay FROM durum WHERE gid=?').bind(gid).first();
  const degisti = !eski || eski.grup !== s.grup || eski.detay !== s.detay;
  const islem = [env.DB.prepare(`INSERT INTO durum VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(gid) DO UPDATE SET
     grup=excluded.grup, detay=excluded.detay, birim=COALESCE(excluded.birim,durum.birim), teslim=COALESCE(excluded.teslim,durum.teslim),
     kontrol=excluded.kontrol, kaynak=excluded.kaynak,
     degisti=CASE WHEN durum.grup IS excluded.grup AND durum.detay IS excluded.detay THEN durum.degisti ELSE excluded.degisti END`)
    .bind(gid, s.grup, s.detay, s.birim ?? null, s.teslim ?? null, t, t, kaynak)];
  if (degisti) islem.push(env.DB.prepare('INSERT INTO gecmis(gid,zaman,grup,detay,kaynak) VALUES(?,?,?,?,?)').bind(gid, t, s.grup, s.detay, kaynak));
  await env.DB.batch(islem);
  return { degisti, kontrol: t };
}

// Resmî kaynaktan sorgula (firma bazında bekleme uygular). Kaydetmez.
async function resmiSorgu(env, firmaId, kod) {
  if (!otomatikMi(firmaId)) return { ok: false, otomatikDegil: true, hata: (firma(firmaId)?.ad || 'Bu firma') + ' için otomatik sorgu yok.' };
  const bekleme = Number(await ayarOku(env, 'bekleme:' + firmaId) || 0);
  if (bekleme > Date.now()) return { ok: false, dur: true, hata: firma(firmaId).ad + ' sorguları geçici olarak beklemede. Yeniden: ' + new Date(bekleme).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }) };
  const s = await sorgula(firmaId, kod);
  if (s.bekle) await ayarYaz(env, 'bekleme:' + firmaId, Date.now() + Math.max(BEKLEME_MIN, (s.bekleSn || 0) * 1000));
  if (!s.ok) return { ok: false, dur: !!s.bekle, gecici: !!s.gecici, hata: s.hata };
  return s;
}

async function sorgulaKaydet(env, g, kaynak) {
  const s = await resmiSorgu(env, g.firma, g.kod);
  if (!s.ok) return s;
  const { degisti, kontrol } = await durumKaydet(env, g.id, s, kaynak);
  return { ok: true, kayit: { id: g.id, grup: s.grup, detay: s.detay, birim: s.birim, teslim: s.teslim, kontrol, kaynak }, degisti };
}

function csv(rows) {
  const hucre = v => { let s = v == null ? '' : String(v); if (/^[=+@-]/.test(s.trimStart())) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
  return '﻿' + rows.map(r => r.map(hucre).join(';')).join('\r\n');
}
const trZaman = t => t ? new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) : '';
const firmaAdi = id => firma(id)?.ad || id;

// Satır: kod;belge;alıcı;il;firma  (yalnızca kod da olur). Firma yoksa varsayılan, o da yoksa tahmin.
function satirCoz(satir, varsayilan) {
  const [kodHam = '', belge = '', alici = '', il = '', firmaYazi = ''] = satir.split(/[;\t]/).map(x => x.trim());
  const kod = kodDuzelt(kodHam);
  const f = firmaBul(firmaYazi) || (firmaYazi ? null : (varsayilan && firma(varsayilan) ? varsayilan : firmaTahmin(kod)));
  if (!f) return { kod: kodHam, hata: firmaYazi ? 'firma tanınmadı: ' + firmaYazi : 'firma seçilmedi' };
  if (!kodGecerli(f, kod)) return { kod: kodHam, hata: firmaAdi(f) + ' için geçersiz kod' };
  return { firma: f, kod, belge, alici, il };
}

// ---------- API ----------
async function api(req, env, url) {
  const p = url.pathname, m = req.method;

  // Ayarlar: açılış şifresi ve otomatik sorgu
  if (m === 'GET' && p === '/api/ayarlar')
    return json({ pin: await pinAcik(env), pinTanimli: !!env.PANEL_PIN, otomatik: (await ayarOku(env, 'otomatik_acik')) !== '0' });
  if (m === 'POST' && p === '/api/ayarlar') {
    const b = await req.json().catch(() => ({}));
    if (typeof b.otomatik === 'boolean') await ayarYaz(env, 'otomatik_acik', b.otomatik ? '1' : '0');
    if (typeof b.pin === 'boolean') {
      // Şifreyi açmak da kapatmak da mevcut PIN'i ister: linki bilen biri şifreyi açıp sahibini dışarıda bırakamaz.
      if (!env.PANEL_PIN) return json({ ok: false, hata: 'Sunucuda PIN tanımlı değil (wrangler secret put PANEL_PIN).' }, 400);
      if (await denemeSiniriAsildi(req, env)) return json({ ok: false, hata: 'Çok fazla deneme. 15 dakika sonra tekrar dene.' }, 429);
      if (!(await pinDogru(env, String(b.mevcutPin || '')))) return json({ ok: false, hata: 'PIN yanlış.' }, 401);
      await ayarYaz(env, 'pin_acik', b.pin ? '1' : '0');
      if (!b.pin) await env.DB.prepare('DELETE FROM oturum').run();   // şifre kapanınca eski oturumların anlamı kalmaz
    }
    return json({ ok: true });
  }

  if (m === 'GET' && p === '/api/firmalar') return json({ firmalar: firmaListesi(), gruplar: GRUPLAR });
  if (m === 'GET' && p === '/api/liste') return json(await liste(env, url.searchParams.get('arsiv') === '1'));

  // Seçili gönderilere toplu işlem: arşivle / geri al / kalıcı sil / partiden çıkar / partiye taşı
  if (m === 'POST' && p === '/api/toplu') {
    const b = await req.json().catch(() => ({}));
    const idler = idListesi(b.idler);
    if (!idler.length) return json({ ok: false, hata: 'Gönderi seçilmedi.' }, 400);
    const idJson = JSON.stringify(idler), IN = 'IN (SELECT value FROM json_each(?))';
    let islem;
    switch (b.islem) {
      case 'arsivle': islem = [env.DB.prepare(`UPDATE gonderi SET arsiv=1 WHERE id ${IN}`).bind(idJson)]; break;
      case 'geriAl': islem = [env.DB.prepare(`UPDATE gonderi SET arsiv=0 WHERE id ${IN}`).bind(idJson)]; break;
      case 'sil': islem = silIslemleri(env, idJson); break;
      case 'partidenCikar': islem = [env.DB.prepare(`UPDATE gonderi SET parti_id=NULL WHERE id ${IN}`).bind(idJson)]; break;
      case 'partiyeTasi': {
        const pid = Number(b.parti);
        if (!Number.isInteger(pid) || !(await partiVar(env, pid))) return json({ ok: false, hata: 'Toplu gönderi bulunamadı.' }, 404);
        islem = [env.DB.prepare(`UPDATE gonderi SET parti_id=? WHERE id ${IN}`).bind(pid, idJson)]; break;
      }
      default: return json({ ok: false, hata: 'Geçersiz işlem.' }, 400);
    }
    const r = await env.DB.batch(islem);
    return json({ ok: true, etkilenen: r.at(-1).meta.changes });
  }

  // Toplu gönderi oluştur / adını değiştir / sil
  if (m === 'POST' && p === '/api/parti') {
    const ad = partiAdi((await req.json().catch(() => ({}))).ad);
    if (!ad) return json({ ok: false, hata: 'Ad boş.' }, 400);
    return json({ ok: true, id: await partiOlustur(env, ad) });
  }
  const partiEsle = p.match(/^\/api\/parti\/(\d{1,9})(\/sil)?$/);
  if (m === 'POST' && partiEsle) {
    const pid = Number(partiEsle[1]);
    if (!(await partiVar(env, pid))) return json({ ok: false, hata: 'Toplu gönderi bulunamadı.' }, 404);
    const b = await req.json().catch(() => ({}));
    if (!partiEsle[2]) {   // ad değiştir
      const ad = partiAdi(b.ad);
      if (!ad) return json({ ok: false, hata: 'Ad boş.' }, 400);
      await env.DB.prepare('UPDATE parti SET ad=? WHERE id=?').bind(ad, pid).run();
      return json({ ok: true });
    }
    // Partiyi sil. gonderilerle=true ise içindeki gönderiler de (aktif + arşiv) kalıcı silinir; değilse partisiz kalır.
    const { results } = await env.DB.prepare('SELECT id FROM gonderi WHERE parti_id=?').bind(pid).all();
    const idJson = JSON.stringify(results.map(x => x.id));
    await env.DB.batch([
      ...(b.gonderilerle ? silIslemleri(env, idJson) : [env.DB.prepare('UPDATE gonderi SET parti_id=NULL WHERE parti_id=?').bind(pid)]),
      env.DB.prepare('DELETE FROM parti WHERE id=?').bind(pid),
    ]);
    return json({ ok: true, gonderi: results.length });
  }

  if (m === 'GET' && p === '/api/csv') {
    const { gonderiler, partiler: pl } = await liste(env);
    const pAd = Object.fromEntries(pl.map(x => [x.id, x.ad]));
    const { results: g } = await env.DB.prepare('SELECT h.*, x.firma, x.kod FROM gecmis h JOIN gonderi x ON x.id=h.gid ORDER BY x.firma, x.kod, h.zaman').all();
    const rows = [['Toplu gönderi', 'Firma', 'Gönderi kodu', 'Belge', 'Alıcı', 'İl', 'Koli', 'Çıkış', 'Grup', 'Son durum', 'Teslim birimi', 'Teslim tarihi', 'Son kontrol', 'Son not']];
    for (const x of gonderiler) rows.push([pAd[x.parti_id] || '', firmaAdi(x.firma), x.kod, x.belge, x.alici, x.il, x.adet, x.cikis, x.grup || 'Sorgulanmadı', x.detay, x.birim, x.teslim, trZaman(x.kontrol), x.son_not]);
    rows.push([], ['GEÇMİŞ'], ['Firma', 'Gönderi kodu', 'Zaman', 'Grup', 'Durum', 'Kaynak', 'Not']);
    for (const h of g) rows.push([firmaAdi(h.firma), h.kod, trZaman(h.zaman), h.grup, h.detay, h.kaynak, h.notu]);
    return new Response(csv(rows), { headers: { ...GUVENLIK, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="kargotakipmerkezi_${new Date().toISOString().slice(0, 10)}.csv"` } });
  }

  // Tekil/toplu hızlı sorgu: listeye eklemeden resmî durumu getirir (listede varsa kaydeder)
  if (m === 'POST' && p === '/api/hizli') {
    const b = await req.json().catch(() => ({}));
    const kod = kodDuzelt(b.kod);
    const f = firma(b.firma) ? b.firma : firmaTahmin(kod);
    if (!f) return json({ ok: false, hata: 'Firma seçilmedi (koddan tahmin edilemedi).' }, 400);
    if (!kodGecerli(f, kod)) return json({ ok: false, firma: f, kod, hata: firmaAdi(f) + ' için geçersiz kod.' }, 400);
    const g = await env.DB.prepare('SELECT id,firma,kod FROM gonderi WHERE firma=? AND kod=? AND arsiv=0').bind(f, kod).first();
    const s = g ? await sorgulaKaydet(env, g, 'sorgu') : await resmiSorgu(env, f, kod);
    const sonuc = g && s.ok ? s.kayit : s;
    return json({ ...s, ...(s.ok ? { grup: sonuc.grup, detay: sonuc.detay, birim: sonuc.birim, teslim: sonuc.teslim } : {}), firma: f, kod, listede: g?.id || null });
  }

  const idEsle = p.match(/^\/api\/g\/(\d{1,9})\/(sorgula|gecmis|not|durum)$/);
  if (idEsle) {
    const [, idYazi, islem] = idEsle;
    const g = await env.DB.prepare('SELECT id,firma,kod FROM gonderi WHERE id=?').bind(Number(idYazi)).first();
    if (!g) return json({ ok: false, hata: 'Bu gönderi listede yok.' }, 404);
    if (m === 'GET' && islem === 'gecmis') {
      const { results } = await env.DB.prepare('SELECT zaman,grup,detay,kaynak,notu FROM gecmis WHERE gid=? ORDER BY zaman DESC, id DESC LIMIT 100').bind(g.id).all();
      return json(results);
    }
    if (m === 'POST' && islem === 'sorgula') return json(await sorgulaKaydet(env, g, 'sorgu'));
    if (m === 'POST' && islem === 'not') {
      const b = await req.json().catch(() => ({}));
      const notu = String(b.not || '').trim().slice(0, 500);
      if (!notu) return json({ ok: false, hata: 'Not boş.' }, 400);
      await env.DB.prepare('INSERT INTO gecmis(gid,zaman,kaynak,notu) VALUES(?,?,?,?)').bind(g.id, simdi(), 'elle', notu).run();
      return json({ ok: true });
    }
    if (m === 'POST' && islem === 'durum') {   // otomatik sorgusu olmayan firmalar için elle durum
      const b = await req.json().catch(() => ({}));
      if (!GRUPLAR.includes(b.grup)) return json({ ok: false, hata: 'Geçersiz durum grubu.' }, 400);
      const detay = String(b.detay || '').trim().slice(0, 300) || b.grup;
      const { degisti, kontrol } = await durumKaydet(env, g.id, { grup: b.grup, detay }, 'elle');
      return json({ ok: true, degisti, kayit: { id: g.id, grup: b.grup, detay, kontrol, kaynak: 'elle' } });
    }
  }

  if (m === 'POST' && p === '/api/ekle') {
    const b = await req.json().catch(() => ({}));
    const satirlar = String(b.metin || '').split(/\r?\n/).filter(s => s.trim()).slice(0, 300).map(s => satirCoz(s, b.firma));
    // Toplu gönderi: var olan (parti) ya da yeni (yeniParti adı). İkisi de yoksa partisiz eklenir.
    let pid = null;
    if (b.parti) {
      pid = Number(b.parti);
      if (!Number.isInteger(pid) || !(await partiVar(env, pid))) return json({ ok: false, hata: 'Toplu gönderi bulunamadı.' }, 404);
    } else if (partiAdi(b.yeniParti)) {
      if (!satirlar.some(x => !x.hata)) return json({ ok: true, eklenen: 0, hatali: satirlar.map(x => x.kod + ' (' + x.hata + ')') });
      pid = await partiOlustur(env, partiAdi(b.yeniParti));
    }
    const enBuyuk = (await env.DB.prepare('SELECT COALESCE(MAX(sira),0) AS s FROM gonderi').first()).s;
    const islem = [], hatali = [];
    satirlar.forEach((x, i) => {
      if (x.hata) { hatali.push(x.kod + ' (' + x.hata + ')'); return; }
      islem.push(env.DB.prepare(`INSERT INTO gonderi(firma,kod,belge,alici,il,sira,eklendi,arsiv,parti_id) VALUES(?,?,?,?,?,?,?,0,?)
        ON CONFLICT(firma,kod) DO UPDATE SET arsiv=0, parti_id=COALESCE(excluded.parti_id,parti_id), belge=COALESCE(NULLIF(excluded.belge,''),belge), alici=COALESCE(NULLIF(excluded.alici,''),alici), il=COALESCE(NULLIF(excluded.il,''),il)`)
        .bind(x.firma, x.kod, x.belge.slice(0, 60), x.alici.slice(0, 120), x.il.slice(0, 40), enBuyuk + i + 1, simdi(), pid));
    });
    if (islem.length) await env.DB.batch(islem);
    return json({ ok: true, eklenen: islem.length, hatali, parti: pid });
  }

  return json({ ok: false, hata: 'Bulunamadı' }, 404);
}

// ---------- Zamanlanmış otomatik sorgu (yalnızca otomatik sorgusu olan firmalar) ----------
async function otomatik(env) {
  if ((await ayarOku(env, 'otomatik_acik')) === '0') return;   // Ayarlar'dan kapatılmış
  const oto = FIRMALAR.filter(f => otomatikMi(f.id)).map(f => f.id);
  const { results } = await env.DB.prepare(`SELECT g.id,g.firma,g.kod FROM gonderi g LEFT JOIN durum d ON d.gid=g.id
    WHERE g.arsiv=0 AND g.firma IN (${oto.map(() => '?').join(',')}) AND (d.grup IS NULL OR d.grup NOT IN (${NIHAI.map(() => '?').join(',')}))
    ORDER BY d.kontrol IS NOT NULL, d.kontrol LIMIT 40`).bind(...oto, ...NIHAI).all();
  let basarili = 0, hata = 0;
  const duran = new Set();
  for (const [i, g] of results.entries()) {
    if (duran.has(g.firma)) continue;
    if (i) await new Promise(r => setTimeout(r, SORGU_ARALIK));
    const r = await sorgulaKaydet(env, g, 'otomatik');
    if (r.ok) basarili++; else hata++;
    if (r.dur) duran.add(g.firma);
    if (hata >= 4) break;
  }
  await ayarYaz(env, 'otomatik_son', JSON.stringify({ zaman: simdi(), basarili, hata, toplam: results.length }));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (p === '/manifest.webmanifest') return new Response(MANIFEST, { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=86400' } });
    if (p === '/ikon.svg') return new Response(IKON, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } });
    if (p === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } });

    // Tüm POST isteklerinde kaynak denetimi (CSRF)
    if (req.method === 'POST' && req.headers.get('Origin') !== url.origin) return new Response('Yasak', { status: 403, headers: GUVENLIK });
    if (req.method === 'POST' && p === '/giris') return girisYap(req, env, url);

    if ((await pinAcik(env)) && !(await oturumVar(req, env))) {
      if (p.startsWith('/api/')) return json({ ok: false, hata: 'Oturum gerekli' }, 401);
      return html(girisSayfasi(''), 200);
    }
    if (req.method === 'POST' && p === '/cikis') {
      await env.DB.prepare('DELETE FROM oturum WHERE id=?').bind(await ozet(cerez(req))).run();
      return new Response(null, { status: 303, headers: { ...GUVENLIK, Location: '/', 'Set-Cookie': cerezYaz(url, '', 0) } });
    }
    if (p.startsWith('/api/')) return api(req, env, url);
    if (req.method === 'GET' && p === '/') return html(APP);
    return new Response('Bulunamadı', { status: 404, headers: GUVENLIK });
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(otomatik(env));
  },
};
