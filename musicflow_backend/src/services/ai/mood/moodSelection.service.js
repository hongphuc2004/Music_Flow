const MoodPlaylist = require("../../../models/mood-playlist.model");
const SongPlayEvent = require("../../../models/song-play-event.model");
const { normalizeText } = require("../../../utils/string.util");

// Use the same listening windows on the development and hosted servers.
const hourFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", hourCycle: "h23" });
function windowOf(date) {
  const hour = Number(hourFormat.format(date));
  return hour < 5 || hour >= 23 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

function listeningSignals(plays, recent, now = new Date()) {
  const repeated = new Set(), skipped = new Set(), edited = new Set(), artistScores = new Map();
  const slot = windowOf(now);
  const latest = new Map();
  for (const event of plays) {
    const id = String(event.songId);
    if (now - event.playedAt < 86400000) repeated.add(id);
    if (!event.completed && !event.skipped) continue;
    if (!latest.has(id)) latest.set(id, event);
    const weight = event.skipped ? -2 : windowOf(event.playedAt) === slot ? 2 : 1;
    for (const artist of event.artistIds || []) {
      const key = String(artist);
      artistScores.set(key, (artistScores.get(key) || 0) + weight);
    }
  }
  for (const [id, event] of latest) if (event.skipped) skipped.add(id);
  for (const [i, playlist] of recent.entries()) {
    if (i < 3) for (const id of playlist.songs) repeated.add(String(id));
    for (const id of playlist.excludedSongs || []) edited.add(String(id));
    for (const skip of playlist.earlySkips || []) {
      const id = String(skip.songId);
      const event = latest.get(id);
      if (now - skip.at > 30 * 86400000 || (event?.completed && event.playedAt >= skip.at)) continue;
      skipped.add(id);
      for (const artist of skip.artistIds || []) {
        const key = String(artist);
        artistScores.set(key, (artistScores.get(key) || 0) - 2);
      }
    }
  }
  return { repeated, skipped, edited, artistScores };
}

async function preferences(userId) {
  const [plays, recent, rated] = await Promise.all([
    SongPlayEvent.find({ userId, playedAt: { $gte: new Date(Date.now() - 30 * 86400000) } })
      .select("songId artistIds playedAt completed skipped").sort({ playedAt: -1 }).limit(500).lean(),
    MoodPlaylist.find({ userId, "songs.0": { $exists: true } })
      .select("songs earlySkips excludedSongs").sort({ createdAt: -1 }).limit(12).lean(),
    MoodPlaylist.find({ userId, feedback: { $in: ["like", "dislike"] } })
      .select("songs feedback").sort({ feedbackAt: -1 }).limit(20).lean(),
  ]);
  const votes = new Map();
  for (const p of rated) {
    for (const id of p.songs) {
      if (!votes.has(String(id))) votes.set(String(id), p.feedback);
    }
  }
  return { ...listeningSignals(plays, recent), votes };
}

// Preserve the original similarity order within each group. Relax recency only
// when the catalog is small. Explicit artist requests bypass the artist cap.
function selector({ repeated = new Set(), votes = new Map(), skipped, edited, artistScores } = {}, artistRequested = false, retained = []) {
  const seen = new Set();
  const artistCounts = new Map();
  for (const song of retained) {
    seen.add(String(song._id));
    for (const artist of song.artists || []) {
      const id = String(artist?._id || artist);
      artistCounts.set(id, (artistCounts.get(id) || 0) + 1);
    }
  }
  return (candidates, limit, energy) => {
    const rank = song => {
      const id = String(song._id);
      const energyMismatch = energy && song.aiAnalysis?.energyLevel !== energy;
      const affinity = (song.artists || []).reduce((total, a) =>
        total + (artistScores?.get(String(a?._id || a)) || 0), 0);
      // Small tie-breaker: preserve explicit mood/energy and freshness constraints.
      const adjustment = Math.max(-0.8, Math.min(0.8, affinity * 0.15));
      return (skipped?.has(id) ? 10 : 0) + (edited?.has(id) ? 3 : 0) - adjustment
        + (votes.get(id) === "dislike" ? 8 : 0) + (energyMismatch ? 4 : 0)
        + (repeated.has(id) ? 2 : 0) - (votes.get(id) === "like" ? 1 : 0);
    };
    const sorted = [...candidates].sort((a, b) => rank(a) - rank(b));
    const selected = [];
    for (const song of sorted) {
      if (selected.length >= limit) break;
      const id = String(song._id);
      if (seen.has(id)) continue;
      const artists = new Set((song.artists || []).map(a => String(a?._id || a)));
      if (!artistRequested && [...artists].some(a => artistCounts.get(a) >= 2)) continue;
      seen.add(id);
      for (const a of artists) artistCounts.set(a, (artistCounts.get(a) || 0) + 1);
      selected.push(song);
    }
    return selected;
  };
}

const lift = [
  ["Đồng cảm", "sad", "low"],
  ["Thư giãn", "chill", "low"],
  ["Cân bằng", "chill", "medium"],
  ["Khởi sắc", "happy", "medium"],
  ["Vui lên", "happy", "high"],
];
const unwind = [
  ["Sôi động", "energetic", "high"],
  ["Hạ nhịp", "energetic", "medium"],
  ["Cân bằng", "chill", "medium"],
  ["Thư giãn", "chill", "low"],
];

// Sleepiness describes a physical state, not the start of a sad-to-happy journey.
function moodText(prompt) {
  return normalizeText(prompt).replace(/\bbuon ngu\b/g, "buonngu");
}

function journeyFor(prompt) {
  const text = moodText(prompt);
  if (/\b(khong|ko|khoi|dung|tranh|without|avoid|not|no)\b/.test(text)) return null;
  if (/\b(buon|sad|down|met moi|chia tay)\b.*\b(den|sang|thanh|de|muon|dan|roi|to|toward|feel|gradually)\b.*\b(vui|tich cuc|lac quan|happy|happier|upbeat)\b/.test(text)
      || /\b(buon|met moi)\b.*\bvui (dan|len)\b/.test(text)) {
    return { title: "Từ buồn đến vui", stages: lift };
  }
  if (/\b(soi dong|nang luong|energetic|upbeat)\b.*\b(den|sang|thanh|roi|to|toward)\b.*\b(chill|thu gian|nhe nhang|calm|relaxing)\b/.test(text)) {
    return { title: "Từ sôi động đến thư giãn", stages: unwind };
  }
  return null;
}

function buildJourney(plan, pools, limit, choose) {
  const n = Math.min(limit, plan.stages.length);
  const songs = [];
  const journey = [];
  for (let i = 0; i < n; i++) {
    const index = n === 1 ? plan.stages.length - 1 : Math.round(i * (plan.stages.length - 1) / (n - 1));
    const [label, mood, energy] = plan.stages[index];
    const count = Math.round((i + 1) * limit / n) - songs.length;
    const tracks = choose(pools[mood], count, energy);
    if (!tracks.length) continue;
    songs.push(...tracks);
    journey.push({ label, mood, energy, songIds: tracks.map(song => song._id) });
  }
  return { songs, journey, complete: journey.length === n };
}

module.exports = { listeningSignals, preferences, selector, moodText, journeyFor, buildJourney };
