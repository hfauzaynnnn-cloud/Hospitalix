import {
  IsOptional,
  IsUUID,
  IsInt,
  IsNumber,
  IsBoolean,
  IsEnum,
  Min,
} from 'class-validator';

export enum LosDiscountTypeDto {
  fixed_nightly = 'fixed_nightly',
  percentage = 'percentage',
}

export class CreateLosRuleDto {
  @IsOptional()
  @IsUUID()
  ratePlanId?: string;

  @IsInt()
  @Min(1)
  minNights: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxNights?: number;

  @IsEnum(LosDiscountTypeDto)
  discountType: LosDiscountTypeDto;

  @IsNumber()
  @Min(0)
  value: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateLosRuleDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  minNights?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxNights?: number;

  @IsOptional()
  @IsEnum(LosDiscountTypeDto)
  discountType?: LosDiscountTypeDto;

  @IsOptional()
  @IsNumber()
  @Min(0)
  value?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
