import {
  IsString,
  IsOptional,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsUUID,
} from 'class-validator';

export enum BlockTypeDto {
  maintenance = 'maintenance',
  out_of_order = 'out_of_order',
  out_of_service = 'out_of_service',
  out_of_inventory = 'out_of_inventory',
  owner_block = 'owner_block',
  event_block = 'event_block',
  temporary_closure = 'temporary_closure',
}

export class CreateRoomBlockDto {
  @IsUUID()
  roomId: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsEnum(BlockTypeDto)
  blockType: BlockTypeDto;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsDateString()
  expectedReturn?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateRoomBlockDto {
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsEnum(BlockTypeDto)
  blockType?: BlockTypeDto;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsDateString()
  expectedReturn?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
