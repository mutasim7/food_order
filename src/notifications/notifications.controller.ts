import {
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../users/guards/jwt-auth.guard';
import { User, UserRole } from '../users/entities/user.entity';
import { NotificationsService } from './notifications.service';

interface RequestWithUser extends Request {
  user: User;
}

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('admin')
  getAdminNotifications(@Req() req: RequestWithUser) {
    if (req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('غير مصرح');
    }

    return this.notificationsService.getAdminNotificationCenter();
  }

  @Patch('admin/read')
  markAdminNotificationsAsRead(@Req() req: RequestWithUser) {
    if (req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('غير مصرح');
    }

    return this.notificationsService.markAdminNotificationsAsRead();
  }
}