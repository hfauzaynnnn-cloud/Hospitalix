import { NightAuditHooksService } from '../night-audit-hooks.service';

describe('NightAuditHooksService (unit)', () => {
  const prisma: any = {
    folio: { findFirst: jest.fn() },
  };
  const audit: any = { recordEvent: jest.fn() };
  const folios: any = { postToFolio: jest.fn() };

  const service = new NightAuditHooksService(prisma, audit, folios);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('posts room and tax charges via folio service', async () => {
    prisma.folio.findFirst.mockResolvedValue({
      id: 'folio-1',
      propertyId: 'prop-1',
    });

    await service.postRoomAndTaxForStay({
      folioId: 'folio-1',
      propertyId: 'prop-1',
      roomAmount: 100,
      taxAmount: 10,
      businessDate: new Date('2026-03-20'),
      actorUserId: 'system',
    });

    expect(folios.postToFolio).toHaveBeenCalledTimes(2);
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'NIGHT_AUDIT_POSTINGS_CREATED',
      }),
    );
  });
});
