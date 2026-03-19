import {
  IsOptional,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  Min,
} from 'class-validator';

export enum OverbookingModeDto {
  none = 'none',
  fixed_buffer = 'fixed_buffer',
  percentage_buffer = 'percentage_buffer',
}

export class UpdateInventoryStrategyDto {
  @IsOptional()
  @IsBoolean()
  roomAssignmentRequiredAtCheckin?: boolean;

  @IsOptional()
  @IsBoolean()
  autoAssignOnCheckin?: boolean;

  @IsOptional()
  @IsBoolean()
  allowPreAssignment?: boolean;

  @IsOptional()
  @IsBoolean()
  allowRoomMovesAfterCheckin?: boolean;

  @IsOptional()
  @IsBoolean()
  housekeepingEnforcement?: boolean;

  @IsOptional()
  @IsEnum(OverbookingModeDto)
  overbookingMode?: OverbookingModeDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  overbookingBuffer?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  overbookingBufferPct?: number;

  @IsOptional()
  @IsBoolean()
  tentativeConsumesInventory?: boolean;

  @IsOptional()
  @IsBoolean()
  holdConsumesInventory?: boolean;
}
