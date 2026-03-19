import { Test, TestingModule } from '@nestjs/testing';
import { ChannelReconciliationController } from '../channel-reconciliation.controller';
import { ChannelReconciliationService } from '../channel-reconciliation.service';
import { AuditService } from '../../audit/audit.service';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { ExecutionContext } from '@nestjs/common';

function makeAuditService() {
  return { recordEvent: jest.fn() };
}

function makeReconciliationService() {
  return {
    getHealthSummary: jest.fn(),
    recoverFailedSyncs: jest.fn(),
    recoverDeadLetterJobs: jest.fn(),
  };
}

describe('ChannelReconciliationController (unit)', () => {
  let controller: ChannelReconciliationController;
  let service: any;
  let audit: any;

  beforeEach(async () => {
    service = makeReconciliationService();
    audit = makeAuditService();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ChannelReconciliationController],
      providers: [
        { provide: ChannelReconciliationService, useValue: service },
        { provide: AuditService, useValue: audit },
      ],
    })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: (context: ExecutionContext) => true })
      .compile();

    controller = module.get<ChannelReconciliationController>(ChannelReconciliationController);
  });

  it('triggers health summary and creates audit event on manual trigger', async () => {
    service.getHealthSummary.mockResolvedValue({ isHealthy: true });

    const result = await controller.triggerReconciliation(
      'ch-1',
      { propertyId: 'prop-1' },
      { id: 'user-1' }
    );

    expect(result.isHealthy).toBe(true);
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_RECONCILIATION_COMPLETED',
        entityId: 'ch-1',
        actorId: 'user-1',
      })
    );
  });

  it('recovers failed syncs and creates audit event', async () => {
    service.recoverFailedSyncs.mockResolvedValue({ syncLogsRequeued: 5, payloadsRequeued: 1, deadLetterJobsRequeued: 0 });

    const result = await controller.recoverFailedSyncs(
      'ch-1',
      { propertyId: 'prop-1' },
      { id: 'user-1' }
    );

    expect(result.syncLogsRequeued).toBe(5);
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_RECONCILIATION_RECOVERY_TRIGGERED',
        entityId: 'ch-1',
        actorId: 'user-1',
      })
    );
  });

  it('recovers dead letter jobs and creates audit event', async () => {
    service.recoverDeadLetterJobs.mockResolvedValue({ syncLogsRequeued: 0, payloadsRequeued: 0, deadLetterJobsRequeued: 2 });

    const result = await controller.recoverDeadLetterJobs(
      'ch-1',
      { propertyId: 'prop-1' },
      { id: 'user-1' }
    );

    expect(result.deadLetterJobsRequeued).toBe(2);
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHANNEL_DEAD_LETTER_RECOVERY_TRIGGERED',
        entityId: 'ch-1',
        actorId: 'user-1',
      })
    );
  });

  describe('Permissions requirements', () => {
    it('sets correct permission metadata on endpoints', () => {
      const getHealthPerms = Reflect.getMetadata('permissions', controller.getHealthSummary);
      const triggerPerms = Reflect.getMetadata('permissions', controller.triggerReconciliation);
      const recoverFailedPerms = Reflect.getMetadata('permissions', controller.recoverFailedSyncs);
      const recoverDeadLetterPerms = Reflect.getMetadata('permissions', controller.recoverDeadLetterJobs);

      expect(getHealthPerms).toEqual(['channel.view']);
      expect(triggerPerms).toEqual(['channel.manage']);
      expect(recoverFailedPerms).toEqual(['channel.manage']);
      expect(recoverDeadLetterPerms).toEqual(['channel.manage']);
    });
  });
});
