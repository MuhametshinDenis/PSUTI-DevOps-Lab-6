# BarberBook

Сервер записи клиентов к барберам. Данные живут в памяти процесса, база не нужна. Контракт описан в `openapi.json`, страница со Swagger UI лежит в `docs/`.

Роли и Bearer-токен в этой версии не ограничивают доступ к услугам, мастерам и записям. `POST /v1/auth/register` и `POST /v1/auth/login` по-прежнему выдают токен, он нужен только для `GET /v1/auth/me`. Запись без токена создаётся от сидового клиента.

## Запуск

```bash
pnpm install
pnpm build
pnpm start
```

Сервер слушает порт `3000` или переменную `PORT`.

Проверка:

```bash
curl http://localhost:3000/v1/health
```

Тесты:

```bash
pnpm test
pnpm test:e2e
```

## Docker

```bash
docker build -t barberbook .
docker run --rm -p 3000:3000 barberbook
```

Образ публикуется в `ghcr.io/<owner>/<repo>:latest` при пуше в `master` или `main`.

## Сидовые пользователи

| Email | Пароль | Роль |
| --- | --- | --- |
| admin@example.com | admin12345 | ADMIN |
| client@example.com | client12345 | CLIENT |
| barber@example.com | barber12345 | BARBER |

У мастера Алексея Смирнова уже есть услуга «Мужская стрижка» (60 минут, 1500.00) и смены пн–пт, 09:00–18:00 UTC.

## Документация

Локально откройте `docs/index.html` (нужен доступ к CDN Swagger UI). На GitHub Pages публикуется содержимое каталога `docs/`.

После первого пуша в основную ветку:

1. Settings → Pages → Source: **GitHub Actions**.
2. На главной репозитория в блоке About укажите адрес Pages как сайт проекта. Обычно это `https://<owner>.github.io/<repo>/`.

## Что делают workflows

- `.github/workflows/test.yml` — тесты на каждый pull request.
- `.github/workflows/pages.yml` — публикация `docs/` в GitHub Pages при изменении `master`/`main`.
- `.github/workflows/docker.yml` — сборка образа и push в ghcr.io, затем попытка открыть пакет без авторизации.

Если шаг с видимостью пакета не пройдёт (у `GITHUB_TOKEN` не всегда есть право менять visibility), откройте пакет в GitHub Packages и поставьте **Public**.
