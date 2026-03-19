import { ChannelJobProducer } from '../jobs/channel-job.producer';
import { ChannelJobConsumer, ChannelJob } from '../jobs/channel-job.consumer';
import { ChannelSyncTriggerService } from '../jobs/channel-sync-trigger.service';
import { CHANNEL_JOB_NAMES, CHANNEL_JOB_DEFAULTS } from '../jobs/channel-job.types';

// ── Mock factories ──────────────────────────────────────────

function makePrisma(): any {
  return {
    channelSyncLog: {
      create: jest.fn().mockResolvedValue({ id: 'sync-1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    channel: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

function makeQueueService(): any {
  return { enqueue: jest.fn().mockResolvedValue(undefined) };
}

function makeAudit(): any {
  return { recordEvent: jest.fn().mockResolvedValue(undefined) };
}

function makeAdapterRegistry(adapter: any = null): any {
  return { resolve: jest.fn().mockReturnValue(adapter) };
}

function makeAriPush(): any {
  return {
    pushAriToChannel: jest.fn().mockResolvedValue({
      availability: { success: true },
      rates: { success: true },
      restrictions: { success: true },
    }),
  };
}

function makeBookingImport(): any {
  return {
    importBooking: jest.fn().mockResolvedValue({ status: 'imported', reservationId: 'res-1' }),
  };
}

// =============================================================
// 1. ChannelJobProducer
// =============================================================

describe('ChannelJobProducer', () => {
  let prisma: any;
  let queue: any;
  let producer: ChannelJobProducer;

  beforeEach(() => {
    prisma = makePrisma();
    queue = makeQueueService();
    producer = new ChannelJobProducer(queue, prisma);
  });

  it('enqueues ARI push job with sync log', async () => {
    const syncLogId = await producer.enqueueAriPush({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      startDate: '2026-06-01',
      endDate: '2026-06-03',
      trigger: 'rate_change',
    });

    expect(syncLogId).toBe('sync-1');

    // Sync log created in PENDING
    expect(prisma.channelSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channelId: 'ch-1',
          direction: 'PUSH',
          syncType: 'full_ari',
          status: 'PENDING',
        }),
      }),
    );

    // Job enqueued with correct queue and backoff
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        queue: 'channel-sync',
        jobName: CHANNEL_JOB_NAMES.ARI_PUSH,
        propertyId: 'prop-1',
        payload: expect.objectContaining({
          channelId: 'ch-1',
          channelCode: 'BOOKING_COM',
          trigger: 'rate_change',
          syncLogId: 'sync-1',
        }),
        options: expect.objectContaining({
          attempts: CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS,
          backoff: expect.objectContaining({
            type: 'exponential',
            delay: CHANNEL_JOB_DEFAULTS.BACKOFF_DELAY_MS,
          }),
        }),
      }),
    );
  });

  it('enqueues booking poll job with sync log', async () => {
    const syncLogId = await producer.enqueueBookingPoll({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      credentials: { username: 'u', password: 'p' },
      windowStartDate: '2026-06-01',
      windowEndDate: '2026-06-07',
    });

    expect(syncLogId).toBe('sync-1');
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        jobName: CHANNEL_JOB_NAMES.BOOKING_POLL,
      }),
    );
  });

  it('enqueues reservation ack job with sync log', async () => {
    const syncLogId = await producer.enqueueReservationAck({
      channelId: 'ch-1',
      propertyId: 'prop-1',
      channelCode: 'BOOKING_COM',
      externalBookingId: 'BDC-12345',
      credentials: { username: 'u', password: 'p' },
    });

    expect(syncLogId).toBe('sync-1');
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        jobName: CHANNEL_JOB_NAMES.RESERVATION_ACK,
        idempotencyKey: 'res-ack:BOOKING_COM:BDC-12345',
      }),
    );
  });
});

// =============================================================
// 2. ChannelJobConsumer — ARI Push
// =============================================================

