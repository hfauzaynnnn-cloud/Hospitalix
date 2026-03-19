import {
  IsString,
  IsOptional,
  IsUUID,
  IsDateString,
  IsArray,
} from 'class-validator';

export class AssignRoomDto {
  @IsUUID()
  reservationRoomId: string;

  @IsUUID()
  roomId: string;
}

export class AutoAssignRoomDto {
  @IsUUID()
  reservationRoomId: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredFeatures?: string[];
}

export class UnassignRoomDto {
  @IsUUID()
  reservationRoomId: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class MoveRoomDto {
  @IsUUID()
  reservationRoomId: string;

  @IsUUID()
  toRoomId: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class InventoryQueryDto {
  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsUUID()
  roomTypeId?: string;
}
