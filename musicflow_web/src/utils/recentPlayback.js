export const getRecentPlayedStorageKey = (userId = localStorage.getItem('userId')) => {
  return `musicflow_recent_played_${userId || 'anonymous'}`;
};

export const readRecentPlayedSongs = (userId, currentSong) => {
  try {
    const raw = localStorage.getItem(getRecentPlayedStorageKey(userId));
    const parsed = JSON.parse(raw || '[]');
    const songs = Array.isArray(parsed) ? parsed.filter(song => song?._id && song.title) : [];
    const active = songs.find(song => song._id === currentSong?._id);
    return active ? [active, ...songs.filter(song => song !== active)] : songs;
  } catch {
    return [];
  }
};
