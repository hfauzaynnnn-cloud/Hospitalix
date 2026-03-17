import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateReservationGuestDto {
  @IsString()
  firstName!: string;

  @IsString()
  lastName!: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

export class CreateReservationRoomDto {
  @IsString()
  roomTypeId!: string;

  @IsOptional()
  @IsString()
  ratePlanId?: string;

  @IsInt()
  @Min(1)
  adults!: number;

  @IsInt()
  @Min(0)
  children!: number;
}

export enum ReservationSource {
  direct = 'direct',
  ota = 'ota',
  walk_in = 'walk_in',
  b2b = 'b2b',
}

export class CreateReservationDto {
  @ValidateNested()
  @Type(() => CreateReservationGuestDto)
  guest!: CreateReservationGuestDto;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateReservationRoomDto)
  rooms!: CreateReservationRoomDto[];

  @IsDateString()
  arrivalDate!: string;

  @IsDateString()
  departureDate!: string;

  @IsEnum(ReservationSource)
  source!: ReservationSource;

  @IsOptional()
  @IsString()
  externalReference?: string;
}

