import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { compare, hash } from 'bcryptjs';
import { Repository } from 'typeorm';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdatePasswordDto } from './dto/update-password.dto';
import { UpdateUserStateDto } from './dto/update-user-state.dto';
import { User, UserRole, UserState } from './entities/user.entity';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { LoginDto } from './dto/login.dto';
import { UpdatePushTokenDto } from './dto/update-push-token.dto';
import { RealtimeService } from '../realtime/realtime.service';

const DEFAULT_ADMIN_EMAIL = 'admin@fooddash.dev';
const DEFAULT_ADMIN_PASSWORD = 'admin1234';

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly realtimeService: RealtimeService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureDefaultAdmin();
  }

  async login(loginDto: LoginDto) {
    const email = loginDto.email.trim().toLowerCase();
    const user = await this.usersRepository.findOne({ where: { email } });

    if (!user) {
      throw new UnauthorizedException('بيانات تسجيل الدخول غير صحيحة');
    }

    if (user.state !== UserState.ACTIVE) {
      throw new ForbiddenException('الحساب غير نشط');
    }

    const passwordMatches = await compare(loginDto.password, user.passwordHash);

    if (!passwordMatches) {
      throw new UnauthorizedException('بيانات تسجيل الدخول غير صحيحة');
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      state: user.state,
    };

    return {
      message: 'تم تسجيل الدخول بنجاح',
      accessToken: await this.jwtService.signAsync(payload),
      user: this.toPublicUser(user),
    };
  }

  async findAll() {
    const users = await this.usersRepository.find({
      order: { id: 'ASC' },
    });

    return users.map((user) => this.toPublicUser(user));
  }

  async findById(id: number) {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      return null;
    }

    if (user.state !== UserState.ACTIVE) {
      throw new UnauthorizedException('الحساب غير نشط');
    }

    return this.toPublicUser(user);
  }

  async create(createUserDto: CreateUserDto) {
    const email = createUserDto.email.trim().toLowerCase();
    const existingUser = await this.usersRepository.findOne({ where: { email } });

    if (existingUser) {
      throw new ConflictException('البريد الإلكتروني مستخدم مسبقًا');
    }

    const user = this.usersRepository.create({
      name: createUserDto.name.trim(),
      email,
      passwordHash: await hash(createUserDto.password, 10),
      role: createUserDto.role,
      state: createUserDto.state,
    });

    const savedUser = await this.usersRepository.save(user);
    this.realtimeService.publishUsersUpdated();

    return {
      message: 'تمت إضافة المستخدم بنجاح',
      user: this.toPublicUser(savedUser),
    };
  }

  async updatePassword(id: number, updatePasswordDto: UpdatePasswordDto) {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    user.passwordHash = await hash(updatePasswordDto.password, 10);
    const savedUser = await this.usersRepository.save(user);
    this.realtimeService.publishUsersUpdated();

    return {
      message: 'تم تحديث كلمة السر بنجاح',
      user: this.toPublicUser(savedUser),
    };
  }

  async updateState(id: number, updateUserStateDto: UpdateUserStateDto) {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    user.state = updateUserStateDto.state;
    const savedUser = await this.usersRepository.save(user);
    this.realtimeService.publishUsersUpdated();

    return {
      message:
        savedUser.state === UserState.ACTIVE
          ? 'تم تفعيل المستخدم بنجاح'
          : 'تم تعطيل المستخدم بنجاح',
      user: this.toPublicUser(savedUser),
    };
  }

  async updatePushToken(userId: number, updatePushTokenDto: UpdatePushTokenDto) {
    const user = await this.usersRepository.findOne({ where: { id: userId } });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    const token = updatePushTokenDto.token.trim();

    await this.usersRepository
      .createQueryBuilder()
      .update(User)
      .set({ fcmToken: null })
      .where('fcm_token = :token', { token })
      .andWhere('id != :userId', { userId })
      .execute();

    user.fcmToken = token;
    await this.usersRepository.save(user);

    return {
      message: 'تم تحديث جهاز الإشعارات بنجاح',
    };
  }

  async remove(id: number) {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    await this.usersRepository.remove(user);
    this.realtimeService.publishUsersUpdated();

    return {
      message: 'تم حذف المستخدم بنجاح',
      id,
    };
  }

  private async ensureDefaultAdmin() {
    const admin = await this.usersRepository.findOne({
      where: { email: DEFAULT_ADMIN_EMAIL },
    });

    if (admin) {
      return;
    }

    const passwordHash = await hash(DEFAULT_ADMIN_PASSWORD, 10);

    const defaultAdmin = this.usersRepository.create({
      name: 'مدير الطلبات',
      email: DEFAULT_ADMIN_EMAIL,
      passwordHash,
      role: UserRole.ADMIN,
      state: UserState.ACTIVE,
    });

    await this.usersRepository.save(defaultAdmin);
  }

  private toPublicUser(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      state: user.state,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}