import request from 'supertest';
import { createApp } from '../src/main.js';

describe('BarberBook e2e', () => {
  it('логин сидового клиента и список мастеров', async () => {
    const app = createApp();
    const login = await request(app).post('/v1/auth/login').send({
      email: 'client@example.com',
      password: 'client12345',
    });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toEqual(expect.any(String));

    const barbers = await request(app).get('/v1/barbers');
    expect(barbers.status).toBe(200);
    expect(barbers.body[0].lastName).toBe('Смирнов');
    expect(barbers.body[0].workingHours.length).toBeGreaterThan(0);
  });
});
