export interface SendEmailParams {
  to: string;
  subject: string;
  body: string;
  from?: string;
}

export interface SendSmsParams {
  to: string;
  body: string;
  from?: string;
}

export interface TransportResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface EmailTransport {
  sendEmail(params: SendEmailParams): Promise<TransportResult>;
}

export interface SmsTransport {
  sendSms(params: SendSmsParams): Promise<TransportResult>;
}

export const EMAIL_TRANSPORT = 'EMAIL_TRANSPORT';
export const SMS_TRANSPORT = 'SMS_TRANSPORT';
