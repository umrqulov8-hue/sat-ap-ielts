# Learning Hub kengaytmasi: reja (2026-12-08)

## Maqsad
Learning Hub faqat Math videolaridan iborat. Endi u English, Vocabulary va Article bilan to'liq o'quv bo'limiga aylanadi.

## 1. To'rt bo'lim va animatsiya
- Kartalar: **English**, **Math**, **Vocabulary**, **Article**. Telefonda ustma-ust.
- Karta bosilganda kattalashib panelga aylanadi (Practice'dagi kabi).
- Bo'limdan bo'limga o'tganda to'liq rangli parda: "Math section." Keyin mavzular birin-ketin chiqadi.
- "Reduce motion" yoqilgan bo'lsa, animatsiyasiz ochiladi. Brauzerning "orqaga" tugmasi ishlaydi.

## 2. English va Math (faqat video darslar)
- English: 4 domen, 10 mavzu (`Ufq.CATALOG`). Math: hozirgi 6 ta yo'nalish.
- Mavzu bosilganda: shu mavzuning videolari va mashq tugmasi. Video yo'q bo'lsa "Videos coming soon" va mashq tugmasi.
- Admin → Videos'ga English domenlari va mavzu tanlovi qo'shiladi (`videos.track` = domen, `topic_tag` = mavzu).

## 3. Vocabulary
- Avval **unitlar ro'yxati**. So'zlar faqat unit tanlangandan keyin chiqadi. Har unitda 20 ta so'z.
- So'z kartasi: so'z, inglizcha ta'rif, misol, o'zbekcha tarjima. Kartani aylantirish mumkin.
- "Bildim / Yana" tugmalari. **Review today** unutilishi mumkin bo'lgan so'zlarni qaytaradi (1, 3, 7, 14, 30 kun).
- **My words**: o'quvchi o'zi qo'shgan so'zlar.

### So'zlar manbasi (`~/Desktop/word`)
- `1235 essential words` va `Vocabook 3.0 / 4.0` fayllaridan **faqat so'zlarning o'zi** olinadi, takrorlari o'chiriladi.
- Ta'rif, misol va o'zbekcha tarjima **yangidan yoziladi**. PDF'lar boshqa mualliflarniki, matnini ochiq saytga ko'chirmaymiz.
- `College Panda 400` skaner qilingan (matni o'qilmaydi), uning so'zlari Vocabook ichida bor.
- `200 Words in Context` so'z ro'yxati emas, savollar to'plami, shuning uchun bu rejaga kirmaydi.

## 4. Article
- Admin'da yangi **Articles** bo'limi: sarlavha, matn, manba nomi va havolasi (ixtiyoriy), e'lon qilish.
- Matnni admin o'zi yozadi yoki tashqi manbadan olib kiritadi. AI maqola yozmaydi, sayt havoladan o'zi ko'chirmaydi.
- O'quvchi: maqolalar ro'yxati → o'qish sahifasi → so'zni belgilash → Add to vocabulary.

## 5. Add to vocabulary
- Joyi: Practice'dagi belgilash oynasi va Article o'qish sahifasi.
- So'z unitlarda bo'lsa, tayyor tarjimasi olinadi. Bo'lmasa saytdagi AI (`/api/ai`) so'z turgan gapga qarab o'zbekcha tarjima qiladi.
- Saqlanadi: so'z, tarjima, o'sha gap. Tarjimani tahrirlash mumkin. AI ishlamasa, so'z tarjimasiz saqlanadi va qo'lda yoziladi.

## 6. Progress va tavsiya
- Ko'rilgan videolar, o'rganilgan so'zlar, o'qilgan maqolalar; "Continue where you left off".
- Eng zaif mavzu bo'yicha tavsiya: "shu darsni oching".

## Ko'rib chiqilgan yo'llar
- Unit so'zlari **sayt ichidagi fayllarda** (tanlandi: tez ochiladi, SQL kerak emas) yoki bazada (Admin'dan tahrirlash mumkin, lekin ko'proq ish).
- O'quvchi so'zlari va progressi **bazada** (tanlandi: barcha qurilmalarda bir xil) yoki faqat brauzerda (oson, lekin planshetda ko'rinmaydi).

## Baza
Bitta SQL fayl, uni egasi Supabase SQL Editor'da ishga tushiradi: `articles` (hamma kirganlar o'qiydi, faqat admin yozadi), `vocab_words` va `learning_progress` (har kim faqat o'zinikini ko'radi). SQL ishga tushmaguncha sayt buzilmaydi, saqlash talab qiladigan joylar xabar chiqaradi.

## Bosqichlar
Har biri tekshirilib, ruxsat bilan deploy qilinadi (`main`ga push = deploy).
1. To'rt bo'lim, animatsiyalar, English video bo'limlari, Admin → Videos.
2. Vocabulary unitlari va takrorlash.
3. Article va Add to vocabulary (SQL shu bosqichda kerak).
4. Progress va tavsiyalar.

## Hozircha qilinmaydi
Yozma darslar, AI yozgan maqolalar, shpargalkalar, formulalar varag'i, qidiruv, so'z o'yini va streak. Sayt interfeysi inglizcha qoladi, til almashtirgich qaytarilmaydi.

## Qurishda tekshiriladi
- `videos.track` ustunida cheklov bor-yo'qligi.
- `/api/ai` productionda sozlanganligi.
- Ishlayotgan boshqa o'zgarishlar bilan to'qnashmaslik (ish boshida `git fetch`).
