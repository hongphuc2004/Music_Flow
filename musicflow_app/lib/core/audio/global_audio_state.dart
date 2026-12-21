import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';
import 'dart:math';
import 'package:musicflow_app/core/config/api_config.dart';
import 'package:musicflow_app/core/audio/ad_manager.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/core/audio/audio_player_service.dart';
import 'package:musicflow_app/data/services/offline_song_service.dart';
import 'package:musicflow_app/data/services/play_history_service.dart';
import 'package:musicflow_app/data/services/song_api_service.dart';
import 'package:musicflow_app/data/services/ad_service.dart';
import 'package:musicflow_app/data/services/auth_service.dart';

enum PlaybackRepeatMode { off, all, one }

/// Global audio state notifier de quan ly trang thai phat nhac
/// Co the truy cap tu bat ky dau trong app
class GlobalAudioState extends ChangeNotifier {
  static final GlobalAudioState _instance = GlobalAudioState._internal();
  factory GlobalAudioState() => _instance;
  GlobalAudioState._internal();

  final AudioPlayerService _audioService = AudioPlayerService();

  // Current song info
  Song? _currentSong;
  List<Song> _playlist = [];
  int _currentIndex = 0;
  bool _isPlaying = false;
  double _progress = 0.0;
  bool _isChangingSong = false;
  bool _isInitialized = false;
  Duration _currentPosition = Duration.zero;
  Duration _totalDuration = Duration.zero;
  Duration _lastNotifiedPosition = Duration.zero;
  DateTime _lastProgressNotifyAt = DateTime.fromMillisecondsSinceEpoch(0);
  bool _isShuffleEnabled = false;
  bool _isAutoplayEnabled = true;
  bool _isFetchingAutoplay = false;
  PlaybackRepeatMode _repeatMode = PlaybackRepeatMode.off;
  final Random _random = Random();

  // Getters
  Song? get currentSong => _currentSong;
  List<Song> get playlist => _playlist;
  int get currentIndex => _currentIndex;
  bool get isPlaying => _isPlaying;
  double get progress => _progress;
  AudioPlayerService get audioService => _audioService;
  Duration get currentPosition => _currentPosition;
  Duration get totalDuration => _totalDuration;
  bool get hasActiveQueue => _currentSong != null && _playlist.isNotEmpty;
  bool get isShuffleEnabled => _isShuffleEnabled;
  bool get isAutoplayEnabled => _isAutoplayEnabled;
  PlaybackRepeatMode get repeatMode => _repeatMode;

  final ValueNotifier<bool> premiumRequiredModalNotifier = ValueNotifier<bool>(false);

  void triggerPremiumRequiredModal() {
    premiumRequiredModalNotifier.value = true;
  }

  void dismissPremiumRequiredModal() {
    premiumRequiredModalNotifier.value = false;
  }

  bool get isPremiumPreview {
    if (_currentSong?.isPremium != true) return false;
    final user = AuthService.currentUserNotifier.value;
    final hasVip = user != null && user.hasActivePremium && user.planBadge == 'PREMIUM';
    return !hasVip;
  }

