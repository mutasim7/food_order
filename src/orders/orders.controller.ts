import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../users/guards/jwt-auth.guard';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { User, UserRole } from '../users/entities/user.entity';

interface RequestWithUser extends Request {
  user: User;
}

@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  createOrder(
    @Req() req: RequestWithUser,
    @Body() createOrderDto: CreateOrderDto,
  ) {
    return this.ordersService.createOrder(req.user, createOrderDto);
  }

  @Get('mine')
  getMyOrders(@Req() req: RequestWithUser) {
    return this.ordersService.getMyOrders(req.user.id);
  }

  @Get('mine/confirmed')
  getMyConfirmedOrders(@Req() req: RequestWithUser) {
    return this.ordersService.getMyConfirmedOrders(req.user.id);
  }

  @Delete('mine')
  clearMyOrders(@Req() req: RequestWithUser) {
    return this.ordersService.clearMyOrders(req.user.id);
  }

  @Get('admin/pending')
  getAllPendingOrders(@Req() req: RequestWithUser) {
    if (req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('غير مصرح');
    }
    return this.ordersService.getAllPendingOrders();
  }

  @Get('admin/confirmed')
  getAllConfirmedOrders(@Req() req: RequestWithUser) {
    if (req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('غير مصرح');
    }
    return this.ordersService.getAllConfirmedOrders();
  }

  @Patch('admin/users/:userId/confirm')
  confirmUserOrders(
    @Req() req: RequestWithUser,
    @Param('userId', ParseIntPipe) userId: number,
    @Body('totalPrice') totalPrice: number,
  ) {
    if (req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('غير مصرح');
    }
    return this.ordersService.confirmUserOrders(userId, Number(totalPrice));
  }

  @Delete(':id')
  deleteOrder(
    @Req() req: RequestWithUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.deleteOrder(req.user.id, id);
  }
}
