import { Test, TestingModule } from '@nestjs/testing';
import { ExpediaAdapter } from '../adapters/expedia.adapter';
import { ExpediaClient } from '../clients/expedia.client';
import { CanonicalReservation } from '../interfaces/channel-adapter.interface';

describe('ExpediaAdapter', () => {
  let adapter: ExpediaAdapter;
  let client: jest.Mocked<ExpediaClient>;

  beforeEach(async () => {
    client = {
      validateCredentials: jest.fn(),
      fetchRoomTypes: jest.fn(),
      fetchRatePlans: jest.fn(),
      pushAvailability: jest.fn(),
      pushRates: jest.fn(),
      pushRestrictions: jest.fn(),
      acknowledgeReservation: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpediaAdapter,
        { provide: ExpediaClient, useValue: client },
      ],
    }).compile();

    adapter = module.get<ExpediaAdapter>(ExpediaAdapter);
  });

  describe('Connection Validation', () => {
    it('validates success from client', async () => {
      client.validateCredentials.mockResolvedValue({ valid: true });
      const res = await adapter.validateConnection({
        username: 'u',
        password: 'p',
        hotelId: 'h1',
      });
      expect(res.valid).toBe(true);
      expect(client.validateCredentials).toHaveBeenCalledWith({
        username: 'u',
        password: 'p',
        hotelId: 'h1',
      });
    });

    it('returns validation error', async () => {
      client.validateCredentials.mockResolvedValue({
        valid: false,
        error: 'Invalid password',
      });
      const res = await adapter.validateConnection({ username: 'u' });
      expect(res.valid).toBe(false);
      expect(res.error).toBe('Invalid password');
    });
  });

  describe('Data Translation (ARI)', () => {
    it('translates availability payload correctly', async () => {
      client.pushAvailability.mockResolvedValue({
        success: true,
        referenceId: 'exp-123',
      });

      const result = await adapter.pushAvailability({
        channelId: 'ch1',
        propertyId: 'hotel1',
        items: [
          {
            externalRoomId: 'rm1',
            dates: [{ date: '2026-05-01', available: 5 }],
          },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.externalReference).toBe('exp-123');
      expect(client.pushAvailability).toHaveBeenCalledWith(
        { username: '', password: '' },
        {
          propertyId: 'hotel1',
          roomTypes: [
            {
              roomId: 'rm1',
              updates: [
                {
                  dateRange: { start: '2026-05-01', end: '2026-05-01' },
                  inventory: 5,
                },
              ],
            },
          ],
        },
      );
    });

    it('translates rates payload correctly', async () => {
      client.pushRates.mockResolvedValue({
        success: true,
        referenceId: 'r-123',
      });

      await adapter.pushRates({
        channelId: 'ch1',
        propertyId: 'hotel1',
        items: [
          {
            externalRoomId: 'rm1',
            externalRatePlanId: 'rp1',
            dates: [{ date: '2026-05-01', amount: 120.5, currency: 'USD' }],
          },
        ],
      });

      expect(client.pushRates).toHaveBeenCalledWith(
        { username: '', password: '' },
        {
          propertyId: 'hotel1',
          rates: [
            {
              roomId: 'rm1',
              ratePlanId: 'rp1',
              updates: [
                {
                  dateRange: { start: '2026-05-01', end: '2026-05-01' },
                  amount: 120.5,
                  currency: 'USD',
                },
              ],
            },
          ],
        },
      );
    });
    
    it('translates restrictions payload correctly', async () => {
      client.pushRestrictions.mockResolvedValue({
        success: true,
        referenceId: 'restr-123',
      });

      await adapter.pushRestrictions({
        channelId: 'ch1',
        propertyId: 'hotel1',
        items: [
          {
            externalRoomId: 'rm1',
            externalRatePlanId: 'rp1',
            dates: [{ date: '2026-05-01', stopSell: true, closedToArrival: false, closedToDeparture: false, minLos: 2, maxLos: 14 }],
          },
        ],
      });

      expect(client.pushRestrictions).toHaveBeenCalledWith(
        { username: '', password: '' },
        {
          propertyId: 'hotel1',
          restrictions: [
            {
              roomId: 'rm1',
              ratePlanId: 'rp1',
              updates: [
                {
                  dateRange: { start: '2026-05-01', end: '2026-05-01' },
                  stopSell: true,
                  closedToArrival: false,
                  closedToDeparture: false,
                  minLos: 2,
                  maxLos: 14,
                },
              ],
            },
          ],
        },
      );
    });
  });

  describe('Inbound Payload Mapping', () => {
    it('transforms Expedia webhook JSON to CanonicalReservation', () => {
      const expediaPayload = {
        booking_id: 'CONF-888',
        hotel_id: 'hotel-main',
        status: 'booked',
        customer: {
          given_name: 'Jane',
          surname: 'Smith',
          email_address: 'jane@example.com',
          phone_number: '555-0000',
        },
        room_stays: [
          {
            room_id: 'ext-rm-2',
            rate_plan_id: 'ext-rp-2',
            guests: { adults: 2, children: 1 },
            nightly_rates: [
              { date: '2026-06-01', price: '200.00', currencyCode: 'USD' },
              { date: '2026-06-02', price: '250.00', currencyCode: 'USD' },
            ],
          },
        ],
        dates: {
          arrival: '2026-06-01',
          departure: '2026-06-03',
        },
        pricing: {
          total: '450.00',
          currencyCode: 'USD',
        },
        virtual_credit_card: {
          type: 'MasterCard',
          numberMasked: '5412xxxxxxxx1234',
          expiration: '12/28',
        },
      };

      const canonical: CanonicalReservation =
        adapter.parseWebhookPayload(expediaPayload);

      expect(canonical.externalBookingId).toBe('CONF-888');
      expect(canonical.channelCode).toBe('EXPEDIA');
      expect(canonical.guest.firstName).toBe('Jane');
      expect(canonical.guest.lastName).toBe('Smith');
      expect(canonical.guest.email).toBe('jane@example.com');
      expect(canonical.guest.phone).toBe('555-0000');
      expect(canonical.arrivalDate).toBe('2026-06-01');
      expect(canonical.departureDate).toBe('2026-06-03');
      expect(canonical.totalAmount).toBe(450);
      expect(canonical.currency).toBe('USD');

      expect(canonical.paymentInfo).toBeDefined();
      expect(canonical.paymentInfo?.cardType).toBe('MasterCard');

      expect(canonical.rooms.length).toBe(1);
      const room = canonical.rooms[0];
      expect(room.externalRoomId).toBe('ext-rm-2');
      expect(room.externalRatePlanId).toBe('ext-rp-2');
      expect(room.adults).toBe(2);
      expect(room.children).toBe(1);
      expect(room.dailyRates.length).toBe(2);
      expect(room.dailyRates[0].amount).toBe(200);
      expect(room.dailyRates[0].date).toBe('2026-06-01');
    });

    it('throws error on invalid payload', () => {
      const invalidPayload = { booking_id: 'CONF-X' }; // missing required fields
      expect(() => adapter.parseWebhookPayload(invalidPayload)).toThrow(
        /Invalid Expedia webhook payload/,
      );
    });
  });

  describe('Reservation Acknowledgement', () => {
    it('calls client to acknowledge', async () => {
      client.acknowledgeReservation.mockResolvedValue({
        success: true,
        referenceId: 'ack-123',
      });

      await adapter.acknowledgeReservation(
        { username: 'u', password: 'p', hotelId: 'h' },
        'ext-id',
      );

      expect(client.acknowledgeReservation).toHaveBeenCalledWith(
        { username: 'u', password: 'p' },
        'ext-id',
      );
    });
  });
});
