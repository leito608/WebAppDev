# Tarot Gypsy API (Cloudflare Worker)

Replaces the WordPress REST endpoints in `functions.php`:

| Method | Path | Purpose |
|---|---|---|
| POST | `/reading` | Validates input, calls Groq (model fallback), returns `{ reading }` |
| POST | `/dream` | Body `{ dream, language }`; calls Gemini (`gemini-3.8-flash`, then `gemini-3.6-flash`, then `gemini-2.5-flash`, then `gemini-3.5-flash-lite`, then `gemini-2.5-flash-lite`, moving on after each 429; at least 3 attempts, one per model, so 5 in total) with Google Search grounding. If every Gemini model fails or is rate-limited, it falls back to Groq (`GROQ_API_KEY` + `GROQ_LLM_MODEL1..7`). Returns `{ reading }` |
| POST | `/palm` | Body `{ image, mimeType, language, question, birthDate }`; `image` is base64 (JPEG/PNG/WebP); `question` optional (max 600 chars); `birthDate` optional (`YYYY-MM-DD`, sent to the model in the user prompt); `hand` optional (`left` or `right`, also sent in the user prompt). Calls Groq vision using `GROQ_PALM_MODEL` (defaults to `qwen/qwen3.8-27b`). Returns `{ reading }` |
| GET / POST | `/visitors` | Returns `{ count }`; POST increments |
| GET | `/horoscope` | Returns today's (Bangkok date) horoscope for each birth day `{ date, days, model, generated_at }`. Generated via Groq once per day, cached in KV. If the secret `HOROSCOPE_SECRET` is set, the response includes an HMAC `signature` (WordPress verifies it with `GYPSY_HORO_SECRET` when relaying through the browser) |
| GET | `/weather?location=bangkok&language=en` | Returns Open-Meteo daily forecasts for today and the next seven days plus a Groq summary. Locations: `bangkok`, `central`, `northern`, `northeastern`, `eastern`, `southern`, `songkhla`, `ubon`, `nakhonphanom`, `chumphon`, `tak`, `phitsanulok`, `phuket`, `chonburi`; languages: `th`, `en`. The regions use representative cities, not region-wide forecasts. Successful summaries are cached in KV for up to one hour. If Groq is unavailable, forecast data is returned with an empty summary. |
| POST | `/weather/ask` | Body `{ location, language, question }`, where `location` is a valid map location and the nonempty question is at most 600 characters. Groq extracts place names, including landmarks, from the question. Open-Meteo resolves known places; if it has no match, the configured Photon service searches OpenStreetMap for a landmark. Groq may choose from returned candidates but cannot invent their coordinates. Open-Meteo supplies current and eight-day hourly/daily point forecasts in local time for up to five places. District and province forecasts represent points, not whole areas. If no place is named, location-specific questions use the selected map location; ambiguous or insufficiently specific named places require clarification. General weather questions need no forecast. Returns `{ answer, fetched_at }`, with `fetched_at` null if no forecast was fetched. Uses existing Groq settings and rate limit; questions and answers are not cached. |

Paths also work with the `/gypsy-tarot/v1` prefix.

For an identifiable province without a more specific place, weather questions use its namesake city as a representative point, not a province-wide forecast. Groq rechecks extracted places for more specific locations in the question, using word segmentation to help with Thai names, and distinguishes separately requested places from a district with its province. Changed place names must include text from the question; coordinates come from a geocoder, and Thai names are checked against localized Open-Meteo results when available. This review adds AI requests and can still require clarification for ambiguous places. When no place is extracted, another model rechecks before using the map selection. Thai answers with no Thai characters or predominantly Chinese characters are retried with another configured model.

`WEATHER_GEOCODER_URL` is an HTTPS Photon `/api/` endpoint. The default in `wrangler.toml` is Komoot's [public demo](https://github.com/komoot/photon#demo-server), which permits reasonable use but may throttle or become unavailable without notice. Use a self-hosted or appropriately licensed Photon-compatible service for higher traffic. If not configured, landmark fallback is unavailable. Place names are sent to the configured provider, and OpenStreetMap data requires [attribution](https://www.openstreetmap.org/copyright).

Weather questions try the configured Groq models in order for both location extraction and answers, including `qwen/qwen3.8-27b` as the third model in the default configuration. They return `weather_rate_limited` when the site's limit is reached, or `weather_groq_rate_limited` when all configured Groq models are rate-limited. The latter includes `data.retry_after` in seconds only when every model supplies a valid retry time. Groq limits are shared by the configured account and cannot be bypassed by the worker; large multi-location questions can still exceed a model's token limit.

## Setup
```
cd be
npm install
npx wrangler kv namespace create KV   # paste id into wrangler.toml
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put GEMINI_API_KEY
npm run deploy
```
`GROQ_PALM_MODEL` must identify a Groq vision-capable model. The Gemini key remains required only for the dream teller's primary provider.
Local: copy `.dev.vars.example` to `.dev.vars`, then `npm run dev`.

Set `ALLOWED_ORIGINS` in `wrangler.toml` to your site origin.
Then point the theme's `restUrl` / `visitorsUrl` (in `functions.php`) at the worker URL
(e.g. `https://tarot-gypsy-api.<account>.workers.dev/reading`).

## Daily horoscope signing secret

The browser can relay a horoscope from the worker to WordPress when the WordPress server cannot reach the worker. Configure the same private secret on both sides so WordPress can verify the worker's HMAC signature before saving that relayed result:

1. Generate a strong random secret, for example with `openssl rand -hex 32`. Keep it private.
2. From `be/`, run `npx wrangler secret put HOROSCOPE_SECRET` and paste the secret at the prompt without quotes.
3. In the production site's `wp-config.php`, before the “That's all, stop editing” line, configure the same value and the worker base URL:

   ```php
   define( 'GYPSY_TAROT_API_BASE', 'https://your-worker.example' );
   define( 'GYPSY_HORO_SECRET', 'your-same-random-secret' );
   ```

4. Deploy the worker with `npm run deploy` if the signing code is not already deployed. Set `ALLOWED_ORIGINS` to include the WordPress site origin.

For local development, set `HOROSCOPE_SECRET` to the same value in `be/.dev.vars`, and set `GYPSY_HORO_SECRET` in the local `wp-config.php`. Do not commit either secret or include it in a theme archive.

Signing is optional in the current implementation, but **without `GYPSY_HORO_SECRET`, WordPress accepts unsigned browser submissions**, allowing anyone to submit a forged result for a missing daily file. If WordPress has a secret but the worker's secret is missing or different, browser submissions fail signature verification. Rotate both values together.

Note: the KV visitor counter is not atomic; use a Durable Object if exact counts matter.
The Groq key currently in `wp-config.php` was exposed in plain text — rotate it.
