const mongoose = require("mongoose");

// Only references are retained. The conversation remains the source of truth.
const schema = new mongoose.Schema({
  _id: String,
  fingerprint: { type: String, required: true },
  conversation: mongoose.Schema.Types.ObjectId,
  messages: [mongoose.Schema.Types.ObjectId],
  playlist: mongoose.Schema.Types.ObjectId,
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

module.exports = mongoose.model("AssistantRequest", schema);
