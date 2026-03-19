import {
  IsString,
  IsDateString,
  IsOptional,
  IsUUID,
  IsInt,
  IsNumber,
  IsBoolean,
  IsEnum,
  Min,
} from 'class-validator';

export enum SeasonalOverrideTypeDto {
  fixed = 'fixed',
  percentage = 'percentage',
  amount_adjustment = 'amount_adjustment',
}

export class CreateSeasonalOverrideDto {
  @IsString()
  name: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsUUID()
  ratePlanId?: string;

  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @IsInt()
  @Min(0)
  priority: number;

  @IsEnum(SeasonalOverrideTypeDto)
  overrideType: SeasonalOverrideTypeDto;

  @IsNumber()
  value: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSeasonalOverrideDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;

  @IsOptional()
  @IsEnum(SeasonalOverrideTypeDto)
  overrideType?: SeasonalOverrideTypeDto;

  @IsOptional()
  @IsNumber()
  value?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
