import {
  IsString,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsEnum,
  Min,
} from 'class-validator';

export enum PackageCalcModeDto {
  per_stay = 'per_stay',
  per_night = 'per_night',
  per_person = 'per_person',
  per_person_per_night = 'per_person_per_night',
}

export class CreateRatePackageDto {
  @IsString()
  code: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(PackageCalcModeDto)
  calcMode: PackageCalcModeDto;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateRatePackageDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(PackageCalcModeDto)
  calcMode?: PackageCalcModeDto;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
