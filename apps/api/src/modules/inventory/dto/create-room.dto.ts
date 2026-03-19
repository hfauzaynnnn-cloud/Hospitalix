import { IsString, IsOptional, IsBoolean, MaxLength } from 'class-validator';

export class CreateRoomDto {
  @IsString()
  roomTypeId: string;

  @IsString()
  @MaxLength(20)
  number: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  floor?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
