import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ChannelSchedulerService } from '../jobs/channel-scheduler.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { ChannelJobProducer } from '../jobs/channel-job.producer';
import { ChannelSyncTriggerService } from '../jobs/channel-sync-trigger.service';
import { ChannelReconciliationService } from '../channel-reconciliation.service';

function makePrisma() {
  return {
    channel: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

function makeConfig(overrides: Record<string, string> = {}) {
  return {
    get: jest.fn((key: string, defaultValue?: string) => overrides[key] ?? defaultValue ?? null),
  };
}

function makeAudit() {
  return { recordEvent: jest.fn().mockResolvedValue(true) };
}

function makeJobProducer() {
  return {
    enqueueBookingPoll: jest.fn().mockResolvedValue('sync-log-1'),
    enqueueAriPush: jest.fn().mockResolvedValue('sync-log-2'),
    enqueueReservationAck: jest.fn().mockResolvedValue('sync-log-3'),
  };
}

function makeSyncTrigger() {
  return {
    onAriDataChanged: jest.fn().mockResolvedValue(['job-1', 'job-2']),
  };
}

function makeReconciliation() {
  return {
    getHealthSummary: jest.fn().mockResolvedValue({
      channelId: 'ch-1',
      staleAriSyncs: { isStale: true, lastSyncAt: null, hoursSinceLastSync: 48 },
      failedSyncLogsCount: 1,
      failedPayloadsCount: 0,
      duplicatePayloadsCount: 0,
      missingBookingsCount: 0,
      unacknowledgedReservationsCount: 0,
      unmappedRoomsCount: 0,
      unmappedRatePlansCount: 0,
      isHealthy: false,
    }),
    recoverFailedSyncs: jest.fn().mockResolvedValue({ syncLogsRequeued: 1, payloadsRequeued: 0, deadLetterJobsRequeued: 0 }),
    recoverDeadLetterJobs: jest.fn().mockResolvedValue({ syncLogsRequeued: 0, payloadsRequeued: 0, deadLetterJobsRequeued: 1 }),
  };
}

const ACTIVE_CHANNELS = [
  { id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', credentialsEncrypted: '{"apiKey":"key1"}' },
  { id: 'ch-2', propertyId: 'prop-1', channelCode: 'EXPEDIA', credentialsEncrypted: '{"apiKey":"key2"}' },
];

const STALE_CHANNELS = [
  { id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', lastSyncAt: new Date(Date.now() - 48 * 3600000) },
  { id: 'ch-3', propertyId: 'prop-2', channelCode: 'AGODA', lastSyncAt: null },
];

describe('ChannelSchedulerService', () => {
  let service: ChannelSchedulerService;
  let prisma: any;
  let audit: any;
  let config: any;
  let jobProducer: any;
  let syncTrigger: any;
  let reconciliation: any;

  beforeEach(async () => {
    prisma = makePrisma();
    audit = makeAudit();
    config = makeConfig();
    jobProducer = makeJobProducer();
    syncTrigger = makeSyncTrigger();
    reconciliation = makeReconciliation();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChannelSchedulerService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
        { provide: ConfigService, useValue: config },
        { provide: ChannelJobProducer, useValue: jobProducer },
        { provide: ChannelSyncTriggerService, useValue: syncTrigger },
        { provide: ChannelReconciliationService, useValue: reconciliation },
      ],
    }).compile();

    service = module.get<ChannelSchedulerService>(ChannelSchedulerService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ── 1. Booking Poll ──────────────────────────────────────────

  describe('runBookingPoll', () => {
    it('polls all active channels with credentials', async () => {
      prisma.channel.findMany.mockResolvedValue(ACTIVE_CHANNELS);

      const result = await service.runBookingPoll();

      expect(result.channelsPolled).toBe(2);
      expect(result.errors).toBe(0);
      expect(jobProducer.enqueueBookingPoll).toHaveBeenCalledTimes(2);

      // Verify first call has correct structure
      const firstCall = jobProducer.enqueueBookingPoll.mock.calls[0][0];
      expect(firstCall.channelId).toBe('ch-1');
      expect(firstCall.propertyId).toBe('prop-1');
      expect(firstCall.channelCode).toBe('BOOKING_COM');
      expect(firstCall.credentials).toEqual({ apiKey: 'key1' });
      expect(firstCall.windowStartDate).toBeDefined();
      expect(firstCall.windowEndDate).toBeDefined();
    });

    it('only queries active channels with credentials', async () => {
      prisma.channel.findMany.mockResolvedValue([]);

      const result = await service.runBookingPoll();

      expect(result.channelsPolled).toBe(0);
      expect(prisma.channel.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'ACTIVE', credentialsEncrypted: { not: null } },
        }),
      );
    });

    it('continues polling remaining channels when one fails', async () => {
      prisma.channel.findMany.mockResolvedValue(ACTIVE_CHANNELS);
      jobProducer.enqueueBookingPoll
        .mockRejectedValueOnce(new Error('Redis down'))
        .mockResolvedValueOnce('sync-2');

      const result = await service.runBookingPoll();

      expect(result.channelsPolled).toBe(1);
      expect(result.errors).toBe(1);
      expect(jobProducer.enqueueBookingPoll).toHaveBeenCalledTimes(2);
    });

    it('creates audit event when channels are polled', async () => {
      prisma.channel.findMany.mockResolvedValue(ACTIVE_CHANNELS);

      await service.runBookingPoll();

      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'system',
          action: 'SCHEDULED_BOOKING_POLL',
          afterState: expect.objectContaining({ channelsPolled: 2, errors: 0 }),
        }),
      );
    });

    it('does not create audit event when no channels polled', async () => {
      prisma.channel.findMany.mockResolvedValue([]);

      await service.runBookingPoll();

      expect(audit.recordEvent).not.toHaveBeenCalled();
    });

    it('skips if previous poll is still running (overlap guard)', async () => {
      prisma.channel.findMany.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(ACTIVE_CHANNELS), 200)),
      );

      // Start first run (won't finish for 200ms)
      const run1 = service.runBookingPoll();

      // Immediately try a second run
      const run2 = service.runBookingPoll();

      const [result1, result2] = await Promise.all([run1, run2]);

      // Second run should be skipped
      expect(result2.channelsPolled).toBe(0);
      // First run should complete normally
      expect(result1.channelsPolled).toBe(2);
    });

    it('parses credentials from encrypted JSON', async () => {
      prisma.channel.findMany.mockResolvedValue([
        { id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', credentialsEncrypted: '{"user":"u","pass":"p"}' },
      ]);

      await service.runBookingPoll();

      const call = jobProducer.enqueueBookingPoll.mock.calls[0][0];
      expect(call.credentials).toEqual({ user: 'u', pass: 'p' });
    });

    it('passes empty credentials when encrypted value is invalid JSON', async () => {
      prisma.channel.findMany.mockResolvedValue([
        { id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM', credentialsEncrypted: 'not-json' },
      ]);

      await service.runBookingPoll();

      const call = jobProducer.enqueueBookingPoll.mock.calls[0][0];
      expect(call.credentials).toEqual({});
    });
  });

  // ── 2. Full ARI Resync ──────────────────────────────────────

  describe('runFullAriResync', () => {
    it('resyncs all active channel properties', async () => {
      prisma.channel.findMany.mockResolvedValue([
        { propertyId: 'prop-1' },
        { propertyId: 'prop-2' },
      ]);

      const result = await service.runFullAriResync();

      expect(result.channelsResynced).toBe(2);
      expect(result.jobsEnqueued).toBe(4); // 2 jobs per property (from mock)
      expect(result.errors).toBe(0);
      expect(syncTrigger.onAriDataChanged).toHaveBeenCalledTimes(2);
    });

    it('passes correct date range to sync trigger', async () => {
      prisma.channel.findMany.mockResolvedValue([{ propertyId: 'prop-1' }]);

      await service.runFullAriResync();

      const call = syncTrigger.onAriDataChanged.mock.calls[0][0];
      expect(call.propertyId).toBe('prop-1');
      expect(call.trigger).toBe('manual');
      expect(call.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(call.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('continues when one property fails', async () => {
      prisma.channel.findMany.mockResolvedValue([
        { propertyId: 'prop-1' },
        { propertyId: 'prop-2' },
      ]);
      syncTrigger.onAriDataChanged
        .mockRejectedValueOnce(new Error('DB error'))
        .mockResolvedValueOnce(['job-3']);

      const result = await service.runFullAriResync();

      expect(result.channelsResynced).toBe(1);
      expect(result.jobsEnqueued).toBe(1);
      expect(result.errors).toBe(1);
    });

    it('creates audit event for resync', async () => {
      prisma.channel.findMany.mockResolvedValue([{ propertyId: 'prop-1' }]);

      await service.runFullAriResync();

      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'system',
          action: 'SCHEDULED_ARI_RESYNC',
          afterState: expect.objectContaining({ channelsResynced: 1 }),
        }),
      );
    });

    it('does nothing when no active channels exist', async () => {
      prisma.channel.findMany.mockResolvedValue([]);

      const result = await service.runFullAriResync();

      expect(result.channelsResynced).toBe(0);
      expect(syncTrigger.onAriDataChanged).not.toHaveBeenCalled();
      expect(audit.recordEvent).not.toHaveBeenCalled();
    });
  });

  // ── 3. Stale Sync Detection ─────────────────────────────────

  describe('runStaleSyncScan', () => {
    it('identifies stale channels and runs health checks', async () => {
      prisma.channel.findMany.mockResolvedValue(STALE_CHANNELS);

      const result = await service.runStaleSyncScan();

      expect(result.staleChannels).toBe(2);
      expect(result.healthChecks).toBe(2);
      expect(reconciliation.getHealthSummary).toHaveBeenCalledTimes(2);
      expect(reconciliation.getHealthSummary).toHaveBeenCalledWith('prop-1', 'ch-1');
      expect(reconciliation.getHealthSummary).toHaveBeenCalledWith('prop-2', 'ch-3');
    });

    it('queries channels with stale or null lastSyncAt', async () => {
      prisma.channel.findMany.mockResolvedValue([]);

      await service.runStaleSyncScan();

      const callArgs = prisma.channel.findMany.mock.calls[0][0];
      expect(callArgs.where.status).toBe('ACTIVE');
      expect(callArgs.where.OR).toEqual(
        expect.arrayContaining([
          { lastSyncAt: null },
          { lastSyncAt: { lt: expect.any(Date) } },
        ]),
      );
    });

    it('does NOT auto-recover when CHANNEL_AUTO_RECOVERY_ENABLED is false (default)', async () => {
      prisma.channel.findMany.mockResolvedValue(STALE_CHANNELS);

      const result = await service.runStaleSyncScan();

      expect(result.autoRecoveries).toBe(0);
      expect(reconciliation.recoverFailedSyncs).not.toHaveBeenCalled();
      expect(reconciliation.recoverDeadLetterJobs).not.toHaveBeenCalled();
    });

    it('creates audit event for stale scan', async () => {
      prisma.channel.findMany.mockResolvedValue(STALE_CHANNELS);

      await service.runStaleSyncScan();

      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'system',
          action: 'SCHEDULED_STALE_SYNC_SCAN',
          afterState: expect.objectContaining({ staleChannels: 2, healthChecks: 2 }),
        }),
      );
    });

    it('does nothing when no stale channels found', async () => {
      prisma.channel.findMany.mockResolvedValue([]);

      const result = await service.runStaleSyncScan();

      expect(result.staleChannels).toBe(0);
      expect(result.healthChecks).toBe(0);
      expect(reconciliation.getHealthSummary).not.toHaveBeenCalled();
      expect(audit.recordEvent).not.toHaveBeenCalled();
    });

    it('continues scanning when one health check fails', async () => {
      prisma.channel.findMany.mockResolvedValue(STALE_CHANNELS);
      reconciliation.getHealthSummary
        .mockRejectedValueOnce(new Error('DB error'))
        .mockResolvedValueOnce({ isHealthy: true });

      const result = await service.runStaleSyncScan();

      expect(result.staleChannels).toBe(2);
      expect(result.healthChecks).toBe(1);
      expect(result.errors).toBe(1);
    });
  });

  // ── 4. Auto-Recovery ────────────────────────────────────────

  describe('Auto-Recovery (enabled via config)', () => {
    beforeEach(async () => {
      // Rebuild service with auto-recovery enabled
      config = makeConfig({ CHANNEL_AUTO_RECOVERY_ENABLED: 'true' });
      audit = makeAudit();
      prisma = makePrisma();
      jobProducer = makeJobProducer();
      syncTrigger = makeSyncTrigger();
      reconciliation = makeReconciliation();

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          ChannelSchedulerService,
          { provide: PrismaService, useValue: prisma },
          { provide: AuditService, useValue: audit },
          { provide: ConfigService, useValue: config },
          { provide: ChannelJobProducer, useValue: jobProducer },
          { provide: ChannelSyncTriggerService, useValue: syncTrigger },
          { provide: ChannelReconciliationService, useValue: reconciliation },
        ],
      }).compile();

      service = module.get<ChannelSchedulerService>(ChannelSchedulerService);
    });

    it('auto-recovers unhealthy channels when enabled', async () => {
      prisma.channel.findMany.mockResolvedValue(STALE_CHANNELS);

      const result = await service.runStaleSyncScan();

      expect(result.autoRecoveries).toBe(2);
      expect(reconciliation.recoverFailedSyncs).toHaveBeenCalledTimes(2);
      expect(reconciliation.recoverDeadLetterJobs).toHaveBeenCalledTimes(2);
    });

    it('does not auto-recover when channel is healthy', async () => {
      prisma.channel.findMany.mockResolvedValue([STALE_CHANNELS[0]]);
      reconciliation.getHealthSummary.mockResolvedValue({
        channelId: 'ch-1',
        isHealthy: true,
        staleAriSyncs: { isStale: true, lastSyncAt: null, hoursSinceLastSync: 48 },
        failedSyncLogsCount: 0,
        failedPayloadsCount: 0,
        duplicatePayloadsCount: 0,
        missingBookingsCount: 0,
        unacknowledgedReservationsCount: 0,
        unmappedRoomsCount: 0,
        unmappedRatePlansCount: 0,
      });

      const result = await service.runStaleSyncScan();

      expect(result.autoRecoveries).toBe(0);
      expect(reconciliation.recoverFailedSyncs).not.toHaveBeenCalled();
      expect(reconciliation.recoverDeadLetterJobs).not.toHaveBeenCalled();
    });

    it('counts recovery errors separately', async () => {
      prisma.channel.findMany.mockResolvedValue([STALE_CHANNELS[0]]);
      reconciliation.recoverFailedSyncs.mockRejectedValue(new Error('Recovery DB error'));

      const result = await service.runStaleSyncScan();

      expect(result.errors).toBe(1);
      expect(result.autoRecoveries).toBe(0);
    });
  });

  // ── 5. Lifecycle / Timer Management ─────────────────────────

  describe('Lifecycle', () => {
    it('does not start timers in test environment', () => {
      const origEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'test';

      service.onModuleInit();

      // No timers should be started — verify by calling onModuleDestroy (no-op, no crash)
      service.onModuleDestroy();

      process.env.NODE_ENV = origEnv;
    });

    it('starts and clears timers in non-test environment', () => {
      const origEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      service.onModuleInit();
      // Timers are started; destroy should clear them without error
      service.onModuleDestroy();

      process.env.NODE_ENV = origEnv;
    });
  });

  // ── 6. Config Parsing ───────────────────────────────────────

  describe('Config Parsing', () => {
    it('uses custom poll interval from config', async () => {
      const customConfig = makeConfig({ CHANNEL_POLL_INTERVAL_MS: '30000' });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          ChannelSchedulerService,
          { provide: PrismaService, useValue: prisma },
          { provide: AuditService, useValue: audit },
          { provide: ConfigService, useValue: customConfig },
          { provide: ChannelJobProducer, useValue: jobProducer },
          { provide: ChannelSyncTriggerService, useValue: syncTrigger },
          { provide: ChannelReconciliationService, useValue: reconciliation },
        ],
      }).compile();

      const svc = module.get<ChannelSchedulerService>(ChannelSchedulerService);

      // Service should have been created without error — config was parsed
      expect(svc).toBeDefined();
    });

    it('falls back to defaults when config returns null', async () => {
      const nullConfig = makeConfig(); // all nulls

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          ChannelSchedulerService,
          { provide: PrismaService, useValue: prisma },
          { provide: AuditService, useValue: audit },
          { provide: ConfigService, useValue: nullConfig },
          { provide: ChannelJobProducer, useValue: jobProducer },
          { provide: ChannelSyncTriggerService, useValue: syncTrigger },
          { provide: ChannelReconciliationService, useValue: reconciliation },
        ],
      }).compile();

      const svc = module.get<ChannelSchedulerService>(ChannelSchedulerService);
      expect(svc).toBeDefined();
    });
  });
});
