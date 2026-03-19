import { NotificationsService } from '../notifications.service';
import { NotFoundException } from '@nestjs/common';
import { renderTemplate } from '../templates/notification-templates';

const PROP = 'prop-1';
const USER = 'user-1';
const LOG_ID = 'log-1';

function buildPrisma() {
  return {
    notificationLog: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
  } as any;
}

function buildAudit() {
  return { recordEvent: jest.fn() } as any;
}

function buildQueue() {
  return { enqueue: jest.fn() } as any;
}

function buildEmailTransport() {
  return { sendEmail: jest.fn() } as any;
}

function buildSmsTransport() {
  return { sendSms: jest.fn() } as any;
}

function makeService(overrides: any = {}) {
  const prisma = overrides.prisma ?? buildPrisma();
  const audit = overrides.audit ?? buildAudit();
  const queue = overrides.queue ?? buildQueue();
  const email = overrides.email ?? buildEmailTransport();
  const sms = overrides.sms ?? buildSmsTransport();
  const svc = new NotificationsService(prisma, audit, queue, email, sms);
  return { svc, prisma, audit, queue, email, sms };
}

// ═══════════════════════════════════════════════════════════
// 1. TEMPLATE RENDERING
// ═══════════════════════════════════════════════════════════
describe('Template rendering', () => {
  it('renders booking_confirmation with all fields', () => {
    const result = renderTemplate('booking_confirmation', {
      guestName: 'John Doe',
      confirmationNumber: 'RES-001',
      propertyName: 'Grand Hotel',
      arrivalDate: '2026-04-01',
      departureDate: '2026-04-05',
      roomType: 'Deluxe King',
      totalAmount: 500,
      currency: 'EUR',
    });
    expect(result.subject).toBe('Booking Confirmation — RES-001');
    expect(result.body).toContain('Dear John Doe');
    expect(result.body).toContain('Grand Hotel');
    expect(result.body).toContain('RES-001');
    expect(result.body).toContain('2026-04-01');
    expect(result.body).toContain('2026-04-05');
    expect(result.body).toContain('EUR 500.00');
  });

  it('renders checkin_welcome', () => {
    const result = renderTemplate('checkin_welcome', {
      guestName: 'Jane Smith',
      confirmationNumber: 'RES-002',
      propertyName: 'Beach Resort',
      departureDate: '2026-05-10',
      roomType: 'Suite',
    });
    expect(result.subject).toBe('Welcome — Check-In Confirmed');
    expect(result.body).toContain('Jane Smith');
    expect(result.body).toContain('Beach Resort');
    expect(result.body).toContain('RES-002');
  });

  it('renders checkout_receipt', () => {
    const result = renderTemplate('checkout_receipt', {
      guestName: 'Bob Lee',
      confirmationNumber: 'RES-003',
      propertyName: 'City Inn',
      arrivalDate: '2026-06-01',
      departureDate: '2026-06-03',
      totalAmount: 250.5,
    });
    expect(result.subject).toBe('Check-Out Receipt — RES-003');
    expect(result.body).toContain('Bob Lee');
    expect(result.body).toContain('USD 250.50');
  });

  it('renders cancellation', () => {
    const result = renderTemplate('cancellation', {
      guestName: 'Alice Kim',
      confirmationNumber: 'RES-004',
      propertyName: 'Mountain Lodge',
      arrivalDate: '2026-07-01',
      departureDate: '2026-07-04',
    });
    expect(result.subject).toBe('Reservation Cancelled — RES-004');
    expect(result.body).toContain('Alice Kim');
    expect(result.body).toContain('cancelled');
  });

  it('throws on unknown template key', () => {
    expect(() =>
      renderTemplate('nonexistent', {
        guestName: 'X',
        confirmationNumber: 'X',
      }),
    ).toThrow('Unknown notification template: nonexistent');
  });
});

