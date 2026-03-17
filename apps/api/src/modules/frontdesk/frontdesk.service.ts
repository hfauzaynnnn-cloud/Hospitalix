import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FrontDeskService {
  constructor(private readonly prisma: PrismaService) {}

  arrivalsForDate(propertyId: string, dateIso: string) {
    const date = new Date(dateIso);
    return this.prisma.reservation.findMany({
      where: {
        propertyId,
        arrivalDate: date,
        status: { in: ['new', 'tentative', 'confirmed'] },
      },
    });
  }

  departuresForDate(propertyId: string, dateIso: string) {
    const date = new Date(dateIso);
    return this.prisma.reservation.findMany({
      where: {
        propertyId,
        departureDate: date,
        status: 'checked_in',
      },
    });
  }

  inHouse(propertyId: string) {
    return this.prisma.reservation.findMany({
      where: {
        propertyId,
        status: 'checked_in',
      },
    });
  }
}

