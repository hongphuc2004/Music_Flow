const mongoose = require("mongoose");

const mvSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    youtubeId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    thumbnail: {
      type: String,
      default: "",
      trim: true,
    },
    artists: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Artist",
      },
    ],
    songId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Song",
      default: null,
      index: true,
    },
    viewCount: {
      type: Number,
      default: 0,
    },
    playCount: {
      type: Number,
      default: 0,
    },
    youtubeStats: {
      viewCount: {
        type: Number,
        default: null,
      },
      likeCount: {
        type: Number,
        default: null,
      },
      commentCount: {
        type: Number,
        default: null,
      },
      fetchedAt: {
        type: Date,
        default: null,
      },
    },
    isPublic: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Mv", mvSchema);
