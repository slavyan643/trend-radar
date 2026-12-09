# TREND RADAR v1.3 — Радар хайпу (Telegram-бот на Cloudflare)

Код бота — у папці `worker`. Cloudflare сам розгортає його з GitHub після кожної зміни.

## Джерела (без акаунтів і ключів)
- Google Trends «Trending Now» (США і Україна) — що люди шукають зараз, з новиною-поясненням
- GeckoTerminal — мемкоїни Solana / pump.fun
- CoinGecko — крипта в тренді
- Alpha Vantage + Finnhub (безкоштовні ключі ALPHAVANTAGE_KEY, FINNHUB_KEY) — лідери росту, новини ринку, IPO, звіти
- Polymarket — на що ставлять найбільше грошей
- Bluesky — теми соцмережі
- Hacker News, GitHub — технології
- Apple (додатки, музика), Deezer
- Переклад і пояснення українською — Cloudflare Workers AI

## Сповіщення (кожні 30 хв)
- Google-тренд від 20 тис. пошуків в одній з 5 основних категорій
- Мемкоїн: +300% за добу, обсяг від $300 тис., ліквідність від $30 тис., вік до 7 днів

Пороги — на початку `worker/src/index.js`.
