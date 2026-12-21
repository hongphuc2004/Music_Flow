const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
  actorType: { type: String, enum: ["User", "Artist"], required: true },
  day: { type: String, required: true },
  used: { type: Number, default: 0, min: 0 },
  lease: String,
  leaseUntil: Date,
}, { timestamps: true });

schema.index({ actorId: 1, actorType: 1, day: 1 }, { unique: true });
module.exports = mongoose.model("AiUsageDaily", schema);
