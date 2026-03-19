import { IsOptional, IsBoolean, IsEnum, IsInt, Min, Max } from 'class-validator';

export enum TaxPricingModeDto {
  exclusive = 'exclusive',
  inclusive = 'inclusive',
}

export enum TaxRoundingModeDto {
  per_line = 'per_line',
  on_total = 'on_total',
}

export class UpdateTaxStrategyDto {
  @IsOptional()
  @IsBoolean()
  taxEngineEnabled?: boolean;

  @IsOptional()
  @IsEnum(TaxPricingModeDto)
  defaultPricingMode?: TaxPricingModeDto;

  @IsOptional()
  @IsBoolean()
  roomRevenueTaxable?: boolean;

  @IsOptional()
  @IsBoolean()
  packagesTaxable?: boolean;

  @IsOptional()
  @IsBoolean()
  servicesTaxable?: boolean;

  @IsOptional()
  @IsEnum(TaxRoundingModeDto)
  roundingMode?: TaxRoundingModeDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4)
  currencyPrecision?: number;

  @IsOptional()
  @IsBoolean()
  autoPostTaxToFolio?: boolean;

  @IsOptional()
  @IsBoolean()
  taxExemptionEnabled?: boolean;
}
