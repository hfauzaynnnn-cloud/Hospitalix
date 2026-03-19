import { FoliosService } from '../folios.service';

describe('FoliosService (unit)', () => {
  const prisma: any = {
    reservation: { findFirst: jest.fn() },
    folio: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    folioPosting: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
  };
  const audit: any = { recordEvent: jest.fn() };

  const service = new FoliosService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
  });

  it('opens a folio for reservation', async () => {
    prisma.reservation.findFirst.mockResolvedValue({
      id: 'res-1',
      propertyId: 'prop-1',
    });
    prisma.folio.create.mockResolvedValue({
      id: 'folio-1',
      propertyId: 'prop-1',
    });

    const result = await service.openFolioForReservation({
      reservationId: 'res-1',
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('folio-1');
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FOLIO_OPENED',
        entityId: 'folio-1',
      }),
    );
  });

  it('posts a charge to folio', async () => {
    prisma.folio.findFirst.mockResolvedValue({
      id: 'folio-1',
      propertyId: 'prop-1',
      balance: 0,
      status: 'open',
    });
    prisma.folioPosting.create.mockResolvedValue({
      id: 'post-1',
      folioId: 'folio-1',
    });

    const result = await service.postToFolio({
      folioId: 'folio-1',
      propertyId: 'prop-1',
      dto: { type: 'charge', code: 'ROOM', amount: 100 },
      actorUserId: 'user-1',
    } as any);

    expect(result.id).toBe('post-1');
    expect(prisma.folio.update).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FOLIO_POSTING_CREATED',
        entityId: 'post-1',
      }),
    );
  });

  it('creates a reversal posting instead of deleting', async () => {
    prisma.folioPosting.findFirst.mockResolvedValue({
      id: 'post-1',
      folioId: 'folio-1',
      amount: 100,
      code: 'ROOM',
      isVoid: false,
      businessDate: new Date(),
    });
    prisma.folio.findFirst.mockResolvedValue({
      id: 'folio-1',
      propertyId: 'prop-1',
      balance: 100,
    });
    prisma.folioPosting.create.mockResolvedValue({
      id: 'rev-1',
      folioId: 'folio-1',
    });

    const result = await service.reversePosting({
      folioId: 'folio-1',
      postingId: 'post-1',
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('rev-1');
    expect(prisma.folioPosting.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'post-1' },
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FOLIO_POSTING_REVERSED',
      }),
    );
  });
});