  void initialize() {
    if (_isInitialized) return;
    _isInitialized = true;

    _audioService.handler.setSkipCallbacks(
      onSkipNext: () {
        playNext();
      },
      onSkipPrevious: () {
        playPrevious();
      },
    );

    // Listen to player state
    _audioService.player.playerStateStream.listen((state) {
      _isPlaying = state.playing;
      notifyListeners();
    });

    // Listen to progress
    _audioService.player.positionStream.listen((position) {
      _currentPosition = position;
      final duration = _audioService.player.duration;
      if (duration != null && duration.inMilliseconds > 0) {
        _totalDuration = duration;
        _progress = position.inMilliseconds / duration.inMilliseconds;
      }

      final now = DateTime.now();
      final notifyByTime =
          now.difference(_lastProgressNotifyAt).inMilliseconds >= 250;
      final notifyByDistance =
          (position - _lastNotifiedPosition).inMilliseconds.abs() >= 300;

      if (notifyByTime || notifyByDistance) {
        _lastProgressNotifyAt = now;
        _lastNotifiedPosition = position;
        notifyListeners();
      }

      // Giới hạn 45s cho kho nhạc Premium nếu chưa có gói VIP
      if (isPremiumPreview && position.inSeconds >= 45) {
        _audioService.pause();
        _audioService.seek(const Duration(seconds: 45));
        _currentPosition = const Duration(seconds: 45);
        triggerPremiumRequiredModal();
      }

      // Preload quảng cáo ở 85% thời lượng bài hát để tránh gián đoạn
      if (_progress >= 0.85) {
        AdManager.instance.preloadNextAdIfNeeded(songProgress: _progress);
      }
    });

    // Listen to completion
    _audioService.player.processingStateStream.listen((state) {
      if (state == ProcessingState.completed) {
        if (AdManager.instance.hasReadyAd()) {
          // Kích hoạt Audio Ad Interruption trước khi chuyển bài hát
          AdManager.instance.playAdInterruption(
            onFinished: () {
              playNext(fromCompletion: true);
            },
          );
        } else {
          playNext(fromCompletion: true);
        }
      }
    });
  }

  /// Play a single song
  void playSong(Song song) {
    _playlist = [song];
    _currentIndex = 0;
    _currentSong = song;
    notifyListeners();
    _playCurrentSong();
  }

  /// Play a playlist from specific index
  void playPlaylist(List<Song> songs, {int startIndex = 0}) {
    if (songs.isEmpty) return;
    _playlist = List.from(songs);
    _currentIndex = startIndex;
    _currentSong = songs[startIndex];
    notifyListeners();
    _playCurrentSong();
  }

  void _playCurrentSong() {
    if (_currentSong == null) return;

    dismissPremiumRequiredModal();

    // Reset position va set duration tu metadata ngay lap tuc
    _currentPosition = Duration.zero;
    _totalDuration = _currentSong!.durationAsDuration ?? Duration.zero;
    _progress = 0.0;

    // Record to play history
    PlayHistoryService.addToHistory(_currentSong!);

    // Tăng bộ đếm bài hát cho AdManager
    AdManager.instance.incrementSongsPlayed();

    _playWithBestSource();
  }

  Future<void> _playWithBestSource() async {
    if (_currentSong == null) return;

    final song = _currentSong!;
    final localPath = await OfflineSongService().getLocalPathIfDownloaded(song.id);
    if (!identical(song, _currentSong)) return;
    final playbackUrl = localPath != null
        ? Uri.file(localPath).toString()
        : (_currentSong!.audioUrl.isNotEmpty
            ? _currentSong!.audioUrl
            : ApiConfig.songStreamUrl(_currentSong!.id));

    _audioService.play(
      song: song,
      url: playbackUrl,
      title: _currentSong!.title,
      artist: _currentSong!.artists.join(', '),
      imageUrl: _currentSong!.imageUrl,
      duration: _currentSong!.durationAsDuration,
    );
  }

  Future<void> _checkAndPlayAdIfNeeded({required VoidCallback onProceed}) async {
    // 1. Nếu đã có ad được preload sẵn sàng trong buffer -> Phát ngay
    if (AdManager.instance.hasReadyAd()) {
      debugPrint('[GlobalAudioState] Preloaded ad ready, executing interruption...');
      _audioService.pause();
      await AdManager.instance.playAdInterruption(onFinished: onProceed);
      return;
    }

    // 2. Nếu chưa có ad preload nhưng đã đạt ngưỡng bài nghe -> Gọi API kiểm tra và phát ngay
    // Ngưỡng tối thiểu là 5 bài (tài khoản basic) hoặc 8 bài (tài khoản go). Nếu chưa đủ 5 bài thì bỏ qua gọi API.
    if (AdManager.instance.songsPlayedCount < 5) {
      onProceed();
      return;
    }

    try {
      final decision = await AdService.checkNextAd(
        songsPlayedCount: AdManager.instance.songsPlayedCount,
      );
      if (decision.hasAd && decision.ad != null) {
        debugPrint('[GlobalAudioState] Backend required ad for count: ${AdManager.instance.songsPlayedCount}, playing...');
        _audioService.pause();
        await AdManager.instance.prepareAndPlayAd(
          ad: decision.ad!,
          userTier: decision.tier,
          onFinished: onProceed,
        );
        return;
      }
    } catch (e) {
      debugPrint('[GlobalAudioState] Ad check fallback error: $e');
    }

    onProceed();
  }

