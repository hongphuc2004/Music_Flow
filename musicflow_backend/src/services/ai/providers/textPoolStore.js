const PoolState = require("../../../models/ai-text-pool-state.model");
const { setTimeout: pause } = require("node:timers/promises");

function memoryStore() {
  let state = {};
  return async change => {
    const next = structuredClone(state);
    const result = change(next);
    if (result) state = next;
    return result;
  };
}

// The callback must be synchronous and side-effect free: conflicts replay it.
// All network inference happens after the revision check has committed.
function mongoStore(model = PoolState, id = "listener-text-v1") {
  return async (change, deadline = Infinity) => {
    if (model.db.readyState !== 1) throw new Error("Quota database unavailable");
    const until = Math.min(deadline, Date.now() + 3000);
    const budget = () => {
      const ms = until - Date.now();
      if (ms <= 0) throw new Error("Quota deadline elapsed");
      return Math.min(ms, 1500);
    };
    for (let attempt = 0; attempt < 16; attempt++) {
      const snapshot = await model.findById(id).lean().maxTimeMS(budget());
      const state = snapshot?.state ?? {};
      const result = change(state);
      if (!result) return result;
      try {
        const update = await model.updateOne(
          { _id: id, revision: snapshot?.revision ?? 0 },
          { $set: { state }, $inc: { revision: 1 } },
          { upsert: !snapshot, maxTimeMS: budget(), writeConcern: { w: "majority", wtimeout: budget() } }
        );
        if (update.modifiedCount || update.upsertedCount) return result;
      } catch (err) {
        if (snapshot || err.code !== 11000) throw err;
      }
      await pause(Math.floor(Math.random() * Math.min(50, 2 ** attempt)));
    }
    throw new Error("Quota state contention");
  };
}

module.exports = { memoryStore, mongoStore };
