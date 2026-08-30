# Varlık ve Harcama Takip Uygulaması — İsterler

## Amaç
Kişisel finans takip uygulaması. Tek ekranda: varlıklarımı dövize ve altına göre görmek,
harcamalarımı takip etmek, ay ay ne kadar biriktirdiğimi görmek, beklenen harcamaların
varlığımı ne kadar eksilteceğini görmek ve uzun vadeli plan yapmak.

## Platform
- Android telefonda çalışacak.
- PWA (kurulabilir web uygulaması): tek sayfa HTML + manifest.json + service worker.
- Çevrimdışı çalışacak.
- Veriler cihazda kalacak (localStorage). Sunucu yok, hesap yok, veri dışarı gitmeyecek.
- Arayüz Türkçe. Sayı biçimi Türkçe (1.234,56).

## Ekran yapısı
Alt tarafta sekme çubuğu: Durum · Varlık · Harcama · Beklenen · Plan · Kur

Üstte her sekmede sabit duran gösterge bankı — toplam varlık aynı anda dört birimde:
TL, dolar, euro, gram altın. Kurun ne kadar taze olduğunu gösteren bir durum işareti.

## 1. Varlıklar
- Kalem ekleme: ad, tür, miktar.
- Türler: gram altın, çeyrek altın, gram gümüş, TL nakit/mevduat, dolar, euro,
  hisse/fon/kripto.
- Altın, gümüş, dolar, euro otomatik fiyatlanacak.
- Hisse/fon/kripto için birim fiyat elle girilecek (canlı veri yok).
- Tabloda: değer, toplam içindeki yüzde payı, silme.

## 2. Harcamalar
İki giriş yöntemi birlikte olacak:
- **Tek kalem**: tarih, kategori, açıklama, tutar.
- **Aylık kategori toplamı**: ay, kategori, toplam tutar. Aynı ay+kategoriye tekrar
  yazılırsa üzerine yazılır; 0 girilirse kayıt silinir.

Kategoriler: Kira, Market, Ulaşım, Faturalar, Yeme-içme, Sağlık, Eğitim, Giyim,
Teknoloji, Diğer.

Dönem özeti: seçilen ayın toplamı, o toplamın kaç gram altına denk geldiği,
aylık ortalama, kategori dağılımı yatay çubuk grafik olarak.

## 3. Aylık birikim geçmişi
- "Bu ayı kaydet" düğmesi: o günkü toplam varlığın fotoğrafını alır
  (ay, TL toplam, gram karşılığı, o günkü gram altın fiyatı).
- Ayda bir kayıt; aynı aya tekrar basılırsa güncellenir.
- Tabloda ay ay: TL toplam, gram, bir önceki aya göre gram değişimi.
- Gram bazlı birikim eğrisi.

**Önemli kural:** Asıl ölçü gram. TL toplamı altın pahalandığı için de artabilir,
gram sayısı ise sadece gerçekten biriktirince artar. Uygulama bu ikisini ayrıştırıp
göstermeli: "TL toplamın X arttı, bunun Y'si fiyat artışından, senin kattığın Z."

## 4. Beklenen harcamalar
- Kalem ekleme: ne için, tarih, tutar.
- Tarihe göre sıralı tabloda her harcamadan sonra kalan varlık — hem TL hem gram.
- Toplam beklenen tutarın mevcut varlığın yüzde kaçını götürdüğü.
- Hepsi gerçekleştikten sonra kalan tutar; eksiye düşerse kırmızı uyarı.
- Varlığın zaman içindeki eksilme eğrisi; sıfır çizgisi işaretli.
- Seçenek: "aylık birikimi hesaba kat" — araya giren birikimi de hesaba katarak hesaplar.
- Kalan tutarın mevcut harcama temposuyla kaç ay yeteceği.

## 5. Uzun vadeli plan
Girdiler: aylık birikim (TL), süre (yıl), altın yıllık artış beklentisi (%),
aylık birikimin yıllık artışı (%), hedef (gram altın).

Model: mevcut altın varlığı başlangıç kabul edilir, her ay o günkü fiyattan gram
altın alınır, altın fiyatı girilen oranda artar.

Çıktılar: süre sonundaki gram miktarı, bunun bugünkü fiyatla karşılığı, o günkü
fiyatla karşılığı, cepten çıkan toplam, hedefe ulaşma süresi. Gram birikim eğrisi.

Sonuç TL değil **gram** cinsinden verilecek — enflasyon altında TL rakamı yıllar
arası karşılaştırma için anlamsız.

## 6. Kurlar
- "Kurları güncelle" düğmesi: dolar ve euro açık bir kur servisinden,
  altın ve gümüş ons fiyatı üzerinden hesaplanır, çeyrek gram fiyatından tahmin edilir.
- Beş alan da elle düzenlenebilir olacak (servis çalışmasa da uygulama tam çalışsın).
- Kurun ne zaman güncellendiği görünecek.
- Verinin panoya kopyalanması (yedek alma).

## 7. Yorumlar (Durum sekmesi)
Girilen veriden otomatik gözlemler üretilecek:
- Varlık dağılımı: tek kalemde yoğunlaşma varsa uyarı.
- Birikim: son ayda gram artışı/azalışı; TL artışının ne kadarının fiyattan,
  ne kadarının gerçek birikimden geldiği.
- Birikim hızının önceki döneme göre artıp yavaşladığı.
- Bu ayki harcamanın ortalamaya göre durumu.
- Aylık harcamanın kaç gram altına denk geldiği.
- Beklenen harcamaların varlığın yüzde kaçını götürdüğü, sonrasında kalan.
- Plandaki varsayımlar aşırı iyimserse uyarı.

Bunlar veriden çıkan gözlemler; yatırım tavsiyesi değil, öyle sunulmayacak.

## Tasarım
- Koyu tema, ölçü aleti / enstrüman paneli estetiği.
- Monospace yazı tipi, sayılar tabular hizalı.
- Renk kodu: altın sarısı = altın/birikim, camgöbeği = döviz/bilgi,
  kırmızı = eksilme/uyarı, yeşil = artış.
- Küçük büyük harfli, harf aralığı açık etiketler (panel serigrafisi gibi).
- Telefon önce; tek elle kullanılabilir, alt sekme çubuğu.

## Teknik notlar
- Bağımlılık yok, framework yok. Düz HTML/CSS/JS.
- Grafikler elle çizilmiş SVG.
- Kur servisleri çevrimdışıyken sessizce başarısız olacak, uygulama elle girilen
  kurlarla çalışmaya devam edecek.
- Girdi doğrulama: geçersiz sayılarda kayıt yapılmayacak.
- Kullanıcı metni HTML'e basılmadan önce kaçırılacak.
