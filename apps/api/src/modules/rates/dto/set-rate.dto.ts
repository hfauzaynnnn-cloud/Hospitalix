import { IsString, IsNumber, IsOptional, Min, MaxLength } from 'class-validator';

export class SetRatePlanRateDto {
  @IsString()
  ratePlanId: string;

  @IsString()
  roomTypeId: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;
}

export class SetRateOverrideDto {
  @IsString()
  ratePlanId: string;

  @IsString()
  roomTypeId: string;

  @IsString()
  date: string; // YYYY-MM-DD

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class BulkRateOverrideDto {
  @IsString()
  ratePlanId: string;

  @IsString()
  roomTypeId: string;

  @IsString()
  startDate: string; // YYYY-MM-DD

  @IsString()
  endDate: string; // YYYY-MM-DD

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
