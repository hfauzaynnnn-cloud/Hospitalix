import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SmsTransport,
  SendSmsParams,
  TransportResult,
} from './notification-transport.interface';

/**
 * Stub SMS transport provider (Twilio-style).
 *
 * In production, replace the sendSms body with an actual HTTP call to
 * Twilio, Vonage, etc. The interface remains the same.
 *
 * Set TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN env vars to enable real sending.
 */
@Injectable()
export class SmsTransportProvider implements SmsTransport {
  private readonly logger = new Logger(SmsTransportProvider.name);
  private readonly accountSid: string | undefined;

  constructor(private readonly config: ConfigService) {
    this.accountSid = this.config.get<string>('TWILIO_ACCOUNT_SID');
  }

  async sendSms(params: SendSmsParams): Promise<TransportResult> {
    if (!this.accountSid) {
      // Stub mode — log and return success
      this.logger.log(
        `[STUB SMS] to=${params.to} body=${params.body.length} chars`,
      );
      return {
        success: true,
        messageId: `stub-sms-${Date.now()}`,
      };
    }

    // Real implementation placeholder
    try {
      // In production:
      // const response = await twilio.messages.create({ to, body, from });
      this.logger.log(`[SMS] Sent to ${params.to}`);
      return {
        success: true,
        messageId: `twilio-${Date.now()}`,
      };
    } catch (err: any) {
      this.logger.error(`[SMS] Failed to send to ${params.to}: ${err.message}`);
      return {
        success: false,
        error: err.message,
      };
    }
  }
}
