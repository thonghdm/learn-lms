import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { registerAdminJsonParsers } from './admin/admin-json-parsers';
import { ReadinessController } from './readiness.controller';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { runAutoMigrations } from './prisma/auto-migrate';
import { jwtConstants } from './auth/constants';
import { resolveInternalApiKey } from './auth/internal-api-key.guard';

async function bootstrap() {
  void jwtConstants.secret;
  void resolveInternalApiKey();
  await runAutoMigrations();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const readiness = app.get(ReadinessController);
  process.once('SIGTERM', readiness.beginShutdown);
  process.once('SIGINT', readiness.beginShutdown);
  app.enableShutdownHooks();
  if (process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }
  registerAdminJsonParsers(app);

  // Configure CORS for frontend communication
  app.enableCors({
    origin: [
      process.env.FRONTEND_URL || 'http://localhost:3000',
      'http://127.0.0.1:3000',
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    exposedHeaders: ['Authorization'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('LetsLearn API')
    .setDescription('API for LetsLearn educational platform')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`Application is running on: http://localhost:${port}`);
}
bootstrap();
