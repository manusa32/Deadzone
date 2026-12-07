# DEAD ZONE — Yapılacaklar

## Terk edilmiş şehirdeki ilk görev: THE SIGNAL
- [ ] Tarayıcıda çalışan, çevrimdışı oynanabilen tek oyunculu 3D bir survival-horror dikey dilimi sun; başlık ve oyun adı her yerde `DEAD ZONE` olsun.
- [ ] Hikâye 2038 yılında geçsin: gizemli biyolojik mantar salgını medeniyeti yok etmiş, salgın gizli bir yeraltı biyolojik araştırma tesisindeki başarısız deneyde başlamış olsun.
- [ ] İlk bölümde oyuncu terk edilmiş şehri keşfetsin, temel kaynakları toplasın, enfekte tehditle savaşsın veya sakınsın, kanıt/radyo kaydını bulsun, gizemli sinyalin kaynağına ulaşsın, görevi tamamlasın ve sonucu görsün.
- [ ] Anlaşılır ve işlevsel hedefler, etkileşimler, görev ilerlemesi ve tamamlanma/başarısızlık sonucu sağla; yeniden oynama/başlatma akışını tutarlı kıl.

## Omuz üstü oynanış ve hayatta kalma döngüsü
- [ ] Omuz üstü üçüncü şahıs oynanış ve kamera uygula; kamera yumuşak hareket etsin, oyuncuyu izlesin ve oyun alanında kullanılabilir görüş sağlasın.
- [ ] WASD hareket, fare kamera, Shift sprint, Ctrl çömelme, E etkileşim, R yeniden doldurma, sol tık saldırı/ateş, sağ tık nişan, Tab envanter ve F el feneri işlevsel olsun; arayüzde yalnızca gerçekten çalışan kontrolleri göster.
- [ ] Sağlık, dayanıklılık, sınırlı cephane ve toplanabilir temel kaynaklarla işlevsel bir hayatta kalma döngüsü sun; hasar ve eşya alımını anlaşılır geri bildirimle göster.
- [ ] Toplanan kaynakları/eşyaları işlevsel envanter arayüzünde ve miktarlarıyla göster; etkileşim/kuşanma/kullanma seçenekleri yalnızca desteklendiklerinde gösterilsin.

## Enfekte tehdit, seviye ve atmosfer
- [ ] Enfekte düşman oyuncuya karşı tutarlı biçimde devriye, ses/mesafe gibi algılama, takip ve saldırı davranışı göstersin; oyuncunun konumunu sebepsiz bilmesin.
- [ ] Karanlık, sinematik ama yön bulmayı mümkün kılacak kadar okunaklı kıyamet sonrası şehir sun; kırık yollar, terk edilmiş araçlar, enkaz ve bitki örtüsü çevresel ipuçları olarak yer alsın.
- [ ] El feneri ve sahne ışığı navigasyonu desteklesin; şehir alanlarının tümünü aşırı karartma.
- [ ] Karakter, yaratık, ortam, anlatı ve seslerde özgün içerik kullan; mevcut oyunlardan telifli karakter, ortam, logo, müzik, model veya hikâye öğelerini kopyalama.
- [ ] Approved Blueprint assetProduction `ai_generated_max` seçimine göre 3D model üretiminde Quality akışını kullan: görsel referanslar ücretsiz planda desteklenen medium kalitede; model tier/texture ayarları resmi Quality tarifine göre. Model/rig/animasyon araçlarıyla ilgili kısıtları belgeleyip çalışmayan varlıkları tamamlanmış gibi sunma.
- [ ] Oyun içinde gerçekten çalınan her ses efekti için onaylı AI ses üretim akışını; bir döngüsel arka plan müziği için özgün ve tutarlı müzik akışını uygula. Mevcut oyunlardan müzik/ses kopyalama.

## Arayüz, dil ve giriş
- [ ] Ana menü, oyun HUD'ı, duraklatma, ayarlar ve sonuç ekranlarını oyun akışında kullanılabilir kıl; sahte/işlevsiz kontroller bırakma.
- [ ] HUD'da sağlık, dayanıklılık, cephane, kuşanılmış silah ve görev bilgisi göster; envanter ve el feneri erişimini destekle.
- [ ] Oyunun sabit dili Türkçe olsun; başlangıç, oyun içi metin, ayarlar, hedefler, hata/loader mesajları ve sonuçlar Türkçe gösterilsin. Kullanıcının kaydedilmiş oyun dili seçimi yoksa tarayıcı/işletim sistemi diline göre başka dile otomatik geçme; dil seçicisi sunma.
- [ ] Manus hesap girişi Blueprint'te ayrıca seçilmiş bir opsiyonel özelliktir: Manus OAuth'ı Webdev'in kanonik oturum akışıyla entegre et; oyun girişi zorunlu kılmadan çevrimdışı tek oyunculu çalışmayı koru. Bu, çevrimiçi co-op veya multiplayer değildir.

## Açık kapsam sınırları
- [ ] Bu teslimat Unreal Engine 5 projesi, Windows paketi veya online co-op değildir; tarayıcıda çalışan Three.js oyunudur.
- [ ] Hastane, orman, araştırma tesisi, altı görevli kampanya, dört enfekte sınıfının eksiksiz modelleri/rigleri/animasyonları, tüm silahlar, kapsamlı craft/survival/AI/multiplayer sistemleri, AAA gerçekçilik ve UE5 özellikleri yalnızca gelecekteki genişleme yönleridir; bunları uygulanmış gibi sunma.
- [ ] Geçici varlık kullanılırsa geçici olduğunu açıkça etiketle ve eksik içeriği belgeleyerek sun; tamamlanmış model/rig/animasyon izlenimi verme.
