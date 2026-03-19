import { IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum RoomReadinessState {
  clean = 'clean',
  dirty = 'dirty',
  pickup = 'pickup',
  inspected = 'inspected',
  do_not_disturb = 'do_not_disturb',
  sleep_out = 'sleep_out',
  maintenance_pending = 'maintenance_pending',
  maintenance_in_progress = 'maintenance_in_progress',
  out_of_order = 'out_of_order',
  out_of_service = 'out_of_service',
  ready_for_checkin = 'ready_for_checkin',
  occupied_clean = 'occupied_clean',
  occupied_dirty = 'occupied_dirty',
}

// Which states allow check-in
export const CHECKIN_ELIGIBLE_STATES: string[] = [
  RoomReadinessState.ready_for_checkin,
  RoomReadinessState.inspected,
];

// Which states allow auto-assignment
export const AUTO_ASSIGN_ELIGIBLE_STATES: string[] = [
  RoomReadinessState.ready_for_checkin,
  RoomReadinessState.inspected,
  RoomReadinessState.clean,
];

// Which states block the room from sale
export const BLOCKED_FROM_SALE_STATES: string[] = [
  RoomReadinessState.out_of_order,
  RoomReadinessState.out_of_service,
  RoomReadinessState.maintenance_pending,
  RoomReadinessState.maintenance_in_progress,
];

// Which states are assignable (room can be assigned to a reservation)
export const ASSIGNABLE_STATES: string[] = [
  RoomReadinessState.clean,
  RoomReadinessState.inspected,
  RoomReadinessState.ready_for_checkin,
  RoomReadinessState.dirty,
  RoomReadinessState.pickup,
];

export class OverrideRoomReadinessDto {
  @ApiProperty({ enum: ['clean', 'dirty', 'inspected', 'pickup', 'out_of_service', 'out_of_order', 'do_not_disturb', 'sleep_out'] })
  @IsString()
  newStatus: string;

  @ApiProperty()
  @IsString()
  reason: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateRoomStatusDto {
  @ApiProperty({ enum: ['clean', 'dirty', 'inspected', 'pickup', 'out_of_service', 'out_of_order', 'do_not_disturb', 'sleep_out'] })
  @IsEnum(RoomReadinessState)
  status: string;
}
