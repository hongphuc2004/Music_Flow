const mongoose = require("mongoose");

// One versioned document per deployment's shared provider accounts. Keeping the
// active choices and reservations together avoids cross-document transactions.
const schema = new mongoose.Schema({
  _id: String,
  revision: { type: Number, required: true },
  state: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true, bufferCommands: false });

module.exports = mongoose.model("AiTextPoolState", schema);
