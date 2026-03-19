import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PERMISSIONS = [
  'guest.create',
  'guest.view',
  'guest.update',
  'guest.note.add',
  'reservation.create',
  'reservation.view',
  'reservation.modify',
  'reservation.cancel',
  'reservation.checkin',
  'reservation.checkout',
  'frontdesk.view_arrivals',
  'frontdesk.view_departures',
  'frontdesk.view_inhouse',
  'folio.view',
  'folio.open',
  'folio.post_charge',
  'folio.reverse_posting',
  'payment.view',
  'payment.capture',
  'payment.refund',
  'invoice.issue',
  'invoice.view',
  'cashier.shift.open',
  'cashier.shift.close',
  'cashier.shift.view',
  'nightaudit.financial.post',
  'inventory.room_type.create',
  'inventory.room_type.view',
  'inventory.room.create',
  'inventory.room.view',
  'rates.plan.create',
  'rates.plan.view',
  'rates.rate.set',
  'rates.override.set',
  'rates.calendar.view',
  'availability.view',
  'availability.check',
  'restrictions.set',
  'restrictions.view',
  'channel.create',
  'channel.view',
  'channel.manage',
  'channel.publish_ari',
  'channel.import_booking',
];

const ROLES = [
  'SUPER_ADMIN',
  'PROPERTY_ADMIN',
  'FRONT_DESK',
  'REVENUE_MANAGER',
  'HOUSEKEEPING',
  'ACCOUNTANT',
  'CASHIER',
] as const;

