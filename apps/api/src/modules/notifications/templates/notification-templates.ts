/**
 * Lightweight template engine using string interpolation.
 * Each template is a function that accepts a context object and returns { subject, body }.
 */

export interface TemplateContext {
  guestName: string;
  confirmationNumber: string;
  propertyName?: string;
  arrivalDate?: string;
  departureDate?: string;
  roomType?: string;
  totalAmount?: number;
  currency?: string;
  [key: string]: unknown;
}

export interface RenderedTemplate {
  subject: string;
  body: string;
}

export type TemplateFn = (ctx: TemplateContext) => RenderedTemplate;

const bookingConfirmation: TemplateFn = (ctx) => ({
  subject: `Booking Confirmation — ${ctx.confirmationNumber}`,
  body: [
    `Dear ${ctx.guestName},`,
    ``,
    `Thank you for your reservation at ${ctx.propertyName ?? 'our property'}.`,
    ``,
    `Confirmation Number: ${ctx.confirmationNumber}`,
    `Arrival: ${ctx.arrivalDate ?? 'N/A'}`,
    `Departure: ${ctx.departureDate ?? 'N/A'}`,
    `Room Type: ${ctx.roomType ?? 'N/A'}`,
    ctx.totalAmount != null ? `Total: ${ctx.currency ?? 'USD'} ${ctx.totalAmount.toFixed(2)}` : '',
    ``,
    `We look forward to welcoming you.`,
    ``,
    `Best regards,`,
    `${ctx.propertyName ?? 'Hotel Management'}`,
  ].filter(Boolean).join('\n'),
});

const checkinWelcome: TemplateFn = (ctx) => ({
  subject: `Welcome — Check-In Confirmed`,
  body: [
    `Dear ${ctx.guestName},`,
    ``,
    `Welcome to ${ctx.propertyName ?? 'our property'}!`,
    ``,
    `Your check-in has been completed.`,
    `Confirmation Number: ${ctx.confirmationNumber}`,
    `Room Type: ${ctx.roomType ?? 'N/A'}`,
    `Departure: ${ctx.departureDate ?? 'N/A'}`,
    ``,
    `If you need anything during your stay, please contact the front desk.`,
    ``,
    `Enjoy your stay!`,
    `${ctx.propertyName ?? 'Hotel Management'}`,
  ].join('\n'),
});

const checkoutReceipt: TemplateFn = (ctx) => ({
  subject: `Check-Out Receipt — ${ctx.confirmationNumber}`,
  body: [
    `Dear ${ctx.guestName},`,
    ``,
    `Thank you for staying at ${ctx.propertyName ?? 'our property'}.`,
    ``,
    `Confirmation Number: ${ctx.confirmationNumber}`,
    `Stay: ${ctx.arrivalDate ?? 'N/A'} — ${ctx.departureDate ?? 'N/A'}`,
    ctx.totalAmount != null ? `Total Charges: ${ctx.currency ?? 'USD'} ${ctx.totalAmount.toFixed(2)}` : '',
    ``,
    `We hope you had a wonderful stay and look forward to seeing you again.`,
    ``,
    `Best regards,`,
    `${ctx.propertyName ?? 'Hotel Management'}`,
  ].filter(Boolean).join('\n'),
});

const cancellation: TemplateFn = (ctx) => ({
  subject: `Reservation Cancelled — ${ctx.confirmationNumber}`,
  body: [
    `Dear ${ctx.guestName},`,
    ``,
    `Your reservation at ${ctx.propertyName ?? 'our property'} has been cancelled.`,
    ``,
    `Confirmation Number: ${ctx.confirmationNumber}`,
    `Original Dates: ${ctx.arrivalDate ?? 'N/A'} — ${ctx.departureDate ?? 'N/A'}`,
    ``,
    `If this was done in error, please contact us immediately.`,
    ``,
    `Best regards,`,
    `${ctx.propertyName ?? 'Hotel Management'}`,
  ].join('\n'),
});

export const NOTIFICATION_TEMPLATES: Record<string, TemplateFn> = {
  booking_confirmation: bookingConfirmation,
  checkin_welcome: checkinWelcome,
  checkout_receipt: checkoutReceipt,
  cancellation,
};

export function renderTemplate(templateKey: string, ctx: TemplateContext): RenderedTemplate {
  const fn = NOTIFICATION_TEMPLATES[templateKey];
  if (!fn) {
    throw new Error(`Unknown notification template: ${templateKey}`);
  }
  return fn(ctx);
}
