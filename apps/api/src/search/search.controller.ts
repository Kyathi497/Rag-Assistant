import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SearchDto } from './dto/search.dto';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** Any logged-in user. Results are limited to documents they may see. */
  @Post()
  @HttpCode(200)
  async run(@CurrentUser() user: AuthUser, @Body() dto: SearchDto) {
    return { results: await this.search.search(user, dto) };
  }
}
