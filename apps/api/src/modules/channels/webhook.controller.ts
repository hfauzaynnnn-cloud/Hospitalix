import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { BookingImportService } from './booking-import.service';
import { ChannelsService } from './channels.service';
import { ChannelAdapterRegistry } from './adapters/channel-adapter.registry';
import { CanonicalReservation } from './interfaces/channel-adapter.interface';

/**
 * Webhook endpoint for inbound OTA booking payloads.
 * Route: POST /webhooks/channels/:channelCode
 *
 * This controller is intentionally NOT behind the PermissionsGuard —
 * webhook calls come from OTAs, not authenticated PMS users.
 * Authentication is via webhook secret header verification.
 */
@Controller('webhooks/channels')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly bookingImport: BookingImportService,
    private readonly channels: ChannelsService,
    private readonly adapterRegistry: ChannelAdapterRegistry,
  ) {}

  @Post(':channelCode')
  @HttpCode(200)
  async handleWebhook(
    @Param('channelCode') channelCode: string,
    @Headers('x-property-id') propertyId: string,
    @Headers('x-webhook-secret') webhookSecret: string,
    @Body() rawPayload: unknown,
  ) {
    if (!propertyId) {
      throw new BadRequestException({
        code: 'WH_001',
        message: 'Missing x-property-id header',
      });
    }

    // ── Verify webhook secret ─────────────────────────────
    const channel = await this.channels.findChannelByPropertyAndCode(propertyId, channelCode);
    if (!channel) {
      throw new BadRequestException({
        code: 'WH_002',
        message: `No channel connection found for ${channelCode} on this property`,
      });
    }

    if (channel.webhookSecret && channel.webhookSecret !== webhookSecret) {
      throw new BadRequestException({
        code: 'WH_003',
        message: 'Invalid webhook secret',
      });
    }

    if (channel.status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'WH_004',
        message: 'Channel is not active',
      });
    }

    // ── Parse via registered adapter or fallback ──────────
    let canonical: CanonicalReservation;
    const adapter = this.adapterRegistry.resolve(channelCode);

    if (adapter) {
      try {
        canonical = adapter.parseWebhookPayload(rawPayload);
      } catch (err: any) {
        throw new BadRequestException({
          code: 'WH_005',
          message: `Adapter parse error: ${err.message}`,
        });
      }
    } else {
      // Fallback: expect canonical format directly
      canonical = rawPayload as CanonicalReservation;
    }

    if (!canonical.externalBookingId || !canonical.guest || !canonical.rooms) {
      throw new BadRequestException({
        code: 'WH_005',
        message: 'Invalid webhook payload: missing required fields (externalBookingId, guest, rooms)',
      });
    }

    this.logger.log(
      `Webhook received: ${channelCode}:${canonical.externalBookingId} for property ${propertyId}`,
    );

    // ── Import booking ────────────────────────────────────
    const result = await this.bookingImport.importBooking({
      propertyId,
      channelCode,
      rawPayload,
      canonical,
      actorUserId: 'system',
      ipAddress: null,
    });

    return {
      status: result.status,
      reservationId: result.reservationId,
      error: result.error,
    };
  }
}
