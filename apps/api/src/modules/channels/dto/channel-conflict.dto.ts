import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export enum ConflictActionDto {
  RESOLVE = 'resolve',
  IGNORE = 'ignore',
  AUTO_RESOLVE = 'auto_resolve',
}

export class ResolveConflictDto {
  @IsString()
  resolution!: string;

  @IsEnum(ConflictActionDto)
  action!: ConflictActionDto;
}

export class BulkResolveConflictDto {
  @IsArray()
  @IsUUID('4', { each: true })
  conflictIds!: string[];

  @IsString()
  resolution!: string;

  @IsEnum(ConflictActionDto)
  action!: ConflictActionDto;
}

export class ListConflictsQueryDto {
  @IsOptional()
  @IsUUID()
  channelId?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  conflictType?: string;

  @IsOptional()
  @IsString()
  limit?: string;

  @IsOptional()
  @IsString()
  offset?: string;
}
