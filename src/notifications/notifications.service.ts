import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, Messaging } from 'firebase-admin/messaging';
import { Repository } from 'typeorm';
import {
  AppNotification,
  NotificationAudience,
  NotificationPriority,
  NotificationType,
} from './entities/app-notification.entity';
import { User, UserRole, UserState } from '../users/entities/user.entity';
import { RealtimeService } from '../realtime/realtime.service';

interface NewOrderNotificationInput {
  customerId: number;
  customerName: string;
  itemsCount: number;
  totalQuantity: number;
  orderIds: number[];
}

interface OrderConfirmedNotificationInput {
  customerId: number;
  customerName: string;
  totalPrice: number;
  totalQuantity: number;
  orderIds: number[];
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private messagingClient: Messaging | null | undefined;

  constructor(
    @InjectRepository(AppNotification)
    private readonly notificationsRepository: Repository<AppNotification>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly configService: ConfigService,
    private readonly realtimeService: RealtimeService,
  ) {}

  async notifyAdminsOfNewOrder(input: NewOrderNotificationInput): Promise<void> {
    const title = `طلب جديد من ${input.customerName || 'عميل'}`;
    const message = `تمت إضافة ${input.itemsCount} أصناف جديدة بإجمالي ${input.totalQuantity} قطعة إلى الطلبات الحالية.`;

    await this.notificationsRepository.save(
      this.notificationsRepository.create({
        audience: NotificationAudience.ADMIN,
        type: NotificationType.NEW_ORDER,
        priority: NotificationPriority.HIGH,
        title,
        message,
        data: {
          customerId: input.customerId,
          customerName: input.customerName,
          itemsCount: input.itemsCount,
          totalQuantity: input.totalQuantity,
          orderIds: input.orderIds,
        },
      }),
    );

    this.realtimeService.publishAdminNotificationsUpdated();

    const admins = await this.usersRepository.find({
      where: {
        role: UserRole.ADMIN,
        state: UserState.ACTIVE,
      },
      order: { id: 'ASC' },
    });

    const adminTokens = admins
      .map((admin) => admin.fcmToken)
      .filter((token): token is string => !!token && token.trim().length > 0);

    await this.sendPushToTokens(adminTokens, title, message, {
      audience: NotificationAudience.ADMIN,
      type: NotificationType.NEW_ORDER,
      customerId: input.customerId.toString(),
    });
  }

  async notifyCustomerOrderConfirmed(
    input: OrderConfirmedNotificationInput,
  ): Promise<void> {
    const title = 'تم تأكيد طلبك';
    const message = `تم تأكيد ${input.totalQuantity} قطعة من طلبك بقيمة ${input.totalPrice.toFixed(2)}.`;

    await this.notificationsRepository.save([
      this.notificationsRepository.create({
        audience: NotificationAudience.CUSTOMER,
        recipientUserId: input.customerId,
        type: NotificationType.ORDER_CONFIRMED,
        priority: NotificationPriority.HIGH,
        title,
        message,
        data: {
          customerId: input.customerId,
          customerName: input.customerName,
          totalPrice: input.totalPrice,
          totalQuantity: input.totalQuantity,
          orderIds: input.orderIds,
        },
      }),
      this.notificationsRepository.create({
        audience: NotificationAudience.ADMIN,
        type: NotificationType.ORDER_CONFIRMED,
        priority: NotificationPriority.MEDIUM,
        title: `تم تأكيد طلب ${input.customerName || 'عميل'}`,
        message: `تم اعتماد طلب بقيمة ${input.totalPrice.toFixed(2)} ويشمل ${input.totalQuantity} قطعة.`,
        data: {
          customerId: input.customerId,
          customerName: input.customerName,
          totalPrice: input.totalPrice,
          totalQuantity: input.totalQuantity,
          orderIds: input.orderIds,
        },
      }),
    ]);

    this.realtimeService.publishAdminNotificationsUpdated();

    const customer = await this.usersRepository.findOne({
      where: { id: input.customerId },
    });

    const token = customer?.fcmToken?.trim();
    if (token) {
      await this.sendPushToTokens([token], title, message, {
        audience: NotificationAudience.CUSTOMER,
        type: NotificationType.ORDER_CONFIRMED,
        customerId: input.customerId.toString(),
      });
    }
  }

  async getAdminNotificationCenter() {
    const notifications = await this.notificationsRepository.find({
      where: { audience: NotificationAudience.ADMIN },
      order: { createdAt: 'DESC' },
      take: 100,
    });

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    return {
      unreadCount: notifications.filter((item) => !item.isRead).length,
      highPriorityCount: notifications.filter(
        (item) => item.priority === NotificationPriority.HIGH,
      ).length,
      todayCount: notifications.filter((item) => item.createdAt >= startOfDay)
        .length,
      notifications: notifications.map((item) => ({
        id: item.id,
        title: item.title,
        message: item.message,
        type: item.type,
        priority: item.priority,
        isRead: item.isRead,
        createdAt: item.createdAt.toISOString(),
        data: item.data ?? {},
      })),
    };
  }

  async markAdminNotificationsAsRead() {
    const readAt = new Date();

    const result = await this.notificationsRepository.update(
      {
        audience: NotificationAudience.ADMIN,
        isRead: false,
      },
      {
        isRead: true,
        readAt,
      },
    );

    this.realtimeService.publishAdminNotificationsUpdated();

    return {
      updatedCount: result.affected ?? 0,
      readAt: readAt.toISOString(),
    };
  }

  private getMessagingClient(): Messaging | null {
    if (this.messagingClient !== undefined) {
      return this.messagingClient;
    }

    try {
      if (getApps().length > 0) {
        this.messagingClient = getMessaging(getApps()[0]);
        return this.messagingClient;
      }

      const credentialsPath = this.configService.get<string>(
        'GOOGLE_APPLICATION_CREDENTIALS',
      );
      const serviceAccountJson = this.configService.get<string>(
        'FIREBASE_SERVICE_ACCOUNT_JSON',
      );

      if (credentialsPath) {
        const app = initializeApp({
          credential: applicationDefault(),
        });

        this.messagingClient = getMessaging(app);
        return this.messagingClient;
      }

      if (serviceAccountJson) {
        const parsed = JSON.parse(serviceAccountJson) as {
          project_id?: string;
          client_email?: string;
          private_key?: string;
        };

        const app = initializeApp({
          credential: cert({
            projectId: parsed.project_id,
            clientEmail: parsed.client_email,
            privateKey: parsed.private_key?.replace(/\\n/g, '\n'),
          }),
        });

        this.messagingClient = getMessaging(app);
        return this.messagingClient;
      }

      this.logger.warn(
        'Firebase Admin غير مهيأ. استخدم GOOGLE_APPLICATION_CREDENTIALS كخيار أساسي لتفعيل الإرسال من الباك إند.',
      );
    } catch (error) {
      this.logger.error('فشل تهيئة Firebase Admin', error as Error);
    }

    this.messagingClient = null;
    return this.messagingClient;
  }

  private async sendPushToTokens(
    tokens: string[],
    title: string,
    body: string,
    data: Record<string, string>,
  ): Promise<void> {
    if (tokens.length === 0) {
      return;
    }

    const messaging = this.getMessagingClient();
    if (!messaging) {
      return;
    }

    try {
      await messaging.sendEachForMulticast({
        tokens,
        notification: { title, body },
        data,
      });
    } catch (error) {
      this.logger.error('فشل إرسال إشعارات FCM', error as Error);
    }
  }
}