import {
  Controller,
  MessageEvent,
  Req,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { JwtAuthGuard } from '../users/guards/jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { RealtimeService } from './realtime.service';

interface RequestWithUser extends Request {
  user: User;
}

@Controller('realtime')
@UseGuards(JwtAuthGuard)
export class RealtimeController {
  constructor(private readonly realtimeService: RealtimeService) {}

  @Sse('stream')
  stream(@Req() req: RequestWithUser): Observable<MessageEvent> {
    return this.realtimeService.streamForUser(req.user);
  }
}