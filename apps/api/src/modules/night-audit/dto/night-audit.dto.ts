import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

// ── Trigger Night Audit ──────────────────────────────────────

export class TriggerNightAuditDto {
  @IsOptional()
  @IsBoolean()
  skipPrecheck?: boolean;

  @IsOptional()
  @IsBoolean()
  forceCompletion?: boolean;

  @IsOptional()
  @IsString()
  overrideReason?: string;
}

// ── Preview / Precheck ───────────────────────────────────────

export class PreviewAuditDto {
  @IsOptional()
  @IsBoolean()
  includePostingEstimate?: boolean;
}

// ── Retry / Rerun ────────────────────────────────────────────

export class RetryAuditStepDto {
  @IsString()
  stepName!: string; // precheck, posting, no_show, reconciliation, roll_forward

  @IsOptional()
  @IsString()
  runId?: string;
}

// ── Acknowledge Validation Item ──────────────────────────────

export class AcknowledgeValidationItemDto {
  @IsOptional()
  @IsString()
  note?: string;
}

// ── Override Completion ──────────────────────────────────────

export class OverrideCompletionDto {
  @IsString()
  reason!: string;

  @IsOptional()
  @IsBoolean()
  acknowledgeAllWarnings?: boolean;
}

// ── Business Date Query / Update ─────────────────────────────

export class UpdateBusinessDateDto {
  @IsString()
  date!: string; // YYYY-MM-DD

  @IsOptional()
  @IsString()
  notes?: string;
}

// ── Audit Run Query ──────────────────────────────────────────

export class AuditRunQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  fromDate?: string;

  @IsOptional()
  @IsString()
  toDate?: string;
}

// ── Strategy Update ──────────────────────────────────────────

export class UpdateNightAuditStrategyDto {
  @IsOptional()
  @IsBoolean()
  autoPostRoomCharges?: boolean;

  @IsOptional()
  @IsBoolean()
  autoPostPackageCharges?: boolean;

  @IsOptional()
  @IsBoolean()
  requireZeroBlockingItems?: boolean;

  @IsOptional()
  @IsBoolean()
  allowWarningOnlyCompletion?: boolean;

  @IsOptional()
  @IsBoolean()
  requireRoomAssignment?: boolean;

  @IsOptional()
  @IsBoolean()
  blockOnUnresolvedConflicts?: boolean;

  @IsOptional()
  @IsBoolean()
  autoRollForward?: boolean;

  @IsOptional()
  @IsBoolean()
  autoRunEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  checkoutCutoffHour?: number;

  @IsOptional()
  @IsBoolean()
  postNoShowFee?: boolean;
}

// ── Result interfaces ────────────────────────────────────────

export interface ValidationItemResult {
  id: string;
  severity: 'blocking' | 'warning' | 'info';
  category: string;
  entityType: string;
  entityId: string;
  message: string;
  status: string;
}

export interface PreCheckResult {
  canProceed: boolean;
  businessDate: string;
  blockingItems: ValidationItemResult[];
  warningItems: ValidationItemResult[];
  infoItems: ValidationItemResult[];
  totalBlocking: number;
  totalWarning: number;
  totalInfo: number;
}

export interface PostingSummary {
  roomPostings: number;
  packagePostings: number;
  taxPostings: number;
  noShowsMarked: number;
  totalRoomRevenue: number;
  totalPackageRevenue: number;
  totalTaxAmount: number;
  totalCharges: number;
  reservationsProcessed: number;
  reservationsSkipped: number;
  foliosUpdated: number;
}

export interface NightAuditRunResult {
  runId: string;
  propertyId: string;
  businessDate: string;
  newBusinessDate: string;
  status: string;
  postingSummary: PostingSummary;
  validationSummary: {
    blockingCount: number;
    warningCount: number;
    infoCount: number;
  };
  warnings: Array<{ type: string; entityId: string; message: string }>;
  stepLogs: Array<{ stepName: string; status: string; durationMs?: number }>;
  errorMessage?: string;
}

export interface ReconciliationSummary {
  businessDate: string;
  totalRoomRevenue: number;
  totalPackageRevenue: number;
  totalTaxPosted: number;
  totalCharges: number;
  reservationsProcessed: number;
  reservationsSkipped: number;
  foliosUpdated: number;
  paymentSummary: {
    totalPaymentsToday: number;
    byMethod: Array<{ method: string; total: number; count: number }>;
  };
  discrepancies: Array<{ type: string; message: string; amount?: number }>;
}
