import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { Order, OrderStatus } from './entities/order.entity';
import { CreateOrderDto } from './dto/create-order.dto';
import { User } from '../users/entities/user.entity';
import { MealsService } from '../meals/meals.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    private readonly mealsService: MealsService,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeService: RealtimeService,
  ) {}

  async createOrder(user: User, createOrderDto: CreateOrderDto): Promise<Order[]> {
    const meals = await this.mealsService.findAll();
    const mealIds = new Set(meals.map((m) => m.id));
    const todayRange = this.todayRange();

    for (const item of createOrderDto.items) {
      if (!mealIds.has(item.mealId)) {
        throw new NotFoundException(`الوجبة برقم ${item.mealId} غير موجودة`);
      }
    }

    const existingPendingOrders = await this.ordersRepository.find({
      where: {
        userId: user.id,
        status: OrderStatus.PENDING,
        createdAt: Between(todayRange.start, todayRange.end),
      },
    });

    const pendingByMealId = new Map(
      existingPendingOrders.map((order) => [order.mealId, order] as const),
    );

    for (const item of createOrderDto.items) {
      const existingOrder = pendingByMealId.get(item.mealId);

      if (existingOrder) {
        existingOrder.quantity += item.quantity;
        continue;
      }

      const newOrder = this.ordersRepository.create({
        userId: user.id,
        mealId: item.mealId,
        quantity: item.quantity,
        status: OrderStatus.PENDING,
      });

      existingPendingOrders.push(newOrder);
      pendingByMealId.set(item.mealId, newOrder);
    }

    const savedOrders = await this.ordersRepository.save(existingPendingOrders);

    await this.notificationsService.notifyAdminsOfNewOrder({
      customerId: user.id,
      customerName: user.name,
      itemsCount: createOrderDto.items.length,
      totalQuantity: createOrderDto.items.reduce(
        (sum, item) => sum + item.quantity,
        0,
      ),
      orderIds: savedOrders.map((order) => order.id),
    });

    this.realtimeService.publishPendingOrdersUpdated(user.id);

    return savedOrders;
  }

  async getMyOrders(userId: number): Promise<ReturnType<OrdersService['toPublicOrder']>[]> {
    const todayRange = this.todayRange();

    const orders = await this.ordersRepository.find({
      where: {
        userId,
        status: OrderStatus.PENDING,
        createdAt: Between(todayRange.start, todayRange.end),
      },
      relations: ['meal'],
      order: { createdAt: 'ASC' },
    });

    return orders.map((o) => this.toPublicOrder(o));
  }

  async getMyConfirmedOrders(
    userId: number,
  ): Promise<
    {
      confirmedAt: string;
      totalPrice: number;
      orders: ReturnType<OrdersService['toPublicOrder']>[];
    }[]
  > {
    const todayRange = this.todayRange();

    const orders = await this.ordersRepository.find({
      where: {
        userId,
        status: OrderStatus.CONFIRMED,
        updatedAt: Between(todayRange.start, todayRange.end),
      },
      relations: ['meal'],
      order: { updatedAt: 'DESC', createdAt: 'ASC' },
    });

    const grouped = new Map<
      string,
      {
        confirmedAt: string;
        totalPrice: number;
        orders: ReturnType<OrdersService['toPublicOrder']>[];
        seenBatchKeys: Set<string>;
      }
    >();

    for (const order of orders) {
      const key = order.userId.toString();
      const batchKey = this.confirmedBatchKey(order);

      if (!grouped.has(key)) {
        grouped.set(key, {
          confirmedAt: order.updatedAt.toISOString(),
          totalPrice: 0,
          orders: [],
          seenBatchKeys: new Set<string>(),
        });
      }

      const group = grouped.get(key)!;

      if (!group.seenBatchKeys.has(batchKey)) {
        group.totalPrice += Number(order.totalPrice ?? 0);
        group.seenBatchKeys.add(batchKey);
      }

      group.orders.push(this.toPublicOrder(order));
    }

    return Array.from(grouped.values()).map(({ seenBatchKeys, ...group }) => group);
  }

  async deleteOrder(userId: number, orderId: number): Promise<void> {
    const order = await this.ordersRepository.findOne({
      where: { id: orderId, userId },
    });

    if (!order) {
      throw new NotFoundException('الطلب غير موجود');
    }

    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException('لا يمكن حذف طلب مؤكد');
    }

    await this.ordersRepository.remove(order);
    this.realtimeService.publishPendingOrdersUpdated(userId);
  }

  async clearMyOrders(userId: number): Promise<void> {
    const todayRange = this.todayRange();

    await this.ordersRepository.delete({
      userId,
      status: OrderStatus.PENDING,
      createdAt: Between(todayRange.start, todayRange.end),
    });

    this.realtimeService.publishPendingOrdersUpdated(userId);
  }

  async getAllPendingOrders(): Promise<
    { userId: number; userName: string; orders: ReturnType<OrdersService['toPublicOrder']>[] }[]
  > {
    const todayRange = this.todayRange();

    const orders = await this.ordersRepository.find({
      where: {
        status: OrderStatus.PENDING,
        createdAt: Between(todayRange.start, todayRange.end),
      },
      relations: ['meal', 'user'],
      order: { userId: 'ASC', createdAt: 'ASC' },
    });

    const grouped = new Map<
      number,
      { userId: number; userName: string; orders: ReturnType<OrdersService['toPublicOrder']>[] }
    >();

    for (const order of orders) {
      if (!grouped.has(order.userId)) {
        grouped.set(order.userId, {
          userId: order.userId,
          userName: order.user?.name ?? '',
          orders: [],
        });
      }
      grouped.get(order.userId)!.orders.push(this.toPublicOrder(order));
    }

    return Array.from(grouped.values());
  }

  async confirmUserOrders(userId: number, totalPrice: number): Promise<void> {
    const todayRange = this.todayRange();

    const pendingOrders = await this.ordersRepository.find({
      where: {
        userId,
        status: OrderStatus.PENDING,
        createdAt: Between(todayRange.start, todayRange.end),
      },
      relations: ['user'],
      order: { createdAt: 'ASC' },
    });

    if (pendingOrders.length === 0) {
      throw new NotFoundException('لا توجد طلبات معلقة لهذا المستخدم');
    }

    await this.ordersRepository.save(
      pendingOrders.map((order) => ({
        ...order,
        status: OrderStatus.CONFIRMED,
        totalPrice,
      })),
    );

    await this.notificationsService.notifyCustomerOrderConfirmed({
      customerId: userId,
      customerName: pendingOrders[0].user?.name ?? 'العميل',
      totalPrice,
      totalQuantity: pendingOrders.reduce((sum, order) => sum + order.quantity, 0),
      orderIds: pendingOrders.map((order) => order.id),
    });

    this.realtimeService.publishPendingOrdersUpdated(userId);
    this.realtimeService.publishConfirmedOrdersUpdated(userId);
  }

  async getAllConfirmedOrders(): Promise<
    {
      userId: number;
      userName: string;
      confirmedAt: string;
      totalPrice: number;
      orders: ReturnType<OrdersService['toPublicOrder']>[];
    }[]
  > {
    const todayRange = this.todayRange();

    const orders = await this.ordersRepository.find({
      where: {
        status: OrderStatus.CONFIRMED,
        updatedAt: Between(todayRange.start, todayRange.end),
      },
      relations: ['meal', 'user'],
      order: { userId: 'ASC', updatedAt: 'DESC', createdAt: 'ASC' },
    });

    const grouped = new Map<
      string,
      {
        userId: number;
        userName: string;
        confirmedAt: string;
        totalPrice: number;
        orders: ReturnType<OrdersService['toPublicOrder']>[];
        seenBatchKeys: Set<string>;
      }
    >();

    for (const order of orders) {
      const key = order.userId.toString();
      const batchKey = this.confirmedBatchKey(order);

      if (!grouped.has(key)) {
        grouped.set(key, {
          userId: order.userId,
          userName: order.user?.name ?? '',
          confirmedAt: order.updatedAt.toISOString(),
          totalPrice: 0,
          orders: [],
          seenBatchKeys: new Set<string>(),
        });
      }

      const group = grouped.get(key)!;

      if (!group.seenBatchKeys.has(batchKey)) {
        group.totalPrice += Number(order.totalPrice ?? 0);
        group.seenBatchKeys.add(batchKey);
      }

      group.orders.push(this.toPublicOrder(order));
    }

    return Array.from(grouped.values()).map(({ seenBatchKeys, ...group }) => group);
  }

  private confirmedBatchKey(order: Order): string {
    return `${order.userId}:${order.updatedAt.toISOString()}`;
  }

  private todayRange() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    end.setMilliseconds(end.getMilliseconds() - 1);

    return { start, end };
  }

  private toPublicOrder(order: Order) {
    return {
      id: order.id,
      mealId: order.mealId,
      mealTitle: order.meal?.title ?? '',
      mealNote: order.meal?.note ?? '',
      mealIconKey: order.meal?.iconKey ?? '',
      mealAccentColorHex: order.meal?.accentColorHex ?? '',
      mealIconColorHex: order.meal?.iconColorHex ?? '',
      mealImageBase64: order.meal?.imageBase64 ?? null,
      quantity: order.quantity,
      status: order.status,
    };
  }
}
