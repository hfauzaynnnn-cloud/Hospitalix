import { Test, TestingModule } from '@nestjs/testing';
import { ChannelReconciliationService } from '../channel-reconciliation.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ChannelJobProducer } from '../jobs/channel-job.producer';
import { BookingImportService } from '../booking-import.service';
import { ChannelAdapterRegistry } from '../adapters/channel-adapter.registry';
import { NotFoundException } from '@nestjs/common';
import { AvailabilityService } from '../../availability/availability.service';
import { ChannelsService } from '../channels.service';

function makePrisma() {
  return {
    channel: { findFirst: jest.fn() },
    channelSyncLog: { count: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    channelRawPayload: { count: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    roomType: { count: jest.fn() },
    ratePlan: { count: jest.fn() },
    reservation: { count: jest.fn() },
    backgroundJobLog: { findMany: jest.fn(), update: jest.fn() },
  };
}

function makeJobProducer() {
  return {
    dispatchAriPush: jest.fn(),
    dispatchBookingImport: jest.fn(),
    enqueueAriPush: jest.fn(),
    enqueueBookingPoll: jest.fn(),
    enqueueReservationAck: jest.fn(),
  };
}

describe('ChannelReconciliationService (unit)', () => {
  let service: ChannelReconciliationService;
  let prisma: any;
  let jobProducer: any;
  let bookingImport: any;
  let adapterRegistry: any;

  beforeEach(async () => {
    prisma = makePrisma();
    jobProducer = makeJobProducer();
    bookingImport = { importBooking: jest.fn() };
    adapterRegistry = { resolve: jest.fn().mockReturnValue(null) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChannelReconciliationService,
        { provide: PrismaService, useValue: prisma },
        { provide: ChannelJobProducer, useValue: jobProducer },
        { provide: BookingImportService, useValue: bookingImport },
        { provide: ChannelAdapterRegistry, useValue: adapterRegistry },
        { provide: AvailabilityService, useValue: { getAvailability: jest.fn() } },
        { provide: ChannelsService, useValue: { getChannel: jest.fn(), listChannels: jest.fn() } },
      ],
    }).compile();

    service = module.get<ChannelReconciliationService>(ChannelReconciliationService);
  });

  describe('getHealthSummary', () => {
    it('returns expected counts and identifies stale ARI sync', async () => {
      // Setup stale sync (48 hours ago)
      const staleDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
      prisma.channel.findFirst.mockResolvedValue({
        id: 'ch-1', propertyId: 'prop-1', lastSyncAt: staleDate
      });

      // Mock counts
      prisma.channelSyncLog.count.mockResolvedValue(2); // failedSyncLogsCount
      
      // rawPayload.count is called 3 times: FAILED, DUPLICATE, and missing bookings (RECEIVED/PROCESSING)
      prisma.channelRawPayload.count
        .mockResolvedValueOnce(3) // failed
        .mockResolvedValueOnce(1) // duplicate
        .mockResolvedValueOnce(5); // missing

      prisma.roomType.count.mockResolvedValue(4); // unmapped rooms
      prisma.ratePlan.count.mockResolvedValue(2); // unmapped rates
      prisma.reservation.count.mockResolvedValue(6); // unacknowledged reservations

      const result = await service.getHealthSummary('prop-1', 'ch-1');

      expect(result.staleAriSyncs.isStale).toBe(true);
      expect(result.staleAriSyncs.hoursSinceLastSync).toBeGreaterThanOrEqual(47);
      expect(result.failedSyncLogsCount).toBe(2);
      expect(result.failedPayloadsCount).toBe(3);
      expect(result.duplicatePayloadsCount).toBe(1);
      expect(result.missingBookingsCount).toBe(5);
      expect(result.unacknowledgedReservationsCount).toBe(6);
      expect(result.unmappedRoomsCount).toBe(4);
      expect(result.unmappedRatePlansCount).toBe(2);
      expect(result.isHealthy).toBe(false);
    });

    it('returns healthy status when all metrics are pristine', async () => {
      // Setup recent sync (1 hour ago)
      const recentDate = new Date(Date.now() - 1 * 60 * 60 * 1000);
      prisma.channel.findFirst.mockResolvedValue({
        id: 'ch-1', propertyId: 'prop-1', lastSyncAt: recentDate
      });

      // Mock counts to 0
      prisma.channelSyncLog.count.mockResolvedValue(0);
      prisma.channelRawPayload.count.mockResolvedValue(0);
      prisma.roomType.count.mockResolvedValue(0);
      prisma.ratePlan.count.mockResolvedValue(0);
      prisma.reservation.count.mockResolvedValue(0);

      const result = await service.getHealthSummary('prop-1', 'ch-1');

      expect(result.staleAriSyncs.isStale).toBe(false);
      expect(result.failedSyncLogsCount).toBe(0);
      expect(result.unmappedRoomsCount).toBe(0);
      expect(result.isHealthy).toBe(true);
    });
  });

  describe('recoverFailedSyncs', () => {
    it('re-enqueues failed sync logs and payloads correctly', async () => {
      prisma.channel.findFirst.mockResolvedValue({ id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM' });

      // Return 2 failed logs
      prisma.channelSyncLog.findMany.mockResolvedValue([
        { id: 'log-1', syncType: 'full_ari' },
        { id: 'log-2', syncType: 'rates' }
      ]);

      // Return 1 failed payload
      prisma.channelRawPayload.findMany.mockResolvedValue([
        { id: 'payload-1', channelCode: 'BOOKING_COM', rawPayload: {} }
      ]);

      const result = await service.recoverFailedSyncs('prop-1', 'ch-1');

      expect(result.syncLogsRequeued).toBe(2);
      expect(result.payloadsRequeued).toBe(1);

      expect(prisma.channelSyncLog.update).toHaveBeenCalledTimes(2);
      expect(prisma.channelRawPayload.update).toHaveBeenCalledTimes(1);

      expect(jobProducer.enqueueAriPush).toHaveBeenCalledTimes(2);
      expect(bookingImport.importBooking).toHaveBeenCalledTimes(1);
    });
  });

  describe('recoverDeadLetterJobs', () => {
    it('re-enqueues dead letter jobs correctly', async () => {
      prisma.channel.findFirst.mockResolvedValue({ 
        id: 'ch-1', propertyId: 'prop-1', channelCode: 'BOOKING_COM' 
      });

      // Return 2 dead letter logs with parsed IDs
      prisma.backgroundJobLog.findMany.mockResolvedValue([
        { id: 'bj-1', jobName: 'channel.ari-push', jobId: 'ari-push:ch-1:2026-05-01:2026-05-05:manual' },
        { id: 'bj-2', jobName: 'channel.reservation-ack', jobId: 'res-ack:BOOKING_COM:ext-123' },
        { id: 'bj-3', jobName: 'channel.booking-poll', jobId: 'poll:ch-1' }
      ]);

      const result = await service.recoverDeadLetterJobs('prop-1', 'ch-1');

      expect(result.deadLetterJobsRequeued).toBe(3);
      expect(prisma.backgroundJobLog.update).toHaveBeenCalledTimes(3);

      expect(jobProducer.enqueueAriPush).toHaveBeenCalledWith(expect.objectContaining({
        channelId: 'ch-1',
        startDate: '2026-05-01',
        endDate: '2026-05-05'
      }));

      expect(jobProducer.enqueueReservationAck).toHaveBeenCalledWith(expect.objectContaining({
        channelId: 'ch-1',
        externalBookingId: 'ext-123'
      }));

      expect(jobProducer.enqueueBookingPoll).toHaveBeenCalledWith(expect.objectContaining({
        channelId: 'ch-1'
      }));
    });

    it('throws NotFound if channel does not exist', async () => {
      prisma.channel.findFirst.mockResolvedValue(null);

      await expect(service.recoverDeadLetterJobs('prop-1', 'ch-unknown')).rejects.toThrow(NotFoundException);
    });
  });
});
