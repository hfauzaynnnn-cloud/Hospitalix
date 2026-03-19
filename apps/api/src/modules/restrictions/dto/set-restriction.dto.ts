import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  Min,
} from 'class-validator';

export class SetRestrictionDto {
  @IsOptional()
  @IsString()
  ratePlanId?: string;

  @IsOptional()
  @IsString()
  roomTypeId?: string;

  @IsString()
  date: string; // YYYY-MM-DD

  @IsOptional()
  @IsBoolean()
  stopSell?: boolean;

  @IsOptional()
  @IsBoolean()
  closedToArrival?: boolean;

  @IsOptional()
  @IsBoolean()
  closedToDeparture?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  minLos?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxLos?: number;
}

export class BulkSetRestrictionDto {
  @IsOptional()
  @IsString()
  ratePlanId?: string;

  @IsOptional()
  @IsString()
  roomTypeId?: string;

  @IsString()
  startDate: string; // YYYY-MM-DD

  @IsString()
  endDate: string; // YYYY-MM-DD

  @IsOptional()
  @IsBoolean()
  stopSell?: boolean;

  @IsOptional()
  @IsBoolean()
  closedToArrival?: boolean;

  @IsOptional()
  @IsBoolean()
  closedToDeparture?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  minLos?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxLos?: number;
}