describe('ChannelJobConsumer — ARI Push', () => {
  let prisma: any;
  let audit: any;
  let ariPush: any;
  let consumer: ChannelJobConsumer;

  beforeEach(() => {
    prisma = makePrisma();
    audit = makeAudit();
    ariPush = makeAriPush();
    consumer = new ChannelJobConsumer(
      prisma, audit, makeAdapterRegistry(), ariPush, makeBookingImport(),
    );
  });

  it('dispatches ARI push and updates sync log to COMPLETED', async () => {
    const job: ChannelJob = {
      name: CHANNEL_JOB_NAMES.ARI_PUSH,
      data: {
        channelId: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        trigger: 'rate_change',
        syncLogId: 'sync-1',
      },
      attemptsMade: 0,
    };

    const result = await consumer.handleJob(job);

    expect(result.success).toBe(true);
    expect(ariPush.pushAriToChannel).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'ch-1',
        channelCode: 'BOOKING_COM',
      }),
    );

    // Sync log transitions: PENDING → PROCESSING → COMPLETED
    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sync-1' },
        data: expect.objectContaining({ status: 'PROCESSING' }),
      }),
    );
    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sync-1' },
        data: expect.objectContaining({ status: 'COMPLETED' }),
      }),
    );

    // Audit logged
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_JOB_ARI_PUSH_COMPLETED',
      }),
    );
  });

  it('retries on adapter failure and updates sync log to FAILED', async () => {
    ariPush.pushAriToChannel.mockRejectedValue(new Error('Network timeout'));

    const job: ChannelJob = {
      name: CHANNEL_JOB_NAMES.ARI_PUSH,
      data: {
        channelId: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        trigger: 'manual',
        syncLogId: 'sync-1',
      },
      attemptsMade: 1, // not last attempt yet
    };

    await expect(consumer.handleJob(job)).rejects.toThrow('Network timeout');

    // Sync log updated to FAILED (without [DEAD_LETTER] prefix, since attempts < max)
    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED', errorMessage: 'Network timeout' }),
      }),
    );
  });

  it('moves to dead letter after max attempts', async () => {
    ariPush.pushAriToChannel.mockRejectedValue(new Error('Permanent failure'));

    const job: ChannelJob = {
      name: CHANNEL_JOB_NAMES.ARI_PUSH,
      data: {
        channelId: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        trigger: 'manual',
        syncLogId: 'sync-1',
      },
      attemptsMade: CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS - 1, // last attempt
    };

    await expect(consumer.handleJob(job)).rejects.toThrow('Permanent failure');

    // Sync log updated to FAILED with [DEAD_LETTER] prefix
    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED', errorMessage: '[DEAD_LETTER] Permanent failure' }),
      }),
    );
  });

  it('handles partial ARI push failure', async () => {
    ariPush.pushAriToChannel.mockResolvedValue({
      availability: { success: true },
      rates: { success: false, errorMessage: 'Rate push rejected' },
      restrictions: { success: true },
    });

    const job: ChannelJob = {
      name: CHANNEL_JOB_NAMES.ARI_PUSH,
      data: {
        channelId: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        trigger: 'manual',
        syncLogId: 'sync-1',
      },
      attemptsMade: 0,
    };

    const result = await consumer.handleJob(job);

    expect(result.success).toBe(false);
    expect(result.error).toContain('rates: Rate push rejected');
  });
});

// =============================================================
// 3. ChannelJobConsumer — Booking Poll
// =============================================================

describe('ChannelJobConsumer — Booking Poll', () => {
  it('resolves adapter, polls reservations, and imports them', async () => {
    const prisma = makePrisma();
    const audit = makeAudit();
    const bookingImport = makeBookingImport();
    const mockAdapter = {
      channelCode: 'BOOKING_COM',
      fetchReservations: jest.fn().mockResolvedValue([
        {
          externalBookingId: 'BDC-001',
          channelCode: 'BOOKING_COM',
          guest: { firstName: 'A', lastName: 'B' },
          rooms: [{ externalRoomId: 'r-1', adults: 2, children: 0, dailyRates: [] }],
          arrivalDate: '2026-07-01',
          departureDate: '2026-07-03',
          totalAmount: 400,
          currency: 'USD',
        },
      ]),
    };
    const registry = makeAdapterRegistry(mockAdapter);

    const consumer = new ChannelJobConsumer(
      prisma, audit, registry, makeAriPush(), bookingImport,
    );

    const job: ChannelJob = {
      name: CHANNEL_JOB_NAMES.BOOKING_POLL,
      data: {
        channelId: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
        credentials: { username: 'u', password: 'p' },
        windowStartDate: '2026-07-01',
        windowEndDate: '2026-07-07',
        syncLogId: 'sync-2',
      },
      attemptsMade: 0,
    };

    const result = await consumer.handleJob(job);

    expect(result.success).toBe(true);
    expect(mockAdapter.fetchReservations).toHaveBeenCalled();
    expect(bookingImport.importBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
      }),
    );

    // Sync log → COMPLETED
    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'COMPLETED' }),
      }),
    );

    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_JOB_BOOKING_POLL_COMPLETED',
      }),
    );
  });

  it('returns failure when no adapter registered', async () => {
    const prisma = makePrisma();
    const registry = makeAdapterRegistry(null);
    const consumer = new ChannelJobConsumer(
      prisma, makeAudit(), registry, makeAriPush(), makeBookingImport(),
    );

    const job: ChannelJob = {
      name: CHANNEL_JOB_NAMES.BOOKING_POLL,
      data: {
        channelId: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'UNKNOWN',
        credentials: {},
        windowStartDate: '2026-07-01',
        windowEndDate: '2026-07-07',
        syncLogId: 'sync-3',
      },
      attemptsMade: 0,
    };

    const result = await consumer.handleJob(job);
    expect(result.success).toBe(false);
    expect(result.error).toContain('No adapter registered');
  });
});

