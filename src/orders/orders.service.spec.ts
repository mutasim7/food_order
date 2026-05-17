import { Repository } from 'typeorm';
import { OrdersService } from './orders.service';
import { Order, OrderStatus } from './entities/order.entity';
import { MealsService } from '../meals/meals.service';
import { User } from '../users/entities/user.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';

describe('OrdersService', () => {
  let service: OrdersService;
  let ordersRepository: {
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
    update: jest.Mock;
  };
  let mealsService: {
    findAll: jest.Mock;
  };
  let notificationsService: {
    notifyAdminsOfNewOrder: jest.Mock;
    notifyCustomerOrderConfirmed: jest.Mock;
  };
  let realtimeService: {
    publishPendingOrdersUpdated: jest.Mock;
    publishConfirmedOrdersUpdated: jest.Mock;
  };

  beforeEach(() => {
    ordersRepository = {
      find: jest.fn(),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      delete: jest.fn(),
      update: jest.fn(),
    };

    mealsService = {
      findAll: jest.fn(),
    };

    notificationsService = {
      notifyAdminsOfNewOrder: jest.fn(),
      notifyCustomerOrderConfirmed: jest.fn(),
    };

    realtimeService = {
      publishPendingOrdersUpdated: jest.fn(),
      publishConfirmedOrdersUpdated: jest.fn(),
    };

    service = new OrdersService(
      ordersRepository as unknown as Repository<Order>,
      mealsService as unknown as MealsService,
      notificationsService as unknown as NotificationsService,
      realtimeService as unknown as RealtimeService,
    );
  });

  it('keeps existing pending orders when a new meal is added', async () => {
    const existingOrder = {
      id: 1,
      userId: 7,
      mealId: 1,
      quantity: 2,
      status: OrderStatus.PENDING,
    } as Order;

    mealsService.findAll.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    ordersRepository.find.mockResolvedValue([existingOrder]);

    await service.createOrder({ id: 7 } as User, {
      items: [{ mealId: 2, quantity: 1 }],
    });

    expect(ordersRepository.delete).not.toHaveBeenCalled();
    expect(ordersRepository.save).toHaveBeenCalledWith([
      existingOrder,
      {
        userId: 7,
        mealId: 2,
        quantity: 1,
        status: OrderStatus.PENDING,
      },
    ]);
    expect(notificationsService.notifyAdminsOfNewOrder).toHaveBeenCalledWith({
      customerId: 7,
      customerName: undefined,
      itemsCount: 1,
      totalQuantity: 1,
      orderIds: [1, undefined],
    });
    expect(realtimeService.publishPendingOrdersUpdated).toHaveBeenCalledWith(7);
  });

  it('merges quantity into the existing pending order for the same meal', async () => {
    const existingOrder = {
      id: 1,
      userId: 7,
      mealId: 1,
      quantity: 2,
      status: OrderStatus.PENDING,
    } as Order;

    mealsService.findAll.mockResolvedValue([{ id: 1 }]);
    ordersRepository.find.mockResolvedValue([existingOrder]);

    await service.createOrder({ id: 7 } as User, {
      items: [{ mealId: 1, quantity: 3 }],
    });

    expect(ordersRepository.create).not.toHaveBeenCalled();
    expect(existingOrder.quantity).toBe(5);
    expect(ordersRepository.save).toHaveBeenCalledWith([existingOrder]);
    expect(notificationsService.notifyAdminsOfNewOrder).toHaveBeenCalledWith({
      customerId: 7,
      customerName: undefined,
      itemsCount: 1,
      totalQuantity: 3,
      orderIds: [1],
    });
    expect(realtimeService.publishPendingOrdersUpdated).toHaveBeenCalledWith(7);
  });

  it('notifies the customer when pending orders are confirmed', async () => {
    const pendingOrder = {
      id: 11,
      userId: 7,
      quantity: 2,
      status: OrderStatus.PENDING,
      user: { name: 'معتصم' },
      createdAt: new Date(),
    } as Order;

    ordersRepository.find.mockResolvedValue([pendingOrder]);
    ordersRepository.save.mockResolvedValue([
      {
        ...pendingOrder,
        status: OrderStatus.CONFIRMED,
        totalPrice: 45,
      },
    ]);

    await service.confirmUserOrders(7, 45);

    expect(ordersRepository.save).toHaveBeenCalledWith([
      {
        ...pendingOrder,
        status: OrderStatus.CONFIRMED,
        totalPrice: 45,
      },
    ]);
    expect(
      notificationsService.notifyCustomerOrderConfirmed,
    ).toHaveBeenCalledWith({
      customerId: 7,
      customerName: 'معتصم',
      totalPrice: 45,
      totalQuantity: 2,
      orderIds: [11],
    });
    expect(realtimeService.publishPendingOrdersUpdated).toHaveBeenCalledWith(7);
    expect(realtimeService.publishConfirmedOrdersUpdated).toHaveBeenCalledWith(
      7,
    );
  });
});