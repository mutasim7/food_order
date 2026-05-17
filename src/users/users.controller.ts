import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { LoginDto } from './dto/login.dto';
import { UpdatePasswordDto } from './dto/update-password.dto';
import { UpdateUserStateDto } from './dto/update-user-state.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { UsersService } from './users.service';
import { UpdatePushTokenDto } from './dto/update-push-token.dto';
import { User } from './entities/user.entity';

interface RequestWithUser extends Request {
  user: User;
}

@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('auth/login')
  login(@Body() loginDto: LoginDto) {
    return this.usersService.login(loginDto);
  }

  @Get('users')
  @UseGuards(JwtAuthGuard)
  findAll() {
    return this.usersService.findAll();
  }

  @Post('users')
  @UseGuards(JwtAuthGuard)
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Patch('users/:id/password')
  @UseGuards(JwtAuthGuard)
  updatePassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() updatePasswordDto: UpdatePasswordDto,
  ) {
    return this.usersService.updatePassword(id, updatePasswordDto);
  }

  @Patch('users/:id/state')
  @UseGuards(JwtAuthGuard)
  updateState(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserStateDto: UpdateUserStateDto,
  ) {
    return this.usersService.updateState(id, updateUserStateDto);
  }

  @Patch('users/me/push-token')
  @UseGuards(JwtAuthGuard)
  updateMyPushToken(
    @Req() req: RequestWithUser,
    @Body() updatePushTokenDto: UpdatePushTokenDto,
  ) {
    return this.usersService.updatePushToken(req.user.id, updatePushTokenDto);
  }

  @Delete('users/:id')
  @UseGuards(JwtAuthGuard)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.remove(id);
  }
}