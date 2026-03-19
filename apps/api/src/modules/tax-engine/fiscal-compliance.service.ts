import { Injectable, Logger } from '@nestjs/common';
import { TaxBreakdown } from './tax-engine.service';

// ── Fiscal Provider Interfaces ───────────────────────────
// These interfaces define the contract for future country-specific
// fiscal compliance integrations. Implementations will be injected
// via NestJS DI when a country module is added.

export interface FiscalInvoicePayload {
  invoiceId: string;
  invoiceNumber: string;
  propertyId: string;
  issuedAt: string;
  netAmount: number;
  totalTax: number;
  grossAmount: number;
  taxBreakdown: TaxBreakdown;
  lines: Array<{
    description: string;
    amount: number;
    taxAmount: number;
  }>;
  currency: string;
}

export interface FiscalReceiptPayload {
  receiptId: string;
  propertyId: string;
  amount: number;
  paymentMethod: string;
  taxBreakdown: TaxBreakdown;
  issuedAt: string;
}

export interface FiscalDocumentResult {
  success: boolean;
  externalId?: string;
  externalNumber?: string;
  signatureData?: string;
  errorMessage?: string;
}

export interface FiscalDocumentProvider {
  name: string;
  submitInvoice(payload: FiscalInvoicePayload): Promise<FiscalDocumentResult>;
  voidInvoice(externalId: string): Promise<FiscalDocumentResult>;
}

export interface FiscalReceiptProvider {
  name: string;
  submitReceipt(payload: FiscalReceiptPayload): Promise<FiscalDocumentResult>;
}

export interface TaxReportExporter {
  name: string;
  exportTaxReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
    taxData: any;
  }): Promise<{ format: string; data: string | Buffer }>;
}

// ── Fiscal Compliance Service ────────────────────────────

@Injectable()
export class FiscalComplianceService {
  private readonly logger = new Logger(FiscalComplianceService.name);

  private documentProviders: FiscalDocumentProvider[] = [];
  private receiptProviders: FiscalReceiptProvider[] = [];
  private reportExporters: TaxReportExporter[] = [];

  /**
   * Register a fiscal document provider (country-specific module).
   */
  registerDocumentProvider(provider: FiscalDocumentProvider) {
    this.logger.log(`Registered fiscal document provider: ${provider.name}`);
    this.documentProviders.push(provider);
  }

  /**
   * Register a fiscal receipt provider.
   */
  registerReceiptProvider(provider: FiscalReceiptProvider) {
    this.logger.log(`Registered fiscal receipt provider: ${provider.name}`);
    this.receiptProviders.push(provider);
  }

  /**
   * Register a tax report exporter.
   */
  registerReportExporter(exporter: TaxReportExporter) {
    this.logger.log(`Registered tax report exporter: ${exporter.name}`);
    this.reportExporters.push(exporter);
  }

  /**
   * Submit an invoice to all registered fiscal document providers.
   */
  async submitInvoice(payload: FiscalInvoicePayload): Promise<FiscalDocumentResult[]> {
    if (this.documentProviders.length === 0) {
      return [{ success: true, externalId: undefined, externalNumber: undefined }];
    }

    const results: FiscalDocumentResult[] = [];
    for (const provider of this.documentProviders) {
      try {
        const result = await provider.submitInvoice(payload);
        results.push(result);
      } catch (err: any) {
        this.logger.error(`Fiscal provider ${provider.name} failed: ${err.message}`);
        results.push({ success: false, errorMessage: err.message });
      }
    }
    return results;
  }

  /**
   * Submit a receipt to all registered fiscal receipt providers.
   */
  async submitReceipt(payload: FiscalReceiptPayload): Promise<FiscalDocumentResult[]> {
    if (this.receiptProviders.length === 0) {
      return [{ success: true }];
    }

    const results: FiscalDocumentResult[] = [];
    for (const provider of this.receiptProviders) {
      try {
        const result = await provider.submitReceipt(payload);
        results.push(result);
      } catch (err: any) {
        this.logger.error(`Receipt provider ${provider.name} failed: ${err.message}`);
        results.push({ success: false, errorMessage: err.message });
      }
    }
    return results;
  }

  /**
   * Export a tax report using registered exporters.
   */
  async exportTaxReport(params: {
    propertyId: string;
    startDate: string;
    endDate: string;
    taxData: any;
  }): Promise<Array<{ providerName: string; format: string; data: string | Buffer }>> {
    const results: Array<{ providerName: string; format: string; data: string | Buffer }> = [];
    for (const exporter of this.reportExporters) {
      try {
        const result = await exporter.exportTaxReport(params);
        results.push({ providerName: exporter.name, ...result });
      } catch (err: any) {
        this.logger.error(`Report exporter ${exporter.name} failed: ${err.message}`);
      }
    }
    return results;
  }

  /**
   * Get status of registered providers (for debug endpoint).
   */
  getProviderStatus() {
    return {
      documentProviders: this.documentProviders.map((p) => p.name),
      receiptProviders: this.receiptProviders.map((p) => p.name),
      reportExporters: this.reportExporters.map((p) => p.name),
    };
  }
}
