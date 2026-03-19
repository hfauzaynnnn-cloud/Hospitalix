import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitterModule, EventEmitter2 } from '@nestjs/event-emitter';
import { ChannelJobProducer } from '../jobs/channel-job.producer';
import { ChannelJobConsumer, ChannelJob } from '../jobs/channel-job.consumer';
import { ChannelSyncTriggerService } from '../jobs/channel-sync-trigger.service';
import { AriDebounceService } from '../jobs/ari-debounce.service';
import { BookingImportService } from '../booking-import.service';
import { ChannelAdapterRegistry } from '../adapters/channel-adapter.registry';
import { ChannelsService } from '../channels.service';
import { ChannelReconciliationService } from '../channel-reconciliation.service';
import { WebhookController } from '../webhook.controller';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { QueueService } from '../../queue/queue.service';
import { AriPushService } from '../ari-push.service';
import { ReservationsService } from '../../reservations/reservations.service';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { AvailabilityService } from '../../availability/availability.service';

describe('Channel Flow (Integration)', () => {
  let module: TestingModule;
  let eventEmitter: EventEmitter2;
  let triggerService: ChannelSyncTriggerService;
  let ariDebounce: AriDebounceService;
  let jobConsumer: ChannelJobConsumer;
  let jobProducer: ChannelJobProducer;
  let webhookController: WebhookController;
  let reconciliationService: ChannelReconciliationService;
  
  let prisma: any;
  let audit: any;
  let queueService: any;
  let reservationsService: any;
  let adapterRegistry: any;

  // Track enqueued jobs to process them manually mimicking BullMQ Worker
  const enqueuedJobs: any[] = [];

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      channel: {
        findFirst: jest.fn().mockResolvedValue({ id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', status: 'ACTIVE', webhookSecret: 'secret123' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', status: 'ACTIVE', webhookSecret: 'secret123' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', status: 'ACTIVE' }]),
      },
      channelRoomMapping: {
        findMany: jest.fn().mockResolvedValue([{ channelId: 'ch-1', roomTypeId: 'rt-1', externalRoomId: 'ext-room-1', pushAri: true }]),
        findUnique: jest.fn().mockResolvedValue({ channelId: 'ch-1', roomTypeId: 'rt-1', externalRoomId: 'ext-room-1' }),
      },
      channelRatePlanMapping: {
        findMany: jest.fn().mockResolvedValue([{ channelId: 'ch-1', ratePlanId: 'rp-1', externalRatePlanId: 'ext-rp-1', pushAri: true }]),
        findUnique: jest.fn().mockResolvedValue({ channelId: 'ch-1', ratePlanId: 'rp-1', externalRatePlanId: 'ext-rp-1' }),
      },
      channelSyncLog: {
        create: jest.fn().mockResolvedValue({ id: 'log-uuid' }),
        update: jest.fn().mockResolvedValue({ id: 'log-uuid' }),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      channelRawPayload: {
        create: jest.fn().mockResolvedValue({ id: 'payload-uuid' }),
        update: jest.fn().mockResolvedValue({ id: 'payload-uuid' }),
        findUnique: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      reservation: {
        create: jest.fn().mockResolvedValue({ id: 'res-uuid', status: 'confirmed' }),
        count: jest.fn().mockResolvedValue(0),
      },
      roomType: { count: jest.fn().mockResolvedValue(0) },
      ratePlan: { count: jest.fn().mockResolvedValue(0) },
      backgroundJobLog: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    audit = { recordEvent: jest.fn() };

    queueService = {
      enqueue: jest.fn().mockImplementation(async (args) => {
        enqueuedJobs.push(args);
      })
    };

    reservationsService = {
      createReservation: jest.fn().mockResolvedValue({ id: 'res-uuid', status: 'confirmed' })
    };

    adapterRegistry = {
      resolve: jest.fn().mockReturnValue({
        parseWebhookPayload: jest.fn().mockReturnValue({
          externalBookingId: 'BK-123',
          guest: { firstName: 'Tester', lastName: 'User' },
          rooms: [{ externalRoomId: 'ext-room-1', adults: 2, children: 0 }],
          arrivalDate: '2026-05-01',
          departureDate: '2026-05-03',
        }),
        fetchReservations: jest.fn().mockResolvedValue([]),
        acknowledgeReservation: jest.fn().mockResolvedValue(true),
        pushAvailability: jest.fn().mockResolvedValue({ success: true }),
        pushRates: jest.fn().mockResolvedValue({ success: true }),
        pushRestrictions: jest.fn().mockResolvedValue({ success: true }),
      })
    };

    // Replace the real Rates/Avail services that are injected into AriPushService
    const mockAvailability = { getAvailability: jest.fn().mockResolvedValue([{ date: '2026-05-01', available: 5 }]) };
    const mockRates = { calculateRate: jest.fn().mockResolvedValue({ amount: 100 }) };
    const mockRestrictions = { getRestrictions: jest.fn().mockResolvedValue([]) };

    module = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        ChannelSyncTriggerService,
        AriDebounceService,
        ChannelJobProducer,
        ChannelJobConsumer,
        BookingImportService,
        ChannelsService,
        ChannelReconciliationService,
        WebhookController,
        {
          provide: AriPushService,
          useFactory: (p, a, cs) => new AriPushService(p, a, mockAvailability as any, mockRates as any, mockRestrictions as any, cs, adapterRegistry),
          inject: [PrismaService, AuditService, ChannelsService]
        },
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
        { provide: QueueService, useValue: queueService },
        { provide: ReservationsService, useValue: reservationsService },
        { provide: ChannelAdapterRegistry, useValue: adapterRegistry },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(null) } },
        { provide: AvailabilityService, useValue: mockAvailability },
      ]
    }).compile();

    eventEmitter = module.get<EventEmitter2>(EventEmitter2);
    triggerService = module.get<ChannelSyncTriggerService>(ChannelSyncTriggerService);
    ariDebounce = module.get<AriDebounceService>(AriDebounceService);
    jobConsumer = module.get<ChannelJobConsumer>(ChannelJobConsumer);
    jobProducer = module.get<ChannelJobProducer>(ChannelJobProducer);
    webhookController = module.get<WebhookController>(WebhookController);
    reconciliationService = module.get<ChannelReconciliationService>(ChannelReconciliationService);

    enqueuedJobs.length = 0;
  });

  afterEach(async () => {
    if (module) {
      await module.close();
    }
    jest.clearAllMocks();
  });

  it('Flow 1: Local reservation triggers ARI enqueue and consumer processes it', async () => {
    // 1. Simulate what happens when a reservation is created:
    //    The domain service (ReservationsService) calls ariDebounce.scheduleAriPush() directly.
    //    The debounce service then fires onAriDataChanged after its timer expires.
    ariDebounce.scheduleAriPush('prop-1', 'availability_change', '2026-05-01', '2026-05-03');

    // 2. Wait for the debounce timer to fire and the async flush to complete.
    //    ConfigService mock returns null → parseInt(null,10) = NaN → setTimeout(fn,0)
    //    So the timer fires immediately, but we need to wait for the async flush.
    await new Promise(r => setTimeout(r, 100));

    // 3. Verify job was enqueued
    expect(enqueuedJobs.length).toBeGreaterThanOrEqual(1);
    const ariJob = enqueuedJobs.find(j => j.jobName === 'channel.ari-push');
    expect(ariJob).toBeDefined();

    // 4. Manually process the enqueued job using the Consumer
    const jobData: ChannelJob = {
      name: ariJob.jobName,
      data: ariJob.payload,
      attemptsMade: 0,
      id: 'bullmq-job-1'
    };

    const result = await jobConsumer.handleJob(jobData);
    expect(result.success).toBe(true);
    
    // Validate Sync Log progression
    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PROCESSING' }) })
    );
    expect(prisma.channelSyncLog.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'COMPLETED' }) })
    );
  });

  it('Flow 2: Webhook import successfully creates reservation and respects idempotency', async () => {
    // 1. OTA sends a webhook payload
    const rawPayload = { someField: 'data', reservation: { id: 'BK-123' } };
    
    // Channels setup (resolveInternalRoomTypeId uses findMany from ChannelRoomMapping)
    const webhookResponse = await webhookController.handleWebhook(
      'BOOKING_COM',
      'prop-1',
      'secret123',
      rawPayload
    );

    expect(webhookResponse.status).toBe('imported');
    expect(webhookResponse.reservationId).toBe('res-uuid');
    expect(reservationsService.createReservation).toHaveBeenCalled();
    expect(prisma.channelRawPayload.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'IMPORTED' }) })
    );

    // 2. OTA sends EXACT duplicate
    // We simulate idempotency locally:
    prisma.channelRawPayload.findUnique.mockResolvedValueOnce({
      id: 'payload-uuid',
      status: 'IMPORTED',
      reservationId: 'res-uuid'
    });

    reservationsService.createReservation.mockClear();

    const duplicateResponse = await webhookController.handleWebhook(
      'BOOKING_COM',
      'prop-1',
      'secret123',
      rawPayload
    );

    expect(duplicateResponse.status).toBe('duplicate');
    expect(reservationsService.createReservation).not.toHaveBeenCalled();
  });

  it('Flow 3: Reconciliation detects correct stats and recovery re-enqueues dead-letters', async () => {
    // Stale sync + Failed logs
    prisma.channel.findFirst.mockResolvedValue({
      id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', status: 'ACTIVE', lastSyncAt: new Date(Date.now() - 48 * 3600000)
    });
    prisma.channelSyncLog.count.mockResolvedValue(1); // 1 failed sync log
    prisma.backgroundJobLog.findMany.mockResolvedValue([
      { id: 'bj-1', channelCode: 'BOOKING_COM', jobName: 'channel.ari-push', jobId: 'ari-push:ch-1:2026-05-01:2026-05-02:manual', status: 'DEAD_LETTER' }
    ]);

    const summary = await reconciliationService.getHealthSummary('prop-1', 'ch-1');
    expect(summary.isHealthy).toBe(false);
    expect(summary.staleAriSyncs.isStale).toBe(true);

    const recoveryResult = await reconciliationService.recoverDeadLetterJobs('prop-1', 'ch-1');
    expect(recoveryResult.deadLetterJobsRequeued).toBe(1);
    
    // Check if recovery correctly dispatched to job queue via producer
    expect(enqueuedJobs.length).toBe(1);
    expect(enqueuedJobs[0].jobName).toBe('channel.ari-push');
    expect(prisma.backgroundJobLog.update).toHaveBeenCalled();
  });
});
