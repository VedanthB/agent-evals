import 'reflect-metadata';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { configureApp } from './app-setup.js';
import { AppModule } from './app.module.js';
import { loadAppConfig } from './config/app-config.js';

async function bootstrap(): Promise<void> {
  const config = loadAppConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production', prefix: 'api' }),
  });
  configureApp(app);
  app.enableShutdownHooks();

  // In the image the API also serves the built web app; in development Vite does.
  const webDist = config.WEB_DIST_DIR;
  if (webDist && existsSync(path.join(webDist, 'index.html'))) {
    app.useStaticAssets(webDist, { index: false, maxAge: '1h' });
    const indexHtml = path.join(webDist, 'index.html');
    app.use((request: Request, response: Response, next: NextFunction) => {
      if (request.method !== 'GET' || request.path.startsWith('/api')) return next();
      response.sendFile(indexHtml);
    });
  }

  await app.listen(config.PORT, config.HOST);
}

await bootstrap();
