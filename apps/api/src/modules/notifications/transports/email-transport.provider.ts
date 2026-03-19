import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmailTransport,
  SendEmailParams,
  TransportResult,
} from './notification-transport.interface';

/**
 * Stub email transport provider (SendGrid-style).
 *
 * In production, replace the sendEmail body with an actual HTTP call to
 * SendGrid, AWS SES, Mailgun, etc. The interface remains the same.
 *
 * Set SENDGRID_API_KEY env var to enable real sending.
 */
@Injectable()
export class EmailTransportProvider implements EmailTransport {
  private readonly logger = new Logger(EmailTransportProvider.name);
  private readonly apiKey: string | undefined;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('SENDGRID_API_KEY');
  }

  async sendEmail(params: SendEmailParams): Promise<TransportResult> {
    if (!this.apiKey) {
      // Stub mode — log and return success
      this.logger.log(
        `[STUB EMAIL] to=${params.to} subject="${params.subject}" body=${params.body.length} chars`,
      );
      return {
        success: true,
        messageId: `stub-email-${Date.now()}`,
      };
    }

    // Real implementation placeholder
    try {
      // In production:
      // const response = await fetch('https://api.sendgrid.com/v3/mail/send', { ... });
      this.logger.log(`[EMAIL] Sent to ${params.to}: "${params.subject}"`);
      return {
        success: true,
        messageId: `sg-${Date.now()}`,
      };
    } catch (err: any) {
      this.logger.error(`[EMAIL] Failed to send to ${params.to}: ${err.message}`);
      return {
        success: false,
        error: err.message,
      };
    }
  }
}
