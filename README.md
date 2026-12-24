# Manevia Launchpad

Ana sayfada launchpad, `/#docs` altında kullanıcı belgeleri ve `/early-access` altında eski pass akışı bulunur.
Varsayılan ağ Robinhood Chain mainnet (4663). `LAUNCH_FACTORY` boşsa mint ve koleksiyon yayını kapalıdır.
Sunucu, `PUBLIC_RPC_URL` boş bırakıldığında resmî genel RPC adresini seçer.
Uygulama, seçilen ağdaki factory kodu yerel derlemeyle eşleşmeden işlem açmaz.
Dağıtım ekranı yalnızca yerel geliştirme sunucusunda `LOCAL_SETUP=1` ile açılır.
Tek kullanıcı ağı Robinhood Chain mainnet (4663). Uygulama farklı bir ağ yapılandırılırsa açılmaz.
Node 22.13 veya üzeriyle `npm ci`, `npm test` ve `node --env-file=.env server.js` çalıştır.
Yerel başlatma için `.env.example` dosyasını temel al. RPC adresi tarayıcıya gönderilir, gizli anahtar koyma.
Factory adresi boşken taslaklar, token kontrolü ve belgeler kullanılabilir. Satış ve ödeme talepleri zincir kayıtları gerektirir.
Railway üzerinde `BIND_HOST` ve `LOCAL_SETUP` tanımlama. Üretimde bir factory ayarlamadan önce PostgreSQL bağlantısını kur.
Yerel geliştirmede veritabanı yoksa claim kayıtları manevia-claims.sqlite dosyasına yazılır.
Create taslağı ve işlem geçmişi tarayıcıda saklanır. Portfolio, cüzdan bakiyesini ilk mint sayısından ayrı gösterir.
Claim sayfası ilk alıcının imzalı taleplerini kaydeder. Proje sahibi aynı cüzdandan alıcıya tam tutarı tek transferle yollar.
İki onay sonrası işlem kimliğini imzalayarak Claim ekranına kaydeder. Her işlem kimliği yalnızca bir kez kaydedilebilir.
Önceden yapılan veya platform dışında kalan ödemeleri ayrıca kontrol et. Ödeme otomatik yapılmaz.
### First Collection
- Üretimde DATABASE_URL ile PostgreSQL ve kalıcı HTTPS SITE_URL tanımla. /health claim tablosunu da kontrol eder. Her NFT için https://manevia.xyz/metadata/first/1 ile /10000 arasında seri numarası ve ortak /first-collection.png sunulur. contractURI için /metadata/first/collection kullanılır. Yayından sonra bu adresleri koru. Creator imzadan önce canlı adresler kontrol edilir.
Cüzdan seçimi Web3 Onboard üzerinden çalışır. MetaMask Connect, Coinbase Wallet ve tarayıcıda algılanan EVM cüzdanları desteklenir. Telefon üzerinden siteye erişmek için HTTPS kullan. npm run build ile cüzdan paketini oluştur.
- Yerelde LOCAL_SETUP=1 ve BIND_HOST=127.0.0.1 ile #setup açılır. Factory dağıtıldıktan sonra LAUNCH_FACTORY tanımla ve yeniden başlat. Factory sahibi Portfolio → Review First Collection üzerinden güncel Coinbase ETH/USD kurundan 0,80 USD karşılığını kontrol eder. ETH fiyatı oluşturma anında kalıcı olur. Teklifin geçerliliği son işlem saatinden itibaren 120 saniyedir. Factory ilk koleksiyonu otomatik tanır. FIRST_DROP isteğe bağlı adres kontrolüdür.
- 10.000 MNV. İlk satış kapalı başlar. Her mint geliri otomatik olarak 0x81A3ACbe12604199977c5744B7fF29DEC197f85a adresine gider. Koleksiyonu açmadan önce bu adresi ve fiyatı doğrula.
- NFT başına 1.000 MANV hakkını site ilk alıcıya yazar. Talep için token gerekmez. Çıktığında MANV_TOKEN tanımlayıp sunucuyu yeniden başlat. Creator cüzdanından manuel transfer yap, iki onay sonra Claim üzerinden işlem hashini kaydet. PostgreSQL yedeklerini koru.
- Test için TEST_DATABASE_URL ile ayrı PostgreSQL veritabanı verilirse First Collection testi geçici şemada çalışır. Diğer durumda SQLite kullanır.

- **Koleksiyonlar** — Create formu mevcut tokenın adresini ve sembolünü ister. Sembol eşleşmesi tokenın güvenilirliğini veya fonlandığını göstermez. NFT metadata URI’si taban adrese 1’den başlayan kimlik eklenerek oluşturulur. NFT başına tam token sayısı ve fiyat sabittir. Satışı yalnızca oluşturucu açar, durdurur ve ETH gelirini çeker. İşlem başına en fazla 20 NFT alınır.
- **Hak listesi** — Export allocations dosyası ilk mint adreslerini toplar. Miktarlar tam token cinsindendir. CSV tüm alımları kapsar. Önceki ödemeleri düşmez. Dağıtımı proje yürütür. Ödeme takibi Claim sayfasındadır.
- **Yayın durumu** — Yerel prototip. Kontratlar bağımsız incelemeden geçmedi.  Liste her yenilemede doğrudan zincirden okunur. Büyük koleksiyon sayılarında indeksleme gerekir.

## Manevia early access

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
| `/early-access` | Pass sayfası |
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
