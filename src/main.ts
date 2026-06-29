import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express from 'express';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/http/filters/global-exception.filter';
import { ApiResponseInterceptor } from './common/http/interceptors/api-response.interceptor';
import {
  GLOBAL_API_PREFIX,
  INTERNAL_ROUTES,
  internalApiPath,
} from './ai-pipeline/internal-routes';

async function bootstrap() {
  // Disable default bodyParser so we can provide raw body for Stripe webhooks.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  // Stripe webhooks require the raw request body for signature verification.
  app.use('/api/v1/payments/webhook', express.raw({ type: 'application/json' }));
  // Mux webhooks likewise need the raw body for HMAC signature verification.
  app.use('/api/v1/media/mux-webhook', express.raw({ type: 'application/json' }));
  // AI Pipeline callbacks use HMAC over the raw body.
  app.use(internalApiPath(INTERNAL_ROUTES.quizGenerationCallback), express.raw({ type: 'application/json' }));
  app.use(internalApiPath(INTERNAL_ROUTES.attemptGradeCallback), express.raw({ type: 'application/json' }));
  // Normal JSON body parsing for all other routes.
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // 3. CORS — allow the SPA to send credentials (cookies, Authorization header)
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  // 4. Enable trusting the proxy
  // '1' means trust the first proxy hop (our NGINX container)
  app.set('trust proxy', 1);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalInterceptors(new ApiResponseInterceptor());
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.setGlobalPrefix(GLOBAL_API_PREFIX);

  const config = new DocumentBuilder()
    .setTitle('E-Learning API')
    .setDescription('Full system API documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
