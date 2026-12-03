import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { AiProviderService } from './ai-provider.service';
import { PrismaModule } from '../prisma/prisma.module';
import { McpBridgeService } from '../mcp/mcp-bridge.service';

@Module({
  imports: [PrismaModule],
  controllers: [ChatController],
  providers: [ChatService, AiProviderService, McpBridgeService],
  exports: [ChatService, AiProviderService, McpBridgeService],
})
export class ChatModule {}

