# UnoArena

Gerçek zamanlı, çok oyunculu (2-4 kişi) Uno oyunu. Node.js + Express + Socket.io ile yazıldı.

## Yerelde çalıştırma

```bash
npm install
npm start
```

Sonra tarayıcıda `http://localhost:3000` adresini aç.

## GitHub'a yükleme

```bash
git init
git add .
git commit -m "UnoArena ilk surum"
git branch -M main
git remote add origin https://github.com/KULLANICI_ADIN/uno-arena.git
git push -u origin main
```

`KULLANICI_ADIN` ve repo adını kendi bilgilerinle değiştir. Önce GitHub'da boş bir repo oluşturman gerekiyor.

## Render'a deploy etme

1. [render.com](https://render.com) üzerinde hesap aç / giriş yap.
2. **New +** → **Web Service** seç.
3. GitHub reponu bağla ve `uno-arena` reposunu seç.
4. Ayarlar:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free (yeterli)
5. **Create Web Service** butonuna bas, Render otomatik deploy eder.
6. Deploy bitince Render sana `https://uno-arena-xxxx.onrender.com` gibi bir link verir. Arkadaşlarınla bu linki paylaşarak oynayabilirsin.

> Not: Render'ın ücretsiz planında servis birkaç dakika kullanılmazsa uykuya geçer, tekrar açıldığında ilk istek birkaç saniye gecikebilir. Bu normaldir.

## Nasıl oynanır

1. Ana ekranda adını yaz, **Oda Kur**'a bas.
2. Oluşan oda kodunu arkadaşına gönder.
3. Arkadaşın aynı siteye girip adını yazıp **Odaya Katıl**'dan kodu girsin.
4. En az 2 kişi olunca kurucu **Oyunu Başlat**'a basar.
5. Sırası gelen oyuncu elindeki uygun bir kartı oynayabilir ya da deste'den kart çekebilir.

## Bu sürümde düzeltilen / eklenen şeyler

- **2. oyuncunun kart oynayamama sorunu** çözüldü: artık sıra sende değilse veya geçersiz bir kart oynamaya çalışırsan ekranda anında uyarı (toast mesajı) çıkıyor, önceden hiçbir geri bildirim olmadığı için "takılmış" gibi görünüyordu.
- Sırası gelmeyen oyuncu bir oyundan ayrılırsa artık oda tamamen silinmiyor, oyun kaldığı yerden devam ediyor; kurucu ayrılırsa kurucu rolü otomatik başka oyuncuya geçiyor.
- Kart karıştırma algoritması `Math.random() - 0.5` yerine düzgün bir Fisher-Yates shuffle ile değiştirildi (öncekinde kartlar tam rastgele karışmıyordu).
- Oynanabilir kartlar elde görsel olarak işaretleniyor (oynanamayan kartlar soluk görünüyor).
- Arayüz baştan, arena temalı, mobil uyumlu olarak yeniden tasarlandı: sırası gelen oyuncunun etrafında parlayan bir "spot ışığı" efekti, renkli kartlar, oda kodu kopyalama, oyun sonu ekranı.
