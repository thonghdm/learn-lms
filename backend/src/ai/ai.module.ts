import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AiController } from './ai.controller';
import { AiJsonService } from './ai-json.service';
import { AiService } from './ai.service';

@Module({
  imports: [PrismaModule],
  controllers: [AiController],
  providers: [AiService, AiJsonService],
  exports: [AiService, AiJsonService],
})
export class AiModule {}
