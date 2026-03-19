import { IsString, IsInt, IsOptional, IsBoolean, IsNumber, Min, MaxLength } from 'class-validator';

export class CreateRoomTypeDto {
  @IsString()
  @MaxLength(20)
  code: string;

  @IsString()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  baseOccupancy?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxOccupancy?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxAdults?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxChildren?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  baseRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  extraAdultRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  extraChildRate?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