// =============================================================
// 4. ChannelJobConsumer — Reservation Ack
// =============================================================

describe('ChannelJobConsumer — Reservation Ack', () => {
  it('dispatches acknowledgement through adapter', async () => {
    const prisma = makePrisma();
    const audit = makeAudit();
    const mockAdapter = {
      channelCode: 'BOOKING_COM',
      acknowledgeReservation: jest.fn().mockResolvedValue(undefined),
    };
    const registry = makeAdapterRegistry(mockAdapter);

    const consumer = new ChannelJobConsumer(
      prisma, audit, registry, makeAriPush(), makeBookingImport(),
    );

    const job: ChannelJob = {
      name: CHANNEL_JOB_NAMES.RESERVATION_ACK,
      data: {
        channelId: 'ch-1',
        propertyId: 'prop-1',
        channelCode: 'BOOKING_COM',
        externalBookingId: 'BDC-99999',
        credentials: { username: 'u', password: 'p' },
        syncLogId: 'sync-4',
      },
      attemptsMade: 0,
    };

    const result = await consumer.handleJob(job);

    expect(result.success).toBe(true);
    expect(mockAdapter.acknowledgeReservation).toHaveBeenCalledWith(
      { username: 'u', password: 'p' },
      'BDC-99999',
    );

    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'COMPLETED' }),
      }),
    );

    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_JOB_RESERVATION_ACK_COMPLETED',
        afterState: expect.objectContaining({ externalBookingId: 'BDC-99999' }),
      }),
    );
  });
});

// =============================================================
// 5. ChannelSyncTriggerService
// =============================================================

describe('ChannelSyncTriggerService', () => {
  let prisma: any;
  let producer: any;
  let trigger: ChannelSyncTriggerService;

  beforeEach(() => {
    prisma = makePrisma();
    producer = { enqueueAriPush: jest.fn().mockResolvedValue('sync-trigger-1') };
    trigger = new ChannelSyncTriggerService(prisma, producer);
  });

  it('enqueues ARI push for all active channels on rate change', async () => {
    prisma.channel.findMany.mockResolvedValue([
      { id: 'ch-1', channelCode: 'BOOKING_COM' },
      { id: 'ch-2', channelCode: 'EXPEDIA' },
    ]);

    const ids = await trigger.onAriDataChanged({
      propertyId: 'prop-1',
      trigger: 'rate_change',
      startDate: '2026-06-01',
      endDate: '2026-06-03',
    });

    expect(ids).toHaveLength(2);
    expect(producer.enqueueAriPush).toHaveBeenCalledTimes(2);
    expect(producer.enqueueAriPush).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'ch-1',
        channelCode: 'BOOKING_COM',
        trigger: 'rate_change',
      }),
    );
    expect(producer.enqueueAriPush).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'ch-2',
        channelCode: 'EXPEDIA',
        trigger: 'rate_change',
      }),
    );
  });

  it('enqueues jobs for availability_change trigger', async () => {
    prisma.channel.findMany.mockResolvedValue([
      { id: 'ch-1', channelCode: 'BOOKING_COM' },
    ]);

    const ids = await trigger.onAriDataChanged({
      propertyId: 'prop-1',
      trigger: 'availability_change',
      startDate: '2026-06-01',
      endDate: '2026-06-01',
    });

    expect(ids).toHaveLength(1);
    expect(producer.enqueueAriPush).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: 'availability_change' }),
    );
  });

  it('enqueues jobs for restriction_change trigger', async () => {
    prisma.channel.findMany.mockResolvedValue([
      { id: 'ch-1', channelCode: 'BOOKING_COM' },
    ]);

    const ids = await trigger.onAriDataChanged({
      propertyId: 'prop-1',
      trigger: 'restriction_change',
      startDate: '2026-06-01',
      endDate: '2026-06-05',
    });

    expect(ids).toHaveLength(1);
  });

  it('returns empty when no active channels exist', async () => {
    prisma.channel.findMany.mockResolvedValue([]);

    const ids = await trigger.onAriDataChanged({
      propertyId: 'prop-1',
      trigger: 'rate_change',
      startDate: '2026-06-01',
      endDate: '2026-06-03',
    });

    expect(ids).toHaveLength(0);
    expect(producer.enqueueAriPush).not.toHaveBeenCalled();
  });

  it('continues enqueueing even if one channel fails', async () => {
    prisma.channel.findMany.mockResolvedValue([
      { id: 'ch-1', channelCode: 'BOOKING_COM' },
      { id: 'ch-2', channelCode: 'EXPEDIA' },
    ]);
    producer.enqueueAriPush
      .mockResolvedValueOnce('sync-ok')
      .mockRejectedValueOnce(new Error('Redis down'));

    const ids = await trigger.onAriDataChanged({
      propertyId: 'prop-1',
      trigger: 'rate_change',
      startDate: '2026-06-01',
      endDate: '2026-06-03',
    });

    // First succeeded, second failed but didn't crash
    expect(ids).toHaveLength(1);
    expect(producer.enqueueAriPush).toHaveBeenCalledTimes(2);
  });
});

