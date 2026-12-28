process.env.JWT_SECRET = require("node:crypto").randomUUID();

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const AssistantService = require("../src/services/ai/assistant/assistant.service");
const assistantRoute = require("../src/routes/assistant.route");

async function startTestServer(t) {
  const app = express();
  app.use(express.json());
  app.use("/api/ai/assistant", assistantRoute);
  app.use("/api/ai", require("../src/routes/ai.route"));

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    listener.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const address = server.address();
  return `http://127.0.0.1:${address.port}/api/ai/assistant/messages`;
}

test("assistant message API authenticates, validates input, and returns assistant actions", async (t) => {
  const originalProcessMessage = AssistantService.processMessage;
  const requests = [];
  AssistantService.processMessage = async (input) => {
    requests.push(input);
    return {
      conversation: { _id: "conversation-1" },
      messages: [
        { role: "user", content: "Có bài Lạc Trôi không" },
        { role: "assistant", content: "Bạn muốn bản nào?" },
      ],
      playlist: null,
      songs: [{ _id: "song-1", title: "Lạc Trôi" }],
      clientActions: [{ type: "SHOW_SEARCH_RESULTS" }],
      pendingConfirmations: [],
      assistantMessage: { content: "Bạn muốn bản nào?" },
      metadata: { type: "song_disambiguation", candidateCount: 2 },
    };
  };
  t.after(() => {
    AssistantService.processMessage = originalProcessMessage;
  });

  const endpoint = await startTestServer(t);
  const token = jwt.sign(
    { userId: "user-1", role: "user" },
    process.env.JWT_SECRET
  );

  const unauthorized = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "Có bài Lạc Trôi không" }),
  });
  assert.equal(unauthorized.status, 401);
  assert.equal(requests.length, 0);

  const invalid = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ prompt: "   " }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(requests.length, 0);

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      prompt: "Có bài Lạc Trôi không",
      scope: "global",
      mode: "chat",
    }),
  });
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.success, true);
  assert.equal(payload.data.conversation._id, "conversation-1");
  assert.equal(payload.data.message.content, "Bạn muốn bản nào?");
  assert.equal(payload.data.clientActions[0].type, "SHOW_SEARCH_RESULTS");
  assert.equal(payload.data.metadata.type, "song_disambiguation");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].actorId, "user-1");
  assert.equal(requests[0].actorType, "User");
  assert.equal(requests[0].actorRole, "user");
  assert.equal(requests[0].scope, "global");
  assert.equal(requests[0].mode, "chat");
});

test("assistant message API preserves service error status", async (t) => {
  const originalProcessMessage = AssistantService.processMessage;
  AssistantService.processMessage = async () => {
    const error = new Error("Quota exceeded");
    error.status = 429;
    throw error;
  };
  t.after(() => {
    AssistantService.processMessage = originalProcessMessage;
  });

  const endpoint = await startTestServer(t);
  const token = jwt.sign(
    { userId: "user-1", role: "user" },
    process.env.JWT_SECRET
  );
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ prompt: "Hello" }),
  });
  const payload = await response.json();

  assert.equal(response.status, 429);
  assert.equal(payload.success, false);
  assert.equal(payload.message, "Quota exceeded");
});

test("speech requires authenticated POST and never reads text from query strings", async t => {
  const url = (await startTestServer(t)).replace("/assistant/messages", "/tts");
  assert.equal((await fetch(url)).status, 404);
  assert.equal((await fetch(url, { method: "POST" })).status, 401);
  const token = jwt.sign({ userId: "speech" }, process.env.JWT_SECRET);
  const options = { method: "POST", headers: { Authorization: "Bearer " + token } };
  const response = await fetch(url + "?text=ignored", options);
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  for (let i = 1; i < 20; i++) await fetch(url, options);
  assert.equal((await fetch(url, options)).status, 429);
});

test("playlist feedback is scoped to the listener and can be cleared", async t => {
  const MoodPlaylist = require("../src/models/mood-playlist.model");
  const id = "0123456789abcdef01234567";
  const endpoint = (await startTestServer(t)).replace("/messages", "/playlists/" + id + "/feedback");
  const changes = [];
  t.mock.method(MoodPlaylist, "findOneAndUpdate", (query, update) => {
    assert.equal(query._id, id);
    const owner = query.userId === "listener";
    if (owner) changes.push(update.$set.feedback);
    return { select() { return this; }, lean: async () => owner ? update.$set : null };
  });
  const rate = (userId, feedback) => fetch(endpoint, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + jwt.sign({ userId, role: "user" }, process.env.JWT_SECRET),
    },
    body: JSON.stringify({ feedback }),
  });
  assert.equal((await fetch(endpoint, { method: "PUT" })).status, 401);
  assert.equal((await rate("other", "like")).status, 404);
  assert.equal((await rate("listener", "invalid")).status, 400);
  for (const value of ["like", "dislike", null]) {
    assert.equal((await rate("listener", value)).status, 200);
  }
  assert.deepEqual(changes, ["like", "dislike", null]);
});

