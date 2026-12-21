import 'package:audio_service/audio_service.dart';
import 'package:just_audio/just_audio.dart';
import 'dart:async';
import '../../data/models/song_model.dart';
import '../../data/services/listening_stats_service.dart';

/// AudioHandler để quản lý background playback với notification controls
class MusicFlowAudioHandler extends BaseAudioHandler with SeekHandler {
  final AudioPlayer _player = AudioPlayer();
  final _stats = ListeningStatsService.instance;
  Song? _loadedSong;
  String? _owner;
  int _request = 0;
  late final StreamSubscription<PlayerState> _stateSubscription;

  void _track(PlayerState state) {
    _stats.playback(
      _owner == _stats.user ? _loadedSong : null,
      state.playing && state.processingState == ProcessingState.ready,
    );
  }

  String? _currentUrl;
  FutureOr<void> Function()? _onSkipNext;
  FutureOr<void> Function()? _onSkipPrevious;

  MusicFlowAudioHandler() {
    _init();
  }

  AudioPlayer get player => _player;
  String? get currentUrl => _currentUrl;

  void _init() {
    _stateSubscription = _player.playerStateStream.listen(_track);
    // Broadcast playback state changes
    _player.playbackEventStream.map(_transformEvent).pipe(playbackState);

    // Broadcast current media item
    _player.currentIndexStream.listen((index) {
      if (mediaItem.value != null) {
        // Media item already set
      }
    });
  }

  PlaybackState _transformEvent(PlaybackEvent event) {
    return PlaybackState(
      controls: [
        MediaControl.skipToPrevious,
        if (_player.playing) MediaControl.pause else MediaControl.play,
        MediaControl.stop,
        MediaControl.skipToNext,
      ],
      systemActions: const {
        MediaAction.seek,
        MediaAction.seekForward,
        MediaAction.seekBackward,
      },
      androidCompactActionIndices: const [0, 1, 3],
      processingState: const {
        ProcessingState.idle: AudioProcessingState.idle,
        ProcessingState.loading: AudioProcessingState.loading,
        ProcessingState.buffering: AudioProcessingState.buffering,
        ProcessingState.ready: AudioProcessingState.ready,
        ProcessingState.completed: AudioProcessingState.completed,
      }[_player.processingState]!,
      playing: _player.playing,
      updatePosition: _player.position,
      bufferedPosition: _player.bufferedPosition,
      speed: _player.speed,
      queueIndex: event.currentIndex,
    );
  }

  bool _isLoading = false;

  void setSkipCallbacks({
    FutureOr<void> Function()? onSkipNext,
    FutureOr<void> Function()? onSkipPrevious,
  }) {
    _onSkipNext = onSkipNext;
    _onSkipPrevious = onSkipPrevious;
  }

  /// Play a song with URL and metadata
  Future<void> playFromUrl({
    Song? song,
    required String url,
    required String title,
    required String artist,
    String? artUri,
    Duration? duration,
  }) async {
    final request = ++_request;
    _owner = _stats.user;
    _loadedSong = null;
    _stats.playback(null, false);
    Future<void> load() async {
      if (request != _request) return;
      _currentUrl = url;
      await _player.setUrl(url);
      if (request != _request) return;
      _loadedSong = song;
      _track(_player.playerState);
      _isLoading = false;
      await _player.play();
    }

    try {
      // Nếu đang loading, stop trước
      if (_isLoading) {
        await _player.stop();
        await Future.delayed(const Duration(milliseconds: 100));
      }

      if (request != _request) return;
      _isLoading = true;

      // Đảm bảo volume = 1.0
      await _player.setVolume(1.0);
      if (request != _request) return;

      // Luôn stop trước khi load URL mới
      if (_currentUrl != null && _currentUrl != url) {
        await _player.stop();
      }

      // Update media item for notification
      if (request != _request) return;
      mediaItem.add(
        MediaItem(
          id: url,
          title: title,
          artist: artist,
          artUri: artUri != null && artUri.isNotEmpty
              ? Uri.parse(artUri)
              : null,
          duration: duration,
        ),
      );

      // Set URL mới
      await load();
    } catch (e) {
      if (request != _request) return;
      _isLoading = false;

      // Nếu là "Loading interrupted", thử lại một lần
      if (e.toString().contains('interrupted')) {
        await Future.delayed(const Duration(milliseconds: 200));
        try {
          await load();
        } catch (retryError) {
          if (request != _request) return;
          _currentUrl = null;
        }
      } else {
        _currentUrl = null;
      }
    }
  }

  @override
  Future<void> play() => _player.play();

  @override
  Future<void> pause() => _player.pause();

  @override
  Future<void> stop() async {
    final request = ++_request;
    _isLoading = false;
    _loadedSong = null;
    _stats.playback(null, false);
    await _player.stop();
    if (request != _request) return;
    _currentUrl = null;
    return super.stop();
  }

  @override
  Future<void> seek(Duration position) => _player.seek(position);

  @override
  Future<void> skipToNext() async {
    if (_onSkipNext != null) {
      await Future.sync(_onSkipNext!);
    }
  }

  @override
  Future<void> skipToPrevious() async {
    if (_onSkipPrevious != null) {
      await Future.sync(_onSkipPrevious!);
    }
  }

  Future<void> dispose() async {
    await _stateSubscription.cancel();
    _stats.playback(null, false);
    await _player.dispose();
  }
}
