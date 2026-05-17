import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateMealDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  note!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  iconKey!: string;

  @IsString()
  @Matches(/^#?[0-9A-Fa-f]{6}$/)
  accentColorHex!: string;

  @IsString()
  @Matches(/^#?[0-9A-Fa-f]{6}$/)
  iconColorHex!: string;

  @IsOptional()
  @IsString()
  imageBase64?: string;
}