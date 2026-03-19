import { CashierService } from '../cashier.service';

describe('CashierService (unit)', () => {
  const prisma: any = {
    cashierShift: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const audit: any = { recordEvent: jest.fn() };

  const service = new CashierService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens a shift successfully', async () => {
    prisma.cashierShift.findFirst.mockResolvedValue(null);
    prisma.cashierShift.create.mockResolvedValue({
      id: 'shift-1',
      propertyId: 'prop-1',
      userId: 'user-1',
    });

    const shift = await service.openShift({
      propertyId: 'prop-1',
      userId: 'user-1',
    });

    expect(shift.id).toBe('shift-1');
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CASHIER_SHIFT_OPENED',
      }),
    );
  });

  it('closes a shift successfully', async () => {
    prisma.cashierShift.findFirst.mockResolvedValue({
      id: 'shift-1',
      propertyId: 'prop-1',
      userId: 'user-1',
      closedAt: null,
    });
    prisma.cashierShift.update.mockResolvedValue({
      id: 'shift-1',
      propertyId: 'prop-1',
      userId: 'user-1',
      closedAt: new Date(),
    });

    const shift = await service.closeShift({
      id: 'shift-1',
      propertyId: 'prop-1',
      userId: 'user-1',
    });

    expect(shift.closedAt).toBeInstanceOf(Date);
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CASHIER_SHIFT_CLOSED',
      }),
    );
  });
});
