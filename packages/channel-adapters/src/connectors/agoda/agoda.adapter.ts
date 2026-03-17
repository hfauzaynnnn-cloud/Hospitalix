import { Injectable, Logger, NotImplementedException } from '@nestjs/common';
import { ChannelAdapter, ChannelCredentials, ConnectionResult, ValidationResult, CapabilityMatrix, HealthStatus, ExternalPropertyData, ExternalRoomType, ExternalRatePlan, DateWindow, InventoryPushPayload, RatePushPayload, RestrictionPushPayload, PushResult, CanonicalReservation, CanonicalModification, CanonicalCancellation, PaymentInfo, ChannelMessage, RetryResult, ReconciliationResult } from '../../interfaces/channel-adapter.interface';

/** Agoda / YCS Channel Adapter Skeleton — requires official Agoda supply partner API access */
@Injectable()
export class AgodaAdapter implements ChannelAdapter {
  readonly channelCode = 'AGODA';
  private readonly logger = new Logger(AgodaAdapter.name);

  async connect(connectionId: string, credentials: ChannelCredentials): Promise<ConnectionResult> {
    const v = await this.validateCredentials(credentials);
    if (!v.valid) return { success: false, message: v.message };
    return { success: true, message: 'Connected to Agoda YCS', externalPropertyId: credentials.hotelId };
  }
  async disconnect(connectionId: string): Promise<void> {}
  async validateCredentials(credentials: ChannelCredentials): Promise<ValidationResult> {
    if (!credentials.hotelId || !credentials.apiKey) return { valid: false, message: 'Hotel ID and API Key required for Agoda' };
    return { valid: true, message: 'Format valid. Live validation requires official Agoda YCS API.', details: { hotelId: credentials.hotelId } };
  }
  async fetchCapabilities(connectionId: string): Promise<CapabilityMatrix> {
    return {
      supports_push_ari: true, supports_pull_bookings: true, supports_reservation_ack: true,
      supports_confirmation_number_push: false, supports_virtual_cards: false, supports_min_max_los: true,
      supports_cta_ctd: true, supports_webhooks: true, supports_polling_only: false,
      supports_message_sync: false, supports_payment_sync: false,
    };
  }
  async healthCheck(connectionId: string): Promise<HealthStatus> {
    return { healthy: true, latencyMs: 0, lastChecked: new Date() };
  }
  async fetchPropertyMappings(connectionId: string): Promise<ExternalPropertyData> { throw new NotImplementedException('Agoda'); }
  async fetchRoomTypeMappings(connectionId: string): Promise<ExternalRoomType[]> { throw new NotImplementedException('Agoda'); }
  async fetchRatePlanMappings(connectionId: string): Promise<ExternalRatePlan[]> { throw new NotImplementedException('Agoda'); }
  async pushInventory(connectionId: string, payload: InventoryPushPayload): Promise<PushResult> { throw new NotImplementedException('Agoda'); }
  async pushRates(connectionId: string, payload: RatePushPayload): Promise<PushResult> { throw new NotImplementedException('Agoda'); }
  async pushRestrictions(connectionId: string, payload: RestrictionPushPayload): Promise<PushResult> { throw new NotImplementedException('Agoda'); }
  async fetchReservations(connectionId: string, window: DateWindow): Promise<CanonicalReservation[]> { throw new NotImplementedException('Agoda'); }
  async fetchModifications(connectionId: string, window: DateWindow): Promise<CanonicalModification[]> { throw new NotImplementedException('Agoda'); }
  async fetchCancellations(connectionId: string, window: DateWindow): Promise<CanonicalCancellation[]> { throw new NotImplementedException('Agoda'); }
  async acknowledgeReservation(connectionId: string, externalId: string): Promise<void> { throw new NotImplementedException('Agoda'); }
  async pushConfirmationNumber(connectionId: string, externalId: string, confirmation: string): Promise<void> {
    this.logger.warn('Agoda: supports_confirmation_number_push = false');
  }
  async fetchPaymentInfo(connectionId: string, id: string): Promise<PaymentInfo | null> { return null; }
  async fetchMessages(connectionId: string, id: string): Promise<ChannelMessage[]> { return []; }
  async retryFailedPayload(connectionId: string, errorId: string): Promise<RetryResult> { throw new NotImplementedException(); }
  async reconcileState(connectionId: string, dateRange: DateWindow): Promise<ReconciliationResult> { throw new NotImplementedException('Agoda'); }
}
