import { IsDateString, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';

export enum SyncTypeDto {
  INVENTORY = 'inventory',
  RATES = 'rates',
  RESTRICTIONS = 'restrictions',
  FULL_ARI = 'full_ari',
}

export class TriggerSyncDto {
  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsEnum(SyncTypeDto)
  @IsOptional()
  syncType?: SyncTypeDto;
}

export class TriggerBulkSyncDto {
  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsEnum(SyncTypeDto)
  syncType!: SyncTypeDto;
}
