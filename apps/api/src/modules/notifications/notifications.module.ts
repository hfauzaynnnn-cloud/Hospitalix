import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { EmailTransportProvider } from './transports/email-transport.provider';
import { SmsTransportProvider } from './transports/sms-transport.provider';
import {
  EMAIL_TRANSPORT,
  SMS_TRANSPORT,
} from './transports/notification-transport.interface';

@Module({
  imports: [PrismaModule],
  providers: [
    NotificationsService,
    { provide: EMAIL_TRANSPORT, useClass: EmailTransportProvider },
    { provide: SMS_TRANSPORT, useClass: SmsTransportProvider },
  ],
  controllers: [NotificationsController],
  exports: [NotificationsService],
})
export class NotificationsModule {}
