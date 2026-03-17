import { Injectable, Logger, NotImplementedException } from '@nestjs/common';
import { ChannelAdapter, ChannelCredentials, ConnectionResult, ValidationResult, CapabilityMatrix, HealthStatus, ExternalPropertyData, ExternalRoomType, ExternalRatePlan, DateWindow, InventoryPushPayload, RatePushPayload, RestrictionPushPayload, PushResult, CanonicalReservation, CanonicalModification, CanonicalCancellation, PaymentInfo, ChannelMessage, RetryResult, ReconciliationResult } from '../../interfaces/channel-adapter.interface';

/**
 * Airbnb Channel Adapter Skeleton
 * Requires official Airbnb Software Partner Program enrollment.
 * Uses OAuth2 authorization. Capabilities vary by partner scope level.
 * Do NOT use unofficial or undocumented Airbnb endpoints.
 */
@Injectable()
export class AirbnbAdapter implements ChannelAdapter {
  readonly channelCode = 'AIRBNB';
  private readonly logger = new Logger(AirbnbAdapter.name);

  async connect(connectionId: string, credentials: ChannelCredentials): Promise<ConnectionResult> {
    if (credentials.type !== 'oauth2' || !credentials.accessToken) {
      return { success: false, message: 'Airbnb requires OAuth2 authentication via official Software Partner Program' };
    }
    const v = await this.validateCredentials(credentials);
    if (!v.valid) return { success: false, message: v.message };
    return { success: true, message: 'Connected to Airbnb (requires partner scope verification)' };
  }
  async disconnect(connectionId: string): Promise<void> {
    this.logger.log(`[${connectionId}] Revoking Airbnb OAuth token`);
  }
  async validateCredentials(credentials: ChannelCredentials): Promise<ValidationResult> {
    if (!credentials.accessToken) return { valid: false, message: 'Airbnb OAuth2 access token required' };
    return { valid: true, message: 'Token format valid. Scope validation requires Software Partner Program.', details: { type: credentials.type } };
  }
  async fetchCapabilities(connectionId: string): Promise<CapabilityMatrix> {
    return {
      supports_push_ari: true, supports_pull_bookings: true, supports_reservation_ack: false,
      supports_confirmation_number_push: false, supports_virtual_cards: false, supports_min_max_los: true,
      supports_cta_ctd: false, supports_webhooks: true, supports_polling_only: false,
      supports_message_sync: true, supports_payment_sync: false,
    };
  }
  async healthCheck(connectionId: string): Promise<HealthStatus> {
    return { healthy: true, latencyMs: 0, lastChecked: new Date() };
  }
  async fetchPropertyMappings(connectionId: string): Promise<ExternalPropertyData> { throw new NotImplementedException('Airbnb — requires partner scope'); }
  async fetchRoomTypeMappings(connectionId: string): Promise<ExternalRoomType[]> { throw new NotImplementedException('Airbnb — requires partner scope'); }
  async fetchRatePlanMappings(connectionId: string): Promise<ExternalRatePlan[]> { throw new NotImplementedException('Airbnb — requires partner scope'); }
  async pushInventory(connectionId: string, payload: InventoryPushPayload): Promise<PushResult> { throw new NotImplementedException('Airbnb listing sync requires partner scope'); }
  async pushRates(connectionId: string, payload: RatePushPayload): Promise<PushResult> { throw new NotImplementedException('Airbnb pricing requires partner scope'); }
  async pushRestrictions(connectionId: string, payload: RestrictionPushPayload): Promise<PushResult> { throw new NotImplementedException('Airbnb restrictions requires partner scope'); }
  async fetchReservations(connectionId: string, window: DateWindow): Promise<CanonicalReservation[]> { throw new NotImplementedException('Airbnb reservation sync requires partner scope'); }
  async fetchModifications(connectionId: string, window: DateWindow): Promise<CanonicalModification[]> { throw new NotImplementedException('Airbnb'); }
  async fetchCancellations(connectionId: string, window: DateWindow): Promise<CanonicalCancellation[]> { throw new NotImplementedException('Airbnb'); }
  async acknowledgeReservation(connectionId: string, externalId: string): Promise<void> {
    this.logger.log('Airbnb: reservation acknowledgement not required');
  }
  async pushConfirmationNumber(connectionId: string, externalId: string, confirmation: string): Promise<void> {
    this.logger.warn('Airbnb: supports_confirmation_number_push = false');
  }
  async fetchPaymentInfo(connectionId: string, id: string): Promise<PaymentInfo | null> { return null; }
  async fetchMessages(connectionId: string, id: string): Promise<ChannelMessage[]> { throw new NotImplementedException('Airbnb messaging requires partner scope'); }
  async retryFailedPayload(connectionId: string, errorId: string): Promise<RetryResult> { throw new NotImplementedException(); }
  async reconcileState(connectionId: string, dateRange: DateWindow): Promise<ReconciliationResult> { throw new NotImplementedException('Airbnb reconciliation requires partner scope'); }
}
