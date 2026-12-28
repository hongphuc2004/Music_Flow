export const artistNames = song => (Array.isArray(song.artists) ? song.artists.map(a => typeof a === 'string' ? a : a?.name)
  .filter(Boolean).join(', ') : '') || song.artistText || '';
export const albumName = song => song.album?.title || song.albumTitle || (typeof song.album === 'string' ? song.album : '');
export const normalize = value => String(value || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim();

export function filterSongs(songs, query) {
  const term = normalize(query);
  if (!term) return [...songs];
  return songs.filter(song => normalize([song.title, artistNames(song), albumName(song)].join(' ')).includes(term));
}

export function shuffledTracks(songs) {
  const result = [...songs];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
