import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { EmbeddingSyncService } from './embedding-sync.service';

@Module({
  controllers: [AiController],
  providers: [AiService, EmbeddingSyncService],
  exports: [AiService, EmbeddingSyncService],
})
export class AiModule {}
