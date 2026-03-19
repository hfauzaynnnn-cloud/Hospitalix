import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum TaskTypeEnum {
  departure_clean = 'departure_clean',
  checkout_clean = 'checkout_clean',
  stayover_clean = 'stayover_clean',
  deep_clean = 'deep_clean',
  inspection = 'inspection',
  turndown = 'turndown',
  extra_amenity_request = 'extra_amenity_request',
  linen_refresh = 'linen_refresh',
  minibar_check = 'minibar_check',
  lost_found_followup = 'lost_found_followup',
  blocked_room_clean = 'blocked_room_clean',
  post_maintenance_clean = 'post_maintenance_clean',
  extra_bed_setup = 'extra_bed_setup',
  baby_cot_setup = 'baby_cot_setup',
  vip_amenity_placement = 'vip_amenity_placement',
  minibar_restock = 'minibar_restock',
  guest_request = 'guest_request',
  custom = 'custom',
}

export enum TaskPriorityEnum {
  low = 'low',
  normal = 'normal',
  high = 'high',
  urgent = 'urgent',
}

export class CreateHousekeepingTaskDto {
  @ApiProperty()
  @IsUUID()
  roomId: string;

  @ApiProperty({ enum: TaskTypeEnum })
  @IsEnum(TaskTypeEnum)
  taskType: TaskTypeEnum;

  @ApiProperty({ example: '2026-03-19' })
  @IsDateString()
  scheduledDate: string;

  @ApiPropertyOptional({ enum: TaskPriorityEnum })
  @IsOptional()
  @IsEnum(TaskPriorityEnum)
  priority?: TaskPriorityEnum;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  assigneeUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  internalComments?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isGuestFacing?: boolean;
}
