import {
  IsString,
  IsOptional,
  IsNumber,
  IsInt,
  IsBoolean,
  IsEnum,
  IsDateString,
  IsArray,
  IsUUID,
  Min,
} from 'class-validator';

export enum TaxCalcModeDto {
  percentage = 'percentage',
  fixed = 'fixed',
  compound = 'compound',
  tiered = 'tiered',
  per_night = 'per_night',
  per_person = 'per_person',
  per_stay = 'per_stay',
}

export class CreateTaxRuleDto {
  @IsString()
  code: string;

  @IsString()
  name: string;

  @IsEnum(TaxCalcModeDto)
  calcMode: TaxCalcModeDto;

  @IsOptional()
  @IsNumber()
  rate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  fixedAmount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;

  @IsOptional()
  @IsBoolean()
  isCompound?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  appliesToCodes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludesCodes?: string[];

  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @IsOptional()
  @IsUUID()
  ratePlanId?: string;

  @IsOptional()
  @IsNumber()
  minBase?: number;

  @IsOptional()
  @IsNumber()
  maxBase?: number;
}

export class UpdateTaxRuleDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEnum(TaxCalcModeDto)
  calcMode?: TaxCalcModeDto;

  @IsOptional()
  @IsNumber()
  rate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  fixedAmount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;

  @IsOptional()
  @IsBoolean()
  isCompound?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  appliesToCodes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludesCodes?: string[];

  @IsOptional()
  @IsNumber()
  minBase?: number;

  @IsOptional()
  @IsNumber()
  maxBase?: number;
}
