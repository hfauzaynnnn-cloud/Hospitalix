import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TaskPriorityEnum } from './create-housekeeping-task.dto';

export class UpdateHousekeepingTaskDto {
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
}

export class StartTaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CompleteTaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class InspectTaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  passed: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  inspectionNotes?: string;
}
