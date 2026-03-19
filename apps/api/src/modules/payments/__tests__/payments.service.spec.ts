import { PaymentsService } from '../payments.service';

describe('PaymentsService (unit)', () => {
  const prisma: any = {
    folio: { findFirst: jest.fn() },
    paymentMethod: { findFirst: jest.fn() },
    payment: { create: jest.fn(), findFirst: jest.fn() },
    refund: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  const audit: any = { recordEvent: jest.fn() };
  const folios: any = { postToFolio: jest.fn() };

  const service = new PaymentsService(prisma, audit, folios);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (fn: any) => fn());
  });

  it('captures a payment and posts to folio', async () => {
    prisma.folio.findFirst.mockResolvedValue({
      id: 'folio-1',
      propertyId: 'prop-1',
    });
    prisma.paymentMethod.findFirst.mockResolvedValue({
      id: 'pm-1',
      code: 'CASH',
    });
    prisma.payment.create.mockResolvedValue({
      id: 'pay-1',
      folioId: 'folio-1',
      amount: 50,
      currency: 'USD',
    });

    const result = await service.createPayment({
      dto: {
        folioId: 'folio-1',
        paymentMethodId: 'pm-1',
        amount: 50,
        currency: 'USD',
        reference: 'Cash',
      },
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('pay-1');
    expect(folios.postToFolio).toHaveBeenCalledWith(
      expect.objectContaining({
        dto: expect.objectContaining({ type: 'payment', amount: 50 }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PAYMENT_CAPTURED',
      }),
    );
  });

  it('creates refund and posts to folio', async () => {
    prisma.payment.findFirst.mockResolvedValue({
      id: 'pay-1',
      propertyId: 'prop-1',
      folioId: 'folio-1',
      amount: 100,
    });
    prisma.refund.create.mockResolvedValue({
      id: 'ref-1',
      paymentId: 'pay-1',
      amount: 20,
    });

    const result = await service.refundPayment({
      id: 'pay-1',
      propertyId: 'prop-1',
      actorUserId: 'user-1',
      dto: { amount: 20 },
    });

    expect(result.id).toBe('ref-1');
    expect(folios.postToFolio).toHaveBeenCalledWith(
      expect.objectContaining({
        dto: expect.objectContaining({ type: 'refund', amount: 20 }),
      }),
    );
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PAYMENT_REFUNDED',
      }),
    );
  });
});
