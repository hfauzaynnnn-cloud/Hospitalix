import { GuestsService } from '../guests.service';

describe('GuestsService (unit)', () => {
  const prisma: any = {
    guestProfile: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
  };
  const audit: any = { recordEvent: jest.fn() };

  const service = new GuestsService(prisma, audit);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reuses guest by email per property', async () => {
    prisma.guestProfile.findFirst.mockResolvedValue({
      id: 'guest-1',
      propertyId: 'prop-1',
      email: 'test@example.com',
    });

    const result = await service.findOrCreateGuestForProperty({
      propertyId: 'prop-1',
      firstName: 'John',
      lastName: 'Doe',
      email: 'test@example.com',
    });

    expect(result.id).toBe('guest-1');
    expect(prisma.guestProfile.create).not.toHaveBeenCalled();
  });

  it('creates new guest when email not found', async () => {
    prisma.guestProfile.findFirst.mockResolvedValue(null);
    prisma.guestProfile.create.mockResolvedValue({
      id: 'guest-2',
      propertyId: 'prop-1',
      email: 'new@example.com',
    });

    const result = await service.findOrCreateGuestForProperty({
      propertyId: 'prop-1',
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'new@example.com',
      actorUserId: 'user-1',
    });

    expect(result.id).toBe('guest-2');
    expect(audit.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'GUEST_PROFILE_CREATED',
        entityId: 'guest-2',
      }),
    );
  });
});
