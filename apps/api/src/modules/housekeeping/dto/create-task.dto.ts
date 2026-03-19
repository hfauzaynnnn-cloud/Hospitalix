import { IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum TaskTypeEnum {
  checkout_clean = 'checkout_clean',
  stayover_clean = 'stayover_clean',
  deep_clean = 'deep_clean',
  inspection = 'inspection',
  turndown = 'turndown',
  maintenance = 'maintenance',
  custom = 'custom',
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  assigneeUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