// ═══════════════════════════════════════════════════════════
// 2. QUEUE NOTIFICATION
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — queueNotification', () => {
  it('creates log record and enqueues job', async () => {
    const { svc, prisma, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: LOG_ID });

    const logId = await svc.queueNotification({
      propertyId: PROP,
      channel: 'email',
      templateKey: 'booking_confirmation',
      recipientEmail: 'guest@test.com',
      reservationId: 'res-1',
      context: {
        guestName: 'John Doe',
        confirmationNumber: 'RES-001',
      },
      triggeredBy: 'reservation_created',
    });

    expect(logId).toBe(LOG_ID);
    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          propertyId: PROP,
          channel: 'email',
          templateKey: 'booking_confirmation',
          recipientEmail: 'guest@test.com',
          status: 'queued',
          triggeredBy: 'reservation_created',
        }),
      }),
    );
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        queue: 'notifications',
        jobName: 'notification.send',
        payload: { notificationLogId: LOG_ID },
      }),
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 3. PROCESS NOTIFICATION — EMAIL
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — processNotification (email)', () => {
  it('sends email and updates log to sent', async () => {
    const { svc, prisma, email } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue({
      id: LOG_ID,
      channel: 'email',
      recipientEmail: 'guest@test.com',
      subject: 'Booking Confirmation',
      body: 'Dear Guest...',
      status: 'queued',
    });
    prisma.notificationLog.update.mockResolvedValue({});
    email.sendEmail.mockResolvedValue({ success: true, messageId: 'msg-1' });

    await svc.processNotification(LOG_ID);

    expect(email.sendEmail).toHaveBeenCalledWith({
      to: 'guest@test.com',
      subject: 'Booking Confirmation',
      body: 'Dear Guest...',
    });
    // First update: status → sending, second update: status → sent
    expect(prisma.notificationLog.update).toHaveBeenCalledTimes(2);
    expect(prisma.notificationLog.update).toHaveBeenLastCalledWith({
      where: { id: LOG_ID },
      data: expect.objectContaining({ status: 'sent' }),
    });
  });

  it('marks as failed when email transport fails', async () => {
    const { svc, prisma, email } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue({
      id: LOG_ID,
      channel: 'email',
      recipientEmail: 'guest@test.com',
      subject: 'Test',
      body: 'Body',
      status: 'queued',
    });
    prisma.notificationLog.update.mockResolvedValue({});
    email.sendEmail.mockResolvedValue({ success: false, error: 'SMTP error' });

    await expect(svc.processNotification(LOG_ID)).rejects.toThrow('SMTP error');

    expect(prisma.notificationLog.update).toHaveBeenLastCalledWith({
      where: { id: LOG_ID },
      data: expect.objectContaining({
        status: 'failed',
        errorMessage: 'SMTP error',
      }),
    });
  });

  it('marks as failed when no recipient email', async () => {
    const { svc, prisma } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue({
      id: LOG_ID,
      channel: 'email',
      recipientEmail: null,
      subject: 'Test',
      body: 'Body',
      status: 'queued',
    });
    prisma.notificationLog.update.mockResolvedValue({});

    await expect(svc.processNotification(LOG_ID)).rejects.toThrow(
      'No recipient email address',
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 4. PROCESS NOTIFICATION — SMS
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — processNotification (SMS)', () => {
  it('sends SMS and updates log to sent', async () => {
    const { svc, prisma, sms } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue({
      id: LOG_ID,
      channel: 'sms',
      recipientPhone: '+1234567890',
      body: 'Your booking is confirmed.',
      status: 'queued',
    });
    prisma.notificationLog.update.mockResolvedValue({});
    sms.sendSms.mockResolvedValue({ success: true, messageId: 'sms-1' });

    await svc.processNotification(LOG_ID);

    expect(sms.sendSms).toHaveBeenCalledWith({
      to: '+1234567890',
      body: 'Your booking is confirmed.',
    });
    expect(prisma.notificationLog.update).toHaveBeenLastCalledWith({
      where: { id: LOG_ID },
      data: expect.objectContaining({ status: 'sent' }),
    });
  });

  it('marks as failed when SMS transport fails', async () => {
    const { svc, prisma, sms } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue({
      id: LOG_ID,
      channel: 'sms',
      recipientPhone: '+1234567890',
      body: 'Body',
      status: 'queued',
    });
    prisma.notificationLog.update.mockResolvedValue({});
    sms.sendSms.mockResolvedValue({ success: false, error: 'Twilio down' });

    await expect(svc.processNotification(LOG_ID)).rejects.toThrow('Twilio down');

    expect(prisma.notificationLog.update).toHaveBeenLastCalledWith({
      where: { id: LOG_ID },
      data: expect.objectContaining({
        status: 'failed',
        errorMessage: 'Twilio down',
      }),
    });
  });

  it('marks as failed when no recipient phone', async () => {
    const { svc, prisma } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue({
      id: LOG_ID,
      channel: 'sms',
      recipientPhone: null,
      body: 'Body',
      status: 'queued',
    });
    prisma.notificationLog.update.mockResolvedValue({});

    await expect(svc.processNotification(LOG_ID)).rejects.toThrow(
      'No recipient phone number',
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 5. PROCESS — SKIP ALREADY SENT / NOT FOUND
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — processNotification edge cases', () => {
  it('skips when log not found', async () => {
    const { svc, prisma, email, sms } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue(null);

    await svc.processNotification('bad-id');

    expect(email.sendEmail).not.toHaveBeenCalled();
    expect(sms.sendSms).not.toHaveBeenCalled();
  });

  it('skips when log already sent', async () => {
    const { svc, prisma, email } = makeService();
    prisma.notificationLog.findUnique.mockResolvedValue({
      id: LOG_ID,
      status: 'sent',
    });

    await svc.processNotification(LOG_ID);

    expect(email.sendEmail).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════════════════
// 6. MANUAL SEND
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — manualSend', () => {
  it('queues notification and records audit event', async () => {
    const { svc, prisma, audit, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: LOG_ID });

    const logId = await svc.manualSend({
      propertyId: PROP,
      channel: 'email',
      templateKey: 'booking_confirmation',
      recipientEmail: 'guest@test.com',
      context: {
        guestName: 'Manual Guest',
        confirmationNumber: 'RES-M1',
      },
      actorUserId: USER,
    });

    expect(logId).toBe(LOG_ID);
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'NOTIFICATION_MANUAL_SEND',
        entityType: 'notification_log',
        entityId: LOG_ID,
      }),
    );
    expect(queue.enqueue).toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════════════════
// 7. RESEND
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — resend', () => {
  it('creates new log from existing and records audit', async () => {
    const { svc, prisma, audit, queue } = makeService();
    prisma.notificationLog.findFirst.mockResolvedValue({
      id: LOG_ID,
      propertyId: PROP,
      channel: 'email',
      templateKey: 'checkout_receipt',
      recipientEmail: 'guest@test.com',
      recipientPhone: null,
      reservationId: 'res-1',
      context: { guestName: 'Bob', confirmationNumber: 'RES-005' },
      status: 'failed',
    });
    prisma.notificationLog.create.mockResolvedValue({ id: 'log-2' });

    const newLogId = await svc.resend({
      notificationId: LOG_ID,
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(newLogId).toBe('log-2');
    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          templateKey: 'checkout_receipt',
          triggeredBy: 'resend',
        }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'NOTIFICATION_RESEND',
        beforeState: expect.objectContaining({ originalId: LOG_ID }),
      }),
    );
    expect(queue.enqueue).toHaveBeenCalled();
  });

  it('throws NotFoundException when original not found', async () => {
    const { svc, prisma } = makeService();
    prisma.notificationLog.findFirst.mockResolvedValue(null);

    await expect(
      svc.resend({
        notificationId: 'bad-id',
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 8. LIST AND FIND BY ID
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — list & findById', () => {
  it('lists with no filters', async () => {
    const { svc, prisma } = makeService();
    prisma.notificationLog.findMany.mockResolvedValue([]);

    await svc.list({ propertyId: PROP });

    expect(prisma.notificationLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { propertyId: PROP },
      }),
    );
  });

  it('lists with status and reservationId filters', async () => {
    const { svc, prisma } = makeService();
    prisma.notificationLog.findMany.mockResolvedValue([]);

    await svc.list({ propertyId: PROP, status: 'failed', reservationId: 'res-1' });

    expect(prisma.notificationLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { propertyId: PROP, status: 'failed', reservationId: 'res-1' },
      }),
    );
  });

  it('findById returns log', async () => {
    const { svc, prisma } = makeService();
    prisma.notificationLog.findFirst.mockResolvedValue({ id: LOG_ID });

    const result = await svc.findById(LOG_ID, PROP);
    expect(result.id).toBe(LOG_ID);
  });

  it('findById throws NotFoundException', async () => {
    const { svc, prisma } = makeService();
    prisma.notificationLog.findFirst.mockResolvedValue(null);

    await expect(svc.findById('bad', PROP)).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 9. EVENT-DRIVEN: RESERVATION CREATED
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — onReservationCreated', () => {
  it('queues email when guest has email', async () => {
    const { svc, prisma, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: 'log-rc-1' });

    await svc.onReservationCreated({
      propertyId: PROP,
      reservationId: 'res-1',
      confirmationNumber: 'RES-100',
      guestName: 'John Doe',
      guestEmail: 'john@test.com',
      arrivalDate: '2026-04-01',
      departureDate: '2026-04-05',
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channel: 'email',
          templateKey: 'booking_confirmation',
          recipientEmail: 'john@test.com',
          triggeredBy: 'reservation_created',
        }),
      }),
    );
    expect(queue.enqueue).toHaveBeenCalled();
  });

  it('queues SMS when guest has phone', async () => {
    const { svc, prisma, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: 'log-rc-2' });

    await svc.onReservationCreated({
      propertyId: PROP,
      reservationId: 'res-2',
      confirmationNumber: 'RES-101',
      guestName: 'Jane Smith',
      guestPhone: '+1234567890',
      arrivalDate: '2026-04-01',
      departureDate: '2026-04-05',
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channel: 'sms',
          templateKey: 'booking_confirmation',
          recipientPhone: '+1234567890',
        }),
      }),
    );
  });

  it('queues both email and SMS when guest has both', async () => {
    const { svc, prisma, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: 'log-rc-3' });

    await svc.onReservationCreated({
      propertyId: PROP,
      reservationId: 'res-3',
      confirmationNumber: 'RES-102',
      guestName: 'Both Channels',
      guestEmail: 'both@test.com',
      guestPhone: '+9876543210',
      arrivalDate: '2026-04-01',
      departureDate: '2026-04-05',
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledTimes(2);
    expect(queue.enqueue).toHaveBeenCalledTimes(2);
  });

  it('does nothing when guest has no email or phone', async () => {
    const { svc, prisma, queue } = makeService();

    await svc.onReservationCreated({
      propertyId: PROP,
      reservationId: 'res-4',
      confirmationNumber: 'RES-103',
      guestName: 'No Contact',
      arrivalDate: '2026-04-01',
      departureDate: '2026-04-05',
    });

    expect(prisma.notificationLog.create).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════════════════
// 10. EVENT-DRIVEN: RESERVATION CANCELLED
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — onReservationCancelled', () => {
  it('queues cancellation email', async () => {
    const { svc, prisma, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: 'log-can' });

    await svc.onReservationCancelled({
      propertyId: PROP,
      reservationId: 'res-5',
      confirmationNumber: 'RES-200',
      guestName: 'Cancelled Guest',
      guestEmail: 'cancel@test.com',
      arrivalDate: '2026-05-01',
      departureDate: '2026-05-03',
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          templateKey: 'cancellation',
          triggeredBy: 'reservation_cancelled',
        }),
      }),
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 11. EVENT-DRIVEN: CHECK-IN
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — onCheckIn', () => {
  it('queues check-in welcome email', async () => {
    const { svc, prisma, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: 'log-ci' });

    await svc.onCheckIn({
      propertyId: PROP,
      reservationId: 'res-6',
      confirmationNumber: 'RES-300',
      guestName: 'Checked In Guest',
      guestEmail: 'checkin@test.com',
      departureDate: '2026-06-05',
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          templateKey: 'checkin_welcome',
          triggeredBy: 'check_in',
        }),
      }),
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 12. EVENT-DRIVEN: CHECK-OUT
// ═══════════════════════════════════════════════════════════
describe('NotificationsService — onCheckOut', () => {
  it('queues check-out receipt email', async () => {
    const { svc, prisma, queue } = makeService();
    prisma.notificationLog.create.mockResolvedValue({ id: 'log-co' });

    await svc.onCheckOut({
      propertyId: PROP,
      reservationId: 'res-7',
      confirmationNumber: 'RES-400',
      guestName: 'Checked Out Guest',
      guestEmail: 'checkout@test.com',
      arrivalDate: '2026-06-01',
      departureDate: '2026-06-05',
      totalAmount: 1200,
    });

    expect(prisma.notificationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          templateKey: 'checkout_receipt',
          triggeredBy: 'check_out',
        }),
      }),
    );
  });
});
