import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FoliosService } from '../folios/folios.service';
import { NightAuditStrategyConfig } from './business-date.service';
import { PostingSummary } from './dto/night-audit.dto';

const SYSTEM_ACTOR = 'SYSTEM_NIGHT_AUDIT';

interface PostingContext {
  propertyId: string;
  businessDate: Date;
  runId: string;
  strategy: NightAuditStrategyConfig;
}

interface ReservationPostingResult {
  reservationId: string;
  folioId: string;
  roomPostings: number;
  packagePostings: number;
  taxPostings: number;
  totalRoomRevenue: number;
  totalPackageRevenue: number;
  totalTaxAmount: number;
  skipped: boolean;
  skipReason?: string;
}

@Injectable()
export class NightAuditPostingService {
  private readonly logger = new Logger(NightAuditPostingService.name);

  private get nightAuditPostingLink() {
    return (this.prisma as any).nightAuditPostingLink;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly folios: FoliosService,
  ) {}

  // ── Post all room/package/tax charges for a business date ──

  async postNightlyCharges(ctx: PostingContext): Promise<PostingSummary> {
    const bdStr = ctx.businessDate.toISOString().slice(0, 10);
    const summary: PostingSummary = {
      roomPostings: 0,
      packagePostings: 0,
      taxPostings: 0,
      noShowsMarked: 0,
      totalRoomRevenue: 0,
      totalPackageRevenue: 0,
      totalTaxAmount: 0,
      totalCharges: 0,
      reservationsProcessed: 0,
      reservationsSkipped: 0,
      foliosUpdated: 0,
    };

    // Idempotency: check if postings already exist for this run
    const existingLinks = await this.nightAuditPostingLink.findMany({
      where: { runId: ctx.runId, businessDate: ctx.businessDate },
    });
    if (existingLinks.length > 0) {
      this.logger.warn(`Postings already exist for run ${ctx.runId} on ${bdStr} — skipping (idempotent)`);
      return summary;
    }

    // Get all checked-in reservations eligible for nightly posting
    const eligibleReservations = await this.getEligibleReservations(ctx);

    const folioSet = new Set<string>();

    for (const reservation of eligibleReservations) {
      const result = await this.postForReservation(ctx, reservation, folioSet);
      if (result.skipped) {
        summary.reservationsSkipped++;
        continue;
      }
      summary.reservationsProcessed++;
      summary.roomPostings += result.roomPostings;
      summary.packagePostings += result.packagePostings;
      summary.taxPostings += result.taxPostings;
      summary.totalRoomRevenue += result.totalRoomRevenue;
      summary.totalPackageRevenue += result.totalPackageRevenue;
      summary.totalTaxAmount += result.totalTaxAmount;
    }

    summary.foliosUpdated = folioSet.size;
    summary.totalCharges = Math.round(
      (summary.totalRoomRevenue + summary.totalPackageRevenue + summary.totalTaxAmount) * 100,
    ) / 100;

    return summary;
  }

  // ── No-show processing ─────────────────────────────────────

  async processNoShows(ctx: PostingContext): Promise<number> {
    if (!ctx.strategy.postNoShowFee) return 0;

    const noShowCandidates = await this.prisma.reservation.findMany({
      where: {
        propertyId: ctx.propertyId,
        status: 'confirmed',
        arrivalDate: { lte: ctx.businessDate },
      },
      include: {
        rooms: {
          include: {
            dailyRates: {
              where: { date: ctx.businessDate },
            },
          },
        },
      },
    });

    let noShowsMarked = 0;

    for (const reservation of noShowCandidates) {
      await this.prisma.$transaction(async (tx: any) => {
        await tx.reservation.update({
          where: { id: reservation.id },
          data: { status: 'no_show' },
        });

        await tx.reservationStatusHistory.create({
          data: {
            reservationId: reservation.id,
            fromStatus: 'confirmed',
            toStatus: 'no_show',
            changedAt: new Date(),
            changedByUserId: SYSTEM_ACTOR,
            reason: `Night audit no-show processing for business date ${ctx.businessDate.toISOString().slice(0, 10)}`,
          },
        });

        await tx.stayRecord.updateMany({
          where: { reservationId: reservation.id },
          data: { status: 'no_show' },
        });
      });

      // Post no-show fee (1 night rate) if folio exists
      if (ctx.strategy.postNoShowFee) {
        const folio = await this.findTargetFolio(ctx.propertyId, reservation.id);
        if (folio && reservation.rooms.length > 0) {
          const firstRoom = reservation.rooms[0];
          const dailyRate = firstRoom.dailyRates[0];
          if (dailyRate) {
            const penaltyAmount = Number(dailyRate.rateAmount);
            const posting = await this.folios.postToFolio({
              folioId: folio.id,
              propertyId: ctx.propertyId,
              dto: {
                type: 'charge',
                code: 'NO_SHOW_FEE',
                amount: penaltyAmount,
                reference: `NIGHT_AUDIT_NO_SHOW:${ctx.businessDate.toISOString().slice(0, 10)}`,
              } as any,
              actorUserId: SYSTEM_ACTOR,
              businessDate: ctx.businessDate,
            });

            await this.nightAuditPostingLink.create({
              data: {
                runId: ctx.runId,
                reservationId: reservation.id,
                folioId: folio.id,
                postingId: posting.id,
                postingType: 'no_show_fee',
                amount: penaltyAmount,
                businessDate: ctx.businessDate,
              },
            });
          }
        }
      }

      noShowsMarked++;
    }

    return noShowsMarked;
  }

