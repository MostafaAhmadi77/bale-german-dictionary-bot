# اجرای 33Bayan روی سرور شخصی (بدون Vercel)

```bash
node server.js          # پورت پیش‌فرض 3000 (PORT=...)
```
- همه‌ی مسیرهای `api/*.js` با همان آدرس‌ها (`/api/app`, `/api/tts`, `/api/health`) سرو می‌شوند.
- بدون `GEMINI_API_KEY` اجرا می‌شود (همه‌ی لایه‌های Gemini fail-open هستند).
- بدون `UPSTASH_REDIS_*` داده‌ها در حافظه می‌مانند (فقط برای تست). برای تولید: Redis/PostgreSQL محلی.
- پشت Nginx: `location /api/ { proxy_pass http://127.0.0.1:3000; }`
