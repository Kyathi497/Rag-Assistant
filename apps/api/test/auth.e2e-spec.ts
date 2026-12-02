// Needs Postgres running and the seed applied (npx prisma db seed).
import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('Auth logout (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /auth/logout returns a message and clears the cookie', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .send({ email: 'admin@example.com', password: 'Password123!' })
      .expect(200);

    const res = await agent.post('/auth/logout').expect(200);
    expect(res.body).toEqual({ message: 'Logout successful' });
    expect(String(res.headers['set-cookie'])).toMatch(
      /access_token=;.*Expires=Thu, 01 Jan 1970/,
    );

    await agent.get('/auth/me').expect(401);
  });
});
