import 'global_audio_state.dart';

bool handleAssistantPlayerControl(Map action) {
  if (action['type'] != 'PLAYER_CONTROL') return false;
  final payload = action['payload'];
  if (payload is! Map) return false;
  final audio = GlobalAudioState();
  if (audio.currentSong == null) return true;
  switch (payload['command']) {
    case 'pause':
      if (audio.isPlaying) audio.togglePlayPause();
    case 'resume':
      if (!audio.isPlaying) audio.togglePlayPause();
    case 'next':
      audio.playNext();
    case 'previous':
      audio.playPrevious();
    default:
      return false;
  }
  return true;
}
