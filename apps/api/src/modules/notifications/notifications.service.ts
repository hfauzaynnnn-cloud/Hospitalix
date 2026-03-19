import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { QueueService } from '../queue/queue.service';
import {
  EMAIL_TRANSPORT,
  SMS_TRANSPORT,
  EmailTransport,
  SmsTransport,
} from './transports/notification-transport.interface';
import {
  renderTemplate,
  TemplateContext,
} from './templates/notification-templates';

export interface QueueNotificationParams {
  propertyId: string;
  channel: 'email' | 'sms';
  templateKey: string;
  recipientEmail?: string;
  recipientPhone?: string;
  reservationId?: string;
  context: Record<string, unknown>;
  triggeredBy: string;
  actorUserId?: string;
}

export interface NotificationJobPayload {
  notificationLogId: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly queue: QueueService,
    @Inject(EMAIL_TRANSPORT) private readonly emailTransport: EmailTransport,
    @Inject(SMS_TRANSPORT) private readonly smsTransport: SmsTransport,
  ) {}

  /** Accessor for the NotificationLog delegate. Remove cast after `prisma generate`. */
  private get notifLog() {
    return (this.prisma as any).notificationLog;
  }

  // ── Queue a notification ─────────────────────────────────
  async queueNotification(params: QueueNotificationParams): Promise<string> {
    // Render the template to get subject/body
    const rendered = renderTemplate(
      params.templateKey,
      params.context as TemplateContext,
    );

    // Create the log record
    const log = await this.notifLog.create({
      data: {
        propertyId: params.propertyId,
        channel: params.channel,
        templateKey: params.templateKey,
        recipientEmail: params.recipientEmail ?? null,
        recipientPhone: params.recipientPhone ?? null,
        subject: rendered.subject,
        body: rendered.body,
        context: params.context as any,
        status: 'queued',
        reservationId: params.reservationId ?? null,
        triggeredBy: params.triggeredBy,
        createdByUserId: params.actorUserId ?? null,
      },
    });

    // Enqueue the dispatch job
    await this.queue.enqueue<NotificationJobPayload>({
      queue: 'notifications',
      jobName: 'notification.send',
      propertyId: params.propertyId,
      payload: { notificationLogId: log.id },
      options: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
      },
    });

    this.logger.log(
      `[Notifications] Queued ${params.channel}/${params.templateKey} for log=${log.id}`,
    );

    return log.id;
  }

  // ── Process a notification job (called by consumer) ──────
  async processNotification(logId: string): Promise<void> {
    const log = await this.notifLog.findUnique({
      where: { id: logId },
    });

    if (!log) {
      this.logger.warn(`[Notifications] Log ${logId} not found, skipping`);
      return;
    }

    if (log.status === 'sent') {
      this.logger.debug(`[Notifications] Log ${logId} already sent, skipping`);
      return;
    }

    // Mark as sending
    await this.notifLog.update({
      where: { id: logId },
      data: { status: 'sending' },
    });

    try {
      if (log.channel === 'email') {
        if (!log.recipientEmail) {
          throw new Error('No recipient email address');
        }
        const result = await this.emailTransport.sendEmail({
          to: log.recipientEmail,
          subject: log.subject ?? '',
          body: log.body ?? '',
        });
        if (!result.success) {
          throw new Error(result.error ?? 'Email transport failed');
        }
      } else if (log.channel === 'sms') {
        if (!log.recipientPhone) {
          throw new Error('No recipient phone number');
        }
        const result = await this.smsTransport.sendSms({
          to: log.recipientPhone,
          body: log.body ?? '',
        });
        if (!result.success) {
          throw new Error(result.error ?? 'SMS transport failed');
        }
      }

      // Mark as sent
      await this.notifLog.update({
        where: { id: logId },
        data: { status: 'sent', sentAt: new Date() },
      });

      this.logger.log(`[Notifications] Sent log=${logId} via ${log.channel}`);
    } catch (err: any) {
      await this.notifLog.update({
        where: { id: logId },
        data: { status: 'failed', errorMessage: err.message },
      });

      this.logger.error(
        `[Notifications] Failed log=${logId}: ${err.message}`,
      );

      // Re-throw so the queue worker can retry
      throw err;
    }
  }

  // ── Manual send ──────────────────────────────────────────
  async manualSend(params: {
    propertyId: string;
    channel: 'email' | 'sms';
    templateKey: string;
    recipientEmail?: string;
    recipientPhone?: string;
    reservationId?: string;
    context: Record<string, unknown>;
    actorUserId: string;
  }): Promise<string> {
    const logId = await this.queueNotification({
      ...params,
      triggeredBy: 'manual',
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'NOTIFICATION_MANUAL_SEND',
      entityType: 'notification_log',
      entityId: logId,
      afterState: {
        channel: params.channel,
        templateKey: params.templateKey,
        recipientEmail: params.recipientEmail,
        recipientPhone: params.recipientPhone,
      },
    });

    return logId;
  }

  // ── Resend ───────────────────────────────────────────────
  async resend(params: {
    notificationId: string;
    propertyId: string;
    actorUserId: string;
  }): Promise<string> {
    const existing = await this.notifLog.findFirst({
      where: { id: params.notificationId, propertyId: params.propertyId },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOTIF_001',
        message: 'Notification not found',
      });
    }

    const newLogId = await this.queueNotification({
      propertyId: existing.propertyId,
      channel: existing.channel as 'email' | 'sms',
      templateKey: existing.templateKey,
      recipientEmail: existing.recipientEmail ?? undefined,
      recipientPhone: existing.recipientPhone ?? undefined,
      reservationId: existing.reservationId ?? undefined,
      context: (existing.context as Record<string, unknown>) ?? {},
      triggeredBy: 'resend',
      actorUserId: params.actorUserId,
    });

    await this.audit.recordEvent({
      actorId: params.actorUserId,
      propertyId: params.propertyId,
      action: 'NOTIFICATION_RESEND',
      entityType: 'notification_log',
      entityId: newLogId,
      beforeState: { originalId: existing.id, originalStatus: existing.status },
      afterState: { newId: newLogId },
    });

    return newLogId;
  }

  // ── List notifications ───────────────────────────────────
  async list(params: {
    propertyId: string;
    status?: string;
    reservationId?: string;
  }) {
    const where: any = { propertyId: params.propertyId };
    if (params.status) where.status = params.status;
    if (params.reservationId) where.reservationId = params.reservationId;

    return this.notifLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  // ── Get single notification ──────────────────────────────
  async findById(id: string, propertyId: string) {
    const log = await this.notifLog.findFirst({
      where: { id, propertyId },
    });
    if (!log) {
      throw new NotFoundException({
        code: 'NOTIF_001',
        message: 'Notification not found',
      });
    }
    return log;
  }

  // ── Event-driven helpers (called from reservation hooks) ─
  async onReservationCreated(params: {
    propertyId: string;
    reservationId: string;
    confirmationNumber: string;
    guestName: string;
    guestEmail?: string;
    guestPhone?: string;
    arrivalDate: string;
    departureDate: string;
    roomType?: string;
    totalAmount?: number;
    propertyName?: string;
  }): Promise<void> {
    const ctx: Record<string, unknown> = {
      guestName: params.guestName,
      confirmationNumber: params.confirmationNumber,
      propertyName: params.propertyName,
      arrivalDate: params.arrivalDate,
      departureDate: params.departureDate,
      roomType: params.roomType,
      totalAmount: params.totalAmount,
    };

    if (params.guestEmail) {
      await this.queueNotification({
        propertyId: params.propertyId,
        channel: 'email',
        templateKey: 'booking_confirmation',
        recipientEmail: params.guestEmail,
        reservationId: params.reservationId,
        context: ctx,
        triggeredBy: 'reservation_created',
      });
    }

    if (params.guestPhone) {
      await this.queueNotification({
        propertyId: params.propertyId,
        channel: 'sms',
        templateKey: 'booking_confirmation',
        recipientPhone: params.guestPhone,
        reservationId: params.reservationId,
        context: ctx,
        triggeredBy: 'reservation_created',
      });
    }
  }

  async onReservationCancelled(params: {
    propertyId: string;
    reservationId: string;
    confirmationNumber: string;
    guestName: string;
    guestEmail?: string;
    guestPhone?: string;
    arrivalDate: string;
    departureDate: string;
    propertyName?: string;
  }): Promise<void> {
    const ctx: Record<string, unknown> = {
      guestName: params.guestName,
      confirmationNumber: params.confirmationNumber,
      propertyName: params.propertyName,
      arrivalDate: params.arrivalDate,
      departureDate: params.departureDate,
    };

    if (params.guestEmail) {
      await this.queueNotification({
        propertyId: params.propertyId,
        channel: 'email',
        templateKey: 'cancellation',
        recipientEmail: params.guestEmail,
        reservationId: params.reservationId,
        context: ctx,
        triggeredBy: 'reservation_cancelled',
      });
    }
  }

  async onCheckIn(params: {
    propertyId: string;
    reservationId: string;
    confirmationNumber: string;
    guestName: string;
    guestEmail?: string;
    departureDate: string;
    roomType?: string;
    propertyName?: string;
  }): Promise<void> {
    const ctx: Record<string, unknown> = {
      guestName: params.guestName,
      confirmationNumber: params.confirmationNumber,
      propertyName: params.propertyName,
      departureDate: params.departureDate,
      roomType: params.roomType,
    };

    if (params.guestEmail) {
      await this.queueNotification({
        propertyId: params.propertyId,
        channel: 'email',
        templateKey: 'checkin_welcome',
        recipientEmail: params.guestEmail,
        reservationId: params.reservationId,
        context: ctx,
        triggeredBy: 'check_in',
      });
    }
  }

  async onCheckOut(params: {
    propertyId: string;
    reservationId: string;
    confirmationNumber: string;
    guestName: string;
    guestEmail?: string;
    arrivalDate: string;
    departureDate: string;
    totalAmount?: number;
    propertyName?: string;
  }): Promise<void> {
    const ctx: Record<string, unknown> = {
      guestName: params.guestName,
      confirmationNumber: params.confirmationNumber,
      propertyName: params.propertyName,
      arrivalDate: params.arrivalDate,
      departureDate: params.departureDate,
      totalAmount: params.totalAmount,
    };

    if (params.guestEmail) {
      await this.queueNotification({
        propertyId: params.propertyId,
        channel: 'email',
        templateKey: 'checkout_receipt',
        recipientEmail: params.guestEmail,
        reservationId: params.reservationId,
        context: ctx,
        triggeredBy: 'check_out',
      });
    }
  }
}
