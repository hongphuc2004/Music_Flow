const mongoose = require("mongoose");

const mvPlayEventSchema = new mongoose.Schema(
  {
    mvId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Mv",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    anonymousKey: {
      type: String,
      default: null,
    },
    playedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { versionKey: false }
);

mvPlayEventSchema.index({ mvId: 1, playedAt: -1 });
mvPlayEventSchema.index({ mvId: 1, userId: 1, playedAt: -1 });
mvPlayEventSchema.index({ mvId: 1, anonymousKey: 1, playedAt: -1 });

module.exports = mongoose.model("MvPlayEvent", mvPlayEventSchema);
