<div dir="rtl">

# ميقات: أوقات الأذان

تطبيق ويب يعرض أوقات الصلاة ويرفع الأذان في المتصفح، على التلفون والآيباد والكمبيوتر.
لا خادم ولا حسابات ولا تتبّع: كل شيء يُحسب على الجهاز.

## ما الذي يقدّمه

- الفجر، الشروق، الظهر، العصر، الغروب، المغرب، العشاء، والجمعة (عند الظهر أو بوقت ثابت حسب المسجد).
- تحديد المدينة تلقائياً، أو بالبحث بين 34 ألف مدينة بالعربية واللاتينية، أو باختيار البلد.
- عشرة تسجيلات أذان، ثلاثة منها للفجر، ونغمة بلا صوت مؤذن، وإضافة تسجيل من الجهاز.
- أوقات الأيام القادمة، لأسبوع أو لثلاثين يوماً.
- اتجاه القبلة مكتوباً بالدرجات والجهة، على كل الأجهزة.
- ألوان الصفحة من لون السماء في هذه الساعة: ليل، فجر، صباح، ظهر، عصر، غروب.
- سبع لغات: العربية، الإنكليزية، التركية، الفرنسية، الألمانية، الأوردو، الإندونيسية. تُختار حسب لغة الجهاز، ويمكن تغييرها من أعلى الصفحة.
- لكل صلاة: أذان، أو إشعار فقط، أو صامت.
- يعمل بلا إنترنت بعد أول زيارة، ويمكن تثبيته كتطبيق.
- ملف تقويم لثلاثين يوماً، لأن المتصفح لا يشغّل الصوت بعد إغلاقه.

## التشغيل

يحتاج إلى Node 22 أو أحدث، ولا يحتاج إلى تثبيت أي حزمة.

</div>

```sh
npm start            # http://localhost:8080
npm test             # calculation, data and release checks
npm run test:browser # real browser and attack tests (needs Playwright with Chromium)
npm run stamp        # after any change in public/
```

<div dir="rtl">

## إضافة لغة

1. انسخ `public/i18n/en.json` باسم رمز اللغة وترجم النصوص، واترك ما بين `{}` كما هو.
2. أضف اللغة إلى `LANGUAGES` في `public/js/i18n.js` مع اتجاه الكتابة.
3. شغّل `npm run stamp` ثم الاختبارات. الاختبارات تكشف أي نص ناقص، وأي نص لا تتسع له الشاشة.

## النشر

المجلد `public/` هو التطبيق كاملاً. ارفعه كما هو إلى استضافة ملفات ثابتة تعمل عبر HTTPS.
لا يحتاج إلى أمر بناء. عند التحديث ارفع المجلد كاملاً من جديد إلى المشروع نفسه، ليبقى العنوان وإعدادات المستخدمين.
يُفضّل Cloudflare Pages أو Netlify لأنهما يقرآن ملف `_headers` ويرسلان رؤوس الأمان.
على GitHub Pages تعمل سياسة المحتوى من داخل الصفحة، لكن منع وضع التطبيق داخل إطار في موقع آخر لا يعمل.

## الأمان

- سياسة محتوى صارمة (CSP) مع Trusted Types: لا كود من خارج الموقع، ولا نص يتحول إلى كود.
- لا يوجد أي طلب إلى موقع آخر، ولا ملفات تعريف ارتباط.
- الموقع الجغرافي يُقرّب إلى نحو كيلومتر، ويبقى على الجهاز.
- الإعدادات المحفوظة تُفحص حقلاً حقلاً عند كل فتح.
- التسجيلات المضافة تُعرف من محتواها لا من اسمها، ولا تغادر الجهاز.
- كل ملف يُحفظ للعمل بلا إنترنت يجب أن يطابق بصمة SHA-256 المسجلة عند الإصدار.

الاختبارات في `tests/e2e/security.test.mjs` تجرّب هذه الهجمات وتتأكد من فشلها.

## دقة الأوقات

الحساب بمكتبة [Adhan JS](https://github.com/batoulapps/adhan-js) الإصدار 4.4.6، بلا تعديل.
تُراجَع النتائج في الاختبارات بمعادلات فلكية مستقلة، وبفارق مسموح لا يتجاوز دقيقة.
زوايا كل بلد ودقائقه مأخوذة من توثيق [mihrab-methods](https://github.com/MihrabHQ/mihrab-methods) للجهات الرسمية، ومن المكتبة نفسها حيث لا توثيق.
الجداول الرسمية قد تختلف دقائق، ولذلك توجد خانة لتعديل الدقائق.

في Middlesbrough يتبع التطبيق جدول Middlesbrough Central Masjid: دقائق تُضاف إلى طريقة بريطانيا، في `MOSQUES` داخل `public/js/methods.js`. أُخذت من جدول يوم واحد، 26 ديسمبر 2026، ولم تُقارن بعد ببقية السنة. من اختار طريقة حساب أو مذهب العصر بنفسه لا تُطبّق عليه.

## المصادر والتراخيص

| المصدر | الاستعمال | الرخصة |
|---|---|---|
| Adhan JS 4.4.6 | حساب المواقيت | MIT |
| GeoNames عبر geonamescache 3.0.2 | المدن | CC BY 4.0 |
| Unicode CLDR 49.1.0 | أسماء المدن بالعربية | Unicode 3.0 |
| Reem Kufi، IBM Plex Sans، IBM Plex Sans Arabic | الخطوط | OFL 1.1 |

### تسجيلات الأذان

حُوّلت التسجيلات إلى MP3 بقناة واحدة، ووُحّد مستوى صوتها، وقُصّ ما قبل الأذان وما بعده حيث وُجد.

| التسجيل | المصدر | الرخصة كما ذكرها الناشر |
|---|---|---|
| المسجد النبوي | [ejaz215 عبر Freesound وWikimedia Commons](https://commons.wikimedia.org/wiki/File:33937_ejaz215_call-to-prayer-from-the-prophet-s-mo.ogg) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| توفيق المنجد | [فيديو على YouTube](https://www.youtube.com/watch?v=IJH5fMv9ALA) | بموافقة صاحب التسجيل، كما أكّد صاحب المشروع. لا تشمل من ينقل التسجيل إلى مشروع آخر |
| الدوحة، وأذان الفجر من الدوحة | [Internet Archive](https://archive.org/details/adhan.recordings.from.doha.qatar) | Public Domain Mark 1.0 |
| آدم | [Adam-synagda على Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg) | CC0 |
| عاقب عزيز | [Atcovi على Wikimedia Commons](https://commons.wikimedia.org/wiki/File:The_Adhan_-_Muslim_Call_to_Prayer_-_Aaqib_Azeez.mp3) | CC0 |
| Fouad Adan، أذان الفجر | [Internet Archive](https://archive.org/details/AdanAlfajrFouadAdan) | Public Domain Mark 1.0 |
| معظم بيك ميرزا | [تسجيله هو على Internet Archive](https://archive.org/details/IshaAzanByMoazzambegMirza07092013) | Public Domain Mark 1.0 |
| عاصم جاويد | [تسجيله هو على Internet Archive](https://archive.org/details/icr-friday-prayer-1st-adhan-17th-may-2024-9th-dhul-qadah-1445-by-asim-javed) | CC0 |
| أذان الفجر من كاش | [Heleste عبر radio aporee](https://archive.org/details/aporee_63024_72492) | Public Domain Mark 1.0 |

النغمة الهادئة مولّدة بالبرنامج `tools/make-tone.py`.

</div>
