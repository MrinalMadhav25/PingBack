-- When and why the AI ended a chat. Empty means the chat is open.
CREATE TYPE "ChatEndReason" AS ENUM ('FINISHED', 'OFF_TOPIC', 'STUCK', 'LIMIT', 'ABUSIVE');
ALTER TABLE "Conversation" ADD COLUMN "aiEndedAt" TIMESTAMP(3),
ADD COLUMN "aiEndReason" "ChatEndReason";