// =============================================================
// 6. Unknown job name handling
// =============================================================

describe('ChannelJobConsumer — Unknown job', () => {
  it('returns failure for unknown job name', async () => {
    const consumer = new ChannelJobConsumer(
      makePrisma(), makeAudit(), makeAdapterRegistry(), makeAriPush(), makeBookingImport(),
    );

    const result = await consumer.handleJob({
      name: 'channel.unknown-job',
      data: {},
      attemptsMade: 0,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Unknown job');
  });
});

// =============================================================
// 7. Sync log status transitions
// =============================================================

describe('Sync log status transitions', () => {
  it('transitions PENDING → PROCESSING → COMPLETED on success', async () => {
    const prisma = makePrisma();
    const consumer = new ChannelJobConsumer(
      prisma, makeAudit(), makeAdapterRegistry(), makeAriPush(), makeBookingImport(),
    );

    await consumer.handleJob({
      name: CHANNEL_JOB_NAMES.ARI_PUSH,
      data: {
        channelId: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM',
        startDate: '2026-06-01', endDate: '2026-06-02', trigger: 'manual', syncLogId: 'sl-1',
      },
      attemptsMade: 0,
    });

    const updateCalls = prisma.channelSyncLog.update.mock.calls;
    const statuses = updateCalls.map((c: any) => c[0].data.status).filter(Boolean);
    expect(statuses).toEqual(['PROCESSING', 'COMPLETED']);
  });

  it('transitions PENDING → PROCESSING → FAILED on retryable error', async () => {
    const prisma = makePrisma();
    const ariPush = makeAriPush();
    ariPush.pushAriToChannel.mockRejectedValue(new Error('Timeout'));

    const consumer = new ChannelJobConsumer(
      prisma, makeAudit(), makeAdapterRegistry(), ariPush, makeBookingImport(),
    );

    await expect(consumer.handleJob({
      name: CHANNEL_JOB_NAMES.ARI_PUSH,
      data: {
        channelId: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM',
        startDate: '2026-06-01', endDate: '2026-06-02', trigger: 'manual', syncLogId: 'sl-2',
      },
      attemptsMade: 0,
    })).rejects.toThrow();

    const updateCalls = prisma.channelSyncLog.update.mock.calls;
    const statuses = updateCalls.map((c: any) => c[0].data.status).filter(Boolean);
    expect(statuses).toEqual(['PROCESSING', 'FAILED']);
  });

  it('transitions PENDING → PROCESSING → FAILED [DEAD_LETTER] on last attempt', async () => {
    const prisma = makePrisma();
    const ariPush = makeAriPush();
    ariPush.pushAriToChannel.mockRejectedValue(new Error('Fatal'));

    const consumer = new ChannelJobConsumer(
      prisma, makeAudit(), makeAdapterRegistry(), ariPush, makeBookingImport(),
    );

    await expect(consumer.handleJob({
      name: CHANNEL_JOB_NAMES.ARI_PUSH,
      data: {
        channelId: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM',
        startDate: '2026-06-01', endDate: '2026-06-02', trigger: 'manual', syncLogId: 'sl-3',
      },
      attemptsMade: CHANNEL_JOB_DEFAULTS.MAX_ATTEMPTS - 1,
    })).rejects.toThrow();

    const updateCalls = prisma.channelSyncLog.update.mock.calls;
    const statuses = updateCalls.map((c: any) => c[0].data.status).filter(Boolean);
    expect(statuses).toEqual(['PROCESSING', 'FAILED']);
    // Verify the error message has [DEAD_LETTER] prefix
    const errorMessages = updateCalls.map((c: any) => c[0].data.errorMessage).filter(Boolean);
    expect(errorMessages[0]).toMatch(/^\[DEAD_LETTER\]/);
  });
});
