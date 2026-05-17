import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateMealDto } from './dto/create-meal.dto';
import { Meal } from './entities/meal.entity';
import { UpdateMealDto } from './dto/update-meal.dto';
import { RealtimeService } from '../realtime/realtime.service';

const DEFAULT_MEALS = [
  {
    title: 'برغر الدبل',
    note: 'الأكثر طلبًا',
    iconKey: 'lunch_dining_outlined',
    accentColorHex: '#FFE3C9',
    iconColorHex: '#C96B2C',
  },
  {
    title: 'بيتزا الخضار',
    note: 'طازجة من الفرن',
    iconKey: 'local_pizza_outlined',
    accentColorHex: '#FFE8B8',
    iconColorHex: '#B98317',
  },
  {
    title: 'باستا كريمية',
    note: 'وجبة مشبعة',
    iconKey: 'ramen_dining_outlined',
    accentColorHex: '#FFD8D1',
    iconColorHex: '#C65A4B',
  },
  {
    title: 'سلطة صحية',
    note: 'خفيفة ومنعشة',
    iconKey: 'eco_outlined',
    accentColorHex: '#DDF2D4',
    iconColorHex: '#5D9449',
  },
  {
    title: 'لفائف الدجاج',
    note: 'سريعة ولذيذة',
    iconKey: 'set_meal_outlined',
    accentColorHex: '#FFE1CF',
    iconColorHex: '#CC774A',
  },
  {
    title: 'حلوى اليوم',
    note: 'إضافة مميزة',
    iconKey: 'icecream_outlined',
    accentColorHex: '#FFE0EC',
    iconColorHex: '#C45886',
    imageBase64: null,
  },
];

@Injectable()
export class MealsService implements OnModuleInit {
  constructor(
    @InjectRepository(Meal)
    private readonly mealsRepository: Repository<Meal>,
    private readonly realtimeService: RealtimeService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureDefaultMeals();
  }

  async findAll() {
    const meals = await this.mealsRepository.find({
      order: { displayOrder: 'ASC', id: 'ASC' },
    });

    return meals.map((meal) => this.toPublicMeal(meal));
  }

  async create(createMealDto: CreateMealDto) {
    const nextOrder = await this.nextDisplayOrder();
    const meal = this.mealsRepository.create({
      title: createMealDto.title.trim(),
      note: createMealDto.note.trim(),
      iconKey: createMealDto.iconKey.trim(),
      accentColorHex: this.normalizeHex(createMealDto.accentColorHex),
      iconColorHex: this.normalizeHex(createMealDto.iconColorHex),
      imageBase64: this.normalizeImage(createMealDto.imageBase64),
      displayOrder: nextOrder,
    });

    const savedMeal = await this.mealsRepository.save(meal);
    this.realtimeService.publishMealsUpdated();

    return {
      message: 'تمت إضافة الوجبة بنجاح',
      meal: this.toPublicMeal(savedMeal),
    };
  }

  async update(id: number, updateMealDto: UpdateMealDto) {
    const meal = await this.mealsRepository.findOne({ where: { id } });

    if (!meal) {
      throw new NotFoundException('الوجبة غير موجودة');
    }

    if (updateMealDto.title != null) {
      meal.title = updateMealDto.title.trim();
    }

    if (updateMealDto.note != null) {
      meal.note = updateMealDto.note.trim();
    }

    if (updateMealDto.accentColorHex != null) {
      meal.accentColorHex = this.normalizeHex(updateMealDto.accentColorHex);
    }

    if (updateMealDto.iconColorHex != null) {
      meal.iconColorHex = this.normalizeHex(updateMealDto.iconColorHex);
    }

    if (updateMealDto.imageBase64 != null) {
      meal.imageBase64 = this.normalizeImage(updateMealDto.imageBase64);
    }

    const savedMeal = await this.mealsRepository.save(meal);
    this.realtimeService.publishMealsUpdated();

    return {
      message: 'تم تحديث الوجبة بنجاح',
      meal: this.toPublicMeal(savedMeal),
    };
  }

  async remove(id: number) {
    const meal = await this.mealsRepository.findOne({ where: { id } });

    if (!meal) {
      throw new NotFoundException('الوجبة غير موجودة');
    }

    await this.mealsRepository.remove(meal);
    this.realtimeService.publishMealsUpdated();

    return {
      message: 'تم حذف الوجبة بنجاح',
      id,
    };
  }

  private async ensureDefaultMeals() {
    const mealsCount = await this.mealsRepository.count();

    if (mealsCount > 0) {
      return;
    }

    const meals = DEFAULT_MEALS.map((meal, index) =>
      this.mealsRepository.create({
        ...meal,
        displayOrder: index + 1,
      }),
    );

    await this.mealsRepository.save(meals);
  }

  private async nextDisplayOrder() {
    const latestMeal = await this.mealsRepository.find({
      order: { displayOrder: 'DESC', id: 'DESC' },
      take: 1,
    });

    if (latestMeal.length == 0) {
      return 1;
    }

    return latestMeal[0].displayOrder + 1;
  }

  private normalizeHex(value: string) {
    return value.startsWith('#') ? value.toUpperCase() : '#${value.toUpperCase()}';
  }

  private normalizeImage(value?: string | null) {
    const normalized = value?.trim();

    if (!normalized) {
      return null;
    }

    return normalized;
  }

  private toPublicMeal(meal: Meal) {
    return {
      id: meal.id,
      title: meal.title,
      note: meal.note,
      iconKey: meal.iconKey,
      accentColorHex: meal.accentColorHex,
      iconColorHex: meal.iconColorHex,
      imageBase64: meal.imageBase64,
      displayOrder: meal.displayOrder,
      createdAt: meal.createdAt,
      updatedAt: meal.updatedAt,
    };
  }
}