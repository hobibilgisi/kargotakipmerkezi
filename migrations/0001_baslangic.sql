-- Kargo Takip Merkezi D1 şeması (çok firmalı)
CREATE TABLE IF NOT EXISTS gonderi (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  firma   TEXT NOT NULL DEFAULT 'yurtici',   -- src/firmalar.js kimliği
  kod     TEXT NOT NULL,
  belge   TEXT,
  alici   TEXT,
  il      TEXT,
  adet    INTEGER,                           -- koli sayısı (biliniyorsa)
  cikis   TEXT,                              -- gönderim (çıkış) tarihi, YYYY-AA-GG
  sira    INTEGER,
  eklendi TEXT,
  arsiv   INTEGER NOT NULL DEFAULT 0,
  UNIQUE (firma, kod)
);

-- Her gönderinin son bilinen durumu
CREATE TABLE IF NOT EXISTS durum (
  gid     INTEGER PRIMARY KEY,   -- gonderi.id
  grup    TEXT,
  detay   TEXT,
  birim   TEXT,
  teslim  TEXT,
  kontrol TEXT,   -- son sorgu / elle güncelleme zamanı
  degisti TEXT,   -- durumun son değiştiği zaman
  kaynak  TEXT    -- sorgu | otomatik | elle
);

-- Durum değişiklikleri ve elle girilen notlar
CREATE TABLE IF NOT EXISTS gecmis (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  gid    INTEGER NOT NULL,
  zaman  TEXT NOT NULL,
  grup   TEXT,
  detay  TEXT,
  kaynak TEXT,
  notu   TEXT
);
CREATE INDEX IF NOT EXISTS gecmis_gid ON gecmis(gid, zaman);

CREATE TABLE IF NOT EXISTS oturum (id TEXT PRIMARY KEY, bitis INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deneme (anahtar TEXT PRIMARY KEY, sayi INTEGER NOT NULL, bitis INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ayar (ad TEXT PRIMARY KEY, deger TEXT);
