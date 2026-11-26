# SportTrack®

Erdo'nun kişisel spor takip uygulaması (PWA). iPhone'da Safari → Paylaş → **Ana Ekrana Ekle** ile kurulur.

## Sekmeler
- **Bugün** – haftalık özet, son kayıtlar, yedek (kopyala / geri yükle)
- **Kayıt** – gym / koşu / dinlenme kaydı
- **Koşu** – haritaya dokunarak rota çiz, mesafe + pace + kalori, "Kayda aktar"
- **Gym** – 3. aşamada gelecek

## Veri
Tüm kayıtlar sadece cihazda (`localStorage`). Uygulamayı ana ekrandan silmek veriyi de siler; düzenli yedek al.

## Yeni sürüm yayınlarken
`sw.js` içindeki `CACHE` adını artır (`sporttrack-v1` → `sporttrack-v2`). Telefonda "Yeni sürüm hazır → Yenile" bildirimi çıkar.
