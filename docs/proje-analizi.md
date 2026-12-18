# Blackjack proje analizi

Tarih: 17 Aralık 2026  
İncelenen sürüm: `main` / `e4bf6ea` (`Require players to ready before dealing`)

## Yönetici özeti

Proje, tarayıcıda oynanan çok oyunculu blackjack için iyi ayrılmış bir prototiptir:
React/Vite istemcisi, Socket.IO sunucusu ve ortak TypeScript paketi aynı npm workspace
altında duruyor. Sunucu otoritelidir; oyun kurallarının büyük bölümü socket katmanından
bağımsız motor fonksiyonlarında toplanmıştır. Otomatik doğrulama sonuçları güçlüdür:
68/68 motor ve kayıt defteri testi geçiyor, sunucu ve istemci tip kontrolü temiz ve üretim
derlemesi başarılı.

Buna karşılık proje henüz güvenilmeyen bir ağda çalıştırılacak olgunlukta değil. En acil
teknik risk, `host: true` ile ağa açılan Vite 5.4.21 geliştirme sunucusunun kritik bir
uzaktan kod çalıştırma uyarısı taşımasıdır. Oyun bütünlüğünde de iki somut boşluk var:
eski `deal` socket olayı yeni "herkes hazır" kuralını atlayabiliyor ve `restart` lobideki
bağlantı koşulunu baypas edebiliyor. Güç modundaki Kart Karıştırma ile Bahis Hırsızı
birlikte kullanıldığında ise yeniden hesaplanan el sonucuna göre chip transferleri
düzeltilmiyor.

Bu nedenle mevcut durum güvenilir yerel bir ağda, dostane oyunlar için güçlü bir MVP;
herkese açık bir servis için değil, kontrollü bir prototip olarak değerlendirilmelidir.

## Mimari ve veri akışı

```text
Tarayıcı / React istemcisi
  ├─ Socket.IO olayları
  └─ paylaşılan tipler + kart görünümü
               │
               ▼
server/src/index.ts
  ├─ girdi doğrulama ve socket üyeliği
  ├─ oda yayını ve masa özetleri
  └─ statik istemci dosyalarını servis etme
               │
               ▼
server/src/game.ts
  ├─ lobi, bahis, sigorta, kararlar, krupiye
  ├─ ödeme, split/double, güç kartları
  └─ süre / yeniden bağlanma motoru
               │
               ▼
server/src/tables.ts + tokens.ts
  ├─ masa kayıt defteri, kod ve kapasite sınırı
  └─ rastgele oturum tokenı, hash, rotate ve doğrulama
```

Önemli yapısal tercihler:

- `shared/src` hem sunucunun hem istemcinin kullandığı sözleşmeleri, kart hesaplarını,
  ayar normalizasyonunu ve güç kartı tanımlarını taşır.
- `server/src/game.ts` socket tiplerini bilmez; `GameError` fırlatan ve geçilen `Table`
  nesnesini değiştiren fonksiyonlardan oluşur. Zaman ve rastgelelik enjekte edilebilir.
- İstemciye `Table` doğrudan gönderilmez. `shared/src/view.ts:19-63` oyuncu, kart ve el
  alanlarını beyaz listeye alır; shoe, token ve socket bilgisini dışarıda bırakır. Kapalı
  krupiye kartı ve deste önizlemesi izleyiciye göre ayrıca maskelenir.
- Oturum tokenı 32 rastgele bayttan üretilir, sunucuda yalnızca SHA-256 özeti tutulur ve
  karşılaştırma `timingSafeEqual` ile yapılır (`server/src/tokens.ts:1-22`). Resume
  sırasında token döndürülür ve eski soket bağlantısı geçersizleştirilir.
- Tüm masa durumu tek Node sürecinin belleğindedir. Sunucu yeniden başladığında masalar,
  tokenlar, chip ve geçmiş kaybolur. Bu, `PLAN.md:655-665` içinde bilinçli sınır olarak
  belirtilmiştir.

## Teknoloji ve kod dağılımı

