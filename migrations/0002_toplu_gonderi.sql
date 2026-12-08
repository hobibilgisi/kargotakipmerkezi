-- 2026-12-08 · Toplu gönderi (parti) kavramı
-- Bir "toplu gönderi", birlikte yola çıkan gönderilerin adlandırılmış grubudur
-- (ör. "İl Jandarma · 02.12.2026"). Bir gönderi en fazla bir partide olur; partisiz de olabilir.
CREATE TABLE IF NOT EXISTS parti (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ad        TEXT NOT NULL,
  olusturma TEXT NOT NULL
);

ALTER TABLE gonderi ADD COLUMN parti_id INTEGER;   -- parti.id (NULL = partisiz)
CREATE INDEX IF NOT EXISTS gonderi_parti ON gonderi(parti_id);

-- Mevcut 45 gönderi Yurtiçi Excel'inden gelen tek bir sevkiyattı (hepsi 02.12.2026 çıkışlı)
INSERT OR IGNORE INTO parti(id, ad, olusturma) VALUES (1, 'İl Jandarma · 02.12.2026', '2026-12-02T00:00:00Z');
UPDATE gonderi SET parti_id = 1 WHERE parti_id IS NULL;
