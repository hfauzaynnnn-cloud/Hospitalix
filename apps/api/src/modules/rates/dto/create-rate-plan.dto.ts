import {
  IsString,
  IsOptional,
  IsBoolean,
  MaxLength,
  IsObject,
  IsNumber,
} from 'class-validator';

export class CreateRatePlanDto {
  @IsString()
  @MaxLength(20)
  code: string;

  @IsString()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  mealPlan?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isChannelPublishable?: boolean;

  @IsOptional()
  @IsObject()
  cancellationPolicy?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  derivedFromPlanId?: string;

  @IsOptional()
  @IsNumber()
  derivedAdjustmentPct?: number;

  @IsOptional()
  @IsNumber()
  derivedAdjustmentAbs?: number;
}
