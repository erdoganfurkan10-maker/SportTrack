# SportTrack®

Erdo'nun kişisel spor takip uygulaması (PWA). iPhone'da Safari → Paylaş → **Ana Ekrana Ekle** ile kurulur.

## Sekmeler
- **Özet** – haftalık özet, dinlenme günü, son kayıtlar, ayarlar (kilo), yedek
- **Koşu** – harita önde; dokunarak rota çiz (yola yapıştırma: OSRM yaya rotası), kayıtlı rotalar, alttan açılan panelde süre/tür/gün
- **Gym** – A/B programları, ağırlık · tekrar · set, geçmiş

## Veri
Tüm kayıtlar sadece cihazda (`localStorage`). Uygulamayı ana ekrandan silmek veriyi de siler; düzenli yedek al.

## Yeni sürüm yayınlarken
`sw.js` içindeki `CACHE` adını artır (`sporttrack-v1` → `sporttrack-v2`). Telefonda "Yeni sürüm hazır → Yenile" bildirimi çıkar.
