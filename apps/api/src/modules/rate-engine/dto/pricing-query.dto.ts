import {
  IsUUID,
  IsDateString,
  IsInt,
  IsOptional,
  IsArray,
  IsString,
  Min,
  IsBoolean,
} from 'class-validator';

export class PricingQueryDto {
  @IsUUID()
  ratePlanId: string;

  @IsUUID()
  roomTypeId: string;

  @IsDateString()
  arrivalDate: string;

  @IsDateString()
  departureDate: string;

  @IsInt()
  @Min(1)
  adults: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  children?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  packageCodes?: string[];
}

export class RateComparisonQueryDto {
  @IsUUID()
  roomTypeId: string;

  @IsDateString()
  arrivalDate: string;

  @IsDateString()
  departureDate: string;

  @IsInt()
  @Min(1)
  adults: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  children?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  packageCodes?: string[];
}

export class UpdateRateStrategyDto {
  @IsOptional()
  @IsBoolean()
  seasonalOverridesEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  losPricingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  occupancyPricingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  packagePricingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  derivedRatePlansEnabled?: boolean;
}
