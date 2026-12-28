const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const Usage = require("../src/models/ai-usage-daily.model");
const Artist = require("../src/models/artist.model");
const aiQuotaService = require("../src/services/ai/assistant/aiQuota.service");

test("artist AI quota applies custom and bonus daily limits", async (t) => {
  const artistId = new mongoose.Types.ObjectId();
  const artist = {
    _id: artistId,
    isPro: false,
    customAiLimit: 20,
    bonusAiQuota: 10,
  };
  let usedToday = 15;

  t.mock.method(Artist, "findById", () => ({
    populate() { return this; },
    async lean() { return artist; },
  }));
  t.mock.method(Usage, "init", async () => {});
  t.mock.method(Usage, "findOne", () => ({ lean: async () => ({ used: usedToday }) }));

  const quota = await aiQuotaService.checkArtistQuota(artistId);
  assert.equal(quota.tierLimit, 5);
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
