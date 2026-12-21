import '../../core/services/language_service.dart';
import 'music_motion.dart';
import 'package:flutter/material.dart';
import 'package:musicflow_app/core/theme/app_theme.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/screens/player/player_screen.dart';
import 'rive/rive_play_pause_button.dart';
import 'rive/rive_audio_visualizer.dart';
import 'package:musicflow_app/presentation/widgets/premium_badge.dart';

class MiniPlayer extends StatefulWidget {
  static const double barHeight = 76;
  final bool isPlaying;
  final String songTitle;
  final String artist;
  final String? albumArt;
  final Song? song;
  final double progress;
  final Duration currentPosition;
  final Duration totalDuration;
  final VoidCallback onPlayPause;
  final VoidCallback? onNext;
  final VoidCallback? onPrevious;
  final VoidCallback? onClose;
  // Playlist support
  final List<Song> playlist;
  final int currentIndex;
  final Function(int)? onPlaylistItemTap;

  const MiniPlayer({
    super.key,
    required this.isPlaying,
    required this.songTitle,
    required this.artist,
    this.albumArt,
    this.song,
    this.progress = 0.0,
    this.currentPosition = Duration.zero,
    this.totalDuration = const Duration(minutes: 3, seconds: 30),
    required this.onPlayPause,
    this.onNext,
    this.onPrevious,
    this.onClose,
    this.playlist = const [],
    this.currentIndex = 0,
    this.onPlaylistItemTap,
  });

  @override
  State<MiniPlayer> createState() => _MiniPlayerState();
}

