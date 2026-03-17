import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueueService } from './queue.service';

@Global()
@Module({
  providers: [
    {
      provide: 'BULLMQ_CONNECTION',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string>('REDIS_URL', 'redis://localhost:6379');
        return { url };
      },
    },
    QueueService,
  ],
  exports: [QueueService],
})
export class QueueModule {}

