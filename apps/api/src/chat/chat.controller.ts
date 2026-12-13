import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { ChatDto } from './dto/chat.dto';

@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  /** Any logged-in user. The answer only uses documents they may see. */
  @Post()
  @HttpCode(200)
  ask(@CurrentUser() user: AuthUser, @Body() dto: ChatDto) {
    return this.chat.ask(user, dto);
  }
}