class _MiniPlayerState extends State<MiniPlayer>
    with SingleTickerProviderStateMixin {
  late AnimationController _animController;
  late Animation<double> _scaleAnim;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: AppDurations.hover,
    );
    _scaleAnim = Tween<double>(begin: 1.0, end: 0.96).animate(
      CurvedAnimation(parent: _animController, curve: Curves.easeInOut),
    );
  }

  @override
  void dispose() {
    _animController.dispose();
    super.dispose();
  }

  void _onTapDown(TapDownDetails details) {
    if (MediaQuery.disableAnimationsOf(context)) return;
    _animController.forward();
  }

  void _onTapUp(TapUpDetails details) {
    _animController.reverse();
  }

  void _onTapCancel() {
    _animController.reverse();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return AnimatedBuilder(
      animation: _scaleAnim,
      builder: (context, child) {
        return Transform.scale(scale: _scaleAnim.value, child: child);
      },
      child: Dismissible(
        key: const Key('mini_player'),
        direction: DismissDirection.horizontal,
        confirmDismiss: (direction) async {
          if (direction == DismissDirection.endToStart) {
            widget.onNext?.call();
            return false;
          } else {
            widget.onPrevious?.call();
            return false;
          }
        },
        background: _buildSwipeBackground(
          Icons.skip_previous_rounded,
          Alignment.centerLeft,
        ),
        secondaryBackground: _buildSwipeBackground(
          Icons.skip_next_rounded,
          Alignment.centerRight,
        ),
        child: GestureDetector(
          onTapDown: _onTapDown,
          onTapUp: _onTapUp,
          onTapCancel: _onTapCancel,
          onTap: () => _openFullPlayer(context),
          child: Container(
            height: MiniPlayer.barHeight - 8,
            margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: isDark
                    ? const [Color(0xff302755), Color(0xff19172e)]
                    : const [Color(0xffedeaff), Color(0xfff1f7ff)],
              ),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(
                color: AppColors.primary.withValues(alpha: .16),
              ),
            ),
            child: Column(
              children: [
                Expanded(
                  child: Row(
                    children: [
                      Stack(
                        children: [
                          _buildAlbumArt(),
                          if (widget.song?.isPremium == true)
                            const Positioned(
                              bottom: 0,
                              left: 0,
                              right: 0,
                              child: FittedBox(child: PremiumBadge()),
                            ),
                        ],
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: MediaQuery.withClampedTextScaling(
                          maxScaleFactor: 1.35,
                          child: TrackChange(
                            track: widget.song?.id ?? widget.songTitle,
                            child: _buildSongInfo(),
                          ),
                        ),
                      ),
                      _buildControls(),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(6, 0, 6, 5),
                  child: LinearProgressIndicator(
                    value: widget.progress.clamp(0.0, 1.0),
                    color: isDark ? AppColors.secondary : AppColors.primary,
                    backgroundColor: AppColors.primary.withValues(alpha: .18),
                    borderRadius: BorderRadius.circular(2),
                    minHeight: 3,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSwipeBackground(IconData icon, Alignment alignment) {
    return Container(
      margin: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.xs,
      ),
      decoration: BoxDecoration(
        color: AppColors.primary.withOpacity(0.15),
        borderRadius: AppRadius.mediumBorder,
      ),
      alignment: alignment,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      child: Icon(icon, color: AppColors.primary, size: 28),
    );
  }

  Widget _buildAlbumArt() {
    final songImageUrl = widget.song?.imageUrl.trim() ?? '';
    final albumArt = widget.albumArt?.trim() ?? '';

    return PlayerArtworkHero(
      url: songImageUrl,
      child: Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: [AppColors.primary, AppColors.secondary],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
          borderRadius: BorderRadius.circular(AppRadius.small),
          boxShadow: widget.isPlaying
              ? AppShadows.neonGlow(AppColors.primary)
              : null,
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(AppRadius.small),
          child: TrackChange(
            track: songImageUrl.isEmpty ? albumArt : songImageUrl,
            child: SizedBox.expand(
              child: _buildAlbumArtImage(songImageUrl, albumArt),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildAlbumArtImage(String songImageUrl, String albumArt) {
    if (songImageUrl.isNotEmpty) {
      return Image.network(
        songImageUrl,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => _buildAnimatedMusicIcon(),
      );
    }

    if (albumArt.isNotEmpty) {
      if (albumArt.startsWith('http://') || albumArt.startsWith('https://')) {
        return Image.network(
          albumArt,
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => _buildAnimatedMusicIcon(),
        );
      }

      return Image.asset(
        albumArt,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => _buildAnimatedMusicIcon(),
      );
    }

    return _buildAnimatedMusicIcon();
  }

  Widget _buildAnimatedMusicIcon() {
    return Center(
      child: AnimatedSwitcher(
        duration: const Duration(milliseconds: 300),
        child: widget.isPlaying
            ? const _PlayingWaveAnimation()
            : const Icon(Icons.music_note, color: Colors.white70, size: 20),
      ),
    );
  }

  Widget _buildSongInfo() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Flexible(
              child: Text(
                widget.songTitle,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontSize: 13,
                  fontWeight: FontWeight.bold,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        const SizedBox(height: 2),
        Row(
          children: [
            if (widget.isPlaying)
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: RiveAudioVisualizer(
                  isPlaying: widget.isPlaying,
                  width: 14,
                  height: 12,
                  barCount: 3,
                  barWidth: 2.2,
                  spacing: 1.5,
                  color: AppColors.secondary,
                ),
              ),
            Expanded(
              child: Text(
                widget.artist,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontSize: 11,
                  color: isDark
                      ? AppColors.darkTextSecondary
                      : AppColors.lightTextSecondary,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildControls() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: LanguageService().text('Bài trước', 'Previous track'),
          icon: Icon(
            Icons.skip_previous_rounded,
            color: isDark ? Colors.white : AppColors.lightTextPrimary,
            size: 24,
          ),
          onPressed: widget.onPrevious,
          padding: EdgeInsets.zero,
          constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
        ),
        const SizedBox(width: 4),
        Semantics(
          button: true,
          label: widget.isPlaying
              ? LanguageService().text('Tạm dừng', 'Pause')
              : LanguageService().text('Phát', 'Play'),
          child: RivePlayPauseButton(
            isPlaying: widget.isPlaying,
            onTap: widget.onPlayPause,
            size: 40,
            iconSize: 24,
          ),
        ),
        const SizedBox(width: 4),
        IconButton(
          tooltip: LanguageService().text('Bài sau', 'Next track'),
          icon: Icon(
            Icons.skip_next_rounded,
            color: isDark ? Colors.white : AppColors.lightTextPrimary,
            size: 24,
          ),
          onPressed: widget.onNext,
          padding: EdgeInsets.zero,
          constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
        ),
      ],
    );
  }

  void _openFullPlayer(BuildContext context) {
    if (widget.song == null) return;
    final reduced = MediaQuery.disableAnimationsOf(context);
    Navigator.push(
      context,
      PageRouteBuilder(
        pageBuilder: (context, animation, secondaryAnimation) => PlayerScreen(
          song: widget.song!,
          playlist: widget.playlist,
          currentIndex: widget.currentIndex,
          onSongChanged: widget.onPlaylistItemTap,
        ),
        transitionsBuilder: (context, animation, secondaryAnimation, child) {
          if (reduced) return child;
          final progress = animation.drive(
            CurveTween(curve: Curves.easeOutCubic),
          );
          return FadeTransition(
            opacity: progress,
            child: SlideTransition(
              position: Tween<Offset>(
                begin: const Offset(0, .12),
                end: Offset.zero,
              ).animate(progress),
              child: child,
            ),
          );
        },
        transitionDuration: reduced
            ? Duration.zero
            : AppDurations.pageTransition,
        reverseTransitionDuration: reduced
            ? Duration.zero
            : AppDurations.cardSlide,
      ),
    );
  }
}

class _PlayingWaveAnimation extends StatefulWidget {
  const _PlayingWaveAnimation();

  @override
  State<_PlayingWaveAnimation> createState() => _PlayingWaveAnimationState();
}

class _PlayingWaveAnimationState extends State<_PlayingWaveAnimation>
    with TickerProviderStateMixin {
  late List<AnimationController> _controllers;
  late List<Animation<double>> _animations;

  @override
  void initState() {
    super.initState();
    _controllers = List.generate(3, (index) {
      return AnimationController(
        vsync: this,
        duration: Duration(milliseconds: 350 + index * 100),
      )..repeat(reverse: true);
    });

    _animations = _controllers.map((controller) {
      return Tween<double>(
        begin: 0.3,
        end: 1.0,
      ).animate(CurvedAnimation(parent: controller, curve: Curves.easeInOut));
    }).toList();
  }

  @override
  void dispose() {
    for (var controller in _controllers) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(3, (index) {
        return AnimatedBuilder(
          animation: _animations[index],
          builder: (context, child) {
            return Container(
              width: 3.5,
              height: 14 * _animations[index].value,
              margin: const EdgeInsets.symmetric(horizontal: 1),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(2.0),
              ),
            );
          },
        );
      }),
    );
  }
}
