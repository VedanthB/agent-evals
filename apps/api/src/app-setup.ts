import {
  StandardSchemaValidationPipe,
  UnprocessableEntityException,
  type INestApplication,
} from '@nestjs/common';

/**
 * HTTP settings shared by `main.ts` and the end-to-end tests, so the tests exercise the
 * same prefix and validation errors as production.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        new UnprocessableEntityException({
          message: 'Validation failed',
          errors: issues.map((issue) => ({
            path: issue.path
              ?.map((segment) => (typeof segment === 'object' ? segment.key : segment))
              .join('.'),
            message: issue.message,
          })),
        }),
    }),
  );
}
