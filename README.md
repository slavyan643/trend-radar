# TREND RADAR v1.1 — як запустити

## 1. GitHub (збирач)
1. Створи **приватний** репозиторій `trend-radar`. Заллий у нього всі файли з архіву, папку `.github/workflows` також.
2. У `config.json` впиши свою пошту в `contact`. Вікіпедія просить вказувати контакт.
3. Telegram: напиши @BotFather → `/newbot` і отримаєш токен. Потім напиши своєму боту будь-що і відкрий у браузері `https://api.telegram.org/bot<ТОКЕН>/getUpdates`. Там знайди `"chat":{"id":…}`: це твій chat id.
4. Репозиторій → Settings → Secrets and variables → Actions → New secret:
   - `TG_TOKEN`: токен бота
   - `TG_CHAT`: chat id
   - `COINGECKO_KEY` (необов'язково): безкоштовний demo-ключ CoinGecko
5. Actions → **radar** → **Run workflow**. Перший запуск триває ~5–10 хв: качаються історії минулих хайпів. Далі збирач запускається сам кожні 4 години.

## 2. Cloudflare (сайт під паролем)
1. Cloudflare → Workers & Pages → Create → Pages → **Connect to Git**, вибери `trend-radar`.
   Framework: None, Build command: порожньо, Output directory: `/`.
2. Отримаєш адресу `trend-radar.pages.dev`. Після кожного запуску збирача сайт оновлюється сам.
3. Пароль: Zero Trust → Access → Applications → Add → Self-hosted. Домен `trend-radar.pages.dev`, у Policy: Allow → Emails → твоя пошта.
   Вхід буде одноразовим кодом, який приходить на пошту.

## Налаштування (config.json)
- `watch`: теми зі сповіщеннями в Telegram. На сайті у вкладці «Мій список» теми додаються без правки файлу, але без сповіщень.
- `alert_ratio`: у скільки разів вище норми має вирости тема, щоб прийшло сповіщення (зараз 5).
- `langs`, `min_views`: мови Вікіпедії і мінімум переглядів за день.
- `reference_hypes`: еталонні минулі хайпи (назви статей англійської Вікіпедії).

## Бот Telegram (v1.1)
- Напиши боту будь-що, і прийде меню з кнопками. Відповідь з'являється протягом ~10 хвилин: бот перевіряє команди за розкладом.
- «⭐ Основні» — до 5 категорій, по них після кожного збору приходить дайджест.
- Додаткові секрети, коли отримаєш ключі: `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `PH_TOKEN`. Без них ці джерела просто пропускаються.
- Google Trends підключимо після схвалення заявки.
