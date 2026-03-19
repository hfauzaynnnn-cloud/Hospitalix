import { Test, TestingModule } from '@nestjs/testing';
import { AirbnbAdapter } from '../adapters/airbnb.adapter';
import { AirbnbClient } from '../clients/airbnb.client';
import { CanonicalReservation } from '../interfaces/channel-adapter.interface';

describe('AirbnbAdapter', () => {
  let adapter: AirbnbAdapter;
  let client: jest.Mocked<AirbnbClient>;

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
        AirbnbAdapter,
        { provide: AirbnbClient, useValue: client },
      ],
    }).compile();

    adapter = module.get<AirbnbAdapter>(AirbnbAdapter);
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
        error: 'Invalid token',
      });
      const res = await adapter.validateConnection({ username: 'u' });
      expect(res.valid).toBe(false);
      expect(res.error).toBe('Invalid token');
    });
  });

  describe('Data Translation (ARI)', () => {
    it('translates availability payload correctly', async () => {
      client.pushAvailability.mockResolvedValue({
        success: true,
        sync_id: 'air-123',
      });

      const result = await adapter.pushAvailability({
        channelId: 'ch1',
        propertyId: 'hotel1',
        items: [
          {
            externalRoomId: 'list1',
            dates: [{ date: '2026-05-01', available: 5 }], // Note: Airbnb typically maps to boolean available, any > 0 is true handled conceptually by adapter logic though we just keep boolean 
          },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.externalReference).toBe('air-123');
      expect(client.pushAvailability).toHaveBeenCalledWith(
        { username: '', password: '' },
        {
          listing_id: 'hotel1',
          availability_updates: [
            {
              listing_id: 'list1',
              dates: [
                {
                  date: '2026-05-01',
                  available: true,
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
        sync_id: 'r-123',
      });

      await adapter.pushRates({
        channelId: 'ch1',
        propertyId: 'hotel1',
        items: [
          {
            externalRoomId: 'list1',
            externalRatePlanId: 'rp1',
            dates: [{ date: '2026-05-01', amount: 120.5, currency: 'USD' }],
          },
        ],
      });

      expect(client.pushRates).toHaveBeenCalledWith(
        { username: '', password: '' },
        {
          listing_id: 'hotel1',
          rate_updates: [
            {
              listing_id: 'list1',
              dates: [
                {
                  date: '2026-05-01',
                  price: 120.5,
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
        sync_id: 'restr-123',
      });

      await adapter.pushRestrictions({
        channelId: 'ch1',
        propertyId: 'hotel1',
        items: [
          {
            externalRoomId: 'list1',
            externalRatePlanId: 'rp1',
            dates: [{ date: '2026-05-01', stopSell: true, closedToArrival: false, closedToDeparture: false, minLos: 2, maxLos: 14 }],
          },
        ],
      });

      expect(client.pushRestrictions).toHaveBeenCalledWith(
        { username: '', password: '' },
        {
          listing_id: 'hotel1',
          restriction_updates: [
            {
              listing_id: 'list1',
              dates: [
                {
                  date: '2026-05-01',
                  closed_to_arrival: false,
                  closed_to_departure: false,
                  min_nights: 2,
                  max_nights: 14,
                },
              ],
            },
          ],
        },
      );
    });
  });

  describe('Inbound Payload Mapping', () => {
    it('transforms Airbnb webhook JSON to CanonicalReservation', () => {
      const airbnbPayload = {
        reservation_code: 'HMX1234F',
        listing_id: 'list-99',
        status: 'accepted',
        guest: {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@example.com',
          phone: '555-0000',
        },
        details: {
          number_of_adults: 2,
          number_of_children: 1,
          start_date: '2026-06-01',
          end_date: '2026-06-03',
        },
        pricing_expected: {
          host_payout_amount: 450.00,
          currency: 'USD',
          nightly_rates: [
            { date: '2026-06-01', amount: 200.00 },
            { date: '2026-06-02', amount: 250.00 },
          ],
        },
        virtual_card: {
          cardType: 'MasterCard',
          cardNumber: '5412xxxxxxxx1234',
          expiryDate: '12/28',
        },
      };

      const canonical: CanonicalReservation =
        adapter.parseWebhookPayload(airbnbPayload);

      expect(canonical.externalBookingId).toBe('HMX1234F');
      expect(canonical.channelCode).toBe('AIRBNB');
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
      expect(room.externalRoomId).toBe('list-99');
      // No rate plan naturally in Airbnb booking payload mock
      expect(room.externalRatePlanId).toBeUndefined();
      expect(room.adults).toBe(2);
      expect(room.children).toBe(1);
      expect(room.dailyRates.length).toBe(2);
      expect(room.dailyRates[0].amount).toBe(200);
      expect(room.dailyRates[0].date).toBe('2026-06-01');
      expect(room.dailyRates[0].currency).toBe('USD');
    });

    it('throws error on invalid payload', () => {
      const invalidPayload = { reservation_code: 'CONF-X' }; // missing required fields
      expect(() => adapter.parseWebhookPayload(invalidPayload)).toThrow(
        /Invalid Airbnb webhook payload/,
      );
    });
  });

  describe('Reservation Acknowledgement', () => {
    it('calls client to acknowledge', async () => {
      client.acknowledgeReservation.mockResolvedValue({
        success: true,
        sync_id: 'ack-123',
      });

      await adapter.acknowledgeReservation(
        { username: 'u', password: 'p', hotelId: 'h' },
        'ext-id',
      );

      expect(client.acknowledgeReservation).toHaveBeenCalledWith(
        { username: 'u', password: 'p' }, // client takes object
        'ext-id',
      );
    });
  });
});