| Katman | Teknoloji | Ana dosyalar |
|---|---|---|
| İstemci | React 18, Vite 5, TypeScript, düz CSS, Socket.IO istemcisi | `client/src`, özellikle `App.tsx`, `components/Table.tsx` |
| Sunucu | Node HTTP, Socket.IO 4.8, tsx, TypeScript | `server/src/game.ts`, `index.ts`, `tables.ts` |
| Ortak | Workspace paketi, saf TS | `shared/src/types.ts`, `cards.ts`, `view.ts`, `powers.ts` |
| Test | `node:test`, tsx | `server/test/game.test.ts`, `server/test/tables.test.ts` |

En büyük kaynak dosyaları `server/src/game.ts` (1008 satır), `server/src/index.ts`
(433 satır), `client/src/components/Table.tsx` (575 satır) ve `client/src/style.css`
(1468 satır). Motorun tek dosyada büyümesi şu an test edilebilirliği bozmuyor; ancak yeni
güç kartları eklendikçe klasik akış, ödeme, süre ve güç kartı etkileşimlerini ayırmak
gerekecek.

## Doğrulama sonuçları

İnceleme sırasında çalıştırılan komutlar:

| Komut | Sonuç |
|---|---|
| `npm test` | 68 test geçti, 0 başarısız |
| `npm run typecheck` | Sunucu ve istemci tip kontrolü başarılı |
| `npm run build` | Vite üretim derlemesi başarılı; JS 242,89 kB, CSS 56,26 kB |
| Üretim sunucusu HTTP duman testi | `GET /` → HTTP 200, `text/html; charset=utf-8`, 549 bayt |
| `npm audit` | 1 kritik, 2 yüksek, 1 orta toplam 4 rapor bulgusu |
| `npm audit --omit=dev` | 2 yüksek bulgu |

İlk doğrulama denemesinde depo taşınmış olduğu için `node_modules/client`, `server` ve
`shared` bağlantıları artık bulunmayan `C:\Users\Admin\Desktop\Blackjack\...` yolunu
gösteriyordu. Bağımlılık bağlantıları kaynak dosyalara ve `package-lock.json` dosyasına
dokunmadan yenilendi; yukarıdaki sonuçlar yenileme sonrası alındı. Bu bir uygulama kodu
hatası değil, taşınmış yerel çalışma kopyasının ortam artığıydı.

Çok sekmeli tarayıcı akışı, görsel responsive davranış veya gerçek Socket.IO istemcileriyle
uçtan uca oyun bu incelemede ayrıca otomatikleştirilmedi.

## Güçlü yönler

- **Sunucu otoritesi:** Bahis, faz, oyuncu sırası, split/double/sigorta koşulları ve ödeme
  kuralları motorda uygulanır. İstemcinin gönderdiği kart veya sonuç kabul edilmez.
- **Gizli bilgi maskeleme:** `toClient` beyaz listesi ve izleyiciye özel krupiye/deste
  görünümü temel güvenlik sınırını doğru kurar (`shared/src/view.ts:40-63`).
- **Yeniden bağlanma tasarımı:** Token hash'i, token rotate, eski soketi yalnızca eşleşen
  `socketId` ile ayırma ve grace süresi ayrıntılı düşünülmüş.
- **Test edilebilir motor:** `now` ve `randomInt` enjeksiyonu sayesinde zamanlayıcı,
  shuffle, kart dağıtımı ve ödemeler deterministik test edilebiliyor.
- **Geniş kural testi kapsamı:** Temel blackjack, split, sigorta, süre aşımları, reconnect,
  token rotation ve sekiz güç kartı için 68 test bulunuyor.
- **React kaçışı:** Kullanıcı metni React tarafından çiziliyor; kaynakta
  `dangerouslySetInnerHTML`, `innerHTML` veya dinamik kod çalıştırma kullanılmıyor.

## Önceliklendirilmiş bulgular

### P0 — Vite geliştirme sunucusu kritik ve yayılmış güvenlik açığıyla ağa açılıyor

Kanıt:

- `package-lock.json:2053-2056` Vite sürümünü `5.4.21` olarak sabitliyor.
- `client/vite.config.ts:6-8` geliştirme sunucusunda `host: true` kullanıyor.
- `npm audit` bu sürüm için ağa açık geliştirme sunucusunda uzaktan kod çalıştırmaya kadar
  giden kritik `GHSA-p4f5-76q4-ffq7` bulgusunu ve birkaç yol/komut yürütme uyarısını
  raporluyor.
