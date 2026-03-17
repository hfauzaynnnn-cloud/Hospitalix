import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { TenantModule } from './tenant/tenant.module';
import { UsersModule } from './users/users.module';
import { AuditModule } from './audit/audit.module';
import { QueueModule } from './queue/queue.module';
import { PrismaModule } from './prisma/prisma.module';
import { GuestsModule } from './guests/guests.module';
import { ReservationsModule } from './reservations/reservations.module';
import { FrontDeskModule } from './frontdesk/frontdesk.module';
import { FoliosModule } from './folios/folios.module';
import { PaymentsModule } from './payments/payments.module';
import { InvoicesModule } from './invoices/invoices.module';
import { CashierModule } from './cashier/cashier.module';
import { NightAuditHooksModule } from './night-audit-hooks/night-audit-hooks.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 100,
      },
    ]),
    PrismaModule,
    AuditModule,
    QueueModule,
    TenantModule,
    UsersModule,
    AuthModule,
    GuestsModule,
    ReservationsModule,
    FrontDeskModule,
    FoliosModule,
    PaymentsModule,
    InvoicesModule,
    CashierModule,
    NightAuditHooksModule,
  ],
})
export class AppModule {}