test("save only the listener's playable tracks and reuse the same private library id", async t => {
  const MoodPlaylist = require("../src/models/mood-playlist.model");
  const Playlist = require("../src/models/playlist.model");
  const User = require("../src/models/user.model");
  const id = "0123456789abcdef01234567";
  const endpoint = (await startTestServer(t)).replace("/messages", "/playlists/" + id + "/save");
  const { signAccessToken } = require("../src/utils/token.util");
  const save = (userId, role) => fetch(endpoint, { method: "POST", headers: {
    Authorization: "Bearer " + (role ? jwt.sign({ userId, role }, process.env.JWT_SECRET) : signAccessToken(userId)),
  } });
  t.mock.method(User, "exists", async filter => {
    assert.equal(filter.role, "user");
    return ["listener", "other"].includes(filter._id) ? { _id: filter._id } : null;
  });
  let saves = 0;
  t.mock.method(MoodPlaylist, "findOne", filter => ({
    select() { return this; },
    populate({ match }) { assert.equal(match.isPublic, true); assert.ok(match["moderation.status"]); return this; },
    lean: async () => filter.userId === "listener" && filter._id === id
      ? { title: "Chill", songs: [{ _id: "a" }] } : null,
  }));
  t.mock.method(Playlist, "findOneAndUpdate", (filter, update, opts) => {
    assert.deepEqual(filter, { _id: id, userId: "listener" });
    assert.deepEqual(update, { $setOnInsert: { name: "Chill", songs: ["a"], isPublic: false } });
    assert.equal(opts.upsert, true);
    saves++;
    return { select() { return this; }, lean: async () => filter };
  });
  t.mock.method(User, "updateOne", async (filter, update) => {
    assert.deepEqual(filter, { _id: "listener" });
    assert.deepEqual(update, { $addToSet: { playlists: id } });
  });
  assert.equal((await save("artist1", "artist")).status, 403);
  assert.equal((await save("admin", "admin")).status, 403);
  assert.equal((await save("missing")).status, 403);
  assert.equal((await save("other")).status, 404);
  assert.equal((await save("listener", "user")).status, 200);
  assert.equal((await save("listener")).status, 200);
  assert.equal(saves, 2);
});

test("duplicate in-flight requests are rejected before processing and released on completion", async t => {
  const endpoint = await startTestServer(t);
  const send = () => fetch(endpoint, { method: "POST", headers: {
    "Content-Type": "application/json",
    Authorization: "Bearer " + jwt.sign({ userId: "listener", role: "user" }, process.env.JWT_SECRET),
  }, body: JSON.stringify({ prompt: "Thêm 2 bài" }) });
  let calls = 0;
  t.mock.method(AssistantService, "processMessage", async () => {
    if (++calls === 1) assert.equal((await send()).status, 409);
    return { messages: [{}, {}] };
  });
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200);
  assert.equal(calls, 2);
});

test("DJ requires listener ownership and bounded valid ids", async t => {
  const id = "0123456789abcdef01234567";
  const endpoint = (await startTestServer(t)).replace("/messages", "/playlists/" + id);
  const post = (action, body, role = "user") => fetch(endpoint + "/" + action, {
    method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " +
      jwt.sign({ userId: "listener", role }, process.env.JWT_SECRET) },
  });
  const edit = require("../src/services/ai/mood/moodEdit.service");
  t.mock.method(edit, "continuePlaylist", async (userId, playlistId, queue) => {
    assert.equal(userId, "listener");
    assert.equal(playlistId, id);
    assert.deepEqual(queue, [id]);
    return null;
  });
  assert.equal((await post("continue", { queueIds: [id] }, "artist")).status, 403);
  assert.equal((await post("continue", { queueIds: Array(201).fill(id) })).status, 400);
  assert.equal((await post("continue", { queueIds: [id] })).status, 404);
  assert.equal((await post("skip", { songId: "bad" })).status, 400);
  assert.equal((await post("skip", { songId: id }, "admin")).status, 403);
});
