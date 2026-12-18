import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

type Role = 'CLIENT' | 'BARBER' | 'ADMIN';
type Status = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';

interface User {
  id: number;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: Role;
  createdAt: string;
  updatedAt: string;
}

interface Service {
  id: number;
  name: string;
  description: string | null;
  durationMinutes: number;
  price: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface WorkingHour {
  weekday: number;
  startTime: string;
  endTime: string;
}

interface Barber {
  id: number;
  userId: number;
  bio: string | null;
  isActive: boolean;
  serviceIds: number[];
  workingHours: WorkingHour[];
  createdAt: string;
  updatedAt: string;
}

interface Appointment {
  id: number;
  clientId: number;
  barberId: number;
  serviceId: number;
  startsAt: string;
  endsAt: string;
  status: Status;
  note: string | null;
  price: string;
  durationMinutes: number;
  createdAt: string;
  updatedAt: string;
}

interface State {
  users: User[];
  services: Service[];
  barbers: Barber[];
  appointments: Appointment[];
  tokens: Map<string, number>;
  ids: { user: number; service: number; barber: number; appointment: number };
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function nowIso() {
  return new Date().toISOString();
}

function errorName(status: number) {
  const names: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    409: 'Conflict',
  };
  return names[status] ?? 'Error';
}

function fail(status: number, message: string | string[]): Error & { status: number; payload: unknown } {
  const err = new Error(Array.isArray(message) ? message.join(', ') : message) as Error & {
    status: number;
    payload: unknown;
  };
  err.status = status;
  err.payload = { statusCode: status, message, error: errorName(status) };
  return err;
}

function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function fullName(user: User) {
  return `${user.firstName} ${user.lastName}`;
}

function publicService(service: Service) {
  return {
    id: service.id,
    name: service.name,
    description: service.description,
    durationMinutes: service.durationMinutes,
    price: service.price,
    isActive: service.isActive,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt,
  };
}

function publicBarber(state: State, barber: Barber) {
  const user = state.users.find((item) => item.id === barber.userId);
  return {
    id: barber.id,
    userId: barber.userId,
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    bio: barber.bio,
    isActive: barber.isActive,
    serviceIds: barber.serviceIds,
    workingHours: barber.workingHours,
    createdAt: barber.createdAt,
    updatedAt: barber.updatedAt,
  };
}

function publicAppointment(state: State, appointment: Appointment) {
  const client = state.users.find((item) => item.id === appointment.clientId);
  const barber = state.barbers.find((item) => item.id === appointment.barberId);
  const barberUser = barber ? state.users.find((item) => item.id === barber.userId) : undefined;
  const service = state.services.find((item) => item.id === appointment.serviceId);
  return {
    id: appointment.id,
    clientId: appointment.clientId,
    clientName: client ? fullName(client) : '',
    barberId: appointment.barberId,
    barberName: barberUser ? fullName(barberUser) : '',
    serviceId: appointment.serviceId,
    serviceName: service?.name ?? '',
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    status: appointment.status,
    note: appointment.note,
    price: appointment.price,
    durationMinutes: appointment.durationMinutes,
    createdAt: appointment.createdAt,
    updatedAt: appointment.updatedAt,
  };
}

function addUser(
  state: State,
  input: Omit<User, 'id' | 'createdAt' | 'updatedAt'>,
): User {
  const stamp = nowIso();
  const user: User = { ...input, id: state.ids.user++, createdAt: stamp, updatedAt: stamp };
  state.users.push(user);
  return user;
}

function createState(): State {
  const state: State = {
    users: [],
    services: [],
    barbers: [],
    appointments: [],
    tokens: new Map(),
    ids: { user: 1, service: 1, barber: 1, appointment: 1 },
  };
  const stamp = nowIso();
  addUser(state, {
    email: 'admin@example.com',
    password: 'admin12345',
    firstName: 'Админ',
    lastName: 'Системы',
    phone: null,
    role: 'ADMIN',
  });
  addUser(state, {
    email: 'client@example.com',
    password: 'client12345',
    firstName: 'Иван',
    lastName: 'Петров',
    phone: '+79990000000',
    role: 'CLIENT',
  });
  const barberUser = addUser(state, {
    email: 'barber@example.com',
    password: 'barber12345',
    firstName: 'Алексей',
    lastName: 'Смирнов',
    phone: '+79990000001',
    role: 'BARBER',
  });
  state.services.push({
    id: state.ids.service++,
    name: 'Мужская стрижка',
    description: 'Стрижка машинкой и ножницами',
    durationMinutes: 60,
    price: '1500.00',
    isActive: true,
    createdAt: stamp,
    updatedAt: stamp,
  });
  state.barbers.push({
    id: state.ids.barber++,
    userId: barberUser.id,
    bio: 'Классические стрижки',
    isActive: true,
    serviceIds: [1],
    workingHours: [1, 2, 3, 4, 5].map((weekday) => ({
      weekday,
      startTime: '09:00',
      endTime: '18:00',
    })),
    createdAt: stamp,
    updatedAt: stamp,
  });
  return state;
}

function issueToken(state: State, userId: number) {
  const accessToken = randomBytes(24).toString('hex');
  state.tokens.set(accessToken, userId);
  return accessToken;
}

function userFromRequest(state: State, req: Request) {
  const header = req.header('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return undefined;
  const userId = state.tokens.get(match[1]);
  return state.users.find((user) => user.id === userId);
}

function requireString(value: unknown, label: string, max: number) {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) {
    throw fail(400, `${label} не прошло проверку`);
  }
  return value.trim();
}

function parsePrice(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw fail(400, 'Цена не прошла проверку');
  }
  return value.toFixed(2);
}

