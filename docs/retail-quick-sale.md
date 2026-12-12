# Hızlı Satış: tek mağaza pilotu

- Yönetici bir kullanıcıya etkin mağaza adı, depo, TRY perakende müşterisi ve TRY nakit kasası atar. Hızlı Satış, ataması olan kullanıcının mevcut Satış Faturası ve Müşteri Tahsilatı yetkilerinden fazlasını vermez.
- Sepete barkod veya ürün koduyla, temel birimden ve TRY fiyatıyla satılan uygun stok kartları girilir. İlk kapsamda hizmet, takipli ürün, diğer para birimleri ve özel vergili satırlar yoktur. Elle KDV dâhil birim fiyat yalnızca atamada izin verilmişse kullanılabilir.
- Fatura çıkmadan önce sunucu fiyatı, KDV’yi ve sepet miktarını kilitler. Fatura, mevcut perakende fatura/mal çıkışı yolundan geçer; fiyat, uygunluk veya depo ataması değişirse satış güvenli biçimde durur. Stok veya açık rezervasyon yetersizse eksiye düşmez.
- Onay sonrası yanıt kaybolursa aynı satış açılır; ilk fatura tekrar oluşturulmaz. Tahsilat fatura kaydından sonra kullanıcı onayıyla ayrı bir adımdır. Pilot, bu satış için tek bir nakit tahsilat isteği tutar. Kısmi tahsilat yapılırsa açık tutar mevcut fatura ekranında izlenebilir.
- Aynı nakit isteği yalnız aynı tutar ve aynı fatura için yeniden kullanılabilir. Yeni satış ayrı bir kimlik alır. e-Fatura/e-Arşiv gönderimi, banka veya kart işlemi, cihaz entegrasyonu ve çevrimdışı kayıt bulunmaz.

Canlıya alınmadan önce ilgili tenant şeması, önceden doğrulanmış fatura/tahsilat tekrar korumaları ve yetkili kullanıcı atamaları kontrol edilmelidir. Veri oluşmuş şema düşürülmez.
