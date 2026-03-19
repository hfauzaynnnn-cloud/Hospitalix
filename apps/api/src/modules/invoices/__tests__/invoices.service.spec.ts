import { InvoicesService } from '../invoices.service';

describe('InvoicesService (unit)', () => {
  const prisma: any = {
    folio: { findFirst: jest.fn() },
    invoice: { findFirst: jest.fn(), create: jest.fn() },
    invoiceLine: { create: jest.fn() },
    documentSequence: { upsert: jest.fn() },
    $transaction: jest.fn(),
  };
  const audit: any = { recordEvent: jest.fn() };

  const service = new InvoicesService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
  });

  it('issues an invoice from folio', async () => {
    prisma.folio.findFirst.mockResolvedValue({
      id: 'folio-1',
      propertyId: 'prop-1',
      postings: [
        { type: 'charge', amount: 100, isVoid: false },
        { type: 'payment', amount: 40, isVoid: false },
      ],
    });
    prisma.invoice.findFirst.mockResolvedValue(null);
    prisma.documentSequence.upsert.mockResolvedValue({
      propertyId: 'prop-1',
      type: 'invoice',
      prefix: 'INV',
      lastNumber: 1,
    });
    prisma.invoice.create.mockResolvedValue({
      id: 'inv-1',
      folioId: 'folio-1',
      number: 'INV-000001',
    });

    const result = await service.issueInvoice({
      dto: { folioId: 'folio-1' },
      propertyId: 'prop-1',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('inv-1');
    expect(prisma.invoiceLine.create).toHaveBeenCalled();
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'INVOICE_ISSUED',
      }),
    );
  });
});
