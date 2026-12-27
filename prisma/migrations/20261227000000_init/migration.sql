-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('CONNECTED', 'TOKEN_INVALID', 'DISCONNECTED');

-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('WEBHOOK', 'POLLING');

-- CreateEnum
CREATE TYPE "EventKind" AS ENUM ('COMMENT', 'MESSAGE', 'ECHO', 'REACTION');

-- CreateEnum
CREATE TYPE "MatchType" AS ENUM ('CONTAINS', 'EXACT_WORD', 'ANY');

-- CreateEnum
CREATE TYPE "CommentOutcome" AS ENUM ('PENDING', 'MATCHED', 'NO_MATCH', 'IGNORED_OWN', 'IGNORED_REPLY', 'IGNORED_OLD', 'SKIPPED_BOT_OFF');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('NOT_NEEDED', 'PENDING', 'SENDING', 'SENT', 'UNKNOWN', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "Sender" AS ENUM ('CUSTOMER', 'BOT', 'HUMAN');

-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'SHARE', 'UNSUPPORTED');

-- CreateEnum
CREATE TYPE "MessagePurpose" AS ENUM ('CHAT', 'COMMENT_DM', 'HANDOVER', 'FALLBACK', 'MANUAL');

-- CreateEnum
CREATE TYPE "PauseReason" AS ENUM ('MANUAL', 'HUMAN_REPLY', 'ASKED_HUMAN', 'COMPLAINT', 'REFUND', 'ALLERGY', 'BOT_UNSURE', 'BOT_ERROR');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'ENGAGED', 'QUALIFIED', 'HANDED_OVER', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "LeadSource" AS ENUM ('COMMENT', 'DM');

-- CreateEnum
CREATE TYPE "PostType" AS ENUM ('IMAGE', 'REEL', 'STORY', 'CAROUSEL');

-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'PROCESSING', 'PUBLISHED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PublishStep" AS ENUM ('NONE', 'CREATE_CHILDREN', 'WAIT_CHILDREN', 'CREATE_PARENT', 'WAIT_PARENT', 'PUBLISH', 'CONFIRM', 'DONE');

-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "InstagramAccount" (
    "id" TEXT NOT NULL,
    "igUserId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "status" "AccountStatus" NOT NULL DEFAULT 'CONNECTED',
    "tokenEncrypted" TEXT NOT NULL,
    "tokenIssuedAt" TIMESTAMP(3) NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3),
    "tokenCheckedAt" TIMESTAMP(3),
    "tokenCheckError" TEXT,
    "botEnabled" BOOLEAN NOT NULL DEFAULT true,
    "botDisabledAt" TIMESTAMP(3),
    "alertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "commentPollEnabled" BOOLEAN NOT NULL DEFAULT true,
    "commentPollSeconds" INTEGER NOT NULL DEFAULT 60,
    "nextCommentPollAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dmPollEnabled" BOOLEAN NOT NULL DEFAULT true,
    "dmPollSeconds" INTEGER NOT NULL DEFAULT 60,
    "nextDmPollAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dmPollCursorAt" TIMESTAMP(3),
    "rateLimitedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstagramAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemState" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "lastTickAt" TIMESTAMP(3),
    "lastTickMs" INTEGER,
    "lastError" TEXT,

    CONSTRAINT "SystemState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstagramMedia" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "igMediaId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "caption" TEXT,
    "permalink" TEXT,
    "thumbnailUrl" TEXT,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "commentsCount" INTEGER NOT NULL DEFAULT 0,
    "lastPolledCount" INTEGER,
    "lastFullSweepAt" TIMESTAMP(3),

    CONSTRAINT "InstagramMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRule" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" TIMESTAMP(3),
    "allMedia" BOOLEAN NOT NULL DEFAULT true,
    "matchType" "MatchType" NOT NULL DEFAULT 'CONTAINS',
    "keywords" TEXT[],
    "publicReplies" TEXT[],
    "dmText" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RuleMedia" (
    "ruleId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,

    CONSTRAINT "RuleMedia_pkey" PRIMARY KEY ("ruleId","mediaId")
);

