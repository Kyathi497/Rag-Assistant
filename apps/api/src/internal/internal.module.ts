import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { InternalController } from './internal.controller';
import { InternalTokenGuard } from './internal-token.guard';

@Module({
  imports: [DocumentsModule],
  controllers: [InternalController],
  providers: [InternalTokenGuard],
})
export class InternalModule {}
