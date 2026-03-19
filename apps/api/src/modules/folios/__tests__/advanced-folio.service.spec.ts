import { AdvancedFolioService } from '../advanced-folio.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';

const PROP = 'prop-1';
const USER = 'user-1';
const FOLIO_A = 'folio-a';
const FOLIO_B = 'folio-b';
const POSTING_1 = 'posting-1';
const RES_ID = 'res-1';

function buildPrisma() {
  return {
    $transaction: jest.fn(),
    folio: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    folioPosting: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    reservation: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    reservationStatusHistory: { create: jest.fn() },
    stayRecord: { update: jest.fn() },
  } as any;
}

function buildAudit() {
  return { recordEvent: jest.fn() } as any;
}

function makeService(overrides: any = {}) {
  const prisma = overrides.prisma ?? buildPrisma();
  const audit = overrides.audit ?? buildAudit();
  const svc = new AdvancedFolioService(prisma, audit);
  return { svc, prisma, audit };
}

// ═══════════════════════════════════════════════════════════
// 1. FOLIO SPLIT
// ═══════════════════════════════════════════════════════════
describe('AdvancedFolioService — splitFolio', () => {
  it('splits selected postings into a new folio with correct balances', async () => {
    const { svc, prisma, audit } = makeService();

    const sourcePostings = [
      { id: 'p1', folioId: FOLIO_A, type: 'charge', code: 'ROOM', amount: 200, isVoid: false, businessDate: new Date() },
      { id: 'p2', folioId: FOLIO_A, type: 'charge', code: 'MINIBAR', amount: 50, isVoid: false, businessDate: new Date() },
      { id: 'p3', folioId: FOLIO_A, type: 'payment', code: 'CASH', amount: 100, isVoid: false, businessDate: new Date() },
    ];

    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      propertyId: PROP,
      reservationId: RES_ID,
      status: 'open',
      balance: 150, // 200 + 50 - 100
      postings: sourcePostings,
    });

    // Mock $transaction to execute the callback with prisma as tx
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    prisma.folio.create.mockResolvedValue({ id: FOLIO_B });
    prisma.folioPosting.create.mockResolvedValue({});
    prisma.folioPosting.update.mockResolvedValue({});
    prisma.folio.update.mockResolvedValue({});

    const result = await svc.splitFolio({
      folioId: FOLIO_A,
      propertyId: PROP,
      postingIds: ['p1', 'p3'], // Move ROOM charge (200) and CASH payment (100)
      actorUserId: USER,
      label: 'Company',
    });

    expect(result.newFolioId).toBe(FOLIO_B);
    expect(result.movedCount).toBe(2);

    // Source folio: original balance 150, remove charge 200 (-200) + remove payment 100 (+100) = 150 - 100 = 50
    // Target folio: charge 200 + payment -100 = 100
    expect(result.targetBalance).toBe(100);

    // Verify reversal postings were created on source
    expect(prisma.folioPosting.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          folioId: FOLIO_A,
          type: 'adjustment',
          amount: -200,
        }),
      }),
    );

    // Verify audit
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FOLIO_SPLIT',
        entityId: FOLIO_A,
      }),
    );
  });

  it('throws NotFoundException when folio not found', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue(null);

    await expect(
      svc.splitFolio({
        folioId: 'bad',
        propertyId: PROP,
        postingIds: ['p1'],
        actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws when folio is not open', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      status: 'settled',
      postings: [],
    });

    await expect(
      svc.splitFolio({
        folioId: FOLIO_A,
        propertyId: PROP,
        postingIds: ['p1'],
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when no postingIds provided', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      status: 'open',
      postings: [],
    });

    await expect(
      svc.splitFolio({
        folioId: FOLIO_A,
        propertyId: PROP,
        postingIds: [],
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when posting not found on folio', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      status: 'open',
      postings: [
        { id: 'p1', folioId: FOLIO_A, type: 'charge', code: 'ROOM', amount: 100, isVoid: false, businessDate: new Date() },
      ],
    });

    await expect(
      svc.splitFolio({
        folioId: FOLIO_A,
        propertyId: PROP,
        postingIds: ['p1', 'p-nonexistent'],
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when posting is already voided', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      status: 'open',
      postings: [
        { id: 'p1', folioId: FOLIO_A, type: 'charge', code: 'ROOM', amount: 100, isVoid: true, businessDate: new Date() },
      ],
    });

    await expect(
      svc.splitFolio({
        folioId: FOLIO_A,
        propertyId: PROP,
        postingIds: ['p1'],
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 2. POSTING TRANSFER
// ═══════════════════════════════════════════════════════════
describe('AdvancedFolioService — transferPosting', () => {
  it('transfers a charge posting between folios correctly', async () => {
    const { svc, prisma, audit } = makeService();

    prisma.folio.findFirst
      .mockResolvedValueOnce({ id: FOLIO_A, propertyId: PROP, status: 'open', balance: 200 })
      .mockResolvedValueOnce({ id: FOLIO_B, propertyId: PROP, status: 'open', balance: 0 });

    prisma.folioPosting.findFirst.mockResolvedValue({
      id: POSTING_1,
      folioId: FOLIO_A,
      type: 'charge',
      code: 'ROOM',
      amount: 150,
      isVoid: false,
      businessDate: new Date(),
    });

    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    prisma.folioPosting.create
      .mockResolvedValueOnce({ id: 'rev-1' }) // reversal
      .mockResolvedValueOnce({ id: 'new-p-1' }); // new posting
    prisma.folioPosting.update.mockResolvedValue({});
    prisma.folio.update.mockResolvedValue({});

    const result = await svc.transferPosting({
      folioId: FOLIO_A,
      postingId: POSTING_1,
      targetFolioId: FOLIO_B,
      propertyId: PROP,
      actorUserId: USER,
    });

    expect(result.reversalId).toBe('rev-1');
    expect(result.newPostingId).toBe('new-p-1');

    // Verify source balance reduced by 150 (charge removed)
    expect(prisma.folio.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: FOLIO_A },
        data: { balance: 50 }, // 200 - 150
      }),
    );

    // Verify target balance increased by 150
    expect(prisma.folio.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: FOLIO_B },
        data: { balance: 150 }, // 0 + 150
      }),
    );

    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FOLIO_POSTING_TRANSFERRED',
        entityId: POSTING_1,
      }),
    );
  });

  it('throws when transferring to the same folio', async () => {
    const { svc } = makeService();

    await expect(
      svc.transferPosting({
        folioId: FOLIO_A,
        postingId: POSTING_1,
        targetFolioId: FOLIO_A,
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when source folio not found', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: FOLIO_B, status: 'open' });

    await expect(
      svc.transferPosting({
        folioId: 'bad',
        postingId: POSTING_1,
        targetFolioId: FOLIO_B,
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws when target folio not found', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst
      .mockResolvedValueOnce({ id: FOLIO_A, status: 'open' })
      .mockResolvedValueOnce(null);

    await expect(
      svc.transferPosting({
        folioId: FOLIO_A,
        postingId: POSTING_1,
        targetFolioId: 'bad',
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws when source folio is not open', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst
      .mockResolvedValueOnce({ id: FOLIO_A, status: 'settled' })
      .mockResolvedValueOnce({ id: FOLIO_B, status: 'open' });

    await expect(
      svc.transferPosting({
        folioId: FOLIO_A,
        postingId: POSTING_1,
        targetFolioId: FOLIO_B,
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when target folio is not open', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst
      .mockResolvedValueOnce({ id: FOLIO_A, status: 'open' })
      .mockResolvedValueOnce({ id: FOLIO_B, status: 'settled' });

    await expect(
      svc.transferPosting({
        folioId: FOLIO_A,
        postingId: POSTING_1,
        targetFolioId: FOLIO_B,
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when posting is voided', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst
      .mockResolvedValueOnce({ id: FOLIO_A, status: 'open' })
      .mockResolvedValueOnce({ id: FOLIO_B, status: 'open' });
    prisma.folioPosting.findFirst.mockResolvedValue({
      id: POSTING_1,
      folioId: FOLIO_A,
      isVoid: true,
    });

    await expect(
      svc.transferPosting({
        folioId: FOLIO_A,
        postingId: POSTING_1,
        targetFolioId: FOLIO_B,
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when posting not found on source folio', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst
      .mockResolvedValueOnce({ id: FOLIO_A, status: 'open' })
      .mockResolvedValueOnce({ id: FOLIO_B, status: 'open' });
    prisma.folioPosting.findFirst.mockResolvedValue(null);

    await expect(
      svc.transferPosting({
        folioId: FOLIO_A,
        postingId: 'bad',
        targetFolioId: FOLIO_B,
        propertyId: PROP,
        actorUserId: USER,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 3. SETTLEMENT CHECK
// ═══════════════════════════════════════════════════════════
describe('AdvancedFolioService — settlementCheck', () => {
  it('returns isSettled=true when balance is zero', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      balance: 0,
      postings: [
        { id: 'p1', type: 'charge', code: 'ROOM', amount: 200, isVoid: false },
        { id: 'p2', type: 'payment', code: 'CASH', amount: 200, isVoid: false },
      ],
    });

    const result = await svc.settlementCheck({ folioId: FOLIO_A, propertyId: PROP });

    expect(result.isSettled).toBe(true);
    expect(result.balance).toBe(0);
    expect(result.totalCharges).toBe(200);
    expect(result.totalPayments).toBe(200);
    expect(result.postingCount).toBe(2);
  });

  it('returns isSettled=false when balance remains', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      balance: 50,
      postings: [
        { id: 'p1', type: 'charge', code: 'ROOM', amount: 200, isVoid: false },
        { id: 'p2', type: 'payment', code: 'CASH', amount: 150, isVoid: false },
      ],
    });

    const result = await svc.settlementCheck({ folioId: FOLIO_A, propertyId: PROP });

    expect(result.isSettled).toBe(false);
    expect(result.balance).toBe(50);
  });

  it('excludes voided postings from counts', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue({
      id: FOLIO_A,
      balance: 100,
      postings: [
        { id: 'p1', type: 'charge', code: 'ROOM', amount: 200, isVoid: true },
        { id: 'p2', type: 'charge', code: 'ROOM', amount: 100, isVoid: false },
      ],
    });

    const result = await svc.settlementCheck({ folioId: FOLIO_A, propertyId: PROP });

    expect(result.totalCharges).toBe(100);
    expect(result.postingCount).toBe(1);
  });

  it('throws when folio not found', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findFirst.mockResolvedValue(null);

    await expect(
      svc.settlementCheck({ folioId: 'bad', propertyId: PROP }),
    ).rejects.toThrow(NotFoundException);
  });
});

// ═══════════════════════════════════════════════════════════
// 4. RESERVATION SETTLEMENT CHECK
// ═══════════════════════════════════════════════════════════
describe('AdvancedFolioService — checkReservationSettlement', () => {
  it('returns canCheckOut=true when all folios are settled', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findMany.mockResolvedValue([
      { id: 'f1', balance: 0 },
      { id: 'f2', balance: 0.001 }, // within tolerance
    ]);

    const result = await svc.checkReservationSettlement({
      reservationId: RES_ID,
      propertyId: PROP,
    });

    expect(result.canCheckOut).toBe(true);
    expect(result.unsettledFolios).toHaveLength(0);
  });

  it('returns canCheckOut=false with unsettled folios', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findMany.mockResolvedValue([
      { id: 'f1', balance: 0 },
      { id: 'f2', balance: 75.50 },
    ]);

    const result = await svc.checkReservationSettlement({
      reservationId: RES_ID,
      propertyId: PROP,
    });

    expect(result.canCheckOut).toBe(false);
    expect(result.unsettledFolios).toEqual([{ folioId: 'f2', balance: 75.50 }]);
  });

  it('returns canCheckOut=true when no folios exist', async () => {
    const { svc, prisma } = makeService();
    prisma.folio.findMany.mockResolvedValue([]);

    const result = await svc.checkReservationSettlement({
      reservationId: RES_ID,
      propertyId: PROP,
    });

    expect(result.canCheckOut).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════
// 5. CHECKOUT OVERRIDE
// ═══════════════════════════════════════════════════════════
describe('AdvancedFolioService — checkoutOverride', () => {
  it('performs checkout override with audit when balance remains', async () => {
    const { svc, prisma, audit } = makeService();

    prisma.reservation.findFirst.mockResolvedValue({
      id: RES_ID,
      propertyId: PROP,
      status: 'checked_in',
    });
    prisma.folio.findMany.mockResolvedValue([
      { id: 'f1', balance: 50 },
    ]);
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    prisma.reservation.update.mockResolvedValue({ id: RES_ID, status: 'checked_out' });
    prisma.reservationStatusHistory.create.mockResolvedValue({});
    prisma.stayRecord.update.mockResolvedValue({});

    const result = await svc.checkoutOverride({
      reservationId: RES_ID,
      propertyId: PROP,
      actorUserId: USER,
      reason: 'VIP guest, will settle later',
    });

    expect(result.reservation.status).toBe('checked_out');
    expect(result.overrideApplied).toBe(true);
    expect(result.unsettledFolios).toEqual([{ folioId: 'f1', balance: 50 }]);

    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHECKOUT_OVERRIDE',
        entityId: RES_ID,
        afterState: expect.objectContaining({
          reason: 'VIP guest, will settle later',
          overrideApplied: true,
        }),
      }),
    );
  });

  it('performs checkout override when balance is already zero (no override needed)', async () => {
    const { svc, prisma, audit } = makeService();

    prisma.reservation.findFirst.mockResolvedValue({
      id: RES_ID,
      propertyId: PROP,
      status: 'checked_in',
    });
    prisma.folio.findMany.mockResolvedValue([
      { id: 'f1', balance: 0 },
    ]);
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    prisma.reservation.update.mockResolvedValue({ id: RES_ID, status: 'checked_out' });
    prisma.reservationStatusHistory.create.mockResolvedValue({});
    prisma.stayRecord.update.mockResolvedValue({});

    const result = await svc.checkoutOverride({
      reservationId: RES_ID,
      propertyId: PROP,
      actorUserId: USER,
      reason: 'Manager request',
    });

    expect(result.overrideApplied).toBe(false);
    expect(result.unsettledFolios).toHaveLength(0);

    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CHECKOUT_OVERRIDE',
        afterState: expect.objectContaining({
          overrideApplied: false,
        }),
      }),
    );
  });

  it('throws when reservation not found', async () => {
    const { svc, prisma } = makeService();
    prisma.reservation.findFirst.mockResolvedValue(null);

    await expect(
      svc.checkoutOverride({
        reservationId: 'bad',
        propertyId: PROP,
        actorUserId: USER,
        reason: 'test',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws when reservation is not checked_in', async () => {
    const { svc, prisma } = makeService();
    prisma.reservation.findFirst.mockResolvedValue({
      id: RES_ID,
      status: 'confirmed',
    });

    await expect(
      svc.checkoutOverride({
        reservationId: RES_ID,
        propertyId: PROP,
        actorUserId: USER,
        reason: 'test',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ═══════════════════════════════════════════════════════════
// 6. TRANSFER — PAYMENT TYPE (balance adjustment direction)
// ═══════════════════════════════════════════════════════════
describe('AdvancedFolioService — transferPosting (payment type)', () => {
  it('correctly adjusts balances when transferring a payment', async () => {
    const { svc, prisma } = makeService();

    prisma.folio.findFirst
      .mockResolvedValueOnce({ id: FOLIO_A, propertyId: PROP, status: 'open', balance: 100 })
      .mockResolvedValueOnce({ id: FOLIO_B, propertyId: PROP, status: 'open', balance: 200 });

    prisma.folioPosting.findFirst.mockResolvedValue({
      id: POSTING_1,
      folioId: FOLIO_A,
      type: 'payment',
      code: 'CASH',
      amount: 80,
      isVoid: false,
      businessDate: new Date(),
    });

    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    prisma.folioPosting.create.mockResolvedValue({ id: 'rev-2' });
    prisma.folioPosting.update.mockResolvedValue({});
    prisma.folio.update.mockResolvedValue({});

    await svc.transferPosting({
      folioId: FOLIO_A,
      postingId: POSTING_1,
      targetFolioId: FOLIO_B,
      propertyId: PROP,
      actorUserId: USER,
    });

    // Payment removed from source: balance goes UP by 80 (100 + 80 = 180)
    expect(prisma.folio.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: FOLIO_A },
        data: { balance: 180 },
      }),
    );

    // Payment added to target: balance goes DOWN by 80 (200 - 80 = 120)
    expect(prisma.folio.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: FOLIO_B },
        data: { balance: 120 },
      }),
    );
  });
});
