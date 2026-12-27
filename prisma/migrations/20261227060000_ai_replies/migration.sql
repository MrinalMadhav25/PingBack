-- When AI replies to DMs were switched on. Empty means off, which is the starting state.
ALTER TABLE "InstagramAccount" ADD COLUMN "aiRepliesSince" TIMESTAMP(3);
