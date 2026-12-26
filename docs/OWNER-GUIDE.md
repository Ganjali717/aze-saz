# Sahibin bələdçisi

Saytı kodsuz idarə etmək üçün. Hər bölmədə nə edəcəyiniz sıra ilə yazılıb.

Admin panelin ünvanı: saytın ünvanı + `/cms`. Səhifələrin adı bu mətndə panelin solundakı menyuda olduğu kimidir.

**Mündəricat:** [Giriş](#1-giriş) · [Lövhə](#2-lövhə) · [Material əlavə etmək](#3-material-əlavə-etmək) · [Növlər](#4-hər-növ-üçün-nə-lazımdır) · [Media](#5-fayllar-və-youtube) · [Səhifələr](#6-səhifələri-qurmaq) · [Menyu](#7-menyu-və-futer) · [Rənglər](#8-rənglər-və-şriftlər) · [Komanda](#9-komanda) · [Bərpa](#10-səhvi-geri-almaq) · [Müraciətlər](#11-müraciətlər) · [Tərcümə](#12-tərcümə) · [Ayarlar](#13-ayarlar) · [Nə mümkün deyil](#14-paneldən-nə-etmək-olmur)

## 1. Giriş

![Giriş səhifəsi](screens/guide/giris.webp)

1. `/cms` ünvanını açın, e-poçt və parolu yazın, **Davam et** düyməsini basın.
2. Telefondakı təsdiqləmə tətbiqindən (Google Authenticator və ya oxşarı) 6 rəqəmi yazın.
3. **Daxil ol** düyməsini basın.

İki addımlı giriş hamı üçün məcburidir, onu söndürmək olmur. Telefonu dəyişəndə baş administrator yeni keçid verir ([Komanda](#9-komanda)).

## 2. Lövhə

![Redaksiya lövhəsi](screens/guide/lovhe.webp)

Burada hər material öz mərhələsində durur:

| Mərhələ | Mənası |
|---|---|
| Qaralama | Yeni yaradılıb |
| Redaktədə | Üzərində işlənir |
| Elmi yoxlama | Elmi redaktor baxır |
| Dərcə hazır | Təsdiqlənib, saytda hələ yoxdur |
| Dərc olunub | Hamı görür |

Kartı sürükləyib növbəti mərhələyə atın. Səhv etdinizsə, **Geri al** düyməsi var.

`Ctrl + K` (Mac-da `⌘ + K`) hər yerdə axtarış açır: materialın adını və ya «yeni şeir» yazın.

## 3. Material əlavə etmək

![Yeni material](screens/guide/yeni.webp)

1. **Materiallar** → **+ Yeni material**, sonra növü seçin.
2. Adı və ünvan adını (slug) yazın. Ünvan adı kiçik latın hərfləri, rəqəm və tiredir: `asiq-elesger`.
3. **Qaralama yarat** düyməsini basın.
4. Sahələri doldurun. Sağda səhifənin saytda necə görünəcəyi göstərilir.
5. Yuxarıdakı düymə ilə mərhələləri keçin: **Redaktəyə götür → Yoxlamaya göndər → Təsdiqlə → Dərc et**.

![Redaktor](screens/guide/redaktor.webp)

- **Dərc üçün siyahı** nəyin çatmadığını göstərir. Siyahıdakı sözə basın, həmin sahə açılır.
- Qaralama özü yadda saxlanılır. **Dərc olunmuş** material isə yalnız **Yadda saxla** düyməsi ilə dəyişir və dəyişiklik dərhal saytda görünür.
- Tarix bilinmirsə, **Naməlum** işarəsini qoyun. Uydurma tarix yazmayın.
- Materialı sonra dərc etmək üçün onu təsdiqləyin və **Vaxta görə dərc et** seçin.

### Siyahını fayl kimi yükləmək

Hər siyahının yuxarısında **İxrac** düyməsi var: CSV, Excel və ya PDF seçin. Faylda ekranda gördüyünüz sətirlər olur: süzgəc, axtarış və sıra saxlanılır, bütün səhifələr daxildir. Bir neçə sətir seçmisinizsə, yalnız onları yükləyə bilərsiniz.

## 4. Hər növ üçün nə lazımdır

Dərc üçün hamısına **Hüquq** seçilməlidir. Mənbə və Səhifədən başqa hamısına ən azı bir **Mənbə** də lazımdır.

| Növ | Dərc üçün mütləq | Məsləhət |
|---|---|---|
| Aşıq | Görünən ad | Rol, dövr, doğulduğu yer, tərcümeyi-hal, portret |
| Hava | Ad | Qrup, kök, ölçü, şeir forması, təsvir |
| Şeir | Başlıq, mətn, müəllif | Janr, mövzu |
| Nəşr | Başlıq, tip, müəlliflər | İl, xülasə |
| Media | Başlıq, fayl və ya YouTube | Müəllif, lisenziya, yazılma tarixi |
| Xəbər | Başlıq, tarix (və ya «Naməlum»), mətn | Şəkil, qısa giriş |
| Məkan | Ad, səviyyə, koordinatlar | Aid olduğu yer, şəkil |
| Dərs | Başlıq, addımlar | Kateqoriya, səviyyə |
| Not yazısı | Başlıq, hava | Qeyd |
| Arxiv | Başlıq | Tip, təsvir, tarix |
| Alət | Ad | Qısa məzmun (kartdakı sətir), təsvir, tarixi, hissələr, sim və pərdə sayı, şəkil |
| Səhifə | Başlıq | Giriş, mətn |
| Termin | Termin, tərif | — |
| Mənbə | Başlıq | Növ, istinad |

- **Məkan:** koordinat yazılanda kənd saytdakı xəritədə görünür.
- **Aşıqla hava arasında əlaqə** yalnız mənbə ilə göstərilir.
- **Şeirin mətni** yazdığınız kimi, sətir-sətir qalır.

## 5. Fayllar və YouTube

![Media kitabxanası](screens/guide/media.webp)

**Fayl:** **Media** → faylı pəncərəyə sürükləyin və ya **Fayl yüklə**. Bir neçə faylı birlikdə atmaq olar.

- Olar: audio, video, şəkil (JPG, PNG, WebP), PDF.
- Böyük fayl hissə-hissə yüklənir. İnternet kəsilsə, həmin faylı yenidən seçin: qaldığı yerdən davam edir.
- Hər fayl antivirusla yoxlanılır. Yoxlama bitməyincə saytda görünmür.
- **«xəta — faylı yenidən yükləyin»** yazılıbsa, faylı bir daha yükləyin.

**YouTube:** **YouTube linki** düyməsini basın, keçidi yapışdırın. Müəllif və lisenziya yazılmalı, hüquq **Açıq giriş** olmalıdır. Video YouTube-da qalır, bizə köçürülmür.

**Şəkil:** materialda **Kitabxanadan seç** və ya faylı atın. Şəklin üstünə basmaq əsas nöqtəni, sürükləmək kəsimi seçir. Faylın özü dəyişmir. **Şəklin təsviri** sahəsini mütləq doldurun: görməyənlər üçündür.

### Kitab və məqalənin PDF-i

Nəşrin redaktorunda **PDF (tam mətn)** sahəsinə faylı atın (100 MB-a qədər) və ya kitabxanadan seçin. Fayl virusa yoxlanılır, üz qabığı birinci səhifədən yaranır.

Kim oxuya bilər, nəşrin **Hüquq** sahəsi həll edir:

- «Açıq» — saytda oxunur və yüklənir;
- «Yalnız portalda» — saytda oxunur, yüklənmir;
- qalanlarında yalnız təsvir və biblioqrafiya görünür, fayl heç kimə verilmir.

Aşığın öz kitabıdırsa, əlaqələrdə **Müəllif (aşıq)**, kitab aşıq haqqındadırsa, **Haqqında olan aşıqlar** seçin.

## 6. Səhifələri qurmaq

![Ana səhifənin blokları](screens/guide/ana-sehife.webp)

**Sayt** → **Ana səhifə** və ya **Səhifələr**. Bu bölmə yalnız baş administratora açıqdır.

1. Bloku sol tərəfdəki nöqtələrdən tutub yerini dəyişin.
2. **Görünür** işarəsini götürsəniz, blok gizlənir, amma silinmir.
3. **+ Blok əlavə et** ilə mətn, qalereya, video, sitat, seçilmiş materiallar və başqasını əlavə edin.
4. Bloku seçin və sağda məzmununu yazın.
5. **Dərc et** düyməsini basın. Ona qədər saytda heç nə dəyişmir.

**Yeni səhifə:** **Səhifələr** → **+ Yeni səhifə** → başlıq, ünvan, şablon (Boş səhifə, Məqalə, Qalereya, Tədbir). Səhifə `/sehife/ünvan` ünvanında açılır. Menyuya özünüz əlavə edin.

## 7. Menyu və futer

![Əsas menyu](screens/guide/menyu.webp)

**Sayt** → **Əsas menyu**, **Futer** və ya **Üst zolaq**.

- Bölməni sürükləyin, gizlədin və ya adını dəyişin.
- **Alt keçidlər**: işarəni götürəndə keçid gizlənir, **+ Keçid əlavə et** yenisini yaradır.
- Sonda **Dərc et**.

## 8. Rənglər və şriftlər

![Görünüş və rənglər](screens/guide/tema.webp)

**Sayt** → **Görünüş və rənglər**.

1. Hazır palitra seçin və ya ayrı-ayrı rəngləri dəyişin.
2. Sağda sayt yeni rənglərlə göstərilir.
3. **Kontrast yoxlanışı** qırmızı işarə verirsə, mətn çətin oxunur. Sistem belə rəngləri dərc etmir.
4. **Dərc et**.

## 9. Komanda

![Komanda](screens/guide/istifadeci.webp)

| Rol | Nə edə bilir |
|---|---|
| Baş administrator | Hər şey: komanda, səhifələr, rənglər, həmişəlik silmək |
| Elmi redaktor | Yaratmaq, yoxlamaq, dərc etmək, zibil qutusu |
| Məzmun redaktoru | Yaratmaq, yoxlamaya göndərmək, müraciətlər |
| Media arxivçisi | Yalnız fayllar |

**Yeni redaktor:**

1. **Komanda** → **+ Redaktor dəvət et**. Ad, e-poçt, rol yazın.
2. **Dəvət keçidi yarat** düyməsini basın və keçidi köçürün.
3. Keçidi redaktora **özünüz göndərin**: sayt məktub göndərmir. Keçid 3 gün və bir dəfə işləyir.

### Yeni redaktorun e-poçtunu Cloudflare-də təsdiqləmək

Şifrə bərpası məktubları Cloudflare-dən gedir. Pulsuz tarif yalnız **təsdiqlənmiş ünvanlara** məktub göndərir. Buna görə hər yeni redaktoru bir dəfə əlavə edin:

1. Cloudflare → **goycheashig.az** → **Email** → **Email Routing** → **Destination addresses**.
2. **Add destination address** düyməsini basın və redaktorun e-poçtunu yazın.
3. Redaktora Cloudflare-dən məktub gələcək. O, məktubdakı **Verify email address** keçidini **özü** açmalıdır. Məktub görünmürsə, «Spam» qovluğuna baxsın.
4. Siyahıda ünvanın yanında **Verified** yazılıbsa, hər şey hazırdır.

**Komanda** səhifəsində redaktorun yanında «e-poçt Cloudflare-də təsdiqlənməyib» yazılıbsa, son məktub ona çatmayıb: bu addımları təkrarlayın. Yazı növbəti məktub gedəndən sonra itir. O vaxta qədər **⋯** → **Parolu sıfırla** ilə keçidi ona özünüz göndərə bilərsiniz.

### İki mərhələli giriş (2FA)

Hər redaktor paroldan əlavə telefonundakı 6 rəqəmi yazır. Bunu **redaktor özü**, ilk girişdə, brauzerdə qoşur:

1. `/cms/login` səhifəsində e-poçt və parolu yazın.
2. Telefonda Google Authenticator və ya Aegis tətbiqini açın, «+» basın.
3. Ekrandakı QR kodu skan edin. Panel elə həmin telefonda açıqdırsa, **Telefonda açın** basın.
4. Tətbiqin göstərdiyi 6 rəqəmi yazın, **Təsdiqlə** basın.
5. **10 ehtiyat kodunu** çap edin və ya yükləyib etibarlı yerdə saxlayın. Onlar bir dəfə göstərilir.

Buna 15 dəqiqə vaxt var. Bitsə, e-poçt və parolla yenidən başlayın.

| Nə olub | Nə etməli |
|---|---|
| Kod qəbul olunmur | Telefonun saatını avtomatik qurun, tətbiqdəki yeni kodu yazın |
| Telefon itib, ehtiyat kodu var | Girişdə **Ehtiyat kodundan istifadə et**. Hər kod bir dəfə işləyir |
| Telefon itib, kod da yoxdur | Baş administrator: **Komanda** → **⋯** → **2FA sıfırla**. Növbəti girişdə tətbiq yenidən qoşulur |
| Ehtiyat kodları azalıb | **Profilim** → **Yeni ehtiyat kodları yarat** |
| Parol unudulub | Giriş səhifəsində **Şifrəni unutmusunuz?**. Məktubdakı keçid 30 dəqiqə və bir dəfə işləyir, telefonun kodu da lazımdır |
| Məktub gəlmir və ya sayt məktub göndərmir | Baş administrator: **Komanda** → **⋯** → **Parolu sıfırla**, keçidi redaktora göndərin |

Baş administrator öz 2FA-sını paneldən sıfırlaya bilməz: başqa baş administrator və ya serverdə `api user reset-totp` lazımdır. Buna görə iki baş administrator olsun.

**Redaktor gedirsə:** həmin menyudan hesabını bağlayın. Onun açıq sessiyaları da bağlanır.

## 10. Səhvi geri almaq

| Nə olub | Nə etməli |
|---|---|
| Elə indi səhv etdim | Aşağıdakı bildirişdə **Geri al** |
| Material köhnə halına qayıtsın | Materialı açın → **Versiyalar** → lazımi versiya → **Bu versiyanı bərpa et** |
| Material silinib | **Materiallar** → **Zibil qutusu** → **Bərpa et** |
| Səhifə, menyu və ya rəng korlanıb | Həmin bölmədə **Versiyalar** → əvvəlki versiya |
| İlk görünüş lazımdır | **Versiyalar** → **Standarta qaytar** |
| Kim dəyişib? | **Ayarlar** → **Audit tarixçəsi** |

![Zibil qutusu](screens/guide/zibil.webp)

- Dərc olunmuş materialı silmək üçün onu əvvəlcə **arxivləşdirin**.
- Zibil qutusunda material 30 gün qalır. Bərpa olunan material **qaralama kimi** qayıdır, yenidən dərc etmək lazımdır.
- **Həmişəlik sil** düyməsindən sonra heç nəyi qaytarmaq olmur.

## 11. Müraciətlər

![Müraciətlər](screens/guide/muraciet.webp)

Ziyarətçilərin göndərdiyi material və mesajlar **Müraciət** bölməsindədir. Özü heç nə dərc olunmur.

- **Qaralama yarat** göndərilən materialdan yeni material yaradır.
- **Cavab yaz** poçt proqramınızı açır.
- **Rədd et** müraciəti bağlayır, faylları zibil qutusuna atır.

Müraciətlər 12 aydan sonra silinir. Yeni müraciət haqqında məktub gəlmir: bölməyə vaxtaşırı baxın.

## 12. Tərcümə

![Tərcümələr](screens/guide/tercume.webp)

1. **Tərcümə** bölməsində materialı seçin. Azərbaycan mətni solda, tərcümə sağdadır.
2. **Qaralama kimi saxla** yalnız redaksiya üçündür.
3. **Hazırdır, saytda göstər** tərcüməni ziyarətçiyə açır.

Tərcümə yoxdursa, ziyarətçi azərbaycanca mətni görür. Şeirlərin mətni tərcümə olunmur, yalnız başlıq.

## 13. Ayarlar

**Ayarlar** bölməsində: e-poçt, telefon, ünvan, sosial şəbəkələr, saytın yuxarısındakı elan, seçilmiş aşıq və havalar, həftənin havası, texniki işlər rejimi.

**Həftənin aşığı.** Ana səhifədəki aşıq hər bazar ertəsi 00:00-da (Bakı vaxtı) özü dəyişir. Növbəyə dərc olunmuş, fotosu və bioqrafiyası olan aşıqlar düşür; hamı göstərilənə qədər heç kim təkrarlanmır. Belə aşıq yoxdursa, blok görünmür.

- **Aşığı seç** — həftəni konkret aşığa verin (dərc olunmuş olmalıdır). **Avtomatik** — həftəni növbəyə qaytarın.
- **Növbədən çıxarılanlar** — bu aşıqlar özləri çıxmır.
- Dəyişiklik dərhal yadda saxlanılır və jurnala yazılır.

**Texniki işlər rejimi** saytı ziyarətçilər üçün bağlayır, panel isə işləyir. İşiniz bitəndə söndürməyi unutmayın.

**3D sazın kökləri.** Hər kökün adını və simlərin aralığını burada yazın. Redaksiya dəqiqləşdirəndən sonra «Redaksiya təsdiqləyib» seçin: saytdakı «dəqiqləşdiriləcək» yazısı itəcək.

**Ustad — şəyird şəcərəsi.** Mənbəsi təsdiqlənməmiş əlaqələr saytda qırıq xətlə görünür. İstəsəniz, onları burada gizlədin.

### Şəcərə

«Materiallar» → «Şəcərə» bölməsində kimin kimdən öyrəndiyini göstərirsiniz.

1. Aşığı o birinin üzərinə gətirin: gətirdiyiniz ustad, altdakı şəyird olur. Siçansız da olar: aşığı seçin, «Şəyird əlavə et» düyməsini basın.
2. Mənbəni seçin, onsuz əlaqə saxlanılmır. Səhifəni və illəri də yaza bilərsiniz.
3. «Saytda necə görünəcək» düyməsi ilə baxın.
4. «Dərc et» düyməsini basın. Ona qədər dəyişikliklər saytda görünmür.

«Təkliflər» hissəsində aşıqların mətnlərindən tapılmış əlaqələr var. Mətni oxuyun, sonra qəbul və ya rədd edin. Səhv dərc etmisinizsə, «Versiyalar» hissəsində köhnə vəziyyəti qaytarın və yenidən dərc edin.

## 14. Paneldən nə etmək olmur

- Portalın adını, loqotipini və brauzer ikonunu dəyişmək: bunu tərtibatçı edir.
- E-poçt bildirişləri almaq: sayt heç bir məktub göndərmir.
- Ehtiyat nüsxə yaratmaq və ya ondan bərpa etmək: bunu server administratoru edir.
- Avtomatik tərcümə.
