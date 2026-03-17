import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './modules/app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const config = new DocumentBuilder()
    .setTitle('Hospitalix API')
    .setDescription('Hospitalix backend API')
    .setVersion('0.1.0')
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', name: 'X-Property-Id', in: 'header' }, 'property')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  Logger.log(`Hospitalix API listening on port ${port}`);
}

bootstrap();

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn', 'debug', 'verbose'],
  });

  // Global prefix
  app.setGlobalPrefix('api/v1');

  // CORS
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  });

  // Global pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Global filters
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Global Interceptors
  // Removed LoggingInterceptor and AuditInterceptor to resolve unimported usages,

  // Swagger / OpenAPI
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Hospitalix API')
    .setDescription('Production-grade hospitality platform API')
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .addTag('auth', 'Authentication endpoints')
    .addTag('properties', 'Property management')
    .addTag('rooms', 'Room management')
    .addTag('reservations', 'Reservation lifecycle')
    .addTag('guests', 'Guest profiles')
    .addTag('folios', 'Folio & billing')
    .addTag('rates', 'Rate plans & availability')
    .addTag('housekeeping', 'Housekeeping operations')
    .addTag('channels', 'Channel manager')
    .addTag('reports', 'Reporting & analytics')
    .addTag('night-audit', 'Night audit')
    .build();

  const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDoc, {
    swaggerOptions: { persistAuthorization: true },
  });

  const port = process.env.APP_PORT || 4000;
  await app.listen(port);

  console.log(`\n🏨 Hospitalix API running on: http://localhost:${port}/api/v1`);
  console.log(`📚 Swagger docs:              http://localhost:${port}/api/docs\n`);
}

bootstrap();
