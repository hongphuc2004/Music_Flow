const mongoose = require("mongoose");

const songSnapshotSchema = new mongoose.Schema(
  {
    songId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Song",
      required: true,
    },
    title: String,
    artists: [String],
    imageUrl: String,
    duration: Number,
  },
  { _id: false }
);

const moodPlaylistSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AssistantConversation",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      default: "Mood Music",
    },
    description: {
      type: String,
      default: "",
    },
    imageUrl: {
      type: String,
      default: null,
    },
    prompt: {

      type: String,
      required: true,
    },
    mood: {
      type: String,
      default: "chill",
    },
    energy: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
    },
    inputKeywords: {
      type: [String],
      default: [],
    },
    matchedTopicIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Topic",
    }],
    matchedArtistIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Artist",
    }],
    matchStatus: {
      type: String,
      enum: ["matched", "partial", "fallback"],
      default: "fallback",
    },
    source: {
      type: String,
      enum: ["artist_match", "topic_match", "topic_partial", "fallback"],
      default: "fallback",
    },
    songs: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Song",
    }],
    earlySkips: [{
      _id: false,
      songId: { type: mongoose.Schema.Types.ObjectId, ref: "Song", required: true },
      artistIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Artist" }],
      at: { type: Date, default: Date.now },
    }],
    excludedArtists: [String],
    excludedSongs: [{ type: mongoose.Schema.Types.ObjectId, ref: "Song" }],
    preferVietnamese: { type: Boolean, default: false },
    vietnameseOnly: { type: Boolean, default: false },
    feedback: { type: String, enum: ["like", "dislike", null], default: null },
    feedbackAt: Date,
    journey: [{
      _id: false,
      label: { type: String, required: true },
      mood: { type: String, required: true },
      energy: { type: String, enum: ["low", "medium", "high"] },
      songIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Song" }],
    }],
    songSnapshots: {
      type: [songSnapshotSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

moodPlaylistSchema.index({ userId: 1, createdAt: -1 });
moodPlaylistSchema.index({ userId: 1, feedbackAt: -1 });

module.exports = mongoose.model("MoodPlaylist", moodPlaylistSchema);
