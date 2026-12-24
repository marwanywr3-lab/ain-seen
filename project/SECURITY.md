# الأمان والتعامل مع التسرب · Security

## الإبلاغ عن ثغرة
راسل general@marwanbarbood.com بعنوان «ثغرة أمنية». لا تنشر التفاصيل قبل أن نصلحها.

## خطوات العمل عند اكتشاف تسرب (أو الاشتباه به)
سجّل وقت العلم بالتسرب فورًا؛ منه يبدأ احتساب مهلة الإبلاغ.

1. **أوقف المشكلة**
   - إن كان السبب مفتاحًا مسرّبًا: دوّره فورًا (الجدول أدناه).
   - إن كان السبب ثغرة في الكود: أوقف النقطة المتأثرة أو انشر إصلاحًا عاجلًا.
   - لإخراج كل مديري اللوحة: `DELETE FROM question_admin_sessions;` من لوحة D1.
2. **قيّم الضرر**
   - ما البيانات؟ (بريد، اسم، مفضلة ومباريات، اسم وبريد مقترحي الأسئلة، مفاتيح الغرف).
   - كم مستخدمًا؟ ومنذ متى؟ وهل البيانات قابلة للقراءة أم مشفّرة؟
   - راجع سجلات Cloudflare (Workers وD1) وسجل التدقيق في Clerk.
3. **دوّر المفاتيح** المتأثرة وما يجاورها (الجدول أدناه)، ثم تأكد أن الخدمة تعمل.
4. **أبلِغ**
   - نظام حماية البيانات الشخصية يُلزم بإبلاغ **الهيئة السعودية للبيانات والذكاء الاصطناعي (سدايا) خلال ٧٢ ساعة من العلم** بالتسرب إذا كان قد يضر بالأفراد أو بحقوقهم. ولا تنتظر اكتمال التحقيق: أبلغ بما عندك ثم حدّث البلاغ.
   - أبلغ المستخدمين المتأثرين دون تأخير إذا كان الضرر عليهم محتملًا، بلغة واضحة: ماذا حدث، أي بياناتهم، ما الخطر، ماذا فعلنا، وماذا ينبغي أن يفعلوا.
   - أبلغ Clerk وCloudflare إن كان التسرب من جهتهما.
5. **وثّق** الحادثة: الوقت، السبب، البيانات، من أُبلغ ومتى، وما أُصلح. وحدّث هذا الملف بما تعلمناه.
6. **راجع محاميًا** قبل إرسال البلاغ الرسمي إن أمكن، ولا يؤخر ذلك مهلة ٧٢ ساعة.

## الأسرار والمفاتيح وأماكن تدويرها

| السر | أين يُستخدم | كيف يُدوَّر |
|---|---|---|
| `CLERK_SECRET_KEY` | الـ Worker: حذف الحساب وتصدير بيانات Clerk | لوحة Clerk ← API keys ← Roll، ثم `npx wrangler secret put CLERK_SECRET_KEY` |
| `CLERK_WEBHOOK_SECRET` (`whsec_…`) | الـ Worker: التحقق من توقيع webhook | لوحة Clerk ← Webhooks ← نقطة الاستقبال ← Roll secret، ثم `npx wrangler secret put CLERK_WEBHOOK_SECRET` |
| `PLAY_SERVICE_ACCOUNT` (ملف JSON كامل) | الـ Worker: التحقق من مشتريات Google Play | Google Cloud ← IAM ← Service accounts ← Keys (احذف القديم وأنشئ JSON جديدًا)، ثم `npx wrangler secret put PLAY_SERVICE_ACCOUNT` |
| مفتاح Clerk العام `pk_live_…` | الواجهة (`VITE_CLERK_PUBLISHABLE_KEY` أو القيمة الاحتياطية في `src/main.tsx`) | ليس سرًّا؛ يتغير فقط عند إنشاء تطبيق Clerk جديد، ثم أعد بناء الواجهة |
| `CLOUDFLARE_API_TOKEN` و`CLOUDFLARE_ACCOUNT_ID` و`D1_DATABASE_ID` | أسرار GitHub Actions لنشر الـ Worker | لوحة Cloudflare ← My Profile ← API Tokens ← Roll، ثم حدّث السر في GitHub ← Settings ← Secrets |
| `RESEND_API_KEY` | الـ Worker: تنبيهات اقتراح الأسئلة (قد يكون محفوظًا أيضًا في D1 جدول `question_settings` بمفتاح `notification_api_key`) | لوحة Resend ← API Keys، ثم `npx wrangler secret put RESEND_API_KEY` وامسح المحفوظ في D1 إن وُجد |
| `AI_PRECHECK_API_KEY` | الـ Worker: الفحص الآلي الاختياري (قد يكون في D1 بمفتاح `ai_precheck_api_key`) | لوحة Google AI Studio، ثم `npx wrangler secret put AI_PRECHECK_API_KEY` وامسح المحفوظ في D1 إن وُجد |
| كلمة مرور لوحة المراجعة | هاش في D1 جدول `question_settings` | أعد تعيينها من خلال Cloudflare Access، ثم احذف جلسات `question_admin_sessions` |
| Cloudflare Access (`ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`) | التحقق من دخول المسؤول | لوحة Cloudflare Zero Trust ← Access ← Applications؛ غيّر القيمتين في `wrangler.jsonc` إن أُعيد إنشاء التطبيق |
| `DEV_ADMIN_TOKEN` | للتطوير المحلي فقط | يجب ألا يُضبط في الإنتاج |
| مفاتيح الغرف (host/red/blue وأعضاء) | تُولَّد لكل غرفة وتُحذف مع الغرفة بعد ٢٤ ساعة | لا حاجة لتدويرها؛ لإبطالها احذف الغرفة |

بعد أي تدوير: انشر من جديد (أو نفّذ `wrangler secret put`) وتأكد من `/health` وتسجيل الدخول وحذف الحساب وwebhook.

## ضوابط قائمة
- يُتحقق من جلسة Clerk على السيرفر لكل نقاط `/account/*` (توقيع RS256 والمُصدِر والمصدر المصرّح به)، ولا يُقبل معرّف مستخدم من الواجهة.
- استعلامات D1 كلها prepared statements.
- الحد من الطلبات على إنشاء الغرف والانضمام وإرسال الأوامر والاقتراحات وتسجيل دخول المسؤول وطلبات الحساب.
- CORS مقيّد على `https://bulbul.marwanbarbood.com`.
- أسماء اللاعبين تُنقّى على السيرفر (`src/name-rules.ts`).
- رؤوس الأمان على استجابات الـ API، وCSP في صفحات الواجهة (انظر `PRIVACY_AUDIT.md` لحدود الاستضافة).
- التنظيف اليومي (Cron) للغرف المنتهية وجلسات الإدارة المنتهية.