  Future<void> playNext({bool fromCompletion = false}) async {
    if (_playlist.isEmpty || _isChangingSong) return;

    if (fromCompletion && _repeatMode == PlaybackRepeatMode.one) {
      _audioService.seek(Duration.zero);
      _audioService.resume();
      return;
    }

    final nextIndex = _resolveNextIndex();
    if (nextIndex != null) {
      // Tự động kiểm tra và chèn Audio Ad nếu đã đạt ngưỡng trước khi qua bài mới
      await _checkAndPlayAdIfNeeded(
        onProceed: () {
          _isChangingSong = true;
          _currentIndex = nextIndex;
          _currentSong = _playlist[_currentIndex];
          notifyListeners();
          _playCurrentSong();

          Future.delayed(const Duration(milliseconds: 500), () {
            _isChangingSong = false;
          });
        },
      );
      return;
    }

    // Khi đã đến cuối danh sách phát và đang bật tính năng Autoplay
    if (_isAutoplayEnabled && _currentSong != null && !_isFetchingAutoplay) {
      await _handleAutoplayNext();
    }
  }

  Future<void> _handleAutoplayNext() async {
    if (_currentSong == null || _isFetchingAutoplay) return;
    _isFetchingAutoplay = true;

    try {
      final currentSongRef = _currentSong!;
      final currentId = currentSongRef.id;
      final existingIds = _playlist.map((s) => s.id).toSet();

      // 1. Lấy danh sách bài hát tương tự / liên quan từ backend (theo topic, nghệ sĩ, recommendation)
      List<Song> candidates = await SongApiService.fetchSimilarSongs(currentId, limit: 10);
      candidates = candidates.where((s) => !existingIds.contains(s.id)).toList();

      // 2. Nếu chưa có, thử tìm theo nghệ sĩ chính
      if (candidates.isEmpty && currentSongRef.artists.isNotEmpty) {
        final artistSongs = await SongApiService.fetchSongsByArtistName(
          currentSongRef.artists.first,
          limit: 10,
        );
        candidates = artistSongs.where((s) => !existingIds.contains(s.id)).toList();
      }

      // 3. Fallback: Lấy danh sách bài hát đề xuất ngẫu nhiên
      if (candidates.isEmpty) {
        final recommended = await SongApiService.fetchRecommendedSongs(limit: 10);
        candidates = recommended.where((s) => !existingIds.contains(s.id)).toList();
      }

      // 4. Fallback cuối cùng nếu toàn bộ candidates đã nằm trong playlist:
      if (candidates.isEmpty) {
        final fallbackList = await SongApiService.fetchRecommendedSongs(limit: 10);
        // Chỉ loại trừ bài hiện tại để tiếp tục phát
        candidates = fallbackList.where((s) => s.id != currentId).toList();
      }

      if (candidates.isNotEmpty) {
        debugPrint('[GlobalAudioState] Autoplay found ${candidates.length} songs. Next: "${candidates.first.title}"');
        _playlist.addAll(candidates);
        _currentIndex = _currentIndex + 1;
        if (_currentIndex < _playlist.length) {
          _isChangingSong = true;
          _currentSong = _playlist[_currentIndex];
          notifyListeners();
          _playCurrentSong();

          Future.delayed(const Duration(milliseconds: 500), () {
            _isChangingSong = false;
          });
        }
      } else {
        debugPrint('[GlobalAudioState] Autoplay: Không tìm thấy bài hát liên quan mới.');
      }
    } catch (e) {
      debugPrint('[GlobalAudioState] Autoplay error: $e');
    } finally {
      _isFetchingAutoplay = false;
    }
  }

  void toggleAutoplay() {
    _isAutoplayEnabled = !_isAutoplayEnabled;
    notifyListeners();
  }

