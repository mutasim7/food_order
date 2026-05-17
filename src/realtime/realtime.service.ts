import { Injectable, MessageEvent } from '@nestjs/common';
import { merge, Observable, of, Subject, interval } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { User, UserRole } from '../users/entities/user.entity';

export const LiveEventTopics = {
  mealsUpdated: 'meals.updated',
  ordersPendingUpdated: 'orders.pending.updated',
  ordersConfirmedUpdated: 'orders.confirmed.updated',
  usersUpdated: 'users.updated',
  adminNotificationsUpdated: 'notifications.admin.updated',
} as const;

export type LiveEventTopic =
  (typeof LiveEventTopics)[keyof typeof LiveEventTopics];

type LiveEventAudience = 'all' | 'admin' | 'customer';

interface LiveUpdateEvent {
  topic: LiveEventTopic;
  audience: LiveEventAudience;
  occurredAt: string;
  userId?: number;
}

@Injectable()
export class RealtimeService {
  private readonly events$ = new Subject<LiveUpdateEvent>();

  streamForUser(user: User): Observable<MessageEvent> {
    return merge(
      of<MessageEvent>({
        type: 'connected',
        data: { occurredAt: new Date().toISOString() },
      }),
      this.events$.pipe(
        filter((event) => this.canAccess(user, event)),
        map((event) => ({
          type: event.topic,
          data: event,
        })),
      ),
      interval(25000).pipe(
        map(() => ({
          type: 'ping',
          data: { occurredAt: new Date().toISOString() },
        })),
      ),
    );
  }

  publishMealsUpdated(): void {
    this.publish({
      topic: LiveEventTopics.mealsUpdated,
      audience: 'all',
    });
  }

  publishPendingOrdersUpdated(userId: number): void {
    this.publish({
      topic: LiveEventTopics.ordersPendingUpdated,
      audience: 'customer',
      userId,
    });
    this.publish({
      topic: LiveEventTopics.ordersPendingUpdated,
      audience: 'admin',
    });
  }

  publishConfirmedOrdersUpdated(userId: number): void {
    this.publish({
      topic: LiveEventTopics.ordersConfirmedUpdated,
      audience: 'customer',
      userId,
    });
    this.publish({
      topic: LiveEventTopics.ordersConfirmedUpdated,
      audience: 'admin',
    });
  }

  publishUsersUpdated(): void {
    this.publish({
      topic: LiveEventTopics.usersUpdated,
      audience: 'admin',
    });
  }

  publishAdminNotificationsUpdated(): void {
    this.publish({
      topic: LiveEventTopics.adminNotificationsUpdated,
      audience: 'admin',
    });
  }

  private publish(event: Omit<LiveUpdateEvent, 'occurredAt'>): void {
    this.events$.next({
      ...event,
      occurredAt: new Date().toISOString(),
    });
  }

  private canAccess(user: User, event: LiveUpdateEvent): boolean {
    if (event.audience === 'all') {
      return true;
    }

    if (event.audience === 'admin') {
      return user.role === UserRole.ADMIN;
    }

    return user.role === UserRole.CUSTOMER && event.userId === user.id;
  }
}