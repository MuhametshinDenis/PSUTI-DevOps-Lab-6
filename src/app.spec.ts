import request from 'supertest';
import { createApp } from './main.js';

function nextWeekdayAt(weekday: number, hour: number) {
  const date = new Date();
  date.setUTCHours(hour, 0, 0, 0);
  const current = date.getUTCDay() === 0 ? 7 : date.getUTCDay();
  let add = weekday - current;
  if (add < 0 || (add === 0 && date.getTime() <= Date.now())) add += 7;
  date.setUTCDate(date.getUTCDate() + add);
  return date.toISOString();
}

describe('BarberBook', () => {
  it('отвечает на health и отдаёт CORS', async () => {
    const response = await request(createApp()).get('/v1/health').set('Origin', 'https://example.com');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['access-control-allow-origin']).toBe('*');
  });

  it('регистрирует клиента и пускает по токену в /me', async () => {
    const app = createApp();
    const created = await request(app).post('/v1/auth/register').send({
      email: 'new@example.com',
      password: 'secret123',
      firstName: 'Новый',
      lastName: 'Клиент',
      phone: '+79991112233',
    });
    expect(created.status).toBe(201);
    expect(created.body.user.role).toBe('CLIENT');
    expect(created.body.user.password).toBeUndefined();

    const me = await request(app).get('/v1/auth/me').set('Authorization', `Bearer ${created.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe('new@example.com');
  });

  it('отклоняет короткий пароль, дубль email и неверный вход', async () => {
    const app = createApp();
    const short = await request(app).post('/v1/auth/register').send({
      email: 'bad@example.com',
      password: '123',
      firstName: 'А',
      lastName: 'Б',
    });
    expect(short.status).toBe(400);

    const duplicate = await request(app).post('/v1/auth/register').send({
      email: 'client@example.com',
      password: 'secret123',
      firstName: 'Иван',
      lastName: 'Петров',
    });
    expect(duplicate.status).toBe(409);

    const login = await request(app).post('/v1/auth/login').send({
      email: 'client@example.com',
      password: 'wrong-password',
    });
    expect(login.status).toBe(401);
  });

  it('создаёт услугу и прячет её', async () => {
    const app = createApp();
    const created = await request(app).post('/v1/services').send({
      name: 'Борода',
      durationMinutes: 30,
      price: 900,
    });
    expect(created.status).toBe(201);
    expect(created.body.price).toBe('900.00');

    const invalid = await request(app).post('/v1/services').send({ name: 'Пусто', durationMinutes: 1, price: 10 });
    expect(invalid.status).toBe(400);

    const hidden = await request(app).patch(`/v1/services/${created.body.id}`).send({ isActive: false });
    expect(hidden.status).toBe(200);
    expect(hidden.body.isActive).toBe(false);

    const missing = await request(app).get('/v1/services/999');
    expect(missing.status).toBe(404);
  });

  it('не даёт назначить админа мастером и ловит кривое расписание', async () => {
    const app = createApp();
    const admin = await request(app).post('/v1/barbers').send({ userId: 1 });
    expect(admin.status).toBe(400);

    const duplicate = await request(app).post('/v1/barbers').send({ userId: 3 });
    expect(duplicate.status).toBe(409);

    const hours = await request(app).put('/v1/barbers/1/working-hours').send({
      hours: [
        { weekday: 1, startTime: '10:00', endTime: '12:00' },
        { weekday: 1, startTime: '13:00', endTime: '15:00' },
      ],
    });
    expect(hours.status).toBe(400);

    const services = await request(app).put('/v1/barbers/1/services').send({ serviceIds: [1, 1] });
    expect(services.status).toBe(400);
  });

  it('создаёт запись, не даёт пересечение и проводит статусы', async () => {
    const app = createApp();
    const startsAt = nextWeekdayAt(1, 10);
    const created = await request(app).post('/v1/appointments').send({
      barberId: 1,
      serviceId: 1,
      startsAt,
      note: 'Короче по бокам',
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('PENDING');
    expect(created.body.clientId).toBe(2);
    expect(new Date(created.body.endsAt).getTime() - new Date(created.body.startsAt).getTime()).toBe(60 * 60_000);

    const overlap = await request(app).post('/v1/appointments').send({
      barberId: 1,
      serviceId: 1,
      startsAt,
    });
    expect(overlap.status).toBe(409);

    const outside = await request(app).post('/v1/appointments').send({
      barberId: 1,
      serviceId: 1,
      startsAt: nextWeekdayAt(1, 18),
    });
    expect(outside.status).toBe(400);

    const confirmed = await request(app).patch(`/v1/appointments/${created.body.id}/status`).send({ status: 'CONFIRMED' });
    expect(confirmed.status).toBe(200);
    const completed = await request(app).patch(`/v1/appointments/${created.body.id}/status`).send({ status: 'COMPLETED' });
    expect(completed.status).toBe(200);
    const again = await request(app).patch(`/v1/appointments/${created.body.id}/status`).send({ status: 'CANCELLED' });
    expect(again.status).toBe(400);

    const list = await request(app).get('/v1/appointments').query({ status: 'COMPLETED', barberId: 1 });
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
  });
});
