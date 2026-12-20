# Manevia early access

MNV-20 early access sitesi. Kullanıcı X kullanıcı adını girer, 5 X görevini sırayla yapar, EVM adresini ekler ve $MANV allocation'ı olan bir pass alır. Her pass'in X'te paylaşınca çıkan kendi önizleme görseli vardır.

- **Backend:** Node 20+ (bağımlılık sadece `pg` ve `sharp`), PostgreSQL
- **Frontend:** `public/index.html` (tek dosya, framework yok)
- **Deploy:** Railway

## Ödül hesabı

| | $MANV | $ |
|---|---|---|
| Follow | 520 | 11.00 |
| Repost | 260 | 5.50 |
| Quote | 520 | 11.00 |
| Reply | 260 | 5.50 |
| Bildirimler | 260 | 5.50 |
| **Görevler toplam** | **1,820** | **38.50** |
| Her 1,000 takipçi | +520 | +11.00 |
| **Pass tavanı** | **4,727** | **≈ 100** |

Oran: 520 $MANV = $11. Değerler `src/rewards.js` içinde.

## Railway'e kurulum

1. Railway'de **New Project → Deploy from GitHub repo** ile bu repoyu seç.
2. Aynı projeye **+ New → Database → PostgreSQL** ekle.
3. Web servisinin **Variables** sekmesinde şunları ekle:
   - `DATABASE_URL` → `${{Postgres.DATABASE_URL}}` (Railway referansı)
   - `SITE_URL` → sitenin adresi, örn. `https://manevia.xyz` (sonunda `/` olmadan)
   - `X_HANDLE` → `manevia`
   - `TWEET_ID` → görevlerin bağlı olduğu duyuru tweet'inin ID'si
   - `FOLLOWER_MODE` → aşağıya bak
   - `ADMIN_KEY` → uzun rastgele bir şifre
4. **Settings → Networking → Generate Domain** veya kendi domainini bağla, sonra `SITE_URL`'yi ona göre güncelle.

Tablo ilk açılışta kendiliğinden oluşur, ayrı migration gerekmez. Healthcheck: `/health`.

## Ortam değişkenleri

Hepsi `.env.example` içinde açıklamalı.

| Değişken | Açıklama |
|---|---|
| `SITE_URL` | X önizlemeleri ve paylaşım linkleri için tam adres |
| `X_HANDLE` | X hesabı (`@` olmadan) |
| `TWEET_ID` | Repost / quote / reply görevlerinin tweet'i |
| `DATABASE_URL` | Boşsa bellek içi depo kullanılır (sadece yerelde test için) |
| `PGSSL` | Postgres SSL istiyorsa `require` |
| `VERIFY_SECONDS` | Sahte görev kontrolünün süresi (varsayılan 5) |
| `FOLLOWER_MODE` | `x_api`, `mock` veya `off` |
| `X_BEARER_TOKEN` | `x_api` modu için X API token'ı |
| `ADMIN_KEY` | CSV export şifresi |

### Takipçi sayısı (önemli)

- `x_api`: Gerçek takipçi sayısını X API'den çeker. X Developer hesabı ve Bearer token gerekir (ücretli plan).
- `mock`: Kullanıcı adından uydurma bir sayı üretir. **Sadece test için.** Canlıda kullanma.
- `off`: Takipçi bonusu yok, herkes sadece görevlerden kazanır.

Takipçi sayısı kullanıcı ilk girişte bir kez çekilir ve kaydedilir.

## Görev doğrulama

Doğrulama bilerek sahte: kullanıcı önce görevi X'te açmak zorunda ("Open"), sonra "Verify"a basınca sunucu `VERIFY_SECONDS` saniye bekleyip görevi tamamlandı sayar. Görevler sırayla açılır, sıra sunucuda da kontrol edilir.

## Kurallar

- Bir X kullanıcı adı = bir pass. Pass'i olan bir kullanıcı adı tekrar kullanılamaz.
- Bir cüzdan = bir pass.
- Oturum `httpOnly` bir çerezde tutulur, sayfa yenilenince kaldığı yerden devam eder.
- X ile giriş (OAuth) olmadığı için kullanıcı adının gerçekten o kişiye ait olduğu doğrulanmaz.
- POST isteklerinde IP başına dakikalık limit var.

## Adresler

| Yol | Ne yapar |
|---|---|
| `/` | Site |
| `/p/:no` | Pass paylaşım linki. X bu sayfadan önizlemeyi alır, kullanıcıyı siteye yönlendirir |
| `/og/pass/:no.png` | Pass'e özel 1200×630 önizleme görseli |
| `/og.png` | Sitenin genel önizleme görseli |
| `/api/config`, `/api/me`, `/api/stats` | Frontend'in okuduğu veriler |
| `/api/session`, `/api/tasks/:id/open`, `/api/tasks/:id/verify`, `/api/wallet`, `/api/logout` | Akış |
| `/api/admin/export.csv?key=ADMIN_KEY` | Tüm katılımcılar CSV olarak (airdrop listesi için) |

## Yerelde çalıştırma

```bash
npm install
cp .env.example .env   # istersen düzenle
node --env-file=.env server.js
# http://localhost:3000
```

`DATABASE_URL` boşsa veriler bellekte tutulur ve yeniden başlatınca silinir.

## Dosyalar

```
server.js          HTTP sunucusu, API, paylaşım sayfası
src/config.js      Ortam değişkenleri
src/rewards.js     Görevler ve ödül hesabı
src/db.js          PostgreSQL ve bellek içi depo
src/x.js           Takipçi sayısı
src/og.js          Pass önizleme görseli (SVG → PNG, sharp)
src/glyphs.json    Önizleme görsellerinde kullanılan Inter Display harfleri (SIL OFL)
public/            Site, logo, nokta verisi, genel önizleme görseli
```
