"""Yurtiçi Kargo'dan alınan gönderi listesi Excel'ini (kaynak/IL_JANDARMA_GONDERI_KODLARI.xlsx)
Kargo Takip Merkezi D1 şeması için başlangıç SQL'ine (araclar/seed.sql) çevirir.

Yalnızca standart kütüphane kullanır: .xlsx dosyası aslında bir ZIP arşividir;
içindeki XML'ler (sharedStrings.xml = metinler, sheet1.xml = hücreler) doğrudan okunur.
Durum bilgisi aktarılmaz: gönderiler "Sorgulanmadı" başlar, ilk sorguda resmî servisten gelir.

Kullanım: python -I araclar/seed_olustur.py
"""
from datetime import date, timedelta
from pathlib import Path
import re, zipfile

KOK = Path(__file__).resolve().parent.parent
EXCEL = KOK / "kaynak" / "IL_JANDARMA_GONDERI_KODLARI.xlsx"


def excel_oku(yol):
    """İlk sayfayı satır listesi olarak döndürür (ilk satır başlık)."""
    z = zipfile.ZipFile(yol)
    metinler = []
    if "xl/sharedStrings.xml" in z.namelist():
        xml = z.read("xl/sharedStrings.xml").decode("utf-8")
        metinler = [re.sub(r"<[^>]+>", "", si) for si in re.findall(r"<si>(.*?)</si>", xml, re.S)]
    sayfa = z.read("xl/worksheets/sheet1.xml").decode("utf-8")
    satirlar = []
    for satir in re.findall(r"<row[^>]*>(.*?)</row>", sayfa, re.S):
        hucreler = []
        for hucre in re.findall(r"<c [^>]*?(?:/>|>.*?</c>)", satir, re.S):
            tur = re.search(r't="(\w+)"', hucre)
            deger = re.search(r"<v>(.*?)</v>", hucre) or re.search(r"<t[^>]*>(.*?)</t>", hucre)
            if not deger:
                hucreler.append("")
            elif tur and tur.group(1) == "s":          # paylaşılan metin: dizindeki sıra no
                hucreler.append(metinler[int(deger.group(1))])
            else:
                hucreler.append(deger.group(1))
        satirlar.append([h.replace("&amp;", "&").strip() for h in hucreler])
    return satirlar


def excel_tarih(seri):
    """Excel tarih seri numarası (1900 sistemi) → YYYY-AA-GG. Ör. 46358 → 2026-12-02"""
    try:
        return (date(1899, 12, 30) + timedelta(days=int(float(seri)))).isoformat()
    except ValueError:
        return None


q = lambda s: "NULL" if s in (None, "") else "'" + str(s).replace("'", "''") + "'"

if not EXCEL.exists():
    # Herkese açık depoda Excel (gerçek gönderi verisi) yoktur: boş başlangıç verisi üretilir.
    (KOK / "araclar" / "seed.sql").write_text("-- Excel bulunamadı: başlangıç verisi yok
", encoding="utf-8")
    raise SystemExit("Excel yok (kaynak/*.xlsx); boş seed.sql yazıldı. Gönderileri uygulamadan ekleyebilirsin.")

satirlar = excel_oku(EXCEL)
baslik = satirlar[0]
sutun = {ad: baslik.index(ad) for ad in ["Gönderi Kodu", "Fatura / Belge No", "Çıkış Tarihi", "Alıcı", "Varış İli", "Adet"]}

sql = []
for sira, r in enumerate(satirlar[1:], 1):
    kod = r[sutun["Gönderi Kodu"]]
    if not re.fullmatch(r"\d{8,14}", kod):
        raise SystemExit(f"{sira}. satırda geçersiz kod: {kod!r}")
    sql.append(
        "INSERT OR IGNORE INTO gonderi(firma,kod,belge,alici,il,adet,cikis,sira,eklendi,arsiv,parti_id) VALUES("
        f"'yurtici',{q(kod)},{q(r[sutun['Fatura / Belge No']])},{q(r[sutun['Alıcı']])},{q(r[sutun['Varış İli']])},"
        f"{int(r[sutun['Adet']] or 0) or 'NULL'},{q(excel_tarih(r[sutun['Çıkış Tarihi']]))},{sira},'2026-12-05T00:00:00Z',0,1);"
    )

(KOK / "araclar" / "seed.sql").write_text("\n".join(sql) + "\n", encoding="utf-8")
print(f"{len(sql)} gönderi -> araclar/seed.sql")