  void setAutoplayEnabled(bool value) {
    _isAutoplayEnabled = value;
    notifyListeners();
  }

  void playPrevious() {
    if (_playlist.isEmpty || _isChangingSong) return;

    if (_currentPosition > const Duration(seconds: 3)) {
      _audioService.seek(Duration.zero);
      return;
    }

    final previousIndex = _resolvePreviousIndex();
    if (previousIndex == null) {
      _audioService.seek(Duration.zero);
      return;
    }

    _isChangingSong = true;
    _currentIndex = previousIndex;
    _currentSong = _playlist[_currentIndex];
    notifyListeners();
    _playCurrentSong();

    Future.delayed(const Duration(milliseconds: 500), () {
      _isChangingSong = false;
    });
  }

  void togglePlayPause() {
    if (_isPlaying) {
      _audioService.pause();
    } else {
      if (isPremiumPreview && _currentPosition.inSeconds >= 45) {
        triggerPremiumRequiredModal();
        return;
      }
      _audioService.player.play();
    }
  }

  void seek(Duration position) {
    if (isPremiumPreview && position.inSeconds > 45) {
      _audioService.seek(const Duration(seconds: 45));
      _audioService.pause();
      _currentPosition = const Duration(seconds: 45);
      triggerPremiumRequiredModal();
      notifyListeners();
      return;
    }
    _audioService.seek(position);
  }

  void playAtIndex(int index) {
    if (index >= 0 && index < _playlist.length) {
      _currentIndex = index;
      _currentSong = _playlist[index];
      notifyListeners();
      _playCurrentSong();
    }
  }

  int addToQueue(Song song, {bool playNext = true}) {
    if (!hasActiveQueue) {
      playSong(song);
      return 0;
    }

    // Chặn trùng lặp: không cho thêm bài hát đã có trong danh sách chờ hoặc đang phát
    final isDuplicate =
        _playlist.any((s) => s.id == song.id) || _currentSong?.id == song.id;
    if (isDuplicate) {
      return -1;
    }

    final insertIndex = playNext
        ? (_currentIndex + 1).clamp(0, _playlist.length)
        : _playlist.length;

    _playlist.insert(insertIndex, song);
    notifyListeners();
    return insertIndex;
  }

  void toggleShuffle() {
    _isShuffleEnabled = !_isShuffleEnabled;
    notifyListeners();
  }

  PlaybackRepeatMode cycleRepeatMode() {
    switch (_repeatMode) {
      case PlaybackRepeatMode.off:
        _repeatMode = PlaybackRepeatMode.all;
        break;
      case PlaybackRepeatMode.all:
        _repeatMode = PlaybackRepeatMode.one;
        break;
      case PlaybackRepeatMode.one:
        _repeatMode = PlaybackRepeatMode.off;
        break;
    }

    notifyListeners();
    return _repeatMode;
  }

  int? _resolveNextIndex() {
    if (_playlist.isEmpty) return null;

    if (_isShuffleEnabled && _playlist.length > 1) {
      return _randomIndexExcluding(_currentIndex);
    }

    if (_currentIndex < _playlist.length - 1) {
      return _currentIndex + 1;
    }

    if (_repeatMode == PlaybackRepeatMode.all) {
      return 0;
    }

    return null;
  }

  int? _resolvePreviousIndex() {
    if (_playlist.isEmpty) return null;

    if (_isShuffleEnabled && _playlist.length > 1) {
      return _randomIndexExcluding(_currentIndex);
    }

    if (_currentIndex > 0) {
      return _currentIndex - 1;
    }

    if (_repeatMode == PlaybackRepeatMode.all) {
      return _playlist.length - 1;
    }

    return null;
  }

  int _randomIndexExcluding(int excludedIndex) {
    if (_playlist.length <= 1) return 0;

    var index = excludedIndex;
    while (index == excludedIndex) {
      index = _random.nextInt(_playlist.length);
    }
    return index;
  }

  void stop() {
    _audioService.stop();
    _playlist.clear();
    _currentIndex = 0;
    _currentSong = null;
    _isPlaying = false;
    notifyListeners();
  }
}
