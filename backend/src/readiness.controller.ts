import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

@Controller()
export class ReadinessController {
  constructor(private readonly db: PrismaService) {}
  private stopping = false;

  readonly beginShutdown = () => {
    this.stopping = true;
  };

  onModuleDestroy() {
    this.beginShutdown();
    process.off('SIGTERM', this.beginShutdown);
    process.off('SIGINT', this.beginShutdown);
  }

  @Get('ready')
  async ready() {
    if (this.stopping) throw new ServiceUnavailableException();
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException();
    }
    if (this.stopping) throw new ServiceUnavailableException();
    return { status: 'ok' };
  }
}
