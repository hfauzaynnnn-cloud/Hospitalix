import { IsOptional, IsString } from 'class-validator';

export class OpenFolioDto {
  @IsOptional()
  @IsString()
  windowName?: string;
}