async function main() {
  // Permissions
  for (const key of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key },
      update: {},
      create: {
        key,
        description: key,
      },
    });
  }

  // System roles
  const roleRecords = {} as Record<(typeof ROLES)[number], { id: string }>;
  for (const name of ROLES) {
    const role = await prisma.role.upsert({
      where: { name },
      update: {},
      create: {
        name,
        isSystem: true,
      },
    });
    roleRecords[name] = { id: role.id };
  }

  const allPermissions = await prisma.permission.findMany();

  const grantAll = (roleName: (typeof ROLES)[number]) =>
    allPermissions.map((p) => ({
      roleId: roleRecords[roleName].id,
      permissionKey: p.key,
    }));

  const grants: { roleId: string; permissionKey: string }[] = [];

  // SUPER_ADMIN gets everything
  grants.push(...grantAll('SUPER_ADMIN'));

  // PROPERTY_ADMIN: everything for guests, reservations, frontdesk
  grants.push(
    ...allPermissions
      .filter((p) =>
        [
          'guest.',
          'reservation.',
          'frontdesk.view_arrivals',
          'frontdesk.view_departures',
          'frontdesk.view_inhouse',
        ].some((prefix) => p.key.startsWith(prefix) || p.key === prefix),
      )
      .map((p) => ({
        roleId: roleRecords.PROPERTY_ADMIN.id,
        permissionKey: p.key,
      })),
  );

  // FRONT_DESK: guests, reservations, frontdesk listings
  grants.push(
    ...allPermissions
      .filter((p) =>
        [
          'guest.create',
          'guest.view',
          'guest.note.add',
          'reservation.create',
          'reservation.view',
          'reservation.modify',
          'reservation.cancel',
          'reservation.checkin',
          'reservation.checkout',
          'frontdesk.view_arrivals',
          'frontdesk.view_departures',
          'frontdesk.view_inhouse',
        ].includes(p.key),
      )
      .map((p) => ({
        roleId: roleRecords.FRONT_DESK.id,
        permissionKey: p.key,
      })),
  );

  // REVENUE_MANAGER: view/modify reservations
  grants.push(
    ...allPermissions
      .filter((p) =>
        ['reservation.view', 'reservation.modify'].includes(p.key),
      )
      .map((p) => ({
        roleId: roleRecords.REVENUE_MANAGER.id,
        permissionKey: p.key,
      })),
  );

  // HOUSEKEEPING: can view in-house list
  grants.push(
    ...allPermissions
      .filter((p) => p.key === 'frontdesk.view_inhouse')
      .map((p) => ({
        roleId: roleRecords.HOUSEKEEPING.id,
        permissionKey: p.key,
      })),
  );

  // ACCOUNTANT: folio + invoice + payments
  grants.push(
    ...allPermissions
      .filter((p) =>
        [
          'folio.view',
          'folio.open',
          'folio.post_charge',
          'folio.reverse_posting',
          'payment.capture',
          'payment.refund',
          'invoice.issue',
          'invoice.view',
        ].includes(p.key),
      )
      .map((p) => ({
        roleId: roleRecords.ACCOUNTANT.id,
        permissionKey: p.key,
      })),
  );

  // CASHIER: payments and cashier shifts
  grants.push(
    ...allPermissions
      .filter((p) =>
        [
          'payment.view',
          'payment.capture',
          'payment.refund',
          'cashier.shift.open',
          'cashier.shift.close',
          'cashier.shift.view',
        ].includes(p.key),
      )
      .map((p) => ({
        roleId: roleRecords.CASHIER.id,
        permissionKey: p.key,
      })),
  );

  // Upsert role_permissions
  for (const g of grants) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionKey: {
          roleId: g.roleId,
          permissionKey: g.permissionKey,
        },
      },
      update: {},
      create: {
        roleId: g.roleId,
        permissionKey: g.permissionKey,
      },
    });
  }
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import {
  PrismaClient,
  OrganizationPlan,
  OrganizationStatus,
  PropertyStatus,
  SystemRole,
  UserStatus,
  ChannelCode,
  RatePlanType,
  TaxType,
} from './generated/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding Hospitalix database...');

  // --- Clean existing data ---
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.channelSyncAttempt.deleteMany(),
    prisma.channelSyncJob.deleteMany(),
    prisma.channelBookingEvent.deleteMany(),
    prisma.channelErrorQueue.deleteMany(),
    prisma.channelPayloadLog.deleteMany(),
    prisma.channelRateMapping.deleteMany(),
    prisma.channelRoomMapping.deleteMany(),
    prisma.propertyChannelConnection.deleteMany(),
    prisma.channel.deleteMany(),
    prisma.refund.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.folioPosting.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.folio.deleteMany(),
    prisma.noShowRecord.deleteMany(),
    prisma.cancellationRecord.deleteMany(),
    prisma.checkoutRecord.deleteMany(),
    prisma.checkinRecord.deleteMany(),
    prisma.reservationStatusHistory.deleteMany(),
    prisma.reservationNote.deleteMany(),
    prisma.reservationDailyRate.deleteMany(),
    prisma.reservationRoom.deleteMany(),
    prisma.externalReservationId.deleteMany(),
    prisma.reservation.deleteMany(),
    prisma.guestDocument.deleteMany(),
    prisma.guestPreference.deleteMany(),
    prisma.guestProfile.deleteMany(),
    prisma.overrideRateEntry.deleteMany(),
    prisma.restrictionRule.deleteMany(),
    prisma.ratePlanRule.deleteMany(),
    prisma.ratePlan.deleteMany(),
    prisma.availabilitySnapshot.deleteMany(),
    prisma.roomInventoryAllocation.deleteMany(),
    prisma.housekeepingStatusRecord.deleteMany(),
    prisma.inspectionRecord.deleteMany(),
    prisma.housekeepingTask.deleteMany(),
    prisma.lostFoundItem.deleteMany(),
    prisma.roomStatusRecord.deleteMany(),
    prisma.roomBlock.deleteMany(),
    prisma.roomMaintenance.deleteMany(),
    prisma.room.deleteMany(),
    prisma.roomType.deleteMany(),
    prisma.floor.deleteMany(),
    prisma.building.deleteMany(),
    prisma.chargeCode.deleteMany(),
    prisma.cashierShift.deleteMany(),
    prisma.documentSequence.deleteMany(),
    prisma.businessIdentity.deleteMany(),
    prisma.currencyConfiguration.deleteMany(),
    prisma.taxConfiguration.deleteMany(),
    prisma.propertySetting.deleteMany(),
    prisma.propertyUser.deleteMany(),
    prisma.property.deleteMany(),
    prisma.userSession.deleteMany(),
    prisma.organizationUser.deleteMany(),
    prisma.user.deleteMany(),
    prisma.organization.deleteMany(),
  ]);

  // --- Organization ---
  const org = await prisma.organization.create({
    data: {
      name: 'Hospitalix Demo Hotels',
      slug: 'hospitalix-demo',
      plan: OrganizationPlan.ENTERPRISE,
      status: OrganizationStatus.ACTIVE,
    },
  });
  console.log(`✅ Organization: ${org.name}`);

  // --- Users ---
  const passwordHash = await bcrypt.hash('Admin@1234', 12);

  const superAdmin = await prisma.user.create({
    data: {
      email: 'admin@hospitalix.com',
      passwordHash,
      firstName: 'Super',
      lastName: 'Admin',
      status: UserStatus.ACTIVE,
    },
  });

  const frontDeskUser = await prisma.user.create({
    data: {
      email: 'frontdesk@hospitalix.com',
      passwordHash,
      firstName: 'Alex',
      lastName: 'Johnson',
      status: UserStatus.ACTIVE,
    },
  });

  const revenueManager = await prisma.user.create({
    data: {
      email: 'revenue@hospitalix.com',
      passwordHash,
      firstName: 'Sarah',
      lastName: 'Chen',
      status: UserStatus.ACTIVE,
    },
  });

  const hkManager = await prisma.user.create({
    data: {
      email: 'housekeeping@hospitalix.com',
      passwordHash,
      firstName: 'Maria',
      lastName: 'Santos',
      status: UserStatus.ACTIVE,
    },
  });

  await prisma.organizationUser.createMany({
    data: [
      { organizationId: org.id, userId: superAdmin.id, role: SystemRole.SUPER_ADMIN },
      { organizationId: org.id, userId: frontDeskUser.id, role: SystemRole.FRONT_DESK },
      { organizationId: org.id, userId: revenueManager.id, role: SystemRole.REVENUE_MANAGER },
      { organizationId: org.id, userId: hkManager.id, role: SystemRole.HK_MANAGER },
    ],
  });

  console.log('✅ Users created');

  // --- Property 1: The Grand Maldivian ---
  const property = await prisma.property.create({
    data: {
      organizationId: org.id,
      name: 'The Grand Maldivian',
      code: 'TGM',
      address: 'North Malé Atoll',
      city: 'Malé',
      country: 'MV',
      timezone: 'Indian/Maldives',
      checkInTime: '14:00',
      checkOutTime: '12:00',
      baseCurrency: 'USD',
      phone: '+960 300 0000',
      email: 'info@grandmaldivian.com',
      website: 'https://grandmaldivian.com',
      status: PropertyStatus.ACTIVE,
    },
  });

  await prisma.businessIdentity.create({
    data: {
      propertyId: property.id,
      legalName: 'Grand Maldivian Pvt Ltd',
      registrationNumber: '2024-MV-001',
      vatNumber: 'MV-VAT-001',
      invoiceHeader: 'The Grand Maldivian\nNorth Malé Atoll, Republic of Maldives',
      invoiceFooter: 'Thank you for staying with us. We hope to welcome you again.',
    },
  });

  // Document sequences
  await prisma.documentSequence.createMany({
    data: [
      { propertyId: property.id, type: 'reservation', prefix: 'RES', lastNumber: 1000, paddingLength: 6 },
      { propertyId: property.id, type: 'invoice', prefix: 'INV', lastNumber: 0, paddingLength: 6 },
      { propertyId: property.id, type: 'receipt', prefix: 'RCT', lastNumber: 0, paddingLength: 6 },
      { propertyId: property.id, type: 'folio', prefix: 'FOL', lastNumber: 0, paddingLength: 6 },
    ],
  });

  // Tax config
  await prisma.taxConfiguration.createMany({
    data: [
      { propertyId: property.id, name: 'Tourism GST', code: 'TGST', rate: 16, type: TaxType.PERCENTAGE, appliesTo: 'accommodation', isInclusive: false },
      { propertyId: property.id, name: 'Green Tax', code: 'GT', rate: 6, type: TaxType.FIXED_PER_NIGHT, appliesTo: 'accommodation', isInclusive: false },
      { propertyId: property.id, name: 'Service Charge', code: 'SC', rate: 10, type: TaxType.PERCENTAGE, appliesTo: 'all', isInclusive: false },
    ],
  });

  // Currency
  await prisma.currencyConfiguration.createMany({
    data: [
      { propertyId: property.id, currencyCode: 'USD', exchangeRate: 1.0, isBase: true },
      { propertyId: property.id, currencyCode: 'EUR', exchangeRate: 0.92 },
      { propertyId: property.id, currencyCode: 'GBP', exchangeRate: 0.79 },
    ],
  });

  // Charge codes
  await prisma.chargeCode.createMany({
    data: [
      { propertyId: property.id, code: 'ROOM', name: 'Room Charge', category: 'accommodation' },
      { propertyId: property.id, code: 'FB', name: 'Food & Beverage', category: 'food' },
      { propertyId: property.id, code: 'MINI', name: 'Minibar', category: 'minibar' },
      { propertyId: property.id, code: 'LAUN', name: 'Laundry', category: 'laundry' },
      { propertyId: property.id, code: 'TRNS', name: 'Transport', category: 'transport' },
      { propertyId: property.id, code: 'SPA', name: 'Spa', category: 'other' },
      { propertyId: property.id, code: 'TGST', name: 'Tourism GST 16%', category: 'tax' },
      { propertyId: property.id, code: 'GT', name: 'Green Tax', category: 'tax' },
    ],
  });

  await prisma.propertyUser.createMany({
    data: [
      { propertyId: property.id, userId: superAdmin.id, role: SystemRole.PROPERTY_ADMIN },
      { propertyId: property.id, userId: frontDeskUser.id, role: SystemRole.FRONT_DESK },
      { propertyId: property.id, userId: revenueManager.id, role: SystemRole.REVENUE_MANAGER },
      { propertyId: property.id, userId: hkManager.id, role: SystemRole.HK_MANAGER },
    ],
  });

  console.log(`✅ Property: ${property.name}`);

  // --- Building & Floors ---
  const building = await prisma.building.create({
    data: { propertyId: property.id, name: 'Main Resort', code: 'MAIN' },
  });

  const beachFloor = await prisma.floor.create({
    data: { propertyId: property.id, buildingId: building.id, number: 0, name: 'Beach Level' },
  });

  const waterFloor = await prisma.floor.create({
    data: { propertyId: property.id, buildingId: building.id, number: 1, name: 'Over-Water Level' },
  });

  // --- Room Types ---
  const beachVilla = await prisma.roomType.create({
    data: {
      propertyId: property.id,
      name: 'Beach Villa',
      code: 'BV',
      description: 'Luxurious beachfront villa with private pool',
      maxOccupancy: 2,
      maxAdults: 2,
      maxChildren: 1,
      baseRate: 450.00,
      amenities: ['private-pool', 'beach-access', 'outdoor-shower', 'butler-service', 'minibar'],
      isActive: true,
      sortOrder: 1,
    },
  });

  const waterBungalow = await prisma.roomType.create({
    data: {
      propertyId: property.id,
      name: 'Water Bungalow',
      code: 'WB',
      description: 'Overwater bungalow with glass floor panel and ocean view',
      maxOccupancy: 2,
      maxAdults: 2,
      maxChildren: 0,
      baseRate: 750.00,
      amenities: ['glass-floor', 'overwater-deck', 'snorkel-gear', 'butler-service', 'minibar'],
      isActive: true,
      sortOrder: 2,
    },
  });

  const familyVilla = await prisma.roomType.create({
    data: {
      propertyId: property.id,
      name: 'Family Beach Villa',
      code: 'FBV',
      description: 'Spacious two-bedroom family villa with private pool',
      maxOccupancy: 4,
      maxAdults: 2,
      maxChildren: 2,
      baseRate: 900.00,
      amenities: ['private-pool', 'beach-access', 'kids-club', 'butler-service', 'minibar', 'two-bedrooms'],
      isActive: true,
      sortOrder: 3,
    },
  });

  console.log('✅ Room types created');

  // --- Rooms ---
  const beachVillaRooms = await Promise.all(
    ['BV-01', 'BV-02', 'BV-03', 'BV-04', 'BV-05'].map((number) =>
      prisma.room.create({
        data: { propertyId: property.id, roomTypeId: beachVilla.id, floorId: beachFloor.id, number, isActive: true },
      }),
    ),
  );

  const waterBungalowRooms = await Promise.all(
    ['WB-01', 'WB-02', 'WB-03', 'WB-04'].map((number) =>
      prisma.room.create({
        data: { propertyId: property.id, roomTypeId: waterBungalow.id, floorId: waterFloor.id, number, isActive: true },
      }),
    ),
  );

  const familyVillaRooms = await Promise.all(
    ['FBV-01', 'FBV-02'].map((number) =>
      prisma.room.create({
        data: { propertyId: property.id, roomTypeId: familyVilla.id, floorId: beachFloor.id, number, isActive: true },
      }),
    ),
  );

  const allRooms = [...beachVillaRooms, ...waterBungalowRooms, ...familyVillaRooms];

  // Room status records
  await prisma.roomStatusRecord.createMany({
    data: allRooms.map((room) => ({
      roomId: room.id,
      housekeepingStatus: 'CLEAN' as any,
      maintenanceStatus: 'AVAILABLE' as any,
      isBlocked: false,
    })),
  });

  console.log(`✅ ${allRooms.length} rooms created`);

  // --- Rate Plans ---
  const publicRate = await prisma.ratePlan.create({
    data: {
      propertyId: property.id,
      name: 'Best Available Rate',
      code: 'BAR',
      type: RatePlanType.PUBLIC,
      mealPlan: 'bb',
      isActive: true,
      isChannelPublishable: true,
      cancellationPolicy: { type: 'flexible', daysBeforeArrival: 3, penalty: 'one_night' },
    },
  });

  const nonRefundableRate = await prisma.ratePlan.create({
    data: {
      propertyId: property.id,
      name: 'Non-Refundable Rate',
      code: 'NRF',
      type: RatePlanType.PUBLIC,
      mealPlan: 'bb',
      isActive: true,
      isChannelPublishable: true,
      cancellationPolicy: { type: 'non_refundable' },
    },
  });

  const allInclusiveRate = await prisma.ratePlan.create({
    data: {
      propertyId: property.id,
      name: 'All Inclusive Package',
      code: 'AI-PKG',
      type: RatePlanType.PACKAGE,
      mealPlan: 'ai',
      isActive: true,
      isChannelPublishable: false,
      cancellationPolicy: { type: 'flexible', daysBeforeArrival: 7, penalty: 'full' },
    },
  });

  console.log('✅ Rate plans created');

  // --- Channels ---
  await prisma.channel.createMany({
    data: [
      {
        name: 'Booking.com',
        code: ChannelCode.BOOKING_COM,
        logoUrl: 'https://cdn.hospitalix.com/channels/booking-com.svg',
        capabilityMatrix: {
          supports_push_ari: true,
          supports_pull_bookings: true,
          supports_reservation_ack: true,
          supports_confirmation_number_push: true,
          supports_virtual_cards: true,
          supports_min_max_los: true,
          supports_cta_ctd: true,
          supports_webhooks: true,
          supports_polling_only: false,
          supports_message_sync: true,
          supports_payment_sync: true,
        },
        apiVersion: 'v2',
      },
      {
        name: 'Expedia',
        code: ChannelCode.EXPEDIA,
        logoUrl: 'https://cdn.hospitalix.com/channels/expedia.svg',
        capabilityMatrix: {
          supports_push_ari: true,
          supports_pull_bookings: true,
          supports_reservation_ack: false,
          supports_confirmation_number_push: true,
          supports_virtual_cards: true,
          supports_min_max_los: true,
          supports_cta_ctd: true,
          supports_webhooks: false,
          supports_polling_only: true,
          supports_message_sync: false,
          supports_payment_sync: true,
        },
        apiVersion: 'v3',
      },
      {
        name: 'Agoda',
        code: ChannelCode.AGODA,
        logoUrl: 'https://cdn.hospitalix.com/channels/agoda.svg',
        capabilityMatrix: {
          supports_push_ari: true,
          supports_pull_bookings: true,
          supports_reservation_ack: true,
          supports_confirmation_number_push: false,
          supports_virtual_cards: false,
          supports_min_max_los: true,
          supports_cta_ctd: true,
          supports_webhooks: true,
          supports_polling_only: false,
          supports_message_sync: false,
          supports_payment_sync: false,
        },
        apiVersion: 'v1',
      },
      {
        name: 'Airbnb',
        code: ChannelCode.AIRBNB,
        logoUrl: 'https://cdn.hospitalix.com/channels/airbnb.svg',
        capabilityMatrix: {
          supports_push_ari: true,
          supports_pull_bookings: true,
          supports_reservation_ack: false,
          supports_confirmation_number_push: false,
          supports_virtual_cards: false,
          supports_min_max_los: true,
          supports_cta_ctd: false,
          supports_webhooks: true,
          supports_polling_only: false,
          supports_message_sync: true,
          supports_payment_sync: false,
        },
        apiVersion: 'v2',
      },
    ],
  });

  console.log('✅ Channels seeded');

  // --- Sample Guest ---
  const guest = await prisma.guestProfile.create({
    data: {
      organizationId: org.id,
      propertyId: property.id,
      salutation: 'Mr.',
      firstName: 'James',
      lastName: 'Williams',
      email: 'james.williams@example.com',
      phone: '+1 555 000 1234',
      nationality: 'US',
      vipStatus: 'VIP',
      notes: 'Repeat guest, prefers overwater bungalow, champagne on arrival',
    },
  });

  await prisma.guestPreference.createMany({
    data: [
      { guestId: guest.id, category: 'pillow', preference: 'firm', notes: 'Always requests extra firm pillows' },
      { guestId: guest.id, category: 'floor', preference: 'overwater', notes: 'Prefers overwater bungalows' },
      { guestId: guest.id, category: 'amenity', preference: 'champagne', notes: 'Welcome bottle on arrival' },
    ],
  });

  // --- Sample Reservation ---
  const arrival = new Date();
  arrival.setDate(arrival.getDate() + 3);
  const departure = new Date(arrival);
  departure.setDate(departure.getDate() + 7);

  const reservation = await prisma.reservation.create({
    data: {
      propertyId: property.id,
      confirmationNumber: 'RES-001001',
      source: 'DIRECT',
      status: 'CONFIRMED',
      guestProfileId: guest.id,
      arrivalDate: arrival,
      departureDate: departure,
      adults: 2,
      children: 0,
      roomsCount: 1,
      totalAmount: 5250.00,
      currency: 'USD',
      specialRequests: 'Champagne on arrival. High floor preferred.',
      createdBy: superAdmin.id,
    },
  });

  const reservationRoom = await prisma.reservationRoom.create({
    data: {
      reservationId: reservation.id,
      roomTypeId: waterBungalow.id,
      roomId: waterBungalowRooms[0].id,
      arrivalDate: arrival,
      departureDate: departure,
      adults: 2,
      children: 0,
      ratePlanId: publicRate.id,
      ratePerNight: 750.00,
      status: 'CONFIRMED',
    },
  });

  // Daily rates for the reservation
  const dailyRates = [];
  const cursor = new Date(arrival);
  while (cursor < departure) {
    dailyRates.push({ reservationRoomId: reservationRoom.id, date: new Date(cursor), rate: 750.00, currency: 'USD' });
    cursor.setDate(cursor.getDate() + 1);
  }
  await prisma.reservationDailyRate.createMany({ data: dailyRates });

  await prisma.reservationStatusHistory.create({
    data: {
      reservationId: reservation.id,
      toStatus: 'CONFIRMED',
      changedBy: superAdmin.id,
      reason: 'Initial reservation creation',
    },
  });

  // Folio
  const folio = await prisma.folio.create({
    data: {
      propertyId: property.id,
      reservationId: reservation.id,
      windowNumber: 1,
      guestName: 'James Williams',
      billTo: 'guest',
      status: 'OPEN',
      balance: 5250.00,
      currency: 'USD',
    },
  });

  console.log(`✅ Sample reservation: ${reservation.confirmationNumber}`);
  console.log('✅ Folio created');
  console.log('\n🎉 Seed completed successfully!\n');
  console.log('Login credentials:');
  console.log('  Admin:       admin@hospitalix.com / Admin@1234');
  console.log('  Front Desk:  frontdesk@hospitalix.com / Admin@1234');
  console.log('  Revenue Mgr: revenue@hospitalix.com / Admin@1234');
  console.log('  HK Manager:  housekeeping@hospitalix.com / Admin@1234');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
