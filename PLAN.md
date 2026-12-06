# Blackjack - Çok Oyunculu Blackjack Planı (Sürüm 1)

## 1. Amaç ve kapsam

Yeni proje: C:/Users/Admin/Desktop/Blackjack. Referans proje: C:/Users/Admin/Desktop/colonist
(ona dokunulmaz). Amaç, Colonist'te kullanılan teknoloji ve sistemlerle tarayıcıda oynanan,
sunucu otoriteli, çok oyunculu blackjack.

- Aynı sunucuda birden fazla masa; her masa 2-4 oyuncu + sunucunun yönettiği krupiye.
- Masa listesi, masa koduyla katılma, masa oluşturma; her masanın kendi lobisi, ayarları,
  sohbeti ve oyun durumu vardır.
- Tekrar eden el döngüsü: lobi -> bahis -> dağıtım -> (gerekirse sigorta) -> oyuncu kararları
  -> krupiye -> ödeme -> yeni el.
- Fişler sunucu belleğinde oturum boyunca taşınır; veritabanı yoktur.
- Split, insurance, yeniden bağlanma, sunucu taraflı süreler ve çoklu masa bu sürümün
  kapsamındadır.
- Kapsam dışı: surrender, even money, bahis yan ürünleri, hesaplar/kimlik doğrulama,
  veritabanı, liderlik tablosu, izleyici olarak katılma, turnuva ve eşleştirme.

Kabul hedefi: aynı sunucuda iki masa aynı anda oynanır; oyuncular masa koduyla katılır,
split ve insurance kullanır, süre dolunca sunucu otomatik karar verir; sayfa yenileyen oyuncu
60 saniye içinde koltuğuna döner; bir masadaki state/aksiyon başka masaya sızmaz.

## 2. Colonist'ten alınan teknoloji ve sistemler

- **Monorepo:** npm workspaces (shared, server, client), tek npm install, tek npm run dev.
  shared kaynak TS olarak export edilir (exports: "./src/index.ts"); ayrı build adımı yoktur.
