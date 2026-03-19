import { Test, TestingModule } from '@nestjs/testing';
import { AgodaAdapter } from '../adapters/agoda.adapter';
import { AgodaClient } from '../clients/agoda.client';
import { CanonicalReservation } from '../interfaces/channel-adapter.interface';

describe('AgodaAdapter', () => {
  let adapter: AgodaAdapter;
  let client: jest.Mocked<AgodaClient>;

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
        AgodaAdapter,
        { provide: AgodaClient, useValue: client },
      ],
    }).compile();

    adapter = module.get<AgodaAdapter>(AgodaAdapter);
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
        status: 200,
        batch_id: 'agd-123',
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
      expect(result.externalReference).toBe('agd-123');
      expect(client.pushAvailability).toHaveBeenCalledWith(
        { username: '', password: '' },
        {
          property_id: 'hotel1',
          inventory: [
            {
              room_id: 'rm1',
              dates: [
                {
                  start: '2026-05-01',
                  end: '2026-05-01',
                  allotment: 5,
                },
              ],
            },
          ],
        },
      );
    });

    it('translates rates payload correctly', async () => {
      client.pushRates.mockResolvedValue({
        status: 200,
        batch_id: 'r-123',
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
          property_id: 'hotel1',
          rates: [
            {
              room_id: 'rm1',
              rate_plan_id: 'rp1',
              dates: [
                {
                  start: '2026-05-01',
                  end: '2026-05-01',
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
        status: 200,
        batch_id: 'restr-123',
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
          property_id: 'hotel1',
          restrictions: [
            {
              room_id: 'rm1',
              rate_plan_id: 'rp1',
              dates: [
                {
                  start: '2026-05-01',
                  end: '2026-05-01',
                  closed: true,
                  cta: false,
                  ctd: false,
                  min_los: 2,
                  max_los: 14,
                },
              ],
            },
          ],
        },
      );
    });
  });

  describe('Inbound Payload Mapping', () => {
    it('transforms Agoda webhook JSON to CanonicalReservation', () => {
      const agodaPayload = {
        reservation_id: 'AGD-888',
        hotel_id: 'hotel-main',
        booking_status: 'Confirmed',
        guest_details: {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@example.com',
          contact_number: '555-0000',
        },
        stay_information: [
          {
            room_type_id: 'ext-rm-2',
            rate_category_id: 'ext-rp-2',
            occupancy: { adult: 2, child: 1 },
            daily_prices: [
              { date: '2026-06-01', amount: 200.00, currency: 'USD' },
              { date: '2026-06-02', amount: 250.00, currency: 'USD' },
            ],
          },
        ],
        check_in_date: '2026-06-01',
        check_out_date: '2026-06-03',
        payment_summary: {
          total_price: 450.00,
          currency: 'USD',
        },
        upc: {
          card_type: 'MasterCard',
          card_number: '5412xxxxxxxx1234',
          expiration_date: '12/28',
        },
      };

      const canonical: CanonicalReservation =
        adapter.parseWebhookPayload(agodaPayload);

      expect(canonical.externalBookingId).toBe('AGD-888');
      expect(canonical.channelCode).toBe('AGODA');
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
      const invalidPayload = { reservation_id: 'CONF-X' }; // missing required fields
      expect(() => adapter.parseWebhookPayload(invalidPayload)).toThrow(
        /Invalid Agoda webhook payload/,
      );
    });
  });

  describe('Reservation Acknowledgement', () => {
    it('calls client to acknowledge', async () => {
      client.acknowledgeReservation.mockResolvedValue({
        status: 200,
        batch_id: 'ack-123',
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
