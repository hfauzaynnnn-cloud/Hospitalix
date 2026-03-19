import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum RoomStatusEnum {
  clean = 'clean',
  dirty = 'dirty',
  inspected = 'inspected',
  pickup = 'pickup',
  out_of_service = 'out_of_service',
  out_of_order = 'out_of_order',
}

export class UpdateRoomStatusDto {
  @ApiProperty({ enum: RoomStatusEnum })
  @IsEnum(RoomStatusEnum)
  status: RoomStatusEnum;
}