-- CreateTable
CREATE TABLE "InboundEvent" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "kind" "EventKind" NOT NULL,
    "source" "EventSource" NOT NULL,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "error" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommentEvent" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "igCommentId" TEXT NOT NULL,
    "mediaId" TEXT,
    "contactId" TEXT,
    "username" TEXT,
    "text" TEXT NOT NULL,
    "commentedAt" TIMESTAMP(3) NOT NULL,
    "source" "EventSource" NOT NULL,
    "outcome" "CommentOutcome" NOT NULL DEFAULT 'PENDING',
    "ruleId" TEXT,
    "matchedKeyword" TEXT,
    "publicReplyText" TEXT,
    "publicReplyStatus" "DeliveryStatus" NOT NULL DEFAULT 'NOT_NEEDED',
    "publicReplyIgId" TEXT,
    "publicReplyError" TEXT,
    "dmStatus" "DeliveryStatus" NOT NULL DEFAULT 'NOT_NEEDED',
    "dmError" TEXT,
    "dmMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "igsid" TEXT NOT NULL,
    "username" TEXT,
    "displayName" TEXT,
    "firstContactAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastContactAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "igConversationId" TEXT,
    "botPaused" BOOLEAN NOT NULL DEFAULT false,
    "pauseReason" "PauseReason",
    "pausedAt" TIMESTAMP(3),
    "needsAttention" BOOLEAN NOT NULL DEFAULT false,
    "unsureCount" INTEGER NOT NULL DEFAULT 0,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "lastInboundAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3),
    "lastMessagePreview" TEXT,
    "handledThroughAt" TIMESTAMP(3),
    "replyLockToken" TEXT,
    "replyLockUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "igMessageId" TEXT,
    "dedupeKey" TEXT,
    "sender" "Sender" NOT NULL,
    "kind" "MessageKind" NOT NULL DEFAULT 'TEXT',
    "purpose" "MessagePurpose" NOT NULL DEFAULT 'CHAT',
    "text" TEXT,
    "attachmentUrl" TEXT,
    "reaction" TEXT,
    "deletedAt" TIMESTAMP(3),
    "status" "DeliveryStatus" NOT NULL DEFAULT 'SENT',
    "error" TEXT,
    "llmMeta" JSONB,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "qualifiedAt" TIMESTAMP(3),
    "name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "area" TEXT,
    "productInterest" TEXT,
    "occasion" TEXT,
    "quantity" TEXT,
    "dateNeeded" DATE,
    "dateNeededText" TEXT,
    "budget" TEXT,
    "fulfilment" TEXT,
    "preferredContactTime" TEXT,
    "notes" TEXT,
    "customFields" JSONB NOT NULL DEFAULT '{}',
    "lockedFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" "LeadSource" NOT NULL,
    "sourceMediaId" TEXT,
    "triggerKeyword" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "publicUrl" TEXT NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationSec" DOUBLE PRECISION,
    "uploadedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduledPost" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "type" "PostType" NOT NULL,
    "caption" TEXT,
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "step" "PublishStep" NOT NULL DEFAULT 'NONE',
    "containerId" TEXT,
    "containerAt" TIMESTAMP(3),
    "checkCount" INTEGER NOT NULL DEFAULT 0,
    "publishAttemptAt" TIMESTAMP(3),
    "igMediaId" TEXT,
    "permalink" TEXT,
    "firstComment" TEXT,
    "firstCommentStatus" "DeliveryStatus" NOT NULL DEFAULT 'NOT_NEEDED',
    "firstCommentAttempts" INTEGER NOT NULL DEFAULT 0,
    "firstCommentIgId" TEXT,
    "firstCommentError" TEXT,
    "error" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduledPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostItem" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "childContainerId" TEXT,

    CONSTRAINT "PostItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessFaq" (
    "id" TEXT NOT NULL,
    "seedKey" TEXT,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "alwaysHandover" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessFaq_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "priority" INTEGER NOT NULL DEFAULT 100,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lockToken" TEXT,
    "dedupeKey" TEXT,
    "lastError" TEXT,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InstagramAccount_igUserId_key" ON "InstagramAccount"("igUserId");

-- CreateIndex
CREATE UNIQUE INDEX "InstagramMedia_igMediaId_key" ON "InstagramMedia"("igMediaId");

-- CreateIndex
CREATE INDEX "InstagramMedia_accountId_postedAt_idx" ON "InstagramMedia"("accountId", "postedAt");

-- CreateIndex
CREATE INDEX "AutomationRule_accountId_enabled_priority_idx" ON "AutomationRule"("accountId", "enabled", "priority");

-- CreateIndex
CREATE INDEX "RuleMedia_mediaId_idx" ON "RuleMedia"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "InboundEvent_dedupeKey_key" ON "InboundEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "InboundEvent_receivedAt_idx" ON "InboundEvent"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommentEvent_igCommentId_key" ON "CommentEvent"("igCommentId");

-- CreateIndex
CREATE UNIQUE INDEX "CommentEvent_dmMessageId_key" ON "CommentEvent"("dmMessageId");

-- CreateIndex
CREATE INDEX "CommentEvent_accountId_commentedAt_idx" ON "CommentEvent"("accountId", "commentedAt");

-- CreateIndex
CREATE INDEX "CommentEvent_ruleId_idx" ON "CommentEvent"("ruleId");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_accountId_igsid_key" ON "Contact"("accountId", "igsid");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_contactId_key" ON "Conversation"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_igConversationId_key" ON "Conversation"("igConversationId");

-- CreateIndex
CREATE INDEX "Conversation_lastMessageAt_idx" ON "Conversation"("lastMessageAt");

-- CreateIndex
CREATE INDEX "Conversation_botPaused_needsAttention_idx" ON "Conversation"("botPaused", "needsAttention");

-- CreateIndex
CREATE UNIQUE INDEX "Message_igMessageId_key" ON "Message"("igMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "Message_dedupeKey_key" ON "Message"("dedupeKey");

-- CreateIndex
CREATE INDEX "Message_conversationId_sentAt_idx" ON "Message"("conversationId", "sentAt");

-- CreateIndex
CREATE INDEX "Message_status_idx" ON "Message"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_contactId_key" ON "Lead"("contactId");

-- CreateIndex
CREATE INDEX "Lead_status_updatedAt_idx" ON "Lead"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "Lead_phone_idx" ON "Lead"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_storagePath_key" ON "MediaAsset"("storagePath");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledPost_igMediaId_key" ON "ScheduledPost"("igMediaId");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledPost_firstCommentIgId_key" ON "ScheduledPost"("firstCommentIgId");

-- CreateIndex
CREATE INDEX "ScheduledPost_status_scheduledAt_idx" ON "ScheduledPost"("status", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "PostItem_postId_position_key" ON "PostItem"("postId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessFaq_seedKey_key" ON "BusinessFaq"("seedKey");

-- CreateIndex
CREATE INDEX "BusinessFaq_enabled_position_idx" ON "BusinessFaq"("enabled", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Job_dedupeKey_key" ON "Job"("dedupeKey");

-- CreateIndex
CREATE INDEX "Job_status_runAt_priority_idx" ON "Job"("status", "runAt", "priority");

-- AddForeignKey
ALTER TABLE "InstagramMedia" ADD CONSTRAINT "InstagramMedia_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RuleMedia" ADD CONSTRAINT "RuleMedia_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "AutomationRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RuleMedia" ADD CONSTRAINT "RuleMedia_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "InstagramMedia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentEvent" ADD CONSTRAINT "CommentEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentEvent" ADD CONSTRAINT "CommentEvent_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "InstagramMedia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentEvent" ADD CONSTRAINT "CommentEvent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentEvent" ADD CONSTRAINT "CommentEvent_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "AutomationRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentEvent" ADD CONSTRAINT "CommentEvent_dmMessageId_fkey" FOREIGN KEY ("dmMessageId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledPost" ADD CONSTRAINT "ScheduledPost_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostItem" ADD CONSTRAINT "PostItem_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ScheduledPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostItem" ADD CONSTRAINT "PostItem_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row level security on every table, with no policies: the public Supabase API gets nothing.
-- Prisma connects as the table owner and is not affected.
ALTER TABLE "InstagramAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SystemState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InstagramMedia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AutomationRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RuleMedia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InboundEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CommentEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Conversation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Lead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MediaAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ScheduledPost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PostItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BusinessFaq" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
