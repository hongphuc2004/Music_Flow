const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const AssistantConversation = require("../models/assistant-conversation.model");
const AssistantMessage = require("../models/assistant-message.model");
const Artist = require("../models/artist.model");
const aiQuotaService = require("./aiQuota.service");

test("artist AI quota applies custom and bonus daily limits", async (t) => {
  const originalMethods = {
    artistFindById: Artist.findById,
    conversationFind: AssistantConversation.find,
    messageCountDocuments: AssistantMessage.countDocuments,
  };
  const artistId = new mongoose.Types.ObjectId();
  const conversationId = new mongoose.Types.ObjectId();
  const artist = {
    _id: artistId,
    isPro: false,
    customAiLimit: 20,
    bonusAiQuota: 10,
  };
  const conversations = [{ _id: conversationId }];
  let usedToday = 15;

  Artist.findById = () => ({
    populate() {
      return this;
    },
    async lean() {
      return artist;
    },
  });
  AssistantConversation.find = () => ({
    select() {
      return this;
    },
    async lean() {
      return conversations;
    },
  });
  AssistantMessage.countDocuments = async () => usedToday;

  t.after(() => {
    Artist.findById = originalMethods.artistFindById;
    AssistantConversation.find = originalMethods.conversationFind;
    AssistantMessage.countDocuments = originalMethods.messageCountDocuments;
  });

  const quota = await aiQuotaService.checkArtistQuota(artistId);
  assert.equal(quota.tierLimit, 10);
  assert.equal(quota.customAiLimit, 20);
  assert.equal(quota.bonusAiQuota, 10);
  assert.equal(quota.effectiveLimit, 30);
  assert.equal(quota.remaining, 15);

  usedToday = 30;
  await assert.rejects(
    aiQuotaService.checkArtistQuota(artistId),
    (error) => error.status === 403 && error.limit === 30 && error.quotaInfo.remaining === 0
  );
});
