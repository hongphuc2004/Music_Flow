const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const state = {
  mv: { _id: new mongoose.Types.ObjectId(), playCount: 4 },
  recentPlay: null,
  createdEvents: [],
  deletedEvents: [],
  invalidatedKeys: [],
  updatedPlayCount: 5,
};

const Mv = {
  findOne: () => ({ select: () => ({ lean: async () => state.mv }) }),
  findByIdAndUpdate: () => ({
    lean: async () => ({ playCount: state.updatedPlayCount }),
  }),
};

const MvPlayEvent = {
  findOne: () => ({
    select: () => ({ lean: async () => state.recentPlay }),
  }),
  create: async (event) => {
    const created = { ...event, _id: "event-id" };
    state.createdEvents.push(created);
    return created;
  },
  deleteOne: async (query) => {
    state.deletedEvents.push(query);
  },
};

const cache = {
  invalidate: (key) => state.invalidatedKeys.push(key),
};

require.cache[require.resolve("../src/models/mv.model")] = {
  exports: Mv,
};
require.cache[require.resolve("../src/models/mv-play-event.model")] = {
  exports: MvPlayEvent,
};
require.cache[require.resolve("../src/utils/cache.util")] = {
  exports: { cache },
};

const { registerMvPlay } = require("../src/controllers/mv.controller");

function resetState() {
  state.mv = { _id: new mongoose.Types.ObjectId(), playCount: 4 };
  state.recentPlay = null;
  state.createdEvents = [];
  state.deletedEvents = [];
  state.invalidatedKeys = [];
  state.updatedPlayCount = 5;
}

function createResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function createRequest(id = new mongoose.Types.ObjectId().toString()) {
  return {
    params: { id },
    headers: { "user-agent": "mv-play-regression" },
    ip: "127.0.0.1",
  };
}

test("records an MV play event and increments the public play count", async () => {
  resetState();
  const response = createResponse();

  await registerMvPlay(createRequest(), response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data, { counted: true, playCount: 5 });
  assert.equal(state.createdEvents.length, 1);
  assert.deepEqual(state.invalidatedKeys, ["rankings:"]);
});

test("does not count another play during the listener cooldown", async () => {
  resetState();
  state.recentPlay = { _id: "recent-event" };
  const response = createResponse();

  await registerMvPlay(createRequest(), response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data, { counted: false, playCount: 4 });
  assert.equal(state.createdEvents.length, 0);
  assert.deepEqual(state.invalidatedKeys, []);
});