- `package-lock.json:1530-1533` altındaki `engine.io-client/node_modules/ws` sürümü de
  `8.21.3`; `npm audit --omit=dev` bellek tükenmesi DoS uyarısı veriyor.

Etki: `npm run dev` güvenilmeyen bir yerel ağda çalıştırılırsa geliştirme makinesi hedef
alınabilir. Tarayıcı istemcisinin `ws` paketini çalışma anında kullanıp kullanmaması ayrıca
değerlendirilmelidir; audit bu paketi prod bağımlılık ağacında görüyor.

Öneri: Vite ve uyumlu React eklentisini kritik düzeltmeyi içeren güncel sürümlere birlikte
yükseltin, `ws` bağımlılığını düzeltilmiş sürüme sabitleyin ve geliştirme sunucusunu
`host: true` yerine yalnızca `127.0.0.1` ile açın; dışarıdan erişim gerekiyorsa güvenilir
tünel/VPN arkasına alın.

### P1 — Eski `deal` olayı "herkes hazır" kontrolünü atlıyor

Kanıt:

- Yeni akış `server/src/game.ts:267-285` içindeki `setReady` fonksiyonunda tüm oyuncular
  hazır olduğunda dağıtıyor.
- Buna rağmen `server/src/index.ts:275-277` eski `deal` socket olayını hâlâ kaydediyor ve
  doğrudan `server/src/game.ts:344-347` içindeki `deal` fonksiyonunu çağırıyor.
- `deal` yalnızca fazı ve minimum bahisleri kontrol eder; `ready` durumlarını kontrol etmez.

Doğrulama: İki oyuncunun da minimum bahsi varken yalnız birincisi `setReady(true)` yapınca
faz `betting` kalıyor. Ardından, kullanılmayan `deal` aksiyonu çağrıldığında ikinci oyuncu
hazır olmasa da faz `playing` oldu.

Etki: Ham Socket.IO istemcisi kullanabilen bir oyuncu, diğer oyuncular bahsini kesinleştirip
"Hazır" demeden eli başlatabilir. Arayüzde düğme kaldırılmış olması sunucu tarafında güvenlik
sağlamaz.

Öneri: `deal` olayını ve protokol tipini kaldırın veya `deal` fonksiyonunu `setReady`
tarafından kullanılan ortak bir "tüm oyuncular hazır" guard'ına bağlayın. Eski istemcilerle
geriye dönük uyumluluk bilinçli olarak isteniyorsa `deal` da aynı guard'ı uygulamalıdır.
Socket seviyesinde regresyon testi ekleyin.

### P1 — `restart`, lobide bağlantı koşulunu atlayarak oturum başlatabiliyor

Kanıt:

- Normal `start`, `server/src/game.ts:233-239` içinde lobide olma, en az iki oyuncu ve tüm
  oyuncuların bağlı olması koşullarını uygular (`:237`).
- `restart`, `server/src/game.ts:896-901` içinde yalnızca oyuncu sayısını kontrol eder ve
  faz/bağlantı kontrolü olmadan `beginSession` çağırır.

Doğrulama: Lobide bir bağlı, bir bağlantısız oyuncu varken bağlı oyuncu `restart` çağırdı;
masa `lobby` fazından `betting` fazına geçti.

Etki: Bağlantısı kopmuş veya henüz oynamaya hazır olmayan oyuncunun koltuğu varken başka bir
oyuncu yeni oturumu başlatabilir. 30 saniyelik bahis süresi daha sonra bağlantısız oyuncu
adına otomatik bahis ve dağıtıma yol açabilir.

Öneri: Oturum başlatma koşullarını tek bir yardımcıda toplayın. `restart` normal oyunda
mevcut oyuncularla yeniden başlatma amacını korurken `lobby` fazında `start` ile aynı
bağlantı kontrolünden geçmeli; gerekirse lobide yalnızca `start` kullanılmalıdır.