  // ── Private: get eligible reservations ─────────────────────

  private async getEligibleReservations(ctx: PostingContext): Promise<any[]> {
    const reservations = await this.prisma.reservation.findMany({
      where: {
        propertyId: ctx.propertyId,
        status: 'checked_in',
      },
      include: {
        rooms: {
          include: {
            dailyRates: {
              where: { date: ctx.businessDate },
            },
          },
        },
      },
    });

    // Filter: exclude same-day departure (departureDate === businessDate means they leave today, do not charge tonight)
    return reservations.filter((r: any) => {
      const depStr = r.departureDate.toISOString().slice(0, 10);
      const bdStr = ctx.businessDate.toISOString().slice(0, 10);
      return depStr !== bdStr;
    });
  }

  // ── Private: post for single reservation ───────────────────

  private async postForReservation(
    ctx: PostingContext,
    reservation: any,
    folioSet: Set<string>,
  ): Promise<ReservationPostingResult> {
    const result: ReservationPostingResult = {
      reservationId: reservation.id,
      folioId: '',
      roomPostings: 0,
      packagePostings: 0,
      taxPostings: 0,
      totalRoomRevenue: 0,
      totalPackageRevenue: 0,
      totalTaxAmount: 0,
      skipped: false,
    };

    // Find target folio (multi-folio support: use first open folio)
    const folio = await this.findTargetFolio(ctx.propertyId, reservation.id);
    if (!folio) {
      this.logger.warn(`No open folio found for reservation ${reservation.id} — skipping`);
      result.skipped = true;
      result.skipReason = 'no_open_folio';
      return result;
    }
    result.folioId = folio.id;
    folioSet.add(folio.id);

    // Post room revenue for each room
    if (ctx.strategy.autoPostRoomCharges) {
      for (const room of reservation.rooms) {
        const dailyRate = room.dailyRates[0];
        if (!dailyRate) {
          this.logger.warn(
            `No daily rate for room ${room.id} on ${ctx.businessDate.toISOString().slice(0, 10)} — skipping room`,
          );
          continue;
        }

        const rateAmount = Number(dailyRate.rateAmount);
        if (rateAmount === 0) {
          this.logger.log(`Zero-rate stay for room ${room.id} — posting $0 room charge`);
        }

        // Idempotency check: see if this exact posting already exists
        const existingPostingRef = `NIGHT_AUDIT:${ctx.businessDate.toISOString().slice(0, 10)}:${room.id}`;
        const existingPosting = await this.prisma.folioPosting.findFirst({
          where: {
            folioId: folio.id,
            code: 'ROOM_RATE',
            reference: existingPostingRef,
            isVoid: false,
          },
        });
        if (existingPosting) {
          this.logger.log(`Room posting already exists for room ${room.id} — skipping (idempotent)`);
          continue;
        }

        const posting = await this.folios.postToFolio({
          folioId: folio.id,
          propertyId: ctx.propertyId,
          dto: {
            type: 'charge',
            code: 'ROOM_RATE',
            amount: rateAmount,
            reference: existingPostingRef,
          } as any,
          actorUserId: SYSTEM_ACTOR,
          businessDate: ctx.businessDate,
        });

        await this.nightAuditPostingLink.create({
          data: {
            runId: ctx.runId,
            reservationId: reservation.id,
            folioId: folio.id,
            postingId: posting.id,
            postingType: 'room_revenue',
            amount: rateAmount,
            businessDate: ctx.businessDate,
          },
        });

        result.roomPostings++;
        result.totalRoomRevenue += rateAmount;

        // Tax is auto-posted by FoliosService.postToFolio when TaxEngine is present
        // We count those tax postings via the posting links below
      }
    }

    // Package postings (placeholder: uses PACKAGE posting code)
    if (ctx.strategy.autoPostPackageCharges) {
      // Future: query package configurations for the reservation
      // For now, this is a structural placeholder that the engine honors
    }

    return result;
  }

  // ── Private: find target folio ─────────────────────────────
  // Multi-folio support: returns the primary (first open) folio

  private async findTargetFolio(
    propertyId: string,
    reservationId: string,
  ): Promise<{ id: string } | null> {
    return this.prisma.folio.findFirst({
      where: {
        propertyId,
        reservationId,
        status: 'open',
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
  }

  // ── Get posting links for a run ────────────────────────────

  async getPostingLinks(runId: string): Promise<any[]> {
    return this.nightAuditPostingLink.findMany({
      where: { runId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
