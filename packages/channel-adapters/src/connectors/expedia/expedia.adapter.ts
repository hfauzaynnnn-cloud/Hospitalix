import { Injectable, Logger, NotImplementedException } from '@nestjs/common';
import { ChannelAdapter, ChannelCredentials, ConnectionResult, ValidationResult, CapabilityMatrix, HealthStatus, ExternalPropertyData, ExternalRoomType, ExternalRatePlan, DateWindow, InventoryPushPayload, RatePushPayload, RestrictionPushPayload, PushResult, CanonicalReservation, CanonicalModification, CanonicalCancellation, PaymentInfo, ChannelMessage, RetryResult, ReconciliationResult } from '../../interfaces/channel-adapter.interface';

/**
 * Expedia Group Channel Adapter Skeleton
 * Requires official Expedia Partner Central (EPC) onboarding and EPS (Expedia Partner Solutions) access.
 * API access uses official Expedia Lodging Supply APIs (not demand/shopping APIs).
 */
@Injectable()
export class ExpediaAdapter implements ChannelAdapter {
  readonly channelCode = 'EXPEDIA';
  private readonly logger = new Logger(ExpediaAdapter.name);
  private readonly apiBase = process.env.EXPEDIA_API_BASE || 'https://services.expediapartnercentral.com';

  async connect(connectionId: string, credentials: ChannelCredentials): Promise<ConnectionResult> {
    const validation = await this.validateCredentials(credentials);
    if (!validation.valid) return { success: false, message: validation.message };
    return { success: true, message: 'Connected to Expedia', externalPropertyId: credentials.hotelId };
  }

  async disconnect(connectionId: string): Promise<void> {
    this.logger.log(`[${connectionId}] Disconnecting Expedia`);
  }

  async validateCredentials(credentials: ChannelCredentials): Promise<ValidationResult> {
    if (!credentials.hotelId || !credentials.apiKey || !credentials.apiSecret) {
      return { valid: false, message: 'Hotel ID, API Key, and API Secret required for Expedia' };
    }
    this.logger.warn('[SKELETON] Expedia credential validation requires official EPS API access');
    return { valid: true, message: 'Credential format valid. Live validation requires official EPS API.', details: { hotelId: credentials.hotelId } };
  }

  async fetchCapabilities(connectionId: string): Promise<CapabilityMatrix> {
    return {
      supports_push_ari: true, supports_pull_bookings: true, supports_reservation_ack: false,
      supports_confirmation_number_push: true, supports_virtual_cards: true, supports_min_max_los: true,
      supports_cta_ctd: true, supports_webhooks: false, supports_polling_only: true,
      supports_message_sync: false, supports_payment_sync: true,
    };
  }

  async healthCheck(connectionId: string): Promise<HealthStatus> {
    return { healthy: true, latencyMs: 0, lastChecked: new Date(), message: 'Requires EPS implementation' };
  }

  async fetchPropertyMappings(connectionId: string): Promise<ExternalPropertyData> {
    throw new NotImplementedException('Expedia property mappings require official EPS API');
  }
  async fetchRoomTypeMappings(connectionId: string): Promise<ExternalRoomType[]> {
    throw new NotImplementedException('Expedia room type mappings require official EPS API');
  }
  async fetchRatePlanMappings(connectionId: string): Promise<ExternalRatePlan[]> {
    throw new NotImplementedException('Expedia rate plan mappings require official EPS API');
  }
  async pushInventory(connectionId: string, payload: InventoryPushPayload): Promise<PushResult> {
    throw new NotImplementedException('Expedia ARI push requires official EPS API');
  }
  async pushRates(connectionId: string, payload: RatePushPayload): Promise<PushResult> {
    throw new NotImplementedException('Expedia rate push requires official EPS API');
  }
  async pushRestrictions(connectionId: string, payload: RestrictionPushPayload): Promise<PushResult> {
    throw new NotImplementedException('Expedia restriction push requires official EPS API');
  }
  async fetchReservations(connectionId: string, window: DateWindow): Promise<CanonicalReservation[]> {
    throw new NotImplementedException('Expedia reservation retrieval requires official EPS API');
  }
  async fetchModifications(connectionId: string, window: DateWindow): Promise<CanonicalModification[]> {
    throw new NotImplementedException('Expedia modification fetch requires official EPS API');
  }
  async fetchCancellations(connectionId: string, window: DateWindow): Promise<CanonicalCancellation[]> {
    throw new NotImplementedException('Expedia cancellation fetch requires official EPS API');
  }
  async acknowledgeReservation(connectionId: string, externalId: string): Promise<void> {
    // Expedia capability matrix: supports_reservation_ack = false
    this.logger.warn(`[${connectionId}] Expedia does not require explicit booking acknowledgement`);
  }
  async pushConfirmationNumber(connectionId: string, externalId: string, confirmationNumber: string): Promise<void> {
    throw new NotImplementedException('Expedia confirmation number push requires official EPS API');
  }
  async fetchPaymentInfo(connectionId: string, externalReservationId: string): Promise<PaymentInfo | null> {
    throw new NotImplementedException('Expedia payment info requires official EPS API');
  }
  async fetchMessages(connectionId: string, externalReservationId: string): Promise<ChannelMessage[]> {
    return []; // Expedia: supports_message_sync = false
  }
  async retryFailedPayload(connectionId: string, errorId: string): Promise<RetryResult> {
    throw new NotImplementedException('Retry not yet implemented');
  }
  async reconcileState(connectionId: string, dateRange: DateWindow): Promise<ReconciliationResult> {
    throw new NotImplementedException('Expedia reconciliation requires official EPS API');
  }
}
