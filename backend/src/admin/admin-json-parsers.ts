import { NestExpressApplication } from '@nestjs/platform-express';
import type { Request } from 'express';

export function registerAdminJsonParsers(app: NestExpressApplication) {
  const jsonPost = (route: RegExp) => (req: Request) =>
    req.method === 'POST' &&
    route.test(req.path) &&
    !!req.is('application/json');

  // JSON escaping can use six bytes per decoded ASCII character.
  app.useBodyParser('json', {
    limit: '61mb',
    type: jsonPost(/^\/admin\/questions\/import\/(?:preview|commit)\/?$/i),
  });
  app.useBodyParser('json', {
    limit: '24mb',
    type: jsonPost(
      /^\/admin\/courses\/ai-wizard\/(?:outline|generate-content|generate-quiz|finalize)\/?$/i,
    ),
  });
  app.useBodyParser('json', {
    limit: '2mb',
    type: (req: Request) =>
      ['POST', 'PATCH'].includes(req.method) &&
      /^\/admin\/(?:announcements|settings|notification-settings|certificates|surveys)(?:\/|$)/i.test(
        req.path,
      ) &&
      !!req.is('application/json'),
  });
  app.useBodyParser('json');
}
