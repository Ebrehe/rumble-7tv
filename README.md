# Rumble 7TV

Rumble canlı sohbetine 7TV emojileri, Twitch tarzı tiyatro modu ve düşük gecikme modu ekleyen Tampermonkey script'i.

## Kurulum

1. [Tampermonkey](https://www.tampermonkey.net/) eklentisini kur.
2. **[Script'i kur](https://raw.githubusercontent.com/Ebrehe/rumble-7tv/main/rumble-7tv.user.js)** ve açılan sayfada **Yükle**'ye bas.
3. Rumble'daki yayın sayfasını yenile.

Chrome veya Brave'de çalışmazsa eklentiler sayfasında Tampermonkey → Ayrıntılar → **Kullanıcı komut dosyalarına izin ver** seçeneğini aç.

## Özellikler

- **7TV emojileri:** Sohbetteki emoji adları resme dönüşür. Emojileri yalnızca script'i kuranlar görür.
- **Emoji paneli:** Mesaj kutusundaki **7TV** düğmesiyle açılır, arama yapılabilir.
- **Otomatik tamamlama:** Adın başını yazıp `Tab`'a bas ya da `:ad` yazıp listeden seç.
- **Tiyatro modu:** Player'ın tiyatro düğmesi ekranda yalnızca player'ı ve sohbeti bırakır.
- **Yanıtla:** Mesajın üstüne gelince çıkan ok, yazanın `@adını` mesaj kutusunun başına ekler.
- **Silinen mesajlar:** Sayfa açıkken silinen mesajlar üstü çizili görünmeye devam eder.
- **Düşük gecikme:** Sohbetin üstündeki düğmeyle açılıp kapanır. Üzerindeki sayı, canlının kaç saniye gerisinde olduğundur.

## Başka bir kanalın emojileri

Script'in başındaki `TWITCH_ID` değerini kanalın Twitch kimliğiyle değiştir. Elle değiştirirsen otomatik güncellemeyi kapat, yoksa değişikliğin silinir.

## Yayıncılar için

Gecikme, yayının anahtar kare aralığının altına inemez. OBS'te **Ayarlar → Çıkış → Yayın → Anahtar Kare Aralığı** değerini 2 saniye yap.

---

Rumble, Twitch veya 7TV ile bağlantılı değildir.
