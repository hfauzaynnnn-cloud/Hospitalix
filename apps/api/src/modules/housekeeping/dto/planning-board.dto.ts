import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export enum PlanningGroupBy {
  floor = 'floor',
  zone = 'zone',
  wing = 'wing',
  assignee = 'assignee',
  task_type = 'task_type',
  priority = 'priority',
  readiness = 'readiness',
}

export class PlanningBoardQueryDto {
  @ApiPropertyOptional({ example: '2026-03-19' })
  @IsOptional()
  @IsDateString()
  date?: string;

  @ApiPropertyOptional({ enum: PlanningGroupBy })
  @IsOptional()
  @IsEnum(PlanningGroupBy)
  groupBy?: PlanningGroupBy;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  floor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  zone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  wing?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assigneeUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  taskType?: string;
}

export enum RoomClassification {
  occupied_stayover = 'occupied_stayover',
  expected_departure = 'expected_departure',
  checked_out_dirty = 'checked_out_dirty',
  vacant_clean = 'vacant_clean',
  vacant_dirty = 'vacant_dirty',
  out_of_order = 'out_of_order',
  out_of_service = 'out_of_service',
  inspected_ready = 'inspected_ready',
  maintenance_blocked = 'maintenance_blocked',
  do_not_disturb = 'do_not_disturb',
  sleep_out = 'sleep_out',
}
