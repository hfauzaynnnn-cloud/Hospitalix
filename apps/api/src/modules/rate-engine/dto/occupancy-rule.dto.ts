import {
  IsOptional,
  IsUUID,
  IsInt,
  IsNumber,
  IsBoolean,
  Min,
  Max,
} from 'class-validator';

export class CreateOccupancyRuleDto {
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @IsInt()
  @Min(1)
  @Max(100)
  thresholdPct: number;

  @IsNumber()
  adjustmentPct: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateOccupancyRuleDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  thresholdPct?: number;

  @IsOptional()
  @IsNumber()
  adjustmentPct?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
