import { ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { BusinessDateService } from '../business-date.service';

function buildMockPrisma(overrides: Record<string, any> = {}) {
  return {
    businessDateControl: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    nightAuditStrategy: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    ...overrides,
  } as any;
}

function buildMockAudit() {
  return { recordEvent: jest.fn().mockResolvedValue(undefined) } as any;
}

describe('BusinessDateService', () => {
  let service: BusinessDateService;
  let prisma: ReturnType<typeof buildMockPrisma>;
  let audit: ReturnType<typeof buildMockAudit>;

  const PROP = 'prop-1';
  const USER = 'user-1';
  const BD = new Date('2026-03-17');

  beforeEach(() => {
    prisma = buildMockPrisma();
    audit = buildMockAudit();
    service = new BusinessDateService(prisma, audit);
  });

  // ── getBusinessDate ────────────────────────────────────────

  describe('getBusinessDate', () => {
    it('should return current business date info', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        propertyId: PROP,
        currentBusinessDate: BD,
        auditStatus: 'open',
        isLocked: false,
        openedAt: new Date(),
        closedAt: null,
        lastAuditRun: null,
        notes: null,
      });

      const result = await service.getBusinessDate(PROP);
      expect(result.currentBusinessDate).toBe('2026-03-17');
      expect(result.auditStatus).toBe('open');
      expect(result.isLocked).toBe(false);
    });

    it('should throw NotFoundException if not found', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue(null);
      await expect(service.getBusinessDate(PROP)).rejects.toThrow(NotFoundException);
    });
  });

  // ── setAuditStatus ─────────────────────────────────────────

  describe('setAuditStatus', () => {
    it('should update audit status', async () => {
      prisma.businessDateControl.update.mockResolvedValue({});
      await service.setAuditStatus(PROP, 'posting_in_progress');
      expect(prisma.businessDateControl.update).toHaveBeenCalledWith({
        where: { propertyId: PROP },
        data: { auditStatus: 'posting_in_progress' },
      });
    });
  });

  // ── lockBusinessDate ───────────────────────────────────────

  describe('lockBusinessDate', () => {
    it('should lock an unlocked business date', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        isLocked: false,
      });
      prisma.businessDateControl.update.mockResolvedValue({});

      await service.lockBusinessDate(PROP, USER);
      expect(prisma.businessDateControl.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { isLocked: true } }),
      );
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'BUSINESS_DATE_LOCKED' }),
      );
    });

    it('should throw ConflictException if already locked', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        isLocked: true,
      });
      await expect(service.lockBusinessDate(PROP, USER)).rejects.toThrow(ConflictException);
    });

    it('should throw NotFoundException if not found', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue(null);
      await expect(service.lockBusinessDate(PROP, USER)).rejects.toThrow(NotFoundException);
    });
  });

  // ── unlockBusinessDate ─────────────────────────────────────

  describe('unlockBusinessDate', () => {
    it('should unlock a locked business date', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        isLocked: true,
      });
      prisma.businessDateControl.update.mockResolvedValue({});

      await service.unlockBusinessDate(PROP, USER);
      expect(prisma.businessDateControl.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { isLocked: false } }),
      );
    });

    it('should throw BadRequestException if not locked', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        isLocked: false,
      });
      await expect(service.unlockBusinessDate(PROP, USER)).rejects.toThrow(BadRequestException);
    });
  });

  // ── rollForward ────────────────────────────────────────────

  describe('rollForward', () => {
    it('should roll date forward by one day', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'posting_done',
        closedAt: null,
      });
      prisma.businessDateControl.update.mockResolvedValue({});

      const result = await service.rollForward(PROP, USER, 'run-1');
      expect(result.previousDate).toBe('2026-03-17');
      expect(result.newDate).toBe('2026-03-18');
      expect(prisma.businessDateControl.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            auditStatus: 'open',
            isLocked: false,
          }),
        }),
      );
    });

    it('should throw ConflictException if already closed', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        auditStatus: 'completed',
        closedAt: new Date(),
      });
      await expect(service.rollForward(PROP, USER, 'run-1')).rejects.toThrow(ConflictException);
    });

    it('should throw NotFoundException if not found', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue(null);
      await expect(service.rollForward(PROP, USER, 'run-1')).rejects.toThrow(NotFoundException);
    });
  });

  // ── setBusinessDate ────────────────────────────────────────

  describe('setBusinessDate', () => {
    it('should manually set business date', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        isLocked: false,
      });
      prisma.businessDateControl.update.mockResolvedValue({});
      // Return for the getBusinessDate call after update
      prisma.businessDateControl.findUnique
        .mockResolvedValueOnce({
          currentBusinessDate: BD,
          isLocked: false,
        })
        .mockResolvedValueOnce({
          currentBusinessDate: new Date('2026-04-01'),
          auditStatus: 'open',
          isLocked: false,
          openedAt: new Date(),
          closedAt: null,
          lastAuditRun: null,
          notes: 'Manual override',
        });

      const result = await service.setBusinessDate(PROP, '2026-04-01', USER, 'Manual override');
      expect(result.currentBusinessDate).toBe('2026-04-01');
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'BUSINESS_DATE_MANUAL_SET' }),
      );
    });

    it('should throw ConflictException if locked', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        isLocked: true,
      });
      await expect(service.setBusinessDate(PROP, '2026-04-01', USER)).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException for invalid date', async () => {
      prisma.businessDateControl.findUnique.mockResolvedValue({
        currentBusinessDate: BD,
        isLocked: false,
      });
      await expect(service.setBusinessDate(PROP, 'not-a-date', USER)).rejects.toThrow(BadRequestException);
    });
  });

  // ── getStrategy ────────────────────────────────────────────

  describe('getStrategy', () => {
    it('should return default strategy if none configured', async () => {
      prisma.nightAuditStrategy.findUnique.mockResolvedValue(null);
      const result = await service.getStrategy(PROP);
      expect(result.autoPostRoomCharges).toBe(true);
      expect(result.autoRollForward).toBe(true);
      expect(result.requireZeroBlockingItems).toBe(true);
    });

    it('should return property-specific strategy', async () => {
      prisma.nightAuditStrategy.findUnique.mockResolvedValue({
        autoPostRoomCharges: false,
        autoPostPackageCharges: true,
        requireZeroBlockingItems: false,
        allowWarningOnlyCompletion: true,
        requireRoomAssignment: true,
        blockOnUnresolvedConflicts: true,
        autoRollForward: false,
        autoRunEnabled: true,
        checkoutCutoffHour: 14,
        postNoShowFee: false,
      });

      const result = await service.getStrategy(PROP);
      expect(result.autoPostRoomCharges).toBe(false);
      expect(result.requireRoomAssignment).toBe(true);
      expect(result.autoRollForward).toBe(false);
      expect(result.checkoutCutoffHour).toBe(14);
    });
  });

  // ── updateStrategy ─────────────────────────────────────────

  describe('updateStrategy', () => {
    it('should create strategy if not existing', async () => {
      prisma.nightAuditStrategy.findUnique.mockResolvedValue(null);
      prisma.nightAuditStrategy.create.mockResolvedValue({});
      // For the getStrategy call after update
      prisma.nightAuditStrategy.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          autoPostRoomCharges: false,
          autoPostPackageCharges: true,
          requireZeroBlockingItems: true,
          allowWarningOnlyCompletion: true,
          requireRoomAssignment: false,
          blockOnUnresolvedConflicts: false,
          autoRollForward: true,
          autoRunEnabled: false,
          checkoutCutoffHour: null,
          postNoShowFee: true,
        });

      const result = await service.updateStrategy(PROP, { autoPostRoomCharges: false }, USER);
      expect(prisma.nightAuditStrategy.create).toHaveBeenCalled();
      expect(result.autoPostRoomCharges).toBe(false);
    });

    it('should update existing strategy', async () => {
      prisma.nightAuditStrategy.findUnique.mockResolvedValue({
        autoPostRoomCharges: true,
        autoRollForward: true,
      });
      prisma.nightAuditStrategy.update.mockResolvedValue({});
      prisma.nightAuditStrategy.findUnique
        .mockResolvedValueOnce({ autoPostRoomCharges: true })
        .mockResolvedValueOnce({
          autoPostRoomCharges: false,
          autoPostPackageCharges: true,
          requireZeroBlockingItems: true,
          allowWarningOnlyCompletion: true,
          requireRoomAssignment: false,
          blockOnUnresolvedConflicts: false,
          autoRollForward: true,
          autoRunEnabled: false,
          checkoutCutoffHour: null,
          postNoShowFee: true,
        });

      await service.updateStrategy(PROP, { autoPostRoomCharges: false }, USER);
      expect(prisma.nightAuditStrategy.update).toHaveBeenCalled();
      expect(audit.recordEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NIGHT_AUDIT_STRATEGY_UPDATED' }),
      );
    });
  });
});
