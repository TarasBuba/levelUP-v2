# Налаштування Cloudflare Pages та безкоштовного стеку заявок ($0/міс)

Покрокова інструкція для запуску сайту **LevelUp Cleaning** (`levelupcleaning.ca`) на Cloudflare Pages без щомісячних витрат на сервери, платні форми чи CRM.

---

## 1. Найкращий 100% безкоштовний стек форм ($0/міс) під Cloudflare

Сайт уже налаштований так, щоб кожна заявка (з калькулятора, B2B-форми або Gift a Clean) надійно доходила миттєво і ніколи не губилась:

1. **Головний канал (миттєво в телефон + фото): Telegram Bot -> ваша окрема Telegram-група**
   - **Вартість:** `$0` назавжди, без лімітів на кількість заявок.
   - **Що приходить:** повна картка заявки (ім'я, телефон, район, пакет, розрахована ціна в CAD, примітки) + фото з опції **Snap & Lock**.
   - **Керування слотами прямо з групи:** команда `/slots 2` (від `0` до `9`) оновлює лічильник вільних слотів на сайті за 1 секунду.
2. **Резервна база (щоб жоден лід не зник): Cloudflare KV + Cloudflare D1**
   - **Вартість:** `$0` назавжди у межах безкоштовного тарифу Cloudflare Free.
   - **Надійність і законність:** заявка зберігається в `LEVELUP_KV` (і за бажанням у SQL-таблицю `LEVELUP_DB`) **до** відправки фото в Telegram. Автоматичний TTL **90 днів** (`7 776 000` секунд) забезпечує відповідність вимогам **Alberta PIPA** без ручного чищення персональних даних.
3. **Безкоштовне дублювання на пошту та CRM (підключається за бажанням, $0):**
   - **Web3Forms Free (250 заявок/міс безкоштовно)** — підключається за 15 секунд одним ключем `WEB3FORMS_ACCESS_KEY` без жодного налаштування DNS.
   - **Resend Free (3 000 листів/міс, до 100 листів/день безкоштовно)** — ідеально для фірмових листів із адреси `hello@levelupcleaning.ca` після підключення домену (потрібні DNS-записи SPF/DKIM, які Resend дає готовими).
   - **Google Sheets Webhook (`scripts/google-sheets-webhook.gs`)** — безкоштовна таблиця-CRM у Google Таблицях без лімітів.

> **Захист без CAPTCHA та без онлайн-оплат:** форми захищені невидимо — перевірка часу заповнення (`formStartedAtMs`), приховане поле-пастка (`honeypot`), перевірка дозволеного домену (`Origin`) та ліміт запитів у `LEVELUP_KV` (5 заявок за 10 хвилин з одного IP). Клієнти не мучаться з «обери світлофори», а оплата відбувається лише офлайн після огляду (**$0 Upfront — Pay After Walkthrough**).

---

## 2. Як створити Telegram-бота та групу заявок з нуля (3 хвилини)

### Крок 1. Створіть бота через `@BotFather`
1. Відкрийте Telegram і знайдіть офіційного бота **`@BotFather`** (із синьою галочкою).
2. Надішліть команду `/newbot`.
3. Введіть назву бота (наприклад, `LevelUp Cleaning Leads`).
4. Введіть username бота, який закінчується на `bot` (наприклад, `levelup_cleaning_yeg_bot`).
5. Скопіюйте отриманий токен формату `123456789:AAH...` — це ваш **`TELEGRAM_BOT_TOKEN`**.

### Крок 2. Створіть закриту Telegram-групу для заявок
1. У Telegram створіть нову **приватну групу** (наприклад, `LevelUp Cleaning Leads`).
2. Додайте туди свого нового бота як учасника.
3. **Важливо (щоб бот бачив команду `/slots 2`):**
   - зробіть бота **адміністратором групи** (достатньо прав на надсилання й читання повідомлень), **або**
   - у `@BotFather` викличте `/setprivacy` -> оберіть свого бота -> натисніть **`Disable`** (вимкнути Group Privacy).
4. Напишіть прямо в нову групу тестове повідомлення `/start` (це потрібно, щоб Telegram зафіксував ID групи).
   - *(Опційно)* Якщо у групі увімкнені **Теми (Topics)**, напишіть `/start` у потрібній темі — її числовий ID можна буде вказати у `TELEGRAM_TOPIC_ID`.

### Крок 3. Дізнайтеся `TELEGRAM_CHAT_ID` та протестуйте доставку
У папці `website/` виконайте:

1. Скопіюйте шаблон локальних змінних:
   ```powershell
   Copy-Item .dev.vars.example .dev.vars
   ```
   *(Файл `.dev.vars` додано у `.gitignore` — він ніколи не потрапить у GitHub.)*
2. Відкрийте `.dev.vars` і вставте ваш `TELEGRAM_BOT_TOKEN`.
3. Запустіть вбудований скрипт для пошуку ID групи:
   ```powershell
   node scripts/test-telegram-and-form.mjs --get-chat-id
   ```
4. Скрипт покаже список останніх чатів і вашу групу. Скопіюйте **`TELEGRAM_CHAT_ID`** (для супергрупи він починається з `-100...`, наприклад `-1002345678901`) та вставте його в `.dev.vars`.
5. Перевірте реальну доставку повідомлення у групу:
   ```powershell
   node scripts/test-telegram-and-form.mjs --test-telegram
   ```
   Якщо в групу прийшло тестове повідомлення — Telegram налаштовано ідеально.

---

## 3. Як підключити Web3Forms за 15 секунд ($0, 250 заявок/міс)

1. Перейдіть на **`https://web3forms.com`**.
2. Введіть вашу робочу пошту (наприклад, `hello@levelupcleaning.ca` або ваш Gmail) та натисніть **Create Your Access Key**.
3. Відкрийте лист від Web3Forms і скопіюйте ключ доступу (UUID).
4. Вставте цей ключ у змінну **`WEB3FORMS_ACCESS_KEY`** (у `.dev.vars` локально та у налаштуваннях Cloudflare Pages).
5. *(За бажанням)* Перевірте відправку локально:
   ```powershell
   node scripts/test-telegram-and-form.mjs --test-web3forms
   ```

### Додаткові безкоштовні канали (опційно)
- **Google Sheets CRM ($0, без лімітів):** створіть нову Google Таблицю -> меню **Розширення -> Apps Script** -> вставте весь код із файлу `scripts/google-sheets-webhook.gs` -> натисніть **Deploy -> New deployment -> Web app** (Execute as: `Me`, Who has access: `Anyone`) -> скопіюйте URL і вставте в **`GOOGLE_SHEETS_WEBHOOK_URL`**.
- **Resend ($0, 3 000 листів/міс):** зареєструйтесь на `https://resend.com`, додайте домен `levelupcleaning.ca` (додайте SPF/DKIM записи в Cloudflare DNS одним кліком), створіть API-ключ і заповніть **`RESEND_API_KEY`**, **`RESEND_FROM_EMAIL`** та **`LEAD_NOTIFY_EMAIL`**.

---

## 4. Деплой на Cloudflare Pages та купівля домену `levelupcleaning.ca`

### Крок 4.1. Купівля домену `levelupcleaning.ca`
1. Зареєструйте безкоштовний акаунт на **`https://dash.cloudflare.com`**.
2. Перейдіть у **Domain Registration -> Register Domains** і перевірте `levelupcleaning.ca` (Cloudflare Registrar продає домени за оптовою собівартістю без націнки, а SSL та DNS працюють автоматично).
   - *Підказка для `.ca`:* якщо на момент купівлі Cloudflare Registrar ще не підтримує пряму реєстрацію доменної зони `.ca`, купіть `levelupcleaning.ca` в акредитованого CIRA-реєстратора (наприклад, Porkbun або Rebel), після чого натисніть **Add a domain** у Cloudflare Free та перенесіть 2 NS-сервери — Cloudflare DNS, SSL та Pages залишаться на 100% безкоштовними.

### Крок 4.2. Підключення GitHub-репозиторію `TarasBuba/levelUP-v2`
1. У Cloudflare Dashboard відкрийте **Workers & Pages -> Create -> Pages -> Connect to Git**.
2. Оберіть репозиторій **`TarasBuba/levelUP-v2`** (гілка `main`).
3. Заповніть параметри збірки:
   - **Root directory:** `website` *(якщо підключаєте монорепозиторій із папкою `website/`; якщо підключаєте напряму окремий репозиторій `TarasBuba/levelUP-v2`, де `package.json` вже лежить у корені, залиште Root directory порожнім `/`)*
   - **Build command:** `pnpm run verify`
   - **Build output directory:** `dist`
4. Натисніть **Save and Deploy** (перший деплой створить адресу виду `levelup-cleaning-edmonton.pages.dev`).

### Крок 4.3. Створення Cloudflare KV (`LEVELUP_KV`) та Cloudflare D1 (`LEVELUP_DB`)
1. **Створіть KV Namespace (обов'язково для слотів, ліміту запитів та збереження лідів на 90 днів):**
   - У Cloudflare Dashboard: **Storage & Databases -> KV -> Create a namespace** -> назвіть `LEVELUP_KV` -> скопіюйте його **ID**.
   - Вставте цей ID у `website/wrangler.json` замість `REPLACE_WITH_CF_KV_ID`.
   - У вашому Pages-проєкті відкрийте **Settings -> Bindings -> Add -> KV namespace**:
     - **Variable name:** `LEVELUP_KV`
     - **KV namespace:** оберіть щойно створений `LEVELUP_KV`.
2. **Створіть D1 SQL-базу (опційно, для зручного пошуку всіх заявок у таблиці):**
   - У папці `website/` виконайте в терміналі (одноразово):
     ```powershell
     npx wrangler login
     npx wrangler d1 create levelup-leads
     npx wrangler d1 migrations apply levelup-leads --remote
     ```
     *(Команда автоматично створить таблицю `leads` з індексами з файлу `migrations/0001_leads.sql`.)*
   - У Pages-проєкті відкрийте **Settings -> Bindings -> Add -> D1 database**:
     - **Variable name:** `LEVELUP_DB`
     - **D1 database:** `levelup-leads`.

### Крок 4.4. Додавання секретів (Settings -> Variables and Secrets)
У Cloudflare Pages відкрийте **Settings -> Variables and Secrets** (для **Production** і за бажанням для **Preview**) та додайте змінні (секретні ключі позначайте як **Secret**):

| Змінна | Обов'язково? | Що вписати |
| :--- | :--- | :--- |
| `TELEGRAM_BOT_TOKEN` | Так | Токен бота від `@BotFather` |
| `TELEGRAM_CHAT_ID` | Так | ID вашої Telegram-групи (наприклад, `-100...`) |
| `TELEGRAM_WEBHOOK_SECRET` | Так (для `/slots`) | Довільний надійний пароль з 32+ латинських літер/цифр |
| `PUBLIC_SITE_ORIGIN` | Рекомендовано | `https://levelupcleaning.ca` |
| `WEB3FORMS_ACCESS_KEY` | Рекомендовано | Ключ із `https://web3forms.com` ($0, 250 заявок/міс) |
| `TELEGRAM_TOPIC_ID` | Опційно | Номер теми (Topic), якщо у групі увімкнені теми |
| `RESEND_API_KEY` | Опційно | API-ключ Resend ($0, 3 000 листів/міс) |
| `RESEND_FROM_EMAIL` | Опційно | `LevelUp Cleaning Edmonton <hello@levelupcleaning.ca>` |
| `LEAD_NOTIFY_EMAIL` | Опційно | `hello@levelupcleaning.ca` |
| `GOOGLE_SHEETS_WEBHOOK_URL` | Опційно | URL веб-додатку з `scripts/google-sheets-webhook.gs` |
| `META_PIXEL_ID` / `META_CAPI_TOKEN` | Опційно | ID пікселя та токен Meta Conversions API (подія `Lead`) |

Після збереження змінних зробіть **Retry deployment** (або новий push), щоб нові секрети активувались.

### Крок 4.5. Прив'язка домену `levelupcleaning.ca`
1. У Pages-проєкті відкрийте **Custom domains -> Set up a custom domain**.
2. Додайте `levelupcleaning.ca` (і за бажанням `www.levelupcleaning.ca`).
3. Cloudflare автоматично налаштує DNS-записи та безкоштовний HTTPS-сертифікат (зазвичай за 1–2 хвилини).

### Крок 4.6. Увімкнення Telegram-вебхука для керування слотами `/slots 2`
Після того як домен `https://levelupcleaning.ca` запрацює, виконайте один раз команду (підставивши ваші реальні `TELEGRAM_BOT_TOKEN` та `TELEGRAM_WEBHOOK_SECRET`):

**Windows PowerShell:**
```powershell
curl.exe -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" `
  -H "Content-Type: application/json" `
  -d '{"url":"https://levelupcleaning.ca/api/telegram-callback","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
```

**macOS / Linux:**
```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://levelupcleaning.ca/api/telegram-callback","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
```

У відповіді має бути `"ok":true,"result":true`.

### Крок 4.7. Фінальна перевірка в бойовому режимі
1. Напишіть у вашу Telegram-групу **`/slots 2`** — бот відповість підтвердженням, а на сайті `https://levelupcleaning.ca` відобразиться **2 open slots**.
2. Запустіть фінальний тест живого API з папки `website/`:
   ```powershell
   node scripts/test-telegram-and-form.mjs --test-api https://levelupcleaning.ca/api/lead
   ```
   або просто заповніть калькулятор на сайті — заявка миттєво прилетить у вашу Telegram-групу, збережеться в `LEVELUP_KV` / `LEVELUP_DB` та продублюється у Web3Forms / Google Sheets.