### P1 — Kart Karıştırma, Bahis Hırsızı'nın chip transferlerini yeniden hesaplamıyor

Kanıt:

- Bahis Hırsızı etkisi `settle` sırasında `server/src/game.ts:619-621` üzerinden bir kez
  `applyBetSteal` ile uygulanır; gerçek chip mutasyonları `:567-590` içindedir.
- Kart Karıştırma `settled` fazında `server/src/game.ts:758-770` üzerinden çağrılır.
- `applySettledShuffle`, `server/src/game.ts:627-676` içinde el kartlarını, payout ve güç
  puanlarını yeniden hesaplar; fakat önceki `applyBetSteal` transferlerini geri almaz veya
  yeni el sonucuna göre yeniden uygulamaz.

Etki: Bir oyuncu Bahis Hırsızı kullandıktan sonra başka bir oyuncu Kart Karıştırma
kullanırsa eller yeniden sonuçlanır, fakat chip transferi eski sonuca göre kalır. UI'daki
`powerNet` da eski transferi gösterir. Oyun ekonomisi açısından çelişkili ve istismara açık
bir durum doğar; kart açıklamasındaki "herkesin eli yeniden değerlendirilir" davranışıyla
da tutarsızdır.

Öneri: En basit güvenli kural, Bahis Hırsızı kullanılmış bir elde Kart Karıştırma'yı
reddetmektir. Alternatif olarak sonuçlandırmayı yan etkisiz hesaplama ve etkileri uygulama
olmak üzere iki aşamaya ayırıp Bahis Hırsızı transferlerini de shuffle sonrasında baştan
hesaplayın. İki kartın kazanan/kaybeden kombinasyonları için test ekleyin.

### Yüksek (güvenilmeyen ağa açılırsa) — Yetki, hız sınırı ve taşıma güvenliği yok

Kanıt:

- Socket.IO sunucusu koşulsuz `origin: "*"` CORS ayarıyla oluşturuluyor
  (`server/src/index.ts:62-65`).
- HTTP sunucusu yalnızca portla dinliyor (`server/src/index.ts:431-433`); TLS yoktur.
- Herhangi bir kayıtlı oyuncu ayar değiştirebilir, başka oyuncuyu atabilir, oyunu
  yeniden başlatabilir veya bitirebilir; host/admin rolü yoktur.
- Sohbet, masa oluşturma ve aksiyonlarda hız sınırı yoktur.
- `PLAN.md:655-671` bu sınırların çoğunu bilinçli prototip kısayolları olarak kabul eder ve
  güvenilmeyen ağlarda çalıştırılmamasını söyler.

Etki: Açık internete konulursa 20 masa kapasitesi tek istemciyle doldurulabilir, sohbet
spamlenebilir, oyunlar yetkisiz biçimde sıfırlanabilir ve trafik şifrelenmez. Bu, mevcut
tasarımın kaza sonucu değil bilinçli kapsam dışı bırakmasıdır; dağıtım kararı verirken
güvenlik sınırı olarak ele alınmalıdır.

Öneri: Prototip yerel/güvenilir ağda kalacaksa bu sınır README ve dağıtım notunda açıkça
yazılmalı. Genel kullanım hedefleniyorsa önce host/owner rolü, işlem hız sınırları, origin
allowlist, HTTPS/reverse proxy ve gözlemlenebilirlik eklenmeli; kalıcılık gerekiyorsa bellek
içi kayıt defteri ayrı bir tasarım adımı olarak değiştirilmelidir.

### Orta — Plan ve motor API belgeleri uygulamadan geride kalmış

Kanıt:

- `PLAN.md:58-59` oyuncuların birbirini beklemeden paralel karar verdiğini söyler; uygulanan
  `beginTurn` akışı (`server/src/game.ts:389-407`) sıra tabanlıdır.
- `PLAN.md:124-125` bahisler minimuma ulaşınca herhangi bir oyuncunun "Dağıt" basmasını
  tarif eder; güncel akış oyuncu başına `ready` ve toplu `setReady` kullanır
  (`server/src/game.ts:267-285`).
- `PLAN.md` güç modunu, güç puanlarını veya sekiz güç kartını içermez; uygulamada bunlar
  `shared/src/powers.ts` ve `server/src/game.ts:718-886` içinde vardır.
