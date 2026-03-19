import {
  IsString,
  IsNumber,
  IsOptional,
  IsUUID,
  IsInt,
  IsDateString,
  IsEnum,
  Min,
} from 'class-validator';

export class TaxQuoteDto {
  @IsNumber()
  @Min(0)
  amount: number;

  @IsString()
  postingCode: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  nights?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  persons?: number;

  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @IsOptional()
  @IsUUID()
  ratePlanId?: string;

  @IsOptional()
  @IsUUID()
  reservationId?: string;

  @IsOptional()
  @IsUUID()
  guestProfileId?: string;

  @IsOptional()
  @IsUUID()
  companyAccountId?: string;

  @IsOptional()
  @IsEnum(['exclusive', 'inclusive'])
  pricingModeOverride?: 'exclusive' | 'inclusive';
}

export class TaxReportQueryDto {
  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;
}
