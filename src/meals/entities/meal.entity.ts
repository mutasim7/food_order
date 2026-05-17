import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'meals' })
export class Meal {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ length: 120 })
  title!: string;

  @Column({ length: 120 })
  note!: string;

  @Column({ name: 'icon_key', length: 60 })
  iconKey!: string;

  @Column({ name: 'accent_color_hex', length: 7 })
  accentColorHex!: string;

  @Column({ name: 'icon_color_hex', length: 7 })
  iconColorHex!: string;

  @Column({ name: 'image_base64', type: 'longtext', nullable: true })
  imageBase64!: string | null;

  @Column({ name: 'display_order', default: 0 })
  displayOrder!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}