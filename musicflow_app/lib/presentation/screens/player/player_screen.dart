import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:musicflow_app/core/theme/app_theme.dart';
import 'package:musicflow_app/core/audio/audio_player_service.dart';
import 'package:musicflow_app/core/audio/global_audio_state.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/core/utils/lrc_parser.dart';
import 'package:musicflow_app/data/models/lrc_line_model.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import '../../widgets/song_options_menu.dart';
import 'package:musicflow_app/data/services/comment_service.dart';
import 'package:musicflow_app/data/services/like_service.dart';
import 'package:musicflow_app/data/services/lyrics_api_service.dart';
import 'package:musicflow_app/data/services/offline_song_service.dart';
import 'package:musicflow_app/data/services/auth_service.dart';
import 'package:musicflow_app/presentation/screens/premium/premium_screen.dart';
import 'package:musicflow_app/presentation/widgets/player_bottom_action_bar.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_screen.dart';
import 'package:musicflow_app/presentation/widgets/song_comments_sheet.dart';
import 'package:musicflow_app/presentation/widgets/synced_lyrics_view.dart';
import 'package:musicflow_app/presentation/widgets/song_share_sheet.dart';
import 'package:musicflow_app/presentation/widgets/rive/rive_play_pause_button.dart';
import 'package:musicflow_app/presentation/widgets/rive/rive_audio_visualizer.dart';
import 'package:musicflow_app/presentation/widgets/rive/rive_playback_controls.dart';
import 'package:musicflow_app/presentation/widgets/ad_interruption_overlay.dart';
import 'package:musicflow_app/core/utils/app_toast.dart';
import 'package:musicflow_app/presentation/widgets/premium_badge.dart';
import 'package:musicflow_app/presentation/widgets/premium_required_dialog.dart';

class PlayerScreen extends StatefulWidget {
  final Song song;
  final List<Song> playlist;
  final int currentIndex;
  final Function(int)? onSongChanged;
  final bool initialShowComments;
  final String? targetCommentId;

  const PlayerScreen({
    super.key,
    required this.song,
    this.playlist = const [],
    this.currentIndex = 0,
    this.onSongChanged,
    this.initialShowComments = false,
    this.targetCommentId,
  });

  @override
  State<PlayerScreen> createState() => _PlayerScreenState();
}

class _PlayerScreenState extends State<PlayerScreen>
    with SingleTickerProviderStateMixin {
  final AudioPlayerService _audioService = AudioPlayerService();
  final GlobalAudioState _globalAudioState = GlobalAudioState();
  final PageController _pageController = PageController(initialPage: 0);
  final ScrollController _queueScrollController = ScrollController();

  bool _isPlaying = false;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;
  int _currentPage = 0; // 0 = Player, 1 = Lyrics, 2 = Queue

  late Song _currentSong;
  late int _currentIndex;
  final bool _isChangingSong = false; // Debounce
  bool _isFavorite = false;
  int _likeCount = 0;
  int _commentCount = 0;
  bool _isDownloading = false;
  bool _isLyricsLoading = false;
  String? _lyricsError;
  bool _isLyricsSynced = true;
  bool _isEstimatedLyrics = false;
  String _rawLyricsContent = '';
  List<LrcLine> _lyricsLines = const [];
  bool _isKaraokeLyricsMode = true;
  Duration _lastUiPosition = Duration.zero;
  DateTime _lastUiPositionAt = DateTime.fromMillisecondsSinceEpoch(0);

  List<Song> get _activePlaylist => _globalAudioState.playlist.isNotEmpty
      ? _globalAudioState.playlist
      : widget.playlist;

  // Animation cho đĩa xoay
  late AnimationController _discRotationController;

  void _resumeDiscRotation() {
    if (_discRotationController.isAnimating) return;

    if (_discRotationController.value >= 1.0) {
      _discRotationController.value = 0.0;
    }

    _discRotationController.forward();
  }

  void _pauseDiscRotation() {
    if (_discRotationController.isAnimating) {
      _discRotationController.stop();
    }
  }

  Future<void> _loadLyricsModePreference() async {
    final prefs = await SharedPreferences.getInstance();
    final mode = prefs.getString('musicflow_lyrics_mode') ?? 'karaoke';
    if (mounted) {
      setState(() => _isKaraokeLyricsMode = mode != 'line');
    }
  }

  Future<void> _setLyricsMode(bool isKaraoke) async {
    setState(() => _isKaraokeLyricsMode = isKaraoke);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('musicflow_lyrics_mode', isKaraoke ? 'karaoke' : 'line');
  }

  @override
  void initState() {
    super.initState();
    _loadLyricsModePreference();
    _currentSong = widget.song;
    _currentIndex = widget.currentIndex;

    _discRotationController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 12),
    );

    _discRotationController.addStatusListener((status) {
      if (!mounted) return;

      if (status == AnimationStatus.completed) {
        _discRotationController.value = 0.0;
        if (_isPlaying) {
          _discRotationController.forward();
        }
      }
    });

    _initPlayer();
    _loadLikeStatus();
    _loadCommentCount();
    _loadLyricsForCurrentSong();

    _globalAudioState.addListener(_onGlobalAudioStateChanged);
    _globalAudioState.premiumRequiredModalNotifier.addListener(_onPremiumModalTriggered);

    if (widget.initialShowComments) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        Future.delayed(const Duration(milliseconds: 350), () {
          if (mounted) {
            _openComments();
          }
        });
      });
    }
  }

  void _onPremiumModalTriggered() {
    if (_globalAudioState.premiumRequiredModalNotifier.value && mounted) {
      _globalAudioState.dismissPremiumRequiredModal();
      PremiumRequiredDialog.show(context);
    }
  }

  void _onGlobalAudioStateChanged() {
    final globalSong = _globalAudioState.currentSong;
    final globalIndex = _globalAudioState.currentIndex;

    if (globalSong != null &&
        globalSong.id != _currentSong.id &&
        !_isChangingSong) {
      setState(() {
        _currentSong = globalSong;
        _currentIndex = globalIndex;
        _position = Duration.zero;
        _duration = globalSong.durationAsDuration ?? Duration.zero;
      });

      _discRotationController.value = 0.0;
      if (_isPlaying) {
        _resumeDiscRotation();
      }

      _loadLikeStatus();
      _loadCommentCount();
      _loadLyricsForCurrentSong();
      widget.onSongChanged?.call(globalIndex);

      if (_currentPage == 2) {
        _scrollToCurrentSongInQueue();
      }
    }
  }

  Future<void> _loadLyricsForCurrentSong() async {
    final targetSongId = _currentSong.id;
    setState(() {
      _isLyricsLoading = true;
      _lyricsError = null;
      _isLyricsSynced = true;
      _isEstimatedLyrics = false;
      _rawLyricsContent = '';
      _lyricsLines = const [];
    });

    final result = await LyricsApiService.fetchLrcLyrics(
      songId: targetSongId,
      fallbackLyrics: _currentSong.lyrics,
    );

    if (!mounted || _currentSong.id != targetSongId) return;

    if (!result.success) {
      setState(() {
        _isLyricsLoading = false;
        _lyricsError = result.message ??
            LanguageService().text(
              'Không thể tải lyrics',
              'Could not load lyrics',
            );
      });
      return;
    }

    final rawLyrics = result.lyrics.trim();
    _rawLyricsContent = rawLyrics;

    // 1. Use real synchronized timeline from backend
    if (result.isSynced && result.syncedLines.isNotEmpty) {
      setState(() {
        _isLyricsLoading = false;
        _isLyricsSynced = true;
        _isEstimatedLyrics = false;
        _lyricsLines = result.syncedLines;
        _lyricsError = null;
      });
      return;
    }

    // 2. Parse LRC if contained in raw string
    final parsedLines = LrcParser.parse(result.lyrics);
    if (parsedLines.isNotEmpty) {
      setState(() {
        _isLyricsLoading = false;
        _isLyricsSynced = true;
        _isEstimatedLyrics = false;
        _lyricsLines = parsedLines;
        _lyricsError = null;
      });
      return;
    }

    // 3. Fallback: Plain unsynced lyrics (no fake mathematical timestamps)
    if (rawLyrics.isNotEmpty) {
      final plainLines = rawLyrics
          .split('\n')
          .map((l) => l.trim())
          .where((l) => l.isNotEmpty)
          .map((text) => LrcLine(timestamp: Duration.zero, text: text))
          .toList();

      setState(() {
        _isLyricsLoading = false;
        _isLyricsSynced = false;
        _isEstimatedLyrics = false;
        _lyricsLines = plainLines;
        _lyricsError = plainLines.isEmpty
            ? LanguageService().text(
                'Bài này chưa có lời bài hát.',
                'No lyrics available for this song.',
              )
            : null;
      });
      return;
    }

    setState(() {
      _isLyricsLoading = false;
      _isLyricsSynced = false;
      _isEstimatedLyrics = false;
      _lyricsLines = const [];
      _lyricsError = LanguageService().text(
        'Bài này chưa có lời bài hát.',
        'No lyrics available for this song.',
      );
    });
  }

  List<LrcLine> _buildEstimatedTimedLyrics(
    String rawLyrics,
    Duration totalDuration,
  ) {
    final lines = rawLyrics
        .split('\n')
        .map((line) => line.trim())
        .where((line) => line.isNotEmpty)
        .toList();

    if (lines.isEmpty) {
      return const [];
    }

    final weights = lines
        .map(
          (line) =>
              line.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).length,
        )
        .map((wordCount) => wordCount <= 0 ? 1 : wordCount)
        .toList();

    final weightSum = weights.fold<int>(0, (sum, item) => sum + item);
    final totalMs = totalDuration.inMilliseconds;
    final useTrackDuration = totalMs > 0 && weightSum > 0;

    int elapsedMs = 0;
    final List<LrcLine> timed = [];

    for (int i = 0; i < lines.length; i++) {
      timed.add(
        LrcLine(
          timestamp: Duration(milliseconds: elapsedMs),
          text: lines[i],
        ),
      );

      int lineDurationMs;
      if (useTrackDuration) {
        lineDurationMs = ((weights[i] / weightSum) * totalMs).round();
        if (lineDurationMs < 900) {
          lineDurationMs = 900;
        }
      } else {
        lineDurationMs = 1800 + (weights[i] * 320);
      }

      elapsedMs += lineDurationMs;
    }

    return timed;
  }

  void _scrollToCurrentSongInQueue({bool animate = true}) {
    Future.delayed(const Duration(milliseconds: 100), () {
      if (!mounted || !_queueScrollController.hasClients) return;

      int activeIndex = _currentIndex;
      if (activeIndex < 0 ||
          activeIndex >= _activePlaylist.length ||
          _activePlaylist[activeIndex].id != _currentSong.id) {
        activeIndex = _activePlaylist.indexWhere((s) => s.id == _currentSong.id);
      }
      if (activeIndex < 0) return;

      const double itemHeight = 68.0;
      final viewportHeight = _queueScrollController.position.viewportDimension;
      final targetOffset =
          (activeIndex * itemHeight) - (viewportHeight / 2) + (itemHeight / 2);

      final clampedOffset = targetOffset.clamp(
        _queueScrollController.position.minScrollExtent,
        _queueScrollController.position.maxScrollExtent,
      );

      if (animate) {
        _queueScrollController.animateTo(
          clampedOffset.toDouble(),
          duration: const Duration(milliseconds: 350),
          curve: Curves.easeOutCubic,
        );
      } else {
        _queueScrollController.jumpTo(clampedOffset.toDouble());
      }
    });
  }

  @override
  void dispose() {
    _globalAudioState.removeListener(_onGlobalAudioStateChanged);
    _globalAudioState.premiumRequiredModalNotifier.removeListener(_onPremiumModalTriggered);
    _pageController.dispose();
    _queueScrollController.dispose();
    _discRotationController.dispose();
    super.dispose();
  }

  void _loadLikeStatus() {
    if (mounted) {
      setState(() {
        _isFavorite = false;
        _likeCount = _currentSong.likeCount;
      });
    }
  }

  Future<void> _toggleLikeSong() async {
    final nextFavorite = !_isFavorite;
    setState(() {
      _isFavorite = nextFavorite;
      _likeCount = nextFavorite
          ? _likeCount + 1
          : (_likeCount > 0 ? _likeCount - 1 : 0);
    });

    final result = await LikeService.toggleLike(
      _currentSong.id,
      liked: nextFavorite,
    );
    if (!mounted) return;

    if (result.success) {
      setState(() {
        _likeCount = result.likeCount ?? _likeCount;
      });
      _showActionMessage(
        nextFavorite
            ? LanguageService().text('Đã like bài hát', 'Liked song')
            : LanguageService().text('Đã bỏ like bài hát', 'Unliked song'),
      );
    } else {
      setState(() {
        _isFavorite = !nextFavorite;
        _likeCount = nextFavorite
            ? (_likeCount > 0 ? _likeCount - 1 : 0)
            : _likeCount + 1;
      });
      _showActionMessage(
        result.message ??
            LanguageService().text(
              'Không thể cập nhật like lúc này',
              'Could not update like right now',
            ),
        isError: true,
      );
    }
  }

  Future<void> _loadCommentCount() async {
    try {
      final count = await CommentService.getCommentsCount(_currentSong.id);
      if (mounted) {
        setState(() {
          _commentCount = count;
        });
      }
    } catch (_) {}
  }

  void _openComments() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => SongCommentsSheet(
        songId: _currentSong.id,
        song: _currentSong,
        initialCommentCount: _commentCount,
        targetCommentId: widget.targetCommentId,
        onCommentCountChanged: (count) {
          if (mounted) {
            setState(() {
              _commentCount = count;
            });
          }
        },
      ),
    );
  }

  Future<void> _downloadCurrentSong() async {
    if (_isDownloading) return;

    setState(() => _isDownloading = true);
    _showActionMessage(
      LanguageService().text(
        'Bắt đầu tải bài hát xuống thiết bị...',
        'Downloading song to device...',
      ),
    );

    try {
      final result = await OfflineSongService().downloadSong(_currentSong);
      final success = result.success;
      if (!mounted) return;

      if (success) {
        _showActionMessage(
          LanguageService().text(
            'Đã lưu bài hát offline thành công!',
            'Song saved for offline listening!',
          ),
        );
      } else {
        final msg = result.message;
        if (msg.contains('dung lượng') || msg.contains('hết') || msg.contains('gói') || msg.contains('403')) {
          _showDownloadQuotaModal(
            customMessage: msg.isNotEmpty
                ? msg
                : LanguageService().text(
                    'Bạn đã sử dụng hết dung lượng tải nhạc offline. Nâng cấp gói để có thêm dung lượng.',
                    'You have used all your offline download storage. Upgrade your plan for more space.',
                  ),
          );
        } else {
          _showActionMessage(
            msg.isNotEmpty
                ? msg
                : LanguageService().text(
                    'Tải nhạc thất bại. Vui lòng thử lại sau.',
                    'Download failed. Please try again later.',
                  ),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        final errStr = e.toString();
        if (errStr.contains('dung lượng') || errStr.contains('hết') || errStr.contains('gói')) {
          _showDownloadQuotaModal(
            customMessage: LanguageService().text(
              'Bạn đã sử dụng hết dung lượng tải nhạc offline. Nâng cấp gói để có thêm dung lượng.',
              'You have used all your offline download storage. Upgrade your plan for more space.',
            ),
          );
        } else {
          _showActionMessage(
            LanguageService().text(
              'Lỗi tải xuống: $e',
              'Download error: $e',
            ),
          );
        }
      }
    } finally {
      if (mounted) {
        setState(() => _isDownloading = false);
      }
    }
  }

  void _shareSong() {
    SongShareSheet.show(context, _currentSong);
  }

  void _showMoreOptions() {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (context) => SongOptionsSheet(song: _currentSong),
    );
  }

  void _openCurrentArtist() {
    if (_currentSong.artists.isEmpty) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ArtistScreen(artistName: _currentSong.artists.first),
      ),
    );
  }

  void _showActionMessage(String message, {bool isError = false}) {
    if (isError) {
      AppToast.showError(context, message);
    } else {
      AppToast.showSuccess(context, message);
    }
  }

  Future<void> _initPlayer() async {
    _isPlaying = _audioService.isPlaying;
    _position = _audioService.player.position;
    _duration =
        _currentSong.durationAsDuration ??
        _audioService.player.duration ??
        Duration.zero;

    _audioService.player.playerStateStream.listen((state) {
      if (mounted) {
        setState(() {
          _isPlaying = state.playing;
        });
        if (state.playing) {
          _resumeDiscRotation();
        } else {
          _pauseDiscRotation();
        }
      }
    });

    if (_isPlaying) {
      _resumeDiscRotation();
    }

    _audioService.player.positionStream.listen((pos) {
      if (mounted) {
        _position = pos;
        final now = DateTime.now();
        final notifyByTime =
            now.difference(_lastUiPositionAt).inMilliseconds >= 250;
        final notifyByDistance =
            (pos - _lastUiPosition).inMilliseconds.abs() >= 300;

        if (notifyByTime || notifyByDistance) {
          _lastUiPositionAt = now;
          _lastUiPosition = pos;
          setState(() {});
        }
      }
    });

    _audioService.player.durationStream.listen((dur) {
      if (mounted && dur != null) {
        final durationChanged = dur != _duration;

        if (!durationChanged) return;

        setState(() {
          _duration = dur;

          if (_isEstimatedLyrics && _rawLyricsContent.isNotEmpty) {
            _lyricsLines = _buildEstimatedTimedLyrics(_rawLyricsContent, dur);
            _isLyricsSynced = _lyricsLines.isNotEmpty;
          }
        });
      }
    });
  }

  void _playNext() {
    _globalAudioState.playNext();
  }

  void _playPrevious() {
    _globalAudioState.playPrevious();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          // 1. Full-screen smooth blurred cover art of the song (true song image backdrop)
          Positioned.fill(
            child: _currentSong.imageUrl.isNotEmpty
                ? Transform.scale(
                    scale: 1.15,
                    child: Image.network(
                      _currentSong.imageUrl,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) =>
                          Container(color: AppColors.darkBackground),
                    ),
                  )
                : Container(color: AppColors.darkBackground),
          ),
          Positioned.fill(
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: 55.0, sigmaY: 55.0),
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Colors.black.withOpacity(0.38),
                      Colors.black.withOpacity(0.55),
                      Colors.black.withOpacity(0.85),
                    ],
                    stops: const [0.0, 0.45, 1.0],
                  ),
                ),
              ),
            ),
          ),

          // 2. Main Foreground UI
          SafeArea(
            child: Column(
              children: [
                _buildAppBar(),
                const SizedBox(height: 6),
                Expanded(
                  child: PageView(
                    controller: _pageController,
                    onPageChanged: (page) {
                      setState(() {
                        _currentPage = page;
                      });
                      if (page == 2) {
                        _scrollToCurrentSongInQueue();
                      }
                    },
                    children: [
                      // Page 1: Player (Giữ nguyên đĩa ban đầu)
                      _buildPlayerPage(),
                      // Page 2: Lyrics
                      _buildLyricsPage(),
                      // Page 3: Queue
                      if (_activePlaylist.isNotEmpty) _buildQueuePage(),
                    ],
                  ),
                ),
                if (_currentPage == 0) _buildSongInfo(),
                _buildProgressBar(),
                _buildControls(),
                const SizedBox(height: AppSpacing.sm),
                _buildBottomActionBar(),
                const SizedBox(height: AppSpacing.md),
              ],
            ),
          ),
          // Audio Ad Interruption Overlay (Hiển thị khi phát quảng cáo xen kẽ)
          const AdInterruptionOverlay(),
        ],
      ),
    );
  }

  Widget _buildPageIndicator() {
    final queueLabel = LanguageService().text('Danh sách chờ', 'Queue');
    final labels = <String>[
      LanguageService().text('Đang phát', 'Now Playing'),
      LanguageService().text('Lời bài hát', 'Lyrics'),
      if (_activePlaylist.isNotEmpty) queueLabel,
    ];

    return ClipRRect(
      borderRadius: BorderRadius.circular(22),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
        child: Container(
          padding: const EdgeInsets.all(3),
          decoration: BoxDecoration(
            color: Colors.white.withOpacity(0.08),
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: Colors.white.withOpacity(0.12)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: List.generate(labels.length, (index) {
              final isActive = _currentPage == index;
              return GestureDetector(
                onTap: () {
                  _pageController.animateToPage(
                    index,
                    duration: AppDurations.cardSlide,
                    curve: Curves.easeInOut,
                  );
                  if (labels[index] == queueLabel) {
                    _scrollToCurrentSongInQueue();
                  }
                },
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  curve: Curves.easeOutCubic,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    gradient: isActive
                        ? const LinearGradient(
                            colors: [
                              Color(0xFF6C63FF),
                              Color(0xFF8B82FF),
                            ],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          )
                        : null,
                    color: isActive ? null : Colors.transparent,
                    borderRadius: BorderRadius.circular(18),
                    boxShadow: isActive
                        ? [
                            BoxShadow(
                              color: const Color(0xFF6C63FF).withOpacity(0.4),
                              blurRadius: 8,
                              offset: const Offset(0, 2),
                            ),
                          ]
                        : null,
                  ),
                  child: Text(
                    labels[index],
                    style: TextStyle(
                      color: isActive ? Colors.white : Colors.white60,
                      fontSize: 11.5,
                      fontWeight:
                          isActive ? FontWeight.w700 : FontWeight.w500,
                      letterSpacing: 0.2,
                    ),
                  ),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }

  Widget _buildPlayerPage() {
    return _buildAlbumArt();
  }

  Widget _buildLyricsSongHeader() {
    final artist = _currentSong.artists.isNotEmpty
        ? _currentSong.artists.join(', ')
        : LanguageService().text('Nghệ sĩ', 'Artist');

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 18, vertical: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.08),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.white.withOpacity(0.12)),
      ),
      child: Row(
        children: [
          // Album thumbnail
          ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: Image.network(
              _currentSong.imageUrl,
              width: 40,
              height: 40,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => Container(
                width: 40,
                height: 40,
                color: Colors.white12,
                child: const Icon(
                  Icons.music_note_rounded,
                  color: Colors.white60,
                  size: 20,
                ),
              ),
            ),
          ),
          const SizedBox(width: 10),

          // Title and Artist
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  _currentSong.title,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 2),
                Text(
                  artist,
                  style: TextStyle(
                    color: Colors.white.withOpacity(0.65),
                    fontSize: 11.5,
                    fontWeight: FontWeight.w500,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),

          // Mode selector (Karaoke / Từng câu) when synced, otherwise LYRICS badge
          if (_isLyricsSynced)
            Container(
              padding: const EdgeInsets.all(2.5),
              decoration: BoxDecoration(
                color: Colors.black.withOpacity(0.35),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: Colors.white.withOpacity(0.12)),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  GestureDetector(
                    onTap: () => _setLyricsMode(true),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                      decoration: BoxDecoration(
                        color: _isKaraokeLyricsMode
                            ? const Color(0xFF00E5FF)
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.mic_rounded,
                            size: 12,
                            color: _isKaraokeLyricsMode ? Colors.black : Colors.white70,
                          ),
                          const SizedBox(width: 3),
                          Text(
                            'Karaoke',
                            style: TextStyle(
                              color: _isKaraokeLyricsMode ? Colors.black : Colors.white70,
                              fontSize: 10.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: () => _setLyricsMode(false),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                      decoration: BoxDecoration(
                        color: !_isKaraokeLyricsMode
                            ? AppColors.primary
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Text(
                        LanguageService().text('Từng câu', 'Line'),
                        style: TextStyle(
                          color: !_isKaraokeLyricsMode ? Colors.white : Colors.white70,
                          fontSize: 10.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            )
          else
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: AppColors.secondary.withOpacity(0.12),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.secondary.withOpacity(0.25)),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  RiveAudioVisualizer(
                    isPlaying: _isPlaying,
                    width: 12,
                    height: 10,
                    barCount: 3,
                    barWidth: 2.0,
                    spacing: 1.5,
                    color: AppColors.secondary,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    LanguageService().text('LỜI NHẠC', 'LYRICS'),
                    style: const TextStyle(
                      color: AppColors.secondary,
                      fontSize: 9.5,
                      fontWeight: FontWeight.bold,
                      letterSpacing: 0.5,
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildLyricsPage() {
    if (_isLyricsLoading) {
      return const Center(
        child: CircularProgressIndicator(color: AppColors.secondary),
      );
    }

    if (_lyricsError != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: Text(
            _lyricsError!,
            style: const TextStyle(color: Colors.white70, fontSize: 15),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    return Column(
      children: [
        _buildLyricsSongHeader(),
        Expanded(
          child: SyncedLyricsView(
            lyrics: _lyricsLines,
            currentPosition: _position,
            isSynced: _isLyricsSynced,
            isKaraokeMode: _isKaraokeLyricsMode,
            onLineTap: _isEstimatedLyrics
                ? null
                : (timestamp) => _audioService.seek(timestamp),
          ),
        ),
      ],
    );
  }

  Widget _buildQueuePage() {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Row(
              children: [
                const Icon(
                  Icons.queue_music_rounded,
                  color: AppColors.secondary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    LanguageService().text(
                      'Danh sách phát (${_activePlaylist.length} bài)',
                      'Queue (${_activePlaylist.length} songs)',
                    ),
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 15,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                // Autoplay indicator / switch
                InkWell(
                  onTap: () {
                    setState(() {
                      _globalAudioState.toggleAutoplay();
                    });
                  },
                  borderRadius: BorderRadius.circular(16),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: _globalAudioState.isAutoplayEnabled
                          ? AppColors.primary.withOpacity(0.2)
                          : Colors.white.withOpacity(0.06),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: _globalAudioState.isAutoplayEnabled
                            ? AppColors.primary.withOpacity(0.5)
                            : Colors.white.withOpacity(0.12),
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.all_inclusive_rounded,
                          size: 14,
                          color: _globalAudioState.isAutoplayEnabled
                              ? AppColors.secondary
                              : Colors.white54,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          _globalAudioState.isAutoplayEnabled
                              ? LanguageService().text('Tự phát: Bật', 'Autoplay: On')
                              : LanguageService().text('Tự phát: Tắt', 'Autoplay: Off'),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: _globalAudioState.isAutoplayEnabled
                                ? AppColors.secondary
                                : Colors.white54,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView.builder(
              controller: _queueScrollController,
              itemExtent: 68.0,
              itemCount: _activePlaylist.length,
              itemBuilder: (context, index) {
                final song = _activePlaylist[index];
                final isCurrentSong =
                    index == _currentIndex || song.id == _currentSong.id;

                return Container(
                  margin: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: isCurrentSong
                        ? AppColors.primary.withOpacity(0.15)
                        : Colors.transparent,
                    borderRadius: BorderRadius.circular(AppRadius.small),
                    border: isCurrentSong
                        ? Border.all(color: AppColors.primary.withOpacity(0.3))
                        : null,
                  ),
                  child: ListTile(
                    dense: true,
                    minLeadingWidth: 0,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 10),
                    leading: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: 22,
                          child: isCurrentSong
                              ? Center(
                                  child: RiveAudioVisualizer(
                                    isPlaying: _isPlaying,
                                    barCount: 3,
                                    width: 14,
                                    height: 14,
                                    barWidth: 2.5,
                                    spacing: 2.0,
                                    color: AppColors.secondary,
                                  ),
                                )
                              : Text(
                                  '${index + 1}',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: Colors.grey[500],
                                    fontSize: 12,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                        ),
                        const SizedBox(width: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(AppRadius.small),
                          child: Image.network(
                            song.imageUrl,
                            width: 42,
                            height: 42,
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => Container(
                              width: 42,
                              height: 42,
                              color: Colors.grey[800],
                              child: const Icon(
                                Icons.music_note_rounded,
                                color: Colors.white54,
                                size: 20,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    title: Text(
                      song.title,
                      style: TextStyle(
                        color: isCurrentSong
                            ? AppColors.secondary
                            : Colors.white,
                        fontWeight: isCurrentSong
                            ? FontWeight.bold
                            : FontWeight.normal,
                        fontSize: 14,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: Text(
                      song.artists.join(', '),
                      style: TextStyle(
                        color: isCurrentSong
                            ? AppColors.secondary.withOpacity(0.7)
                            : Colors.grey[400],
                        fontSize: 12,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: isCurrentSong
                        ? const Icon(
                            Icons.volume_up_rounded,
                            color: AppColors.secondary,
                            size: 20,
                          )
                        : null,
                    onTap: () {
                      if (!isCurrentSong) {
                        _globalAudioState.playAtIndex(index);
                      }
                    },
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAppBar() {
    return Padding(
      padding: const EdgeInsets.only(
        left: 16,
        right: 16,
        top: 12,
        bottom: 6,
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          _buildAppbarIconButton(
            icon: Icons.keyboard_arrow_down_rounded,
            iconSize: 28,
            onPressed: () => Navigator.pop(context),
            tooltip: LanguageService().text('Thu nhỏ', 'Minimize'),
          ),
          _buildPageIndicator(),
          _buildAppbarIconButton(
            icon: Icons.more_horiz_rounded,
            iconSize: 22,
            onPressed: _showMoreOptions,
            tooltip: LanguageService().text('Tùy chọn', 'Options'),
          ),
        ],
      ),
    );
  }

  Widget _buildAppbarIconButton({
    required IconData icon,
    required double iconSize,
    required VoidCallback onPressed,
    required String tooltip,
  }) {
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.07),
        shape: BoxShape.circle,
        border: Border.all(color: Colors.white.withOpacity(0.12)),
      ),
      child: IconButton(
        icon: Icon(icon, color: Colors.white, size: iconSize),
        padding: EdgeInsets.zero,
        tooltip: tooltip,
        onPressed: onPressed,
      ),
    );
  }

  Widget _buildAlbumArt() {
    return Center(
      child: LayoutBuilder(
        builder: (context, constraints) {
          final discSize = (constraints.maxWidth * 0.72).clamp(220.0, 310.0);

          return Hero(
            tag: 'album_art',
            child: AnimatedBuilder(
              animation: _discRotationController,
              builder: (context, child) {
                return Transform.rotate(
                  angle: _discRotationController.value * 2 * 3.14159,
                  child: child,
                );
              },
              child: Container(
                width: discSize,
                height: discSize,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.primary.withOpacity(0.25),
                      blurRadius: 32,
                      spreadRadius: 8,
                    ),
                  ],
                ),
                child: ClipOval(
                  child: _currentSong.imageUrl.isNotEmpty
                      ? Image.network(
                          _currentSong.imageUrl,
                          fit: BoxFit.cover,
                          filterQuality: FilterQuality.high,
                          errorBuilder: (_, __, ___) => _buildDefaultArt(),
                        )
                      : _buildDefaultArt(),
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildDefaultArt() {
    return Container(
      width: double.infinity,
      height: double.infinity,
      decoration: const BoxDecoration(
        shape: BoxShape.circle,
        gradient: LinearGradient(
          colors: [AppColors.primary, AppColors.secondary],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      child: const Icon(
        Icons.music_note_rounded,
        size: 56,
        color: Colors.white70,
      ),
    );
  }

  Widget _buildSongInfo() {
    final user = AuthService.currentUserNotifier.value;
    final isHQUnlocked = user != null &&
        user.hasActivePremium &&
        (user.planBadge == 'PLUS' || user.planBadge == 'PREMIUM');

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 6),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(
                child: Text(
                  _currentSong.title,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.3,
                    shadows: [
                      Shadow(
                        color: Colors.black54,
                        offset: Offset(0, 2),
                        blurRadius: 8,
                      ),
                    ],
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                ),
              ),
              if (_currentSong.isPremium) ...[
                const SizedBox(width: 8),
                const PremiumBadge(fontSize: 10),
              ],
            ],
          ),
          const SizedBox(height: 6),
          GestureDetector(
            onTap: _openCurrentArtist,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Icon(
                  Icons.verified_rounded,
                  size: 14,
                  color: Color(0xFF00E5FF),
                ),
                const SizedBox(width: 5),
                Flexible(
                  child: Text(
                    _currentSong.artists.join(', '),
                    style: TextStyle(
                      color: const Color(0xFF80DEEA).withOpacity(0.95),
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      letterSpacing: 0.1,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                  ),
                ),
              ],
            ),
          ),
          if (_globalAudioState.isPremiumPreview)
            GestureDetector(
              onTap: () {
                Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const PremiumScreen()),
                );
              },
              child: Container(
                margin: const EdgeInsets.only(top: 10, bottom: 2),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFFF59E0B), Color(0xFFD97706)],
                  ),
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x55F59E0B),
                      blurRadius: 10,
                      offset: Offset(0, 3),
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      LanguageService().text(
                        'Nâng cấp tài khoản Premium để nghe trọn bài hát. ',
                        'Upgrade to Premium to listen to the full song. ',
                      ),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    Text(
                      LanguageService().text('Tìm hiểu ngay', 'Learn more'),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 11.5,
                        fontWeight: FontWeight.w900,
                        decoration: TextDecoration.underline,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          const SizedBox(height: 10),

          // Hi-Res Studio Lossless Audio Chip (Quality Gate)
          GestureDetector(
            onTap: () => _showQualityGateModal(isHQUnlocked),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: isHQUnlocked
                      ? [
                          const Color(0xFF6C63FF).withOpacity(0.35),
                          const Color(0xFF00E5FF).withOpacity(0.20),
                        ]
                      : [
                          Colors.white.withOpacity(0.08),
                          const Color(0xFFF59E0B).withOpacity(0.10),
                        ],
                ),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: isHQUnlocked
                      ? const Color(0xFF00E5FF).withOpacity(0.60)
                      : const Color(0xFFF59E0B).withOpacity(0.38),
                  width: 1.0,
                ),
                boxShadow: [
                  BoxShadow(
                    color: isHQUnlocked
                        ? const Color(0xFF00E5FF).withOpacity(0.20)
                        : const Color(0xFFF59E0B).withOpacity(0.12),
                    blurRadius: 10,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    isHQUnlocked
                        ? Icons.auto_awesome_rounded
                        : Icons.bolt_rounded,
                    size: 13.5,
                    color: isHQUnlocked
                        ? const Color(0xFF00E5FF)
                        : const Color(0xFFFFB300),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    isHQUnlocked
                        ? 'HI-RES LOSSLESS • 320 KBPS'
                        : LanguageService().text(
                            '128 KBPS • CHẠM ĐỂ BẬT HI-RES 320K',
                            '128 KBPS • TAP FOR HI-RES 320K',
                          ),
                    style: TextStyle(
                      color: isHQUnlocked
                          ? const Color(0xFFE0F7FA)
                          : Colors.white.withOpacity(0.85),
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.4,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _showQualityGateModal(bool isHQUnlocked) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (modalContext) {
        final isDark = Theme.of(modalContext).brightness == Brightness.dark;
        return Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF1B233D) : Colors.white,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: isDark ? Colors.white24 : Colors.black12,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0xFF6C63FF).withValues(alpha: 0.18),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.headphones_rounded,
                color: Color(0xFF6C63FF),
                size: 38,
              ),
            ),
            const SizedBox(height: 16),
            Text(
              isHQUnlocked
                  ? LanguageService().text(
                      'Âm thanh Studio HQ 320kbps',
                      'Studio HQ 320kbps Audio',
                    )
                  : LanguageService().text(
                      'Mở khóa âm thanh Studio HQ 320kbps',
                      'Unlock Studio HQ 320kbps Audio',
                    ),
              textAlign: TextAlign.center,
              style: TextStyle(
                color: isDark ? Colors.white : AppColors.lightTextPrimary,
                fontSize: 18.5,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 10),
            Text(
              isHQUnlocked
                  ? LanguageService().text(
                      'Tài khoản của bạn đã được kích hoạt chất lượng Lossless 320kbps cao nhất với dải bass sâu và vocal chân thực.',
                      'Your account is enabled with the highest 320kbps Lossless quality with deep bass and crisp vocals.',
                    )
                  : LanguageService().text(
                      'Chất lượng 320kbps sắc nét gấp 3 lần chuẩn thông thường, giữ trọn vẹn chi tiết âm thanh phòng thu. Quyền lợi độc quyền của Gói PLUS & PREMIUM.',
                      '320kbps quality is 3x sharper than standard, preserving studio-grade audio detail. Exclusive benefit for PLUS & PREMIUM plans.',
                    ),
              textAlign: TextAlign.center,
              style: TextStyle(
                color: isDark ? Colors.white.withValues(alpha: 0.72) : AppColors.lightTextSecondary,
                fontSize: 13.5,
                height: 1.4,
              ),
            ),
            const SizedBox(height: 24),
            if (!isHQUnlocked)
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    Navigator.pop(modalContext);
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const PremiumScreen()),
                    );
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF6C63FF),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  child: Text(
                    LanguageService().text(
                      'Nâng cấp Gói PLUS (20.000đ/tháng)',
                      'Upgrade to PLUS (20,000đ/month)',
                    ),
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 15,
                    ),
                  ),
                ),
              )
            else
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () => Navigator.pop(modalContext),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: isDark ? Colors.white12 : AppColors.lightBorder,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  child: Text(
                    LanguageService().text('Đã kích hoạt', 'Activated'),
                    style: TextStyle(
                      color: isDark ? Colors.white : AppColors.lightTextPrimary,
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                    ),
                  ),
                ),
              ),
            const SizedBox(height: 10),
            TextButton(
              onPressed: () => Navigator.pop(modalContext),
              child: Text(
                LanguageService().text('Đóng', 'Close'),
                style: TextStyle(
                  color: isDark ? Colors.white.withValues(alpha: 0.6) : AppColors.lightTextSecondary,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      );
      },
    );
  }

  void _showDownloadQuotaModal({String? customMessage}) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (modalContext) {
        final isDark = Theme.of(modalContext).brightness == Brightness.dark;
        return Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF1B233D) : Colors.white,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: isDark ? Colors.white24 : Colors.black12,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0xFF00BCD4).withValues(alpha: 0.18),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.cloud_off_rounded,
                color: Color(0xFF00BCD4),
                size: 38,
              ),
            ),
            const SizedBox(height: 16),
            Text(
              LanguageService().text(
                'Hết dung lượng tải nhạc offline',
                'Offline download storage full',
              ),
              textAlign: TextAlign.center,
              style: TextStyle(
                color: isDark ? Colors.white : AppColors.lightTextPrimary,
                fontSize: 18.5,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 10),
            Text(
              customMessage ??
                  LanguageService().text(
                    'Bạn đã sử dụng hết dung lượng tải nhạc offline. Nâng cấp gói để có thêm dung lượng.',
                    'You have used all your offline download storage. Upgrade your plan for more space.',
                  ),
              textAlign: TextAlign.center,
              style: TextStyle(
                color: isDark ? Colors.white.withValues(alpha: 0.72) : AppColors.lightTextSecondary,
                fontSize: 13.5,
                height: 1.4,
              ),
            ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  Navigator.pop(modalContext);
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const PremiumScreen()),
                  );
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                ),
                child: Text(
                  LanguageService().text(
                    'Nâng cấp gói ngay',
                    'Upgrade plan now',
                  ),
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 10),
            TextButton(
              onPressed: () => Navigator.pop(modalContext),
              child: Text(
                LanguageService().text('Để sau', 'Later'),
                style: TextStyle(
                  color: isDark ? Colors.white.withValues(alpha: 0.6) : AppColors.lightTextSecondary,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      );
      },
    );
  }

  Widget _buildProgressBar() {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 2),
      child: Column(
        children: [
          SliderTheme(
            data: SliderTheme.of(context).copyWith(
              trackHeight: 4,
              trackShape: const NeonGradientSliderTrackShape(),
              thumbShape: const NeonGlowThumbShape(radius: 6.5),
              overlayShape: const RoundSliderOverlayShape(overlayRadius: 16),
              overlayColor: const Color(0xFF00E5FF).withOpacity(0.18),
            ),
            child: Slider(
              value: _duration.inMilliseconds > 0
                  ? (_position.inMilliseconds / _duration.inMilliseconds).clamp(
                      0.0,
                      1.0,
                    )
                  : 0.0,
              onChanged: (value) {
                final newPosition = Duration(
                  milliseconds: (value * _duration.inMilliseconds).toInt(),
                );
                _audioService.seek(newPosition);
              },
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  _formatDuration(_position),
                  style: TextStyle(
                    color: Colors.white.withOpacity(0.65),
                    fontSize: 11.5,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0.3,
                  ),
                ),
                Text(
                  _formatDuration(_duration),
                  style: TextStyle(
                    color: Colors.white.withOpacity(0.65),
                    fontSize: 11.5,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0.3,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildControls() {
    final canGoPrevious = _currentIndex > 0;
    final canGoNext = _currentIndex < _activePlaylist.length - 1;
    final isShuffleEnabled = _globalAudioState.isShuffleEnabled;
    final repeatMode = _globalAudioState.repeatMode;
    final canUsePlaylistModes = _activePlaylist.isNotEmpty;
    final canTriggerPrevious =
        canGoPrevious ||
        isShuffleEnabled ||
        repeatMode == PlaybackRepeatMode.all;
    final canTriggerNext =
        canGoNext ||
        isShuffleEnabled ||
        repeatMode == PlaybackRepeatMode.all ||
        _globalAudioState.isAutoplayEnabled;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          // 1. Tactile Shuffle Pod
          _buildTactileControlPod(
            size: 42,
            isActive: isShuffleEnabled,
            onTap: canUsePlaylistModes
                ? () {
                    _globalAudioState.toggleShuffle();
                    setState(() {});
                  }
                : null,
            child: RiveShuffleButton(
              isEnabled: isShuffleEnabled,
              size: 23,
              onTap: canUsePlaylistModes
                  ? () {
                      _globalAudioState.toggleShuffle();
                      setState(() {});
                    }
                  : null,
            ),
          ),

          // 2. Tactile Previous Pod
          _buildTactileControlPod(
            size: 48,
            onTap: canTriggerPrevious ? _playPrevious : null,
            child: Icon(
              Icons.skip_previous_rounded,
              color: canTriggerPrevious ? Colors.white : Colors.white24,
              size: 28,
            ),
          ),

          // 3. Center Showstopper Liquid Glass & Neon Breathing Play/Pause Button
          AnimatedContainer(
            duration: const Duration(milliseconds: 350),
            curve: Curves.easeOutCubic,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF00E5FF).withOpacity(_isPlaying ? 0.45 : 0.15),
                  blurRadius: _isPlaying ? 36 : 14,
                  spreadRadius: _isPlaying ? 5 : 1,
                ),
                BoxShadow(
                  color: const Color(0xFF6C63FF).withOpacity(_isPlaying ? 0.40 : 0.12),
                  blurRadius: _isPlaying ? 24 : 10,
                  spreadRadius: 2,
                ),
              ],
            ),
            child: RivePlayPauseButton(
              isPlaying: _isPlaying,
              onTap: () {
                if (_isPlaying) {
                  _audioService.pause();
                } else {
                  _audioService.resume();
                }
              },
              size: 78,
              iconSize: 34,
              backgroundGradient: const LinearGradient(
                colors: [
                  Color(0xFF00E5FF),
                  Color(0xFF6C63FF),
                  Color(0xFF8B82FF),
                ],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              progress: _duration.inMilliseconds > 0
                  ? (_position.inMilliseconds / _duration.inMilliseconds).clamp(0.0, 1.0)
                  : 0.0,
              showProgressRing: true,
            ),
          ),

          // 4. Tactile Next Pod
          _buildTactileControlPod(
            size: 48,
            onTap: canTriggerNext ? _playNext : null,
            child: Icon(
              Icons.skip_next_rounded,
              color: canTriggerNext ? Colors.white : Colors.white24,
              size: 28,
            ),
          ),

          // 5. Tactile Repeat Pod
          _buildTactileControlPod(
            size: 42,
            isActive: repeatMode != PlaybackRepeatMode.off,
            onTap: canUsePlaylistModes
                ? () {
                    _globalAudioState.cycleRepeatMode();
                    setState(() {});
                  }
                : null,
            child: RiveRepeatButton(
              repeatMode: repeatMode,
              size: 23,
              onTap: canUsePlaylistModes
                  ? () {
                      _globalAudioState.cycleRepeatMode();
                      setState(() {});
                    }
                  : null,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTactileControlPod({
    required double size,
    required Widget child,
    VoidCallback? onTap,
    bool isActive = false,
  }) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Colors.white.withOpacity(isActive ? 0.16 : 0.08),
            Colors.white.withOpacity(isActive ? 0.07 : 0.03),
          ],
        ),
        border: Border.all(
          color: isActive
              ? const Color(0xFF00E5FF).withOpacity(0.55)
              : Colors.white.withOpacity(0.12),
          width: 1.1,
        ),
        boxShadow: [
          if (isActive)
            BoxShadow(
              color: const Color(0xFF00E5FF).withOpacity(0.28),
              blurRadius: 12,
              offset: const Offset(0, 2),
            )
          else
            BoxShadow(
              color: Colors.black.withOpacity(0.25),
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          customBorder: const CircleBorder(),
          splashColor: Colors.white.withOpacity(0.15),
          highlightColor: Colors.white.withOpacity(0.08),
          child: Center(child: child),
        ),
      ),
    );
  }

  Widget _buildBottomActionBar() {
    return PlayerBottomActionBar(
      isLiked: _isFavorite,
      likeCount: _likeCount,
      commentCount: _commentCount,
      onLikePressed: _toggleLikeSong,
      onCommentPressed: _openComments,
      onDownloadPressed: _downloadCurrentSong,
      onSharePressed: _shareSong,
      onMorePressed: _showMoreOptions,
    );
  }

  String _formatDuration(Duration duration) {
    final minutes = duration.inMinutes.remainder(60).toString().padLeft(2, '0');
    final seconds = duration.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }
}

/// Custom Slider Track Shape with Neon Cyan-Indigo-Violet Gradient
class NeonGradientSliderTrackShape extends RoundedRectSliderTrackShape {
  const NeonGradientSliderTrackShape();

  @override
  void paint(
    PaintingContext context,
    Offset offset, {
    required RenderBox parentBox,
    required SliderThemeData sliderTheme,
    required Animation<double> enableAnimation,
    required TextDirection textDirection,
    required Offset thumbCenter,
    Offset? secondaryOffset,
    bool isDiscrete = false,
    bool isEnabled = false,
    double additionalActiveTrackHeight = 1.0,
  }) {
    if (sliderTheme.trackHeight == null || sliderTheme.trackHeight! <= 0) {
      return;
    }

    final Rect trackRect = getPreferredRect(
      parentBox: parentBox,
      offset: offset,
      sliderTheme: sliderTheme,
      isEnabled: isEnabled,
      isDiscrete: isDiscrete,
    );

    final trackRadius = Radius.circular(trackRect.height / 2);
    final activeRect = Rect.fromLTRB(
      trackRect.left,
      trackRect.top - (additionalActiveTrackHeight / 2),
      thumbCenter.dx,
      trackRect.bottom + (additionalActiveTrackHeight / 2),
    );

    final canvas = context.canvas;

    // 1. Inactive Track (soft frosted glass line)
    final Paint inactivePaint = Paint()
      ..color = Colors.white.withOpacity(0.12);
    canvas.drawRRect(
      RRect.fromRectAndRadius(trackRect, trackRadius),
      inactivePaint,
    );

    // 2. Active Track with Electric Cyan to Violet Neon Gradient
    if (activeRect.width > 0) {
      final Paint activePaint = Paint()
        ..shader = const LinearGradient(
          colors: [
            Color(0xFF00E5FF), // Electric Cyan
            Color(0xFF6C63FF), // Neon Indigo
            Color(0xFF9D4EDD), // Vivid Violet
          ],
        ).createShader(activeRect);

      // Ambient neon glow along active track
      final Paint glowPaint = Paint()
        ..shader = activePaint.shader
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4.0);
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          activeRect,
          Radius.circular(activeRect.height / 2),
        ),
        glowPaint,
      );

      // Core crisp gradient line
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          activeRect,
          Radius.circular(activeRect.height / 2),
        ),
        activePaint,
      );
    }
  }
}

/// Custom Slider Thumb Shape with Glowing Neon Pearl Effect
class NeonGlowThumbShape extends SliderComponentShape {
  final double radius;

  const NeonGlowThumbShape({this.radius = 6.5});

  @override
  Size getPreferredSize(bool isEnabled, bool isDiscrete) {
    return Size.fromRadius(radius + 8);
  }

  @override
  void paint(
    PaintingContext context,
    Offset center, {
    required Animation<double> activationAnimation,
    required Animation<double> enableAnimation,
    required bool isDiscrete,
    required TextPainter labelPainter,
    required RenderBox parentBox,
    required SliderThemeData sliderTheme,
    required TextDirection textDirection,
    required double value,
    required double textScaleFactor,
    required Size sizeWithOverflow,
  }) {
    final canvas = context.canvas;

    // 1. Outer ambient cyan glow halo
    final glowPaint = Paint()
      ..color = const Color(0xFF00E5FF).withOpacity(0.55)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8);
    canvas.drawCircle(center, radius + 4, glowPaint);

    // 2. Cyan neon ring
    final ringPaint = Paint()
      ..color = const Color(0xFF00E5FF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0;
    canvas.drawCircle(center, radius + 1, ringPaint);

    // 3. Crisp white pearl center
    final corePaint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;
    canvas.drawCircle(center, radius, corePaint);
  }
}