- `server/ENGINE_API.md` eski motor yüzeyini anlatır; `setReady`, `buyPower`, `usePower` ve
  `declinePower` bu dosyada yoktur.

Etki: Yeni geliştirici veya sonraki kod ajanı yanlış sözleşmeyi doğru kabul edebilir. Son
commit'te eklenen hazır mekanizmasının motor API belgesine ve testlere yansımaması bunun
pratik sonucudur.

Öneri: `PLAN.md` üzerine yeni bir "v2 / uygulanan davranış" bölümü ekleyin ya da belgeyi
güncel kurallara göre düzenleyin. `ENGINE_API.md` içindeki tüm export'ları kodla karşılaştırın
ve ayrı bir `README.md` içinde kurulum, geliştirme, üretim derlemesi ve bilinen sınırları
yazın.

### Orta — Kritik yeni akışların otomatik test kapsamı yok

Kanıt:

- `server/test/game.test.ts` ve `server/test/tables.test.ts` motor/kayıt defterini kapsar;
  testlerde `setReady` veya yeni `ready` davranışı için hiçbir referans yoktur.
- `server/src/index.ts` socket doğrulaması, oda yayını, eski `deal` olayı ve `restart`
  yetkisi için ayrı socket entegrasyon testi bulunmuyor.
- İstemci tarafında bileşen veya tarayıcı uçtan uca testi ve test komutu bulunmuyor.

Etki: Motor fonksiyonları güçlü biçimde test edilse de gerçek giriş noktası olan socket
katmanındaki guard atlatmaları yeşil test paketiyle yakalanmıyor. Bu raporda doğrulanan
`deal` ve `restart` bulguları bunun somut örneğidir.

Öneri:

1. `setReady`: hazır olma, geri alma, bahis değiştirince hazırın sıfırlanması, tüm oyuncular
   hazır olunca tek sefer dağıtım ve yetersiz bahis reddi testleri.
2. Socket entegrasyonu: iki gerçek `socket.io-client` bağlantısıyla `deal` atlatmasının
   reddi, lobi `restart` koşulu, oda izolasyonu ve token rotation.
3. Güç kartı matrisi: özellikle `shuffle × betsteal`, `transfer × equalizer`, split/double
   sonrası kullanım ve zaman aşımı etkileşimleri.
4. İstemci için en azından temel faz/aksiyon duman testi; kritik akışlarda bir tarayıcı E2E
   testi.

### Düşük — Depo kökünde 35 MB'lık ekran görüntüsü artığı var

Kanıt: İzlenen depoda kök dizinde 43 adet `ui-*.png` dosyası ve toplam yaklaşık 35,2 MB
bulunuyor. Bunların çoğu geliştirme sırasında alınmış ara görüntüler gibi görünüyor.

Etki: Klonlama boyutu ve kök dizin gürültüsü artar; hangi görselin güncel tasarım kabulü
olduğu belirsizleşir.

Öneri: Güncel kabul ekranlarını `docs/screenshots` altında küçük ve anlamlı isimlerle
tutun; ara ekranları Git geçmişinden silmeye gerek kalmadan çalışma ağacından kaldırın.

## Önerilen uygulama sırası

1. **Güvenlik önce:** Vite/ws sürümlerini düzeltin ve geliştirme sunucusunu loopback'e
   sınırlayın.
2. **Kural bütünlüğü:** `deal` atlatmasını kapatın, `restart/start` başlatma koşullarını
   birleştirin; socket entegrasyon testlerini ekleyin.
3. **Güç kartı ekonomisi:** `shuffle × betsteal` çelişkisini giderin ve etkileşim testlerini
   yazın.
4. **Belge ve işletim:** `PLAN.md` ile `ENGINE_API.md` dosyalarını güncelleyin, kökte bir
   README oluşturun ve ekran görüntülerini düzenleyin.
5. **Üretimden önce:** Host rolü/yetki modeli, hız sınırı, origin allowlist, TLS ve gerekli
   kalıcılık/gözlemlenebilirlik kararlarını ayrı bir tasarım turunda çözün.

