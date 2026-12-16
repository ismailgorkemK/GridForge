# Gridforge Ekipman Stüdyosu

Amerikan futbolu eldiveni, kramponu, kolluğu ve kaskını 3D olarak tasarlayabileceğin bir web sitesi.
Gridforge kurgusal bir markadır; bu bir okul/portfolyo projesidir, gerçek bir mağaza değildir.

## Özellikler
- 11 model: 3 eldiven, 3 krampon, 3 kask, 2 kolluk
- Parça parça renk, desen, yüzey, isim, numara ve logo yükleme
- Kaydırma ile ilerleyen 3D tanıtım sahnesi
- Tasarımı kodla kaydedip geri yükleme

## Dosyalar
- `index.html` sayfa yapısı ve stiller
- `app.js` sahneler ve arayüz
- `models.js` 3D modeller

## Çalıştırma
Derleme gerekmez. `index.html` dosyasına çift tıklamak yetmez; bir sunucudan açılmalıdır:

    python -m http.server 8000

Sonra tarayıcıda `http://localhost:8000` adresine git. Three.js internetten yüklendiği için bağlantı gerekir.

## Kullanılan teknoloji
HTML, CSS, JavaScript ve [Three.js](https://threejs.org).
