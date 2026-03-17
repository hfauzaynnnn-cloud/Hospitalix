import { FrontDeskService } from '../frontdesk.service';

describe('FrontDeskService (unit)', () => {
  const prisma: any = {
    reservation: {
      findMany: jest.fn(),
    },
  };

  const service = new FrontDeskService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lists arrivals', async () => {
    prisma.reservation.findMany.mockResolvedValue([{ id: 'res-1' }]);

    const result = await service.arrivalsForDate('prop-1', '2026-03-20');
    expect(result).toHaveLength(1);
    expect(prisma.reservation.findMany).toHaveBeenCalled();
  });

  it('lists departures', async () => {
    prisma.reservation.findMany.mockResolvedValue([{ id: 'res-2' }]);

    const result = await service.departuresForDate('prop-1', '2026-03-20');
    expect(result).toHaveLength(1);
  });

  it('lists in-house guests', async () => {
    prisma.reservation.findMany.mockResolvedValue([{ id: 'res-3' }]);

    const result = await service.inHouse('prop-1');
    expect(result).toHaveLength(1);
  });
});

