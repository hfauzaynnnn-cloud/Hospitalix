import {
  IsString,
  IsOptional,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsUUID,
  Min,
} from 'class-validator';

export enum InventoryBlockTypeDto {
  stop_sell = 'stop_sell',
  allotment_reduction = 'allotment_reduction',
  owner_block = 'owner_block',
  maintenance_block = 'maintenance_block',
  event_block = 'event_block',
  temporary_closure = 'temporary_closure',
}

export class CreateInventoryBlockDto {
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @IsEnum(InventoryBlockTypeDto)
  blockType: InventoryBlockTypeDto;

  @IsString()
  name: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  quantity?: number;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateInventoryBlockDto {
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @IsOptional()
  @IsEnum(InventoryBlockTypeDto)
  blockType?: InventoryBlockTypeDto;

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
  quantity?: number;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