- **Dil:** TypeScript strict; server ve client ayrı tsconfig; kök typecheck ikisini de çalıştırır.
- **Sunucu:** Express yok. Node http + Socket.IO 4.8 (CORS: dev'de *); tsx ile çalışır.
  Üretimde client/dist statik servis edilir (MIME tablosu + path traversal koruması
  Colonist'ten alınır).
- **İstemci:** Vite + React + TS; düz CSS; UI kütüphanesi, resim veya harici font yok.
- **Motor:** server/src/game.ts içinde socket'ten bağımsız saf fonksiyonlar; GameError;
  her aksiyon sunucuda doğrulanır. İstemci oyun kuralı/ödeme hesaplamaz, sadece gösterir.
- **Yayın:** Her masa için Socket.IO odası (table:<kod>). State yalnız o odadaki soketlere
  gider; masa listesi tüm bağlı istemcilere ayrı bir olayla yayınlanır.
- **Lobi:** Masa oluşturma/katılma, isim (16 karakter), renk ataması, kick, ayarlar sekmesi,
  başlat; masa kodu panoya kopyalanabilir.
- **Sohbet / log:** Table.log içinde sunucu ve sohbet kayıtları ayrılır; son 60 kayıt,
  mesaj başına 200 karakter; sohbet masaya özeldir ve her fazda açıktır.
- **Ayarlar:** Yalnızca masa lobisinde ve kayıtlı oyuncu tarafından; sunucu normalizeSettings
  ile aralıkları kırpar; start/restart/toLobby ayarları korur.
- **Menü:** Yeniden başlat, masa lobisine dön, masadan ayrıl, oyunu sonlandır, sesi aç/kapat;
  yıkıcı işlemlerde onay.
- **Ses:** Dosyasız, Web Audio osilatörleri (Colonist sound.ts); localStorage tercihi;
  AudioContext ilk kullanıcı hareketinde açılır.
- **Animasyon:** CSS + Web Animations API (Colonist gainFx.ts deseni); prefers-reduced-motion.
- **Test:** node:test + node --import tsx --test; deterministik rng ve now enjeksiyonu.
- **Geliştirme:** scripts/dev.mjs doğrudan node ile tsx watch ve Vite'ı başlatır; Ctrl+C ikisini
  de kapatır. Vite 5173, sunucu 3001. İstemci dev'de http://<host>:3001 adresine bağlanır.

### 2.1 Bilinçli sapmalar

1. **Gizli bilgi:** Colonist tüm state'i yayınlar (gizli bilgi yok). Blackjack'te ayakkabı,
   krupiyenin kapalı kartı ve oturum tokenları gizlidir. Sunucu Table içinde shoe ve
   tokenHash taşır; istemciye toClient(table) ile beyaz listeye alınmış ClientTable gider.
   Oyuncu elleri herkese açıktır; oyuncuya özel görünüm gerekmez.
2. **Paralel karar:** Colonist sıra tabanlıdır. Blackjack'te oyuncular birbirini beklemeden
   karar verir; ancak bir oyuncunun split elleri kendi içinde sıralıdır (aktif el).
3. **El döngüsü:** Tek maç yerine tekrar eden el; fişler ve ayarlar oturum boyunca yaşar.
4. **Çoklu masa:** Tek global Game yerine kodla anahtarlanan masa kayıt defteri ve oda yayını.
5. **Süreler:** Colonist'te yoktur; burada sunucu otoriteli faz süreleri ve otomatik aksiyonlar
   vardır. İstemci sayacı yalnızca gösterir.
6. **Yeniden bağlanma:** Kopan oyuncu 60 saniye koltuğunu korur; token ile döner. Token yoksa
   veya süre geçtiyse koltuk kaldırılır.

## 3. Kurallar

### 3.1 Masalar, ayakkabı, fişler

- Aynı anda en fazla 20 masa; her masa 2-4 oyuncu. Renkler Colonist paletinden (4 renk).
- Masa kodu 6 karakterdir; A-Z'den I/O hariç ve 2-9 (0/1 yok). Çakışmada yeniden
  üretilir. Girişte kod büyük harfe normalize edilir.
- 6 desteli ayakkabı: 312 kart. Ayakkabı 78 kartın altına düşünce yeni elde yeniden karılır.
  Deste sayısı bu sürümde sabittir.
- Başlangıç fişi 1000 (ayar), varsayılan min bahis 10, max bahis 500 (ayar).
- Tüm fişler tamsayıdır. Blackjack 3:2 ödemede küsurat aşağı yuvarlanır:
  net kazanç = floor(stake * 1.5). Örnek: 11 fişlik blackjack 16 fiş net getirir.
- Kartlar sunucuda üretilir ve karıştırılır; istemci kart gönderemez veya deste sırasını göremez.
- Fişler kalıcı değildir; sunucu yeniden başlarsa masalar, fişler ve geçmiş sıfırlanır.

### 3.2 Masa oluşturma ve lobi

- createTable(name): yeni masa açar, oyuncuyu oturtturur, 6 karakterlik kod üretir.
- joinTable(code, name): yalnızca lobi fazındaki masaya yeni oyuncu kabul edilir; kapasite 4.
  Oyun sürerken yeni katılım kapalıdır; yalnızca token ile yeniden bağlanma olur.
- Masa listesi: kod, faz, oyuncu/online sayısı, kapasite, min/max bahis. Oyuncu adları
  ve gizli bilgi listede yoktur.
- Masa lobisinde oyuncular, masa kodu, ayarlar, kick, sohbet ve "Oyunu Başlat" bulunur.
  En az 2 oyuncu ve tüm oyuncuların bağlı olması gerekir; başlatmayı herhangi bir
  oyuncu tetikleyebilir.
- Ayar aralıkları:
  - startingChips: 100-100000, varsayılan 1000.
  - minBet: 1-startingChips, varsayılan 10.
  - maxBet: minBet-100000, varsayılan 500.
  - dealerHitsSoft17: varsayılan false. False = S17 (tüm 17'lerde durur);
    true = H17 (yumuşak 17'de kart çeker).
- Normalizasyon sırası: startingChips -> minBet -> maxBet; minBet asla startingChips'i,
  maxBet asla minBet'i aşmaz. Colonist'teki normalizeSettings deseni genişletilir.
- start yeni oturum başlatır: tüm fişler startingChips'e döner, yeni shoe, eller/krupiye/
  winner/round/deadline temizlenir, faz betting.
- restart aynı oyuncularla yeni oturum başlatır: fişler startingChips, yeni shoe, eller/
  krupiye/winner/round/deadline temizlenir, faz betting; ayarlar korunur.
- toLobby masa lobisine döner: oyuncular ve ayarlar kalır; fişler startingChips'e döner,
  eller/krupiye/ayakkabı/winner/round/deadline temizlenir, faz lobby. Tokenlar geçerli kalır.
- endGame: faz over; en yüksek fişli oyuncu winner (eşitlikte winner yok); final sıralaması
  istemcide. over durumunda restart/toLobby/leaveTable çalışır; yeni oyuncu alınmaz.

### 3.3 Faz akışı ve süreler

~~~
masa listesi --create/join--> lobby --start--> betting --deal--> [insurance] --playing--> settled
                                                                    |                    |
                                                                    +---dealer BJ--------+
settled --nextRound / süre--> betting
lobby/betting/insurance/playing/settled --toLobby--> lobby
oyun fazları --endGame veya 2'den az oyuncu--> over
~~~

Fazlar:

- **lobby:** Katılım, ayarlar, kick, sohbet. Süre yok. En az 2 oyuncu ve tümü bağlıyken
  başlatılır.
- **betting:** Her oyuncu bahsini koyar. Tüm bahisler minBet'e ulaşınca "Dağıt" açılır;
  herhangi bir oyuncu basabilir. Bahisler bu fazda fişten düşmez, değiştirilebilir.
  Süre 30 sn; dolunca otomatik bahis/rebuy ve dağıtım yapılır.
- **insurance:** Yalnızca krupiyenin açık kartı A ise açılır. Oyuncular sigorta alır/geçer.
  Süre 15 sn; karar vermeyen geçmiş sayılır. Kararlar tamamlanınca krupiye kapalı kartı
  kontrol edilir; BJ varsa settled, yoksa playing.
- **playing:** Oyuncular aktif elleri için karar verir. Süre 45 sn; dolunca tüm aktif eller
  otomatik stand olur ve krupiye oynar. Tüm eller bitince krupiye aynı aksiyonda oynar ve
  settled'a geçilir. Krupiye çekişi istemcide kozmetik olarak sırayla gösterilir.
- **settled:** Krupiye açık, sonuçlar ve ödemeler görünür. "Yeni el" veya 20 sn sonra
  otomatik nextRound.
- **over:** Menüden bitirilir veya oyun fazında 2'den az oyuncu kalır; final fiş sıralaması
  gösterilir. Süre yok.

Süreler sunucu otoritelidir:

- Sabitler: BET_MS = 30000, INSURANCE_MS = 15000, PLAY_MS = 45000, SETTLE_MS = 20000,
  GRACE_MS = 60000.
- State içinde deadline: number | null vardır; istemci geri sayımı bundan üretir.
- Sunucu 500 ms'lik tek bir interval ile tüm masaları dolaşır ve tick(table, now) çağırır.
  tick faz süresi dolduysa otomatik aksiyonu uygular; state değiştiyse odaya yayınlar.
- Otomatik davranışlar:
  - betting: chips < minBet olanlara startingChips (rebuy), bahsi eksik olanlara minBet,
    sonra dağıtım.
  - insurance: karar vermeyenler için 0 (geçti); sonra krupiye kontrolü.
  - playing: tüm aktif eller stand; ödeme/settle.
  - settled: nextRound.
- Süreler aksiyonla uzamaz; faz değişince ilgili süre başlar. Lobby ve over'da süre yoktur.
- Yeniden bağlanma süreyi uzatmaz veya sıfırlamaz.

### 3.4 Bahis ve dağıtım

- setBet(amount) toplam bahsi belirler; 0 temizler. 0 <= amount <= min(chips, maxBet) ve tamsayı.
- Dağıtım şartı: her oyuncunun bahsi >= minBet. Bahisler fişten düşülür, hand.stake'e yazılır;
  oyuncunun bet alanı 0'a çekilir.
- Dağıtım sırası: soldan sağa iki tur oyunculara; krupiyeye bir açık, bir kapalı kart.
- Oyuncunun ilk iki kartı doğal 21 ise (A + 10/J/Q/K) status = blackjack; aksiyon alamaz.
- Krupiyenin açık kartı A ise insurance fazı açılır; kapalı kart henüz gösterilmez.
- Açık kart 10/J/Q/K ise krupiye kapalı kartı hemen kontrol edilir; BJ varsa açılır ve
  ödeme yapılır. Diğer açık kartlarda BJ olamaz.
- Dealer BJ: oyuncu blackjack ise push, diğer tüm eller kaybeder; insurance varsa ayrıca ödenir.
- Oyuncu blackjack'i ile krupiyenin 3+ kartlı 21'i karışmaz; blackjack 3:2 alır.

### 3.5 Insurance

- Yalnızca krupiyenin açık kartı A iken, dağıtımdan hemen sonra ve split'ten önce açılır.
- Her oyuncu kendi ilk bahsi için en fazla floor(stake / 2) kadar sigorta alabilir; üst sınır
  ayrıca chips ile sınırlıdır. Sigorta fişten hemen düşülür.
- insurance(amount): amount = 0 geçmek, >0 sigorta almak; tamsayı ve yukarıdaki sınırlarda.
  Oyuncu başına tek karar; karar verildikten sonra değiştirilemez. Tüm oyuncular karar verince
  faz hemen çözülür; süre dolunca kararsızlar 0 sayılır.
- Krupiye BJ ise: sigorta 2:1 ödenir (toplam 3 * insurance); oyuncunun doğal blackjack'i
  push olur, diğer elleri kaybeder. Faz settled.
- Krupiye BJ değilse: sigorta kaybedilir (insurancePayout = 0); kapalı kart açılmaz; faz
  playing olur. Sigorta bahsi geri verilmez.
- Sigorta, split sonrası yeni ellere uygulanmaz; split zaten krupiye BJ yoksa başlar.
- Insurance yoksa veya upcard A değilse insurance alanları null/0 kalır; istemci göstermez.

### 3.6 Oyuncu kararları ve split

Oyuncu bir Hand dizisine sahiptir; aynı anda tek aktif eli vardır (activeHand). Oyuncular
birbirini beklemez, ancak bir oyuncunun split elleri sırayla oynanır.

- **hit:** Aktif ele bir kart çeker. 21'e ulaşırsa otomatik stand; 21'i geçerse bust.
- **stand:** Aktif el durur.
- **double:** Yalnızca aktif el 2 kart ve chips >= stake iken. Ek stake fişten düşülür,
  stake iki katına çıkar, tek kart çekilir ve otomatik stand. Yeni toplam 21 olsa bile
  blackjack sayılmaz.
- **split:** Yalnızca aktif el 2 kart, iki kartın rankı aynı, el sayısı < 4 ve chips >= stake
  iken. Ek stake fişten düşülür; ikinci kart yeni ele taşınır, her iki ele birer kart dağıtılır.
  Yeni el mevcut elin hemen arkasına eklenir. Aynı rank kuralı: 10, J, Q, K birbiriyle
  ayrılamaz; sadece aynı rank (ör. 10-10) ayrılır.
- Split sonrası her elin stake'i ilk stake kadardır; double sonrası o elin stake'i büyür.
- Split aslar: her ele bir kart dağıtılır ve iki el de otomatik stand olur; yeniden split
  edilemez, 21 blackjack sayılmaz.
- Diğer split elleri: 21'e ulaşırsa otomatik stand; blackjack sayılmaz. 21 altındaysa aktif
  kalır. Resplit, 4 ele kadar yapılabilir. Split sonrası double serbesttir.
- Split yalnızca 2 kartlık, henüz hit/double görmemiş aktif elde yapılır.
- Aktif el stand/bust/double/blackjack olunca sıradaki aktif ele geçilir; tüm eller bittiğinde
  oyuncu için activeHand = null olur.
- Oyuncular paralel karar verir; başka oyuncunun eline veya aktif olmayan ele aksiyon reddedilir.
- Tüm oyuncuların tüm elleri active değilken krupiye oynar.

### 3.7 Krupiye

- Kapalı kart yalnızca dealer BJ veya settled sonrası açılır; diğer fazlarda istemci
  payload'ında yoktur.
- 17'de durur; dealerHitsSoft17 açıksa yumuşak 17'de kart çeker.
- Yalnızca karşılaştırma gereken canlı el (stand; bust veya blackjack değil) varsa kart çeker.
  Herkes bust veya blackjack ise krupiye çekmez; shoe boşa harcanmaz.
- 21 üstü krupiye bust olur; kalan tüm canlı eller kazanır.

### 3.8 Ödemeler

- Bahis dağıtımda (split/double ekleriyle) düşülür; settled'da her elin hand.payout toplam
  geri ödemesi eklenir:
  - Normal kazanç: 2 * stake (net +stake).
  - Blackjack: stake + floor(stake * 1.5) (net +1.5 stake).
  - Push: stake.
  - Kayıp / bust: 0.
- hand.status: active | stand | bust | blackjack. Blackjack yalnızca ilk iki kartta doğal 21.
- hand.result: win | lose | push (yalnızca settled'da dolu).
- hand.payout: settled'da toplam geri ödeme; kayıpta 0. İstemci net sonucu payout - stake
  olarak gösterir (split/double sonrası güncel stake).
- Insurance ayrı: insurancePayout = dealer BJ ise 3 * insurance, değilse 0. Oyuncunun net
  insurance sonucu insurancePayout - insurance'dır.
- Dealer BJ: doğal blackjack push; diğer tüm eller kayıp. Insurance ayrıca ödenir.
- Çip toplamı korunmaz; krupiye bankası sonsuzdur.

### 3.9 Yeni el, rebuy, bitiş

- nextRound: settled'da herhangi bir oyuncu başlatır. Eller, bahisler, insurance, krupiye ve
  winner temizlenir; chips ve ayarlar korunur; betting'e dönülür; süre 30 sn.
- Bahis fazında chips < minBet olan oyuncuya "Fiş al" düğmesi çıkar; chips = startingChips
  olur (loglanır). Süre dolduğunda bu rebuy otomatik yapılır.
- restart: aynı oyuncular, fişler startingChips, yeni shoe, yeni oturum; eller/krupiye/
  winner/round/deadline temizlenir; ayarlar korunur.
- toLobby: oyuncular ve ayarlar kalır, fişler startingChips'e döner, eller/krupiye/ayakkabı/
  winner/round/deadline temizlenir, faz lobby; tokenlar geçerli kalır. Herkes yeniden katılmak
  zorunda değildir.
- endGame (oyun fazlarından): phase = over, deadline = null; en yüksek fişli oyuncu winner
  (eşitlikte winner yok); final sıralaması istemcide. over durumunda restart/toLobby/leaveTable
  çalışır.
- Oyun ortasında endGame/restart/toLobby: bekleyen eller ve bahisler iptal edilir; stake iadesi
  yoktur. restart/toLobby fişleri startingChips'e döndürür; endGame mevcut fişlerle sıralar.
- Oyun fazlarında oyuncu sayısı 2'nin altına düşerse phase = over, deadline = null ve log
  yazılır.
- over fazında yeni oyuncu alınmaz; mevcut oyuncular toLobby ile lobiye dönebilir.

### 3.10 Sohbet, kick, ayrılma

- Sohbet masaya özeldir; her fazda açık; 200 karakter; Table.log son 60 kayıt; sunucu logu
  ile sohbet ayrı işaretlenir.
- Lobide veya oyunda kick: hedefin tüm elleri kaldırılır, stake iadesi yapılmaz,
  oyuncu masadan çıkarılır, tokenı geçersiz olur. Kick kalıcı ban değildir; lobide yeniden
  katılabilir. Kalan eller bekleniyorsa oyun devam eder; 2'nin altına düşerse biter.
- leaveTable: oyuncu kendi masasından çıkar; tokenı geçersiz olur; stake iadesi yoktur;
  masa boşsa silinir. Oyun fazındaysa ve 2'den az oyuncu kaldıysa over olur.
- Oyun sırasında yeni katılım kapalıdır; yalnızca lobide katılma ve token ile yeniden
  bağlanma vardır.

### 3.11 Yeniden bağlanma

- createTable/joinTable sırasında sunucu playerId, 32 baytlık rastgele token ve tokenHash
  üretir. Token yalnızca o sokete session olayıyla bir kez gönderilir; state/log içinde yer
  almaz.
- İstemci tokenı sessionStorage'da masa koduyla saklar (sekme yenilemesi ve kısa kopmalar
  için). Her başarılı resume'da token döndürülür (rotation); eski token geçersizleşir.
- resume(code, token): token hash'i eşleşiyorsa soket oyuncuya bağlanır, connected = true,
  disconnectedAt temizlenir, oda ve state geri verilir. Token yenilenir.
- Socket kopması oyuncuyu hemen silmez: connected = false, disconnectedAt = now; koltuk
  60 saniye korunur. Diğer oyuncular durumu görür. Süre içinde resume gelirse koltuk geri
  gelir; süre dolarsa oyuncu masadan çıkarılır (kick/leave gibi).
- Aynı tokenla yeni bağlantı gelirse son bağlantı kazanır; eski sokete sessionReplaced
  gönderilir ve bağlantısı kapatılır. Eski soket artık aksiyon gönderemez. Eski soketin
  disconnect olayı yeni bağlantıyı düşürmez; disconnect yalnızca player.socketId hâlâ o
  soketle eşleşiyorsa connected = false yapar.
- Kick/leave/table silinmesi tokenı geçersiz kılar; resume başarısız olur.
- Yeniden bağlanma süreyi uzatmaz; el süresi dolduysa otomatik stand çoktan uygulanmış olur.
- Token sessionStorage'da tutulduğu için sekme kapatılırsa kurtarılamaz; 60 sn sonra koltuk
  kaldırılır. Cihazlar arası veya kalıcı oturum kapsam dışıdır.

### 3.12 Çoklu masa

- Sunucu belleğinde Map<kod, Table>; en fazla 20 masa. Masa kodu üretimi çakışmayı kontrol eder.
- Her soket aynı anda en fazla bir masada olabilir; socket.data.code ve socket.data.playerId
  ile eşleşir.
- Tüm oyun olayları masa bağlamında çalışır: state, chat, kick, ayarlar, aksiyonlar. Bir
  masadaki oyuncu başka masanın state'ini veya aksiyonlarını göremez/etkileyemez.
- Masa listesi tüm bağlı istemcilere yayınlanır; gizli bilgi içermez. Yeni masa, katılma,
  ayrılma, kick, ayar değişimi, faz değişimi ve online sayısı değişiminde güncellenir.
- Boş masa (son oyuncu ayrılınca veya grace sonunda silinince) kayıt defterinden silinir.
- Aynı sunucuda 20 masaya kadar paralel oyun; tek süreç, yatay ölçekleme yoktur.

## 4. Teknoloji ve dosya yapısı

~~~
Blackjack/
  package.json                 # workspaces + dev/test/typecheck/build
  .gitignore                   # node_modules, dist, dev.log, dev.pid
  PLAN.md
  scripts/dev.mjs              # tsx watch + vite, Ctrl+C temizliği
  shared/
    package.json               # exports: ./src/index.ts
    src/index.ts
    src/types.ts               # Card, Hand, Player, Table, ClientTable, summaries
    src/cards.ts               # RANKS/SUITS, handValue, isBlackjack, cardLabel
    src/settings.ts            # DEFAULT_SETTINGS, normalizeSettings
    src/timers.ts              # BET_MS, INSURANCE_MS, PLAY_MS, SETTLE_MS, GRACE_MS
    src/view.ts                # toClient(table), toSummary(table)
  server/
    package.json               # shared, socket.io, tsx
    tsconfig.json
    src/index.ts               # node:http + Socket.IO + odalar + statik client/dist
    src/game.ts                # masa motoru, GameError, tüm kurallar ve tick
    src/tables.ts              # masa kayıt defteri, kod üretimi, yaşam döngüsü
    src/tokens.ts              # token üretimi, hash, timing-safe karşılaştırma
    test/game.test.ts          # kurallar, süreler, split, insurance
    test/tables.test.ts        # masalar, tokenlar, reconnect, izolasyon
  client/
    package.json               # react, react-dom, socket.io-client, shared
    tsconfig.json
    vite.config.ts             # port 5173, host true
    index.html
    src/main.tsx
    src/App.tsx                # socket, session, tables, state, toast, ses
    src/style.css              # düz CSS, yeşil masa, glass paneller, mobil
    src/sound.ts               # Web Audio efektleri
    src/fx.ts                  # kart/çip animasyonları
    src/components/
      TableList.tsx            # masa listesi, oluştur, kodla katıl
      Lobby.tsx                # masa lobisi, oyuncular, ayarlar, kick, başlat
      Table.tsx                # masa yerleşimi, koltuklar, krupiye
      Seat.tsx                 # oyuncu bilgisi, çoklu eller, bahis, durum
      Hand.tsx                 # tek el kartları, toplam, aktif vurgu
      Card.tsx                 # açık/kapalı kart (CSS, resim yok)
      BetPanel.tsx             # çip + sayısal bahis, temizle, dağıt, fiş al
      InsurancePanel.tsx       # sigorta al / geç, kalan süre
      Actions.tsx              # hit / stand / double / split
      Results.tsx              # el ve sigorta sonuçları, net kazanç
      Settings.tsx             # masa lobisi ayarları
      Chat.tsx                 # masa sohbeti + log
      Menu.tsx                 # restart / lobi / ayrıl / bitir / ses
      Countdown.tsx            # deadline geri sayımı
~~~

Sürümler Colonist ile aynı: React 18.3, Vite 5.4, TypeScript 5.7, Socket.IO 4.8,
tsx 4.19, @types/node 22.10. Yeni bağımlılık eklenmez; rastgelelik ve token için node:crypto
yeterli.

Portlar: dev'de sunucu 3001, Vite 5173; üretimde tek port (PORT, varsayılan 3001) client/dist
servis eder. VITE_SERVER_URL ile sunucu adresi ezilebilir.

Kök scriptler:
- dev: node scripts/dev.mjs
- test: npm run test -w server (sunucu test betiği: node --import tsx --test
  test/game.test.ts test/tables.test.ts)
- typecheck: npm run typecheck -w server && npm run typecheck -w client
- build: npm run build -w client
- start: npm run start -w server

## 5. Sunucu state ve gizli bilgi

~~~
type Suit = "s" | "h" | "d" | "c";
type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";
type Card = { rank: Rank; suit: Suit };

type HandStatus = "active" | "stand" | "bust" | "blackjack";
type HandResult = "win" | "lose" | "push";

type Hand = {
  cards: Card[];
  stake: number;           // split/double ile büyür
  status: HandStatus;
  doubled: boolean;
  fromSplit: boolean;      // split eli asla doğal blackjack değildir
  result?: HandResult;     // settled'da
  payout?: number;         // toplam geri ödeme; kayıpta 0
};

type PublicPlayer = {
  id: string;
  name: string;
  color: string;
  chips: number;
  bet: number;             // betting fazındaki toplam bahis; dağıtımda 0
  hands: Hand[];
  activeHand: number | null;
  insurance: number | null; // insurance fazında null = karar bekliyor, 0 = geçti;
                           // diğer fazlarda 0/null
  insurancePayout: number;
  connected: boolean;
};

type Player = PublicPlayer & {
  tokenHash: string;       // yalnız sunucu
  socketId: string | null; // yalnız sunucu
  disconnectedAt: number | null; // yalnız sunucu
};

type GameSettings = {
  startingChips: number;
  minBet: number;
  maxBet: number;
  dealerHitsSoft17: boolean;
};

type Phase = "lobby" | "betting" | "insurance" | "playing" | "settled" | "over";
type LogEntry = { text: string; pid?: string; chat?: boolean };

type Table = {
  code: string;
  phase: Phase;
  players: Player[];
  settings: GameSettings;
  dealer: { cards: Card[]; revealed: boolean };
  shoe: Card[];             // yalnız sunucu; istemciye asla gitmez
  round: number;            // 0 = henüz el yok; her dağıtımda artar
  log: LogEntry[];
  deadline: number | null;  // epoch ms; lobby/over'da null
  winner?: string;
};

type ClientTable = Omit<Table, "shoe" | "players"> & { players: PublicPlayer[] };

type TableSummary = {
  code: string;
  phase: Phase;
  players: number;
  online: number;
  capacity: number;
  minBet: number;
  maxBet: number;
};
~~~

### 5.1 Görünüm maskeleme

toClient(table) saf fonksiyonu:

- shoe alanını çıkarır (yeni nesne; Table mutasyona uğramaz).
- players dizisini PublicPlayer beyaz listesine çevirir; tokenHash, socketId ve disconnectedAt
  istemciye asla gitmez.
- dealer.revealed false ise dealer.cards yalnızca ilk (açık) kart olur; kapalı kart ve toplam
  istemciye sızmaz. revealed true ise tüm kartlar gider.
- Oyuncu elleri, fişler, bahisler, insurance ve log olduğu gibi kalır.
- toSummary(table) yalnızca kod, faz, sayılar ve limitleri döndürür; oyuncu adı, el, kart
  veya token yoktur.
- Sunucu her değişimden sonra view = toClient(table) üretip ilgili odaya, summaries üretip
  tüm bağlı istemcilere yayınlar.

Testle doğrulanır: view içinde shoe, tokenHash, socketId, disconnectedAt yok; kapalıyken
dealer kart sayısı 1; dealer BJ/settled sonrası tam deste; summary'de gizli alan yok.
Kapalı kart, krupiye toplamı veya shoe sırası hiçbir istemci payload'ında bulunmaz.

### 5.2 Motor, zamanlayıcı ve adalet

- Tüm kararlar sunucuda: faz, masa, oyuncu kimliği, el sahipliği, bahis sınırları, fiş
  yeterliliği, split/double/insurance koşulları, dağıtım şartı ve ödeme. Geçersiz aksiyon
  GameError -> istemciye "error".
- Shuffle: node:crypto randomInt ile unbiased Fisher-Yates. Motor, testler için rng/randomInt
  enjekte edilebilir; üretimde crypto kullanılır.
- Motor fonksiyonları now parametresi alır; deadline hesapları testte deterministiktir.
  tick(table, now) faz süresi/grace dolduğunda otomatik aksiyonu uygular ve değişiklik
  bildirir. Sunucudaki tek interval tüm masaları dolaşır; motorda timer handle yoktur.
- Kritik yardımcılar shared/cards.ts: handValue (yumuşak/sert as), isBlackjack, cardLabel.
  İstemci toplamları göstermek için aynı fonksiyonu kullanır; kural tek yerde.
- Token: 32 bayt randomBytes -> hex; yalnızca SHA-256 hash'i saklanır; resume'da timingSafeEqual.
  Token rotate edilir; state/log/URL'ye yazılmaz.
- Kullanıcı metni (isim, sohbet, log) React tarafından kaçışlanır; dangerouslySetInnerHTML
  kullanılmaz. İsim 16, sohbet 200 karakter.
- Table.log ve hata mesajları shoe, kapalı kart, token/tokenHash veya socketId içermez; log
  tüm istemcilere gider.
- Statik dosya servisinde resolve + DIST sınırı kontrolü (Colonist index.ts) korunur.
- Oda adı table:<kod>; socket yalnızca kendi masasının odasındadır. Masa listesi ayrı yayınlanır.

## 6. Socket protokolü

Bağlantı ve masa yönetimi (istemci -> sunucu):

- createTable(name)
- joinTable(code, name)
- resume(code, token)
- leaveTable()

Masa içi aksiyonlar (istemci -> sunucu; soketin masasından çözülür):

- start()
- updateSettings(patch)
- kick(targetId)
- setBet(amount)
- deal()
- insurance(amount)
- split()
- hit()
- stand()
- double()
- nextRound()
- rebuy()
- chat(text)
- restart()
- toLobby()
- endGame()

Sunucu -> istemci:

- tables (TableSummary[]): bağlantıda ve masa listesi değişiminde tüm soketlere
- session ({ playerId, token, code }): yalnızca ilgili sokete; create/join/resume sonrası
- state (ClientTable): yalnızca masa odasına; bağlantıda ve her değişimde
- error (string): yalnızca aksiyonu yapan sokete
- resumeFailed (string): token/oda geçersizse ilgili sokete
- kicked: atılan sokete
- sessionReplaced: aynı tokenla yeni bağlantı gelince eski sokete

Katman deseni Colonist'teki gibi: index.ts payload tiplerini ve masa üyeliğini kontrol eder,
game.ts kuralları doğrular; tek action() sarmalayıcısı başarıda odaya state, gerekirse tüm
soketlere tables yayınlar, GameError'ı error olarak gönderir. Masa üyeliği socket.data.code
ve socket.data.playerId ile doğrulanır; oyuncunun socketId'si güncel soketle eşleşmelidir.
Dağıtım/yeni el herhangi bir kayıtlı oyuncu tarafından tetiklenebilir.

## 7. İstemci ve UX

- **Masa listesi:** Masa oluştur (isim), kodla katıl (isim + kod), açık masaların kartları
  (kod, faz, oyuncu/online, limitler). Lobideki masalarda "Katıl" düğmesi. Oyun süren
  masalarda yalnızca "oyun sürüyor" etiketi; kodla katılma reddedilir.
- **Masa lobisi:** Masa kodu (kopyala), oyuncu listesi, kick, "Oyun Ayarları" sekmesi,
  "Oyunu Başlat". En az 2 oyuncu ve tüm oyuncular bağlı uyarısı; ayarlar yalnız burada.
- **Masa:** Yeşil çuha; üstte krupiye (açık kart + kapalı kart, settled'da toplam), altta/
  yanlarda 4 koltuk. Kendi koltuğun vurgulu; diğer oyuncuların kartları açık; bağlantısı
  kopan oyuncuda "bağlantı koptu" rozeti.
- **Bahis:** 10/25/50/100/500 çip düğmeleri (maxBet/chips'e göre kırpılır), sayısal bahis
  alanı, toplam bahis,
  "Temizle", "Dağıt" (tüm bahisler hazırsa), chips < minBet iken "Fiş al".
- **Sigorta:** Upcard A iken panel; "Sigorta al (x)" / "Geç"; süre çubuğu; diğer oyuncuların
  karar durumu rozetle. Karar verince krupiye kontrolü beklenir.
- **Oyun:** Aktif el için "Kart Çek", "Dur", "İkiye Katla", uygun olduğunda "Kartları Ayır".
  Split sonrası eller yan yana; aktif el vurgulu; her elin toplamı ve durumu ayrı. 21 otomatik durur.
- **Sonuç:** Krupiye açılır; her el için win/lose/push, blackjack, split ve net fiş değişimi;
  sigorta sonucu ayrı satır; "Yeni el" düğmesi; 20 sn geri sayım.
- **Süre:** Betting/insurance/playing/settled için geri sayım; son 5 sn vurgulu; sunucu
  otoritesi. Süre dolunca otomatik bahis/stand/nextRound uygulanır.
- **Yeniden bağlanma:** Socket kopunca üstte "Yeniden bağlanılıyor..." şeridi; token varsa
  otomatik resume; başarılıysa masa ve eller geri gelir. 60 sn sonra masa listesine düşer.
- **Atılan/değiştirilen oturum:** "Masadan çıkarıldın" / "Bu oyuncu başka bir sekmede açıldı"
  katmanı; token temizlenir; masa listesi.
- **Masadan ayrılma:** Menüde onaylı "Masadan ayrıl"; token temizlenir; masa listesi.
- **Bitiş:** Final fiş sıralaması, kazanan; "Yeniden Başlat" / "Masa Lobisine Dön".
- **Menü:** Sol üstte; yeniden başlat, masa lobisine dön, masadan ayrıl, oyunu sonlandır, ses.
  Yıkıcı işlemlerde onay.
- **Sohbet:** Sağda katlanabilir panel; sunucu logu koyu, oyuncu mesajı renkli; otomatik kaydırma;
  masa bazlı.
- **Ses:** card, chip, flip, split, insurance, win, blackjack, lose, chat, error, turn, timeout.
  Dosya yok.
- **Animasyon:** Dağıtımda kart uçuşu, kapalı kart çevirme, split kartları, çip uçuşu;
  prefers-reduced-motion açıksa atlanır. Sunucu animasyon beklemez.
- **Erişilebilirlik:** Kartlar aria-label ("A maça"), split elleri ayrı bölge ve etiket,
  düğmelerde metin/aria-label, klavye odağı, renk dışında metinle durum, toast role=status,
  countdown için sessiz görsel + 5/10 sn aria-live, kontrastlı yeşil/altın palet.
- **Responsive:** Mobilde masa listesi tek sütun, koltuklar grid, split eller yatay kaydırma,
  aksiyon çubuğu alta yapışır, sohbet tam genişlik.

## 8. Test ve kabul

### 8.1 Motor ve masa testleri (node:test)

- Ayakkabı: 6 deste = 312 kart; her rank/suit sayısı doğru; 78 altında yeniden karışır.
- handValue: sert/yumuşak as, çoklu as, 21, bust; isBlackjack yalnız iki kartta true.
- Masa kayıt defteri: kod üretimi/çakışma, 20 masa sınırı, 4 oyuncu kapasitesi, boş masa
  silme, oyun sırasında join reddi, masa listesi özetinin gizli alan içermemesi.
- Lobi: join sınırı, isim trim, start için 2 oyuncu ve tüm oyuncuların bağlı olması, renk
  ataması, ayarların masaya özel olması.
- Bahis: min/max/chips sınırları; eksik bahisle dağıtım reddi; bahsin fişten düşmesi.
- Zamanlayıcı: betting süresinde otomatik rebuy/minBet/dağıtım; insurance süresinde
  otomatik geç; playing süresinde tüm aktif ellerin stand olması; settled süresinde
  nextRound; lobby/over'da süre olmaması; tick idempotentliği.
- Dağıtım: her oyuncu 2 kart, krupiye açık + kapalı; doğal blackjack tespiti; upcard A'da
  insurance fazı; upcard 10'da BJ kontrolü; dealer BJ'de ödeme.
- Insurance: yalnız upcard A; max floor(stake/2) ve chips sınırı; fişten düşme; tüm kararlar
  tamamlanınca çözüm; süre dolunca geç; dealer BJ'de 2:1 (3x) ödeme; BJ yoksa kayıp ve
  kapalı kartın açılmaması; doğal blackjack + insurance.
- Split: aynı rank koşulu, 10/J/Q/K ayrılamaz, max 4 el, stake düşümü, her ele bir kart,
  as split otomatik stand ve no-blackjack, split 21'in blackjack sayılmaması, resplit,
  split sonrası double, aktif el ilerlemesi, geçersiz split reddi, el başına ödeme.
- Oyuncu: hit, 21'de otomatik stand, bust, stand, double (yalnız 2 kart, yeterli fiş,
  tek kart + otomatik stand, BJ sayılmama); sırasız/paralel aksiyon.
- Krupiye: S17 ve H17 davranışı; yalnız karşılaştırma gereken elde çekmesi; herkes bust/BJ
  ise çekmemesi.
- Ödemeler: normal kazanç, push, kayıp, 3:2 blackjack ve floor yuvarlama, dealer BJ,
  split eli başına payout, insurance neti.
- Tüm eller bitince settled; result/payout doğru; nextRound temizliği ve fişlerin korunması.
- Rebuy yalnız chips < minBet iken; restart fişleri sıfırlar, ayarları korur; toLobby
  oyuncuları korur, fişleri sıfırlar; endGame sıralaması/winner.
- Kick/leave: token geçersizliği, elin kaldırılması, 2'nin altında over; boş masa silme.
- Reconnect: token ile koltuk/fiş/el/deadline geri gelmesi; geçersiz token; kick/leave
  sonrası resume reddi; grace sonunda oyuncunun çıkarılması; aynı tokenla son bağlantının
  kazanması; token rotation; resume'un süreyi uzatmaması.
- Çoklu masa: iki masanın state/ayar/sohbet/kick/aksiyon izolasyonu; bir masadaki oyuncunun
  diğer masaya etki edememesi; masa listesinin doğru güncellenmesi.
- toClient: shoe, tokenHash, socketId, disconnectedAt yok; kapalı kart yok; reveal sonrası
  tam; Table mutasyona uğramaz. toSummary: yalnız güvenli alanlar.
- Log/güvenlik: shoe, kapalı kart, token/tokenHash, socketId log veya hata mesajına sızmaz.
- normalizeSettings: tüm aralıklar ve min/max/startingChips ilişkisi.

### 8.2 Komutlar ve manuel kabul

~~~
npm install
npm run typecheck
npm test
npm run build
npm run dev
~~~

Dört sekmede (veya iki tarayıcı profilinde) http://localhost:5173:

1. İki masa oluşturulur (A ve B); A'ya 2, B'ye 2 oyuncu katılır; başlatılır.
2. A'da bahis/split/insurance oynanırken B'nin state'i, sohbeti ve aksiyonları etkilenmez.
3. A'da bir oyuncu sayfayı yeniler; 60 sn içinde koltuk, fiş ve el geri gelir; diğerleri
   "bağlantı koptu" görür. 60 sn beklenirse koltuk kaldırılır.
4. Dealer upcard A çıkana kadar oynanır; sigorta al/geç, süre dolunca otomatik geç test edilir.
5. Bir çiftle split, as split, split sonrası double ve 4 el sınırı denenir; her el ayrı ödenir.
6. Playing süresi dolunca tüm aktif ellerin otomatik stand olduğu; betting süresinde
   otomatik bahis/rebuy; settled süresinde yeni el görülür.
7. Kick, leaveTable, toLobby, restart, endGame; boş masa listeden düşer.
8. DevTools ağ payload'ında shoe, kapalı krupiye kartı ve tokenHash görünmez; başka masanın
   state'i gelmez.

Başarı: typecheck + motor/masa testleri + client build yeşil; iki masa ve dört sekme akışı
bozulmadan oynanır; reconnect ve süre otomatikleri çalışır.

## 9. Yapım sırası

1. **İskelet:** Kök workspaces, package.json'lar, tsconfig'ler, dev.mjs, Vite iskeleti,
   Socket.IO bağlantısı, statik servis. Kabul: npm run dev tek komut; typecheck yeşil.
2. **Shared:** types, cards (handValue), settings, timers, view + testleri. Kabul: 312 kart,
   as hesapları, maskeleme ve summary testleri geçer.
3. **Motor çekirdeği:** tek masa state'i, create/join/start, bet, deal, krupiye, settle,
   nextRound, rebuy, restart/toLobby/endGame + testler. Kabul: temel el döngüsü yeşil.
4. **Split, insurance, süreler:** Hand dizisi, split/double, insurance fazı, tick/otomatik
   aksiyonlar + testler. Kabul: split/insurance/süre testleri yeşil.
5. **Kayıt defteri, token, reconnect, çoklu masa:** masa kodu/registry, token
   üretimi/hash/rotation, grace, resume, masa odaları, tables yayını, socket katmanı. Kabul:
   dört ham socket istemcisi iki masada ikişer oynar; reconnect ve izolasyon testleri geçer.
6. **İstemci:** Masa listesi + lobi; masa, çoklu el, bahis, insurance, aksiyonlar, sonuç,
   süre, chat, menü, reconnect katmanı. Kabul: iki masada uçtan uca el; typecheck + build yeşil.
7. **Cila:** ses, animasyon, responsive, erişilebilirlik, edge case'ler (token rotation,
   grace, split asları, dealer BJ, süre sınırı) ve manuel kabul.

Her adım sonunda typecheck + testler yeşil kalır.

## 10. Bilinçli kısayollar

- Tek süreç, bellek içi; veritabanı/yatay ölçekleme yok. Sunucu yeniden başlarsa tüm masalar,
  fişler, tokenlar ve geçmiş sıfırlanır. Faz 2.
- En fazla 20 masa ve her masada 4 oyuncu; özel masa adı/şifre, izleyici, eşleştirme ve
  turnuva yok. Masa kodu listeyle birlikte açıktır; güvenlik sınırı değildir.
- Surrender, even money, side bet yok. Split aynı rankla ve en fazla 4 elle sınırlı;
  split asları tek kart alır ve durur; split 21 blackjack sayılmaz.
- Süreler sabittir (30/15/45/20 sn) ve masa ayarı değildir; sunucu intervali 500 ms'dir.
- Reconnect yalnız aynı sekmede sessionStorage tokenıyla, 60 sn içinde ve aynı sunucuda
  çalışır. Cihaz değiştirme, sekme kapatma kurtarma, sunucu restart sonrası devam yok.
- Tüm oyuncu elleri ve insurance kararları herkese açıktır; gizli olan yalnız shoe, krupiye
  kapalı kartı ve tokenlardır.
- Krupiye ve ödeme tek state güncellemesinde çözülür; sıralı çekiş sadece istemci animasyonu.
- Dağıtım/yeni el/kick herhangi bir oyuncuda; host/admin rolü ve oy içi yetki ayrımı yok.
- Oran sınırlama, sohbet moderasyonu, bahis geçmişi, istatistik ve tekrar izleme yok. Faz 2.
- Dev'de CORS * ve HTTP; kimlik doğrulama/TLS yok. Güvenilmeyen ağlarda çalıştırılmaz.

## 11. Faz 2

1. Surrender, even money, side bet ve bahis sigortası varyantları.
2. Özel/şifreli masalar, izleyici modu, eşleştirme ve turnuvalar.
3. Kalıcı fiş, istatistik, liderlik tablosu, el geçmişi/tekrar izleme (DB).
4. Host/admin rolü, moderasyon, rate limit ve sohbet filtreleri.
5. Deste sayısı, penetrasyon, süreler ve masa limitleri için ayarlar.
6. Cihazlar arası kimlik doğrulama, kalıcı reconnect ve sunucu restart sonrası toparlanma.
7. Redis adapter + sticky session ile yatay ölçekleme; masa dağıtımı.
8. i18n, PWA, mobil iyileştirmeler ve istemci otomasyon testleri.

## 12. Varsayımlar

- Masa 4 oyuncuyla sınırlı (Colonist renk paleti ve lobi sınırıyla aynı); 5-6 gerekirse
  yalnızca sabit ve renk paleti değişir.
- Split aynı rank kuralıyla oynanır; 10/J/Q/K birlikte ayrılmaz. Bu, kural setini basit tutar.
- Insurance yalnızca upcard A için vardır; dealer BJ kontrolü upcard 10'da hemen, A'da
  insurance kararlarından sonra yapılır.
- Reconnect, sekme yenileme ve kısa ağ kopmalarını hedefler; kalıcı oturum değildir.
- Çoklu masa tek sunucu belleğindedir; kalıcılık ve yatay ölçekleme Faz 2'dir.
- Proje yeni ve bağımsızdır; Colonist kodu kopyalanmaz, desenleri ve küçük yardımcıları
  (dev script, statik servis, ses/animasyon yaklaşımı) uyarlanır.
