import {
  IsBoolean,
  IsDecimal,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum MaintenanceCategoryEnum {
  hvac = 'hvac',
  plumbing = 'plumbing',
  electrical = 'electrical',
  furniture = 'furniture',
  bathroom = 'bathroom',
  pest_control = 'pest_control',
  painting = 'painting',
  tv_internet = 'tv_internet',
  minibar_fridge = 'minibar_fridge',
  safety_security = 'safety_security',
  other = 'other',
}

export enum MaintenanceSeverityEnum {
  low = 'low',
  medium = 'medium',
  high = 'high',
  critical = 'critical',
}

export class CreateMaintenanceTicketDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  areaDescription?: string;

  @ApiProperty({ enum: MaintenanceCategoryEnum })
  @IsEnum(MaintenanceCategoryEnum)
  category: MaintenanceCategoryEnum;

  @ApiPropertyOptional({ enum: MaintenanceSeverityEnum })
  @IsOptional()
  @IsEnum(MaintenanceSeverityEnum)
  severity?: MaintenanceSeverityEnum;

  @ApiProperty()
  @IsString()
  issueDescription: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresRoomBlock?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estimatedDowntimeHrs?: string;
}

export class UpdateMaintenanceTicketDto {
  @ApiPropertyOptional({ enum: MaintenanceSeverityEnum })
  @IsOptional()
  @IsEnum(MaintenanceSeverityEnum)
  severity?: MaintenanceSeverityEnum;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  assignedToUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  issueDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresRoomBlock?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estimatedDowntimeHrs?: string;
}

export class AcknowledgeTicketDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class StartTicketDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ResolveTicketDto {
  @ApiProperty()
  @IsString()
  resolutionNotes: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actualDowntimeHrs?: string;
}

export class VerifyTicketDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CloseTicketDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