function parseDuration(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 5 || value > 480) {
    throw fail(400, 'Длительность не прошла проверку');
  }
  return value;
}

function parseId(raw: string, label: string) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw fail(400, `${label} указан неверно`);
  return id;
}

function minutesOf(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function isoWeekday(date: Date) {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

function readOptionalString(value: unknown, max: number) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > max) throw fail(400, 'Поля не прошли проверку');
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function createApp(): Express {
  const state = createState();
  const app = express();

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-User-Id');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json());

  app.get('/', (_req, res) => {
    res.json({ name: 'BarberBook', health: '/v1/health', docs: '/docs' });
  });

  app.get('/v1/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/v1/auth/register', (req, res, next) => {
    try {
      const email = requireString(req.body?.email, 'Email', 200).toLowerCase();
      if (!EMAIL_RE.test(email)) throw fail(400, 'Email не прошёл проверку');
      const password = req.body?.password;
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
        throw fail(400, 'Пароль не прошёл проверку');
      }
      const firstName = requireString(req.body?.firstName, 'Имя', 100);
      const lastName = requireString(req.body?.lastName, 'Фамилия', 100);
      let phone: string | null = null;
      if (req.body?.phone !== undefined && req.body?.phone !== null && req.body?.phone !== '') {
        if (typeof req.body.phone !== 'string' || req.body.phone.length > 32) {
          throw fail(400, 'Телефон не прошёл проверку');
        }
        phone = req.body.phone;
      }
      if (state.users.some((user) => user.email === email)) throw fail(409, 'Email уже занят');
      if (phone && state.users.some((user) => user.phone === phone)) throw fail(409, 'Телефон уже занят');
      const user = addUser(state, { email, password, firstName, lastName, phone, role: 'CLIENT' });
      res.status(201).json({ user: publicUser(user), accessToken: issueToken(state, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/v1/auth/login', (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = req.body?.password;
      if (!email || typeof password !== 'string') throw fail(400, 'Некорректное тело запроса');
      const user = state.users.find((item) => item.email === email && item.password === password);
      if (!user) throw fail(401, 'Неверный email или пароль');
      res.json({ user: publicUser(user), accessToken: issueToken(state, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/auth/me', (req, res, next) => {
    try {
      const user = userFromRequest(state, req);
      if (!user) throw fail(401, 'Нет токена или токен недействителен');
      res.json(publicUser(user));
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/users', (_req, res) => {
    res.json(state.users.map(publicUser));
  });

  app.get('/v1/users/:id', (req, res, next) => {
    try {
      const user = state.users.find((item) => item.id === parseId(req.params.id, 'Пользователь'));
      if (!user) throw fail(404, 'Пользователь не найден');
      res.json(publicUser(user));
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/services', (_req, res) => {
    res.json(state.services.map(publicService));
  });

  app.post('/v1/services', (req, res, next) => {
    try {
      const name = requireString(req.body?.name, 'Название', 120);
      const description = readOptionalString(req.body?.description, 2000) ?? null;
      const durationMinutes = parseDuration(req.body?.durationMinutes);
      const price = parsePrice(req.body?.price);
      const stamp = nowIso();
      const service: Service = {
        id: state.ids.service++,
        name,
        description,
        durationMinutes,
        price,
        isActive: true,
        createdAt: stamp,
        updatedAt: stamp,
      };
      state.services.push(service);
      res.status(201).json(publicService(service));
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/services/:id', (req, res, next) => {
    try {
      const service = state.services.find((item) => item.id === parseId(req.params.id, 'Услуга'));
      if (!service) throw fail(404, 'Услуга не найдена');
      res.json(publicService(service));
    } catch (error) {
      next(error);
    }
  });

  app.patch('/v1/services/:id', (req, res, next) => {
    try {
      const service = state.services.find((item) => item.id === parseId(req.params.id, 'Услуга'));
      if (!service) throw fail(404, 'Услуга не найдена');
      if (req.body?.name !== undefined) service.name = requireString(req.body.name, 'Название', 120);
      if (req.body?.description !== undefined) {
        service.description = readOptionalString(req.body.description, 2000) ?? null;
      }
      if (req.body?.durationMinutes !== undefined) service.durationMinutes = parseDuration(req.body.durationMinutes);
      if (req.body?.price !== undefined) service.price = parsePrice(req.body.price);
      if (req.body?.isActive !== undefined) {
        if (typeof req.body.isActive !== 'boolean') throw fail(400, 'Поля не прошли проверку');
        service.isActive = req.body.isActive;
      }
      service.updatedAt = nowIso();
      res.json(publicService(service));
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/barbers', (_req, res) => {
    res.json(state.barbers.map((barber) => publicBarber(state, barber)));
  });

  app.post('/v1/barbers', (req, res, next) => {
    try {
      const userId = req.body?.userId;
      if (typeof userId !== 'number' || !Number.isInteger(userId)) throw fail(400, 'Пользователь указан неверно');
      const user = state.users.find((item) => item.id === userId);
      if (!user) throw fail(404, 'Пользователь не найден');
      if (user.role === 'ADMIN') throw fail(400, 'Пользователь является администратором');
      if (state.barbers.some((item) => item.userId === userId)) throw fail(409, 'Профиль мастера уже существует');
      const bio = readOptionalString(req.body?.bio, 2000) ?? null;
      const stamp = nowIso();
      user.role = 'BARBER';
      user.updatedAt = stamp;
      const barber: Barber = {
        id: state.ids.barber++,
        userId,
        bio,
        isActive: true,
        serviceIds: [],
        workingHours: [],
        createdAt: stamp,
        updatedAt: stamp,
      };
      state.barbers.push(barber);
      res.status(201).json(publicBarber(state, barber));
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/barbers/:id', (req, res, next) => {
    try {
      const barber = state.barbers.find((item) => item.id === parseId(req.params.id, 'Мастер'));
      if (!barber) throw fail(404, 'Мастер не найден');
      res.json(publicBarber(state, barber));
    } catch (error) {
      next(error);
    }
  });

  app.patch('/v1/barbers/:id', (req, res, next) => {
    try {
      const barber = state.barbers.find((item) => item.id === parseId(req.params.id, 'Мастер'));
      if (!barber) throw fail(404, 'Мастер не найден');
      if (req.body?.bio !== undefined) barber.bio = readOptionalString(req.body.bio, 2000) ?? null;
      if (req.body?.isActive !== undefined) {
        if (typeof req.body.isActive !== 'boolean') throw fail(400, 'Поля не прошли проверку');
        barber.isActive = req.body.isActive;
      }
      barber.updatedAt = nowIso();
      res.json(publicBarber(state, barber));
    } catch (error) {
      next(error);
    }
  });

  app.put('/v1/barbers/:id/working-hours', (req, res, next) => {
    try {
      const barber = state.barbers.find((item) => item.id === parseId(req.params.id, 'Мастер'));
      if (!barber) throw fail(404, 'Мастер не найден');
      const hours = req.body?.hours;
      if (!Array.isArray(hours)) throw fail(400, 'Расписание не прошло проверку');
      const seen = new Set<number>();
      const nextHours: WorkingHour[] = hours.map((item) => {
        const weekday = item?.weekday;
        const startTime = item?.startTime;
        const endTime = item?.endTime;
        if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
          throw fail(400, 'День недели указан неверно');
        }
        if (seen.has(weekday)) throw fail(400, 'День указан дважды');
        seen.add(weekday);
        if (typeof startTime !== 'string' || typeof endTime !== 'string' || !TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
          throw fail(400, 'Время указано неверно');
        }
        if (minutesOf(startTime) >= minutesOf(endTime)) throw fail(400, 'Смена пересекает себя');
        return { weekday, startTime, endTime };
      });
      barber.workingHours = nextHours;
      barber.updatedAt = nowIso();
      res.json(publicBarber(state, barber));
    } catch (error) {
      next(error);
    }
  });

  app.put('/v1/barbers/:id/services', (req, res, next) => {
    try {
      const barber = state.barbers.find((item) => item.id === parseId(req.params.id, 'Мастер'));
      if (!barber) throw fail(404, 'Мастер не найден');
      const serviceIds = req.body?.serviceIds;
      if (!Array.isArray(serviceIds)) throw fail(400, 'Список услуг не прошёл проверку');
      const seen = new Set<number>();
      for (const serviceId of serviceIds) {
        if (typeof serviceId !== 'number' || !Number.isInteger(serviceId)) {
          throw fail(400, 'Услуга указана неверно');
        }
        if (seen.has(serviceId)) throw fail(400, 'Услуга указана дважды');
        seen.add(serviceId);
        if (!state.services.some((service) => service.id === serviceId)) throw fail(400, 'Услуга не существует');
      }
      barber.serviceIds = [...serviceIds];
      barber.updatedAt = nowIso();
      res.json(publicBarber(state, barber));
    } catch (error) {
      next(error);
    }
  });

  function resolveClient(req: Request) {
    const fromToken = userFromRequest(state, req);
    if (fromToken) return fromToken;
    const headerId = req.header('x-user-id');
    if (headerId) {
      const user = state.users.find((item) => item.id === parseId(headerId, 'Клиент'));
      if (!user) throw fail(404, 'Пользователь не найден');
      return user;
    }
    const client = state.users.find((item) => item.role === 'CLIENT');
    if (!client) throw fail(400, 'Нет клиента для записи');
    return client;
  }

  app.post('/v1/appointments', (req, res, next) => {
    try {
      const client = resolveClient(req);
      const barberId = req.body?.barberId;
      const serviceId = req.body?.serviceId;
      if (typeof barberId !== 'number' || typeof serviceId !== 'number') {
        throw fail(400, 'Мастер или услуга указаны неверно');
      }
      const barber = state.barbers.find((item) => item.id === barberId);
      const service = state.services.find((item) => item.id === serviceId);
      if (!barber || !service) throw fail(404, 'Мастер или услуга не найдены');
      if (!barber.isActive) throw fail(400, 'Мастер не принимает записи');
      if (!service.isActive) throw fail(400, 'Услуга недоступна');
      if (!barber.serviceIds.includes(service.id)) throw fail(400, 'Услуга недоступна у этого мастера');
      const startsAtRaw = req.body?.startsAt;
      const starts = new Date(startsAtRaw);
      if (typeof startsAtRaw !== 'string' || Number.isNaN(starts.getTime())) {
        throw fail(400, 'Время записи указано неверно');
      }
      if (starts.getTime() <= Date.now()) throw fail(400, 'Время в прошлом');
      const ends = new Date(starts.getTime() + service.durationMinutes * 60_000);
      if (ends.getUTCDate() !== starts.getUTCDate() || ends.getUTCMonth() !== starts.getUTCMonth()) {
        throw fail(400, 'Запись не входит в смену');
      }
      const shift = barber.workingHours.find((hour) => hour.weekday === isoWeekday(starts));
      if (!shift) throw fail(400, 'Мастер не работает в этот день');
      const startMinutes = starts.getUTCHours() * 60 + starts.getUTCMinutes();
      const endMinutes = ends.getUTCHours() * 60 + ends.getUTCMinutes();
      if (startMinutes < minutesOf(shift.startTime) || endMinutes > minutesOf(shift.endTime)) {
        throw fail(400, 'Запись не входит в смену');
      }
      const overlaps = state.appointments.some((item) => {
        if (item.barberId !== barber.id || item.status === 'CANCELLED') return false;
        return starts.getTime() < new Date(item.endsAt).getTime() && new Date(item.startsAt).getTime() < ends.getTime();
      });
      if (overlaps) throw fail(409, 'Это время уже занято');
      let note: string | null = null;
      if (req.body?.note !== undefined && req.body?.note !== null && req.body?.note !== '') {
        if (typeof req.body.note !== 'string') throw fail(400, 'Комментарий не прошёл проверку');
        note = req.body.note;
      }
      const stamp = nowIso();
      const appointment: Appointment = {
        id: state.ids.appointment++,
        clientId: client.id,
        barberId: barber.id,
        serviceId: service.id,
        startsAt: starts.toISOString(),
        endsAt: ends.toISOString(),
        status: 'PENDING',
        note,
        price: service.price,
        durationMinutes: service.durationMinutes,
        createdAt: stamp,
        updatedAt: stamp,
      };
      state.appointments.push(appointment);
      res.status(201).json(publicAppointment(state, appointment));
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/appointments', (req, res, next) => {
    try {
      const status = req.query.status;
      const allowed: Status[] = ['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED'];
      if (status !== undefined && (typeof status !== 'string' || !allowed.includes(status as Status))) {
        throw fail(400, 'Статус указан неверно');
      }
      const barberId = req.query.barberId === undefined ? undefined : parseId(String(req.query.barberId), 'Мастер');
      const clientId = req.query.clientId === undefined ? undefined : parseId(String(req.query.clientId), 'Клиент');
      const list = state.appointments.filter((item) => {
        if (status && item.status !== status) return false;
        if (barberId !== undefined && item.barberId !== barberId) return false;
        if (clientId !== undefined && item.clientId !== clientId) return false;
        return true;
      });
      res.json(list.map((item) => publicAppointment(state, item)));
    } catch (error) {
      next(error);
    }
  });

  app.get('/v1/appointments/:id', (req, res, next) => {
    try {
      const appointment = state.appointments.find((item) => item.id === parseId(req.params.id, 'Запись'));
      if (!appointment) throw fail(404, 'Запись не найдена');
      res.json(publicAppointment(state, appointment));
    } catch (error) {
      next(error);
    }
  });

  app.patch('/v1/appointments/:id/status', (req, res, next) => {
    try {
      const appointment = state.appointments.find((item) => item.id === parseId(req.params.id, 'Запись'));
      if (!appointment) throw fail(404, 'Запись не найдена');
      const status = req.body?.status as Status;
      const transitions: Record<Status, Status[]> = {
        PENDING: ['CONFIRMED', 'CANCELLED'],
        CONFIRMED: ['COMPLETED', 'CANCELLED'],
        CANCELLED: [],
        COMPLETED: [],
      };
      if (!transitions[appointment.status]?.includes(status)) throw fail(400, 'Недопустимый переход статуса');
      appointment.status = status;
      appointment.updatedAt = nowIso();
      res.json(publicAppointment(state, appointment));
    } catch (error) {
      next(error);
    }
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error && typeof error === 'object' && 'payload' in error && 'status' in error) {
      const httpError = error as { status: number; payload: unknown };
      res.status(httpError.status).json(httpError.payload);
      return;
    }
    if (error instanceof SyntaxError) {
      res.status(400).json({ statusCode: 400, message: 'Некорректное тело запроса', error: 'Bad Request' });
      return;
    }
    res.status(500).json({ statusCode: 500, message: 'Внутренняя ошибка', error: 'Internal Server Error' });
  });

  return app;
}

const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => {
    console.log(`BarberBook слушает порт ${port}`);
  });
}
