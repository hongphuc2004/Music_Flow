import 'dart:async';
import 'package:flutter/material.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/services/language_service.dart';
import '../../../data/services/notification_api_service.dart';
import '../../widgets/notification_bell_button.dart';
import '../../widgets/notifications_sheet.dart';
import 'home_shared.dart';

class HomeTopBar extends StatefulWidget {
  final String displayName;
  final VoidCallback? onSearchTap;

  const HomeTopBar({super.key, required this.displayName, this.onSearchTap});

  @override
  State<HomeTopBar> createState() => _HomeTopBarState();
}

class _HomeTopBarState extends State<HomeTopBar> {
  @override
  void initState() {
    super.initState();
    NotificationApiService.fetchUnreadCount();
  }

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    final now = TimeOfDay.now();
    final greeting = now.hour < 12
        ? l.text('Chào buổi sáng', 'Good morning')
        : now.hour < 18
        ? l.text('Chào buổi chiều', 'Good afternoon')
        : l.text('Chào buổi tối', 'Good evening');

    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: HomePalette.primary.withValues(alpha: 0.12),
              shape: BoxShape.circle,
            ),
            child: Image.asset(
              'assets/images/logo.png',
              width: 26,
              height: 26,
              errorBuilder: (_, __, ___) => const Icon(
                Icons.music_note,
                color: HomePalette.primary,
                size: 26,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  greeting,
                  style: TextStyle(
                    color: HomePalette.textSecondary(context),
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  widget.displayName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: HomePalette.textPrimary(context),
                    fontSize: 23,
                    fontWeight: FontWeight.w900,
                    letterSpacing: -0.5,
                  ),
                ),
              ],
            ),
          ),
          ValueListenableBuilder<int>(
            valueListenable: NotificationApiService.unreadCountNotifier,
            builder: (context, unreadCount, _) {
              return NotificationBellButton(
                hasUnread: unreadCount > 0,
                unreadCount: unreadCount,
                onTap: () {
                  NotificationsSheet.show(context);
                },
              );
            },
          ),
          const SizedBox(width: 8),
          Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: widget.onSearchTap,
              borderRadius: BorderRadius.circular(16),
              child: Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.04)
                      : Colors.black.withValues(alpha: 0.03),
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: isDark
                        ? Colors.white.withValues(alpha: 0.06)
                        : Colors.black.withValues(alpha: 0.04),
                  ),
                ),
                child: Icon(
                  Icons.search_rounded,
                  color: HomePalette.textPrimary(context),
                  size: 20,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class HomeMoodFilter extends StatelessWidget {
  final String selectedMood;
  final ValueChanged<String> onMoodChanged;

  const HomeMoodFilter({
    super.key,
    required this.selectedMood,
    required this.onMoodChanged,
  });

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    final moods = [
      ('🎯 Tất cả', Icons.grid_view_rounded, l.text('Tất cả', 'All')),
      ('🌿 Thư giãn', Icons.spa_outlined, l.text('Thư giãn', 'Chill')),
      (
        '🔥 Sôi động',
        Icons.local_fire_department_outlined,
        l.text('Sôi động', 'Hype'),
      ),
      ('⚡ Tập trung', Icons.headphones_rounded, l.text('Tập trung', 'Focus')),
      ('🎸 Mộc mạc', Icons.music_note_outlined, l.text('Mộc mạc', 'Acoustic')),
      ('💤 Ngủ ngon', Icons.bedtime_outlined, l.text('Ngủ ngon', 'Sleep')),
    ];
    final dark = Theme.of(context).brightness == Brightness.dark;
    final selectedText = dark ? AppColors.darkBackground : Colors.white;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        spacing: 8,
        children: [
          for (final (key, icon, label) in moods)
            ChoiceChip(
              selected: key == selectedMood,
              showCheckmark: false,
              selectedColor: dark
                  ? const Color(0xffd8d4ff)
                  : const Color(0xff5146cf),
              backgroundColor: HomePalette.card(context),
              side: BorderSide.none,
              shape: const StadiumBorder(),
              avatar: Icon(
                icon,
                size: 17,
                color: key == selectedMood
                    ? selectedText
                    : HomePalette.textSecondary(context),
              ),
              label: Text(
                label,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                  color: key == selectedMood
                      ? selectedText
                      : HomePalette.textPrimary(context),
                ),
              ),
              onSelected: (_) => onMoodChanged(key),
            ),
        ],
      ),
    );
  }
}

class HomeHeroCarousel extends StatefulWidget {
  final List<Song> recommendedSongs;
  final ValueChanged<Song> onPlaySong;
  final VoidCallback? onPlayRecommended;

  const HomeHeroCarousel({
    super.key,
    required this.recommendedSongs,
    required this.onPlaySong,
    required this.onPlayRecommended,
  });

  @override
  State<HomeHeroCarousel> createState() => _HomeHeroCarouselState();
}

class _HomeHeroCarouselState extends State<HomeHeroCarousel> {
  late PageController _pageController;
  int _currentPage = 0;
  Timer? _autoPlayTimer;

  @override
  void initState() {
    super.initState();
    _pageController = PageController(keepPage: false);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncAutoPlay();
  }

  @override
  void didUpdateWidget(HomeHeroCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.recommendedSongs.length != widget.recommendedSongs.length) {
      _syncAutoPlay();
    }
  }

  @override
  void dispose() {
    _stopAutoPlay();
    _pageController.dispose();
    super.dispose();
  }

  void _syncAutoPlay() {
    _stopAutoPlay();
    if (!TickerMode.of(context) ||
        MediaQuery.disableAnimationsOf(context) ||
        widget.recommendedSongs.length <= 1) {
      return;
    }
    _autoPlayTimer = Timer.periodic(const Duration(seconds: 5), (timer) {
      if (!_pageController.hasClients ||
          _pageController.position.isScrollingNotifier.value) {
        return;
      }
      int nextPage = _currentPage + 1;
      if (nextPage >= widget.recommendedSongs.length || nextPage >= 4) {
        nextPage = 0;
      }
      _pageController.animateToPage(
        nextPage,
        duration: const Duration(milliseconds: 600),
        curve: Curves.easeInOutCubic,
      );
    });
  }

  void _stopAutoPlay() {
    _autoPlayTimer?.cancel();
  }

  @override
  Widget build(BuildContext context) {
    final songsToShow = widget.recommendedSongs.take(4).toList();
    if (songsToShow.isEmpty) return const SizedBox.shrink();

    return Column(
      children: [
        SizedBox(
          height:
              224 +
              (MediaQuery.textScalerOf(context).scale(16) - 16).clamp(
                    0.0,
                    16.0,
                  ) *
                  5,
          child: PageView.builder(
            controller: _pageController,
            onPageChanged: (page) {
              setState(() {
                _currentPage = page;
              });
            },
            itemCount: songsToShow.length,
            itemBuilder: (context, index) {
              final song = songsToShow[index];
              return AnimatedBuilder(
                animation: _pageController,
                builder: (context, child) {
                  double value = 1.0;
                  if (_pageController.position.haveDimensions) {
                    value = (_pageController.page ?? 0) - index;
                    value = (1 - (value.abs() * 0.08)).clamp(0.0, 1.0);
                  } else {
                    value = index == 0 ? 1.0 : 0.92;
                  }
                  return Transform.scale(scale: value, child: child);
                },
                child: _HeroCard(
                  song: song,
                  onPlaySong: widget.onPlaySong,
                  onPlayRecommended: widget.onPlayRecommended,
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: List.generate(
            songsToShow.length,
            (index) => AnimatedContainer(
              duration: const Duration(milliseconds: 300),
              margin: const EdgeInsets.symmetric(horizontal: 4),
              width: _currentPage == index ? 18 : 6,
              height: 6,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(3),
                gradient: _currentPage == index
                    ? const LinearGradient(
                        colors: [HomePalette.primary, HomePalette.secondary],
                      )
                    : null,
                color: _currentPage == index
                    ? null
                    : Theme.of(context).disabledColor.withValues(alpha: 0.3),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _HeroCard extends StatelessWidget {
  final Song song;
  final ValueChanged<Song> onPlaySong;
  final VoidCallback? onPlayRecommended;

  const _HeroCard({
    required this.song,
    required this.onPlaySong,
    required this.onPlayRecommended,
  });

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    return ClipRRect(
      borderRadius: BorderRadius.circular(26),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final diameter = (constraints.maxWidth * .52).clamp(148.0, 270.0);
          return Stack(
            fit: StackFit.expand,
            children: [
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomLeft,
                    end: Alignment.topRight,
                    colors: [
                      Color(0xff161138),
                      Color(0xff45378c),
                      Color(0xff4bbacb),
                    ],
                  ),
                ),
              ),
              Positioned(
                right: -diameter * .12,
                top: (constraints.maxHeight - diameter) / 2,
                child: Container(
                  width: diameter,
                  height: diameter,
                  padding: const EdgeInsets.all(9),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white38),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black26,
                        blurRadius: 24,
                        offset: Offset(-4, 10),
                      ),
                    ],
                  ),
                  child: ClipOval(
                    child: HomeArtwork(
                      imageUrl: song.imageUrl,
                      size: diameter,
                      borderRadius: 0,
                      iconSize: 46,
                    ),
                  ),
                ),
              ),
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      Color(0xb3120c37),
                      Color(0x88120c37),
                      Colors.transparent,
                    ],
                    stops: [0, .46, .72],
                  ),
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(20, 18, diameter * .44, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(
                        children: [
                          const Icon(
                            Icons.graphic_eq_rounded,
                            color: Color(0xff86f5ed),
                            size: 18,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            l.text('DÀNH CHO BẠN', 'FOR YOU'),
                            style: const TextStyle(
                              color: Color(0xffb4faf3),
                              fontWeight: FontWeight.w800,
                              fontSize: 11,
                              letterSpacing: 1.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Spacer(),
                    Text(
                      song.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w900,
                        fontSize: 25,
                        height: 1.1,
                        letterSpacing: -.6,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      song.artists.join(', '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Color(0xffe1def6),
                        fontSize: 14,
                      ),
                    ),
                    const Spacer(),
                    Row(
                      children: [
                        Flexible(
                          child: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: Colors.white,
                              foregroundColor: AppColors.darkBackground,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                            ),
                            onPressed: () => onPlaySong(song),
                            icon: const Icon(
                              Icons.play_arrow_rounded,
                              size: 22,
                            ),
                            label: FittedBox(
                              child: Text(l.text('Phát', 'Play'), maxLines: 1),
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        IconButton.filledTonal(
                          tooltip: l.text(
                            'Phát tất cả gợi ý',
                            'Play all picks',
                          ),
                          style: IconButton.styleFrom(
                            backgroundColor: Colors.white24,
                            foregroundColor: Colors.white,
                          ),
                          onPressed: onPlayRecommended,
                          icon: const Icon(Icons.playlist_play_rounded),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class HomeQuickActions extends StatelessWidget {
  final Song? featuredSong;
  final int playlistCount;
  final int recommendedCount;
  final VoidCallback? onPlayFeatured;
  final VoidCallback? onOpenPlaylists;
  final VoidCallback? onPlayRecommended;

  const HomeQuickActions({
    super.key,
    required this.featuredSong,
    required this.playlistCount,
    required this.recommendedCount,
    required this.onPlayFeatured,
    required this.onOpenPlaylists,
    required this.onPlayRecommended,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: _QuickActionCard(
            icon: Icons.play_circle_fill_rounded,
            title: LanguageService().text('Phát nhanh', 'Quick Play'),
            subtitle: LanguageService().text('AI chọn lọc', 'AI curated'),
            color: HomePalette.primary,
            onTap: featuredSong == null ? null : onPlayFeatured,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _QuickActionCard(
            icon: Icons.library_music_rounded,
            title: LanguageService().text('Danh sách phát', 'Playlists'),
            subtitle: LanguageService().text(
              '$playlistCount tuyển tập',
              '$playlistCount collections',
            ),
            color: HomePalette.secondary,
            onTap: playlistCount == 0 ? null : onOpenPlaylists,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _QuickActionCard(
            icon: Icons.auto_awesome_motion_rounded,
            title: LanguageService().text('Gợi ý chọn lọc', 'Curated Picks'),
            subtitle: LanguageService().text(
              '$recommendedCount bài',
              '$recommendedCount songs',
            ),
            color: const Color(0xFFFF8A5B),
            onTap: recommendedCount == 0 ? null : onPlayRecommended,
          ),
        ),
      ],
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Color color;
  final VoidCallback? onTap;

  const _QuickActionCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(22),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: isDark
                ? Colors.white.withValues(alpha: 0.03)
                : Colors.black.withValues(alpha: 0.02),
            borderRadius: BorderRadius.circular(22),
            border: Border.all(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.06)
                  : Colors.black.withValues(alpha: 0.04),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: color, size: 20),
              ),
              const SizedBox(height: 12),
              Text(
                title,
                style: TextStyle(
                  color: HomePalette.textPrimary(context),
                  fontSize: 13,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: TextStyle(
                  color: HomePalette.textSecondary(context),
                  fontSize: 11,
                  fontWeight: FontWeight.w500,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class HomeAiDjBanner extends StatelessWidget {
  final VoidCallback onTap;
  final VoidCallback? onVoiceTap;

  const HomeAiDjBanner({super.key, required this.onTap, this.onVoiceTap});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(24),
        child: Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            gradient: LinearGradient(
              colors: isDark
                  ? [
                      const Color(0xFF6C63FF).withValues(alpha: 0.85),
                      const Color(0xFF00BCD4).withValues(alpha: 0.75),
                      const Color(0xFFFF8A5B).withValues(alpha: 0.65),
                    ]
                  : [
                      const Color(0xFF6C63FF).withValues(alpha: 0.15),
                      const Color(0xFF00BCD4).withValues(alpha: 0.12),
                      const Color(0xFFFF8A5B).withValues(alpha: 0.10),
                    ],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            border: Border.all(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.12)
                  : const Color(0xFF6C63FF).withValues(alpha: 0.15),
            ),
            boxShadow: isDark
                ? [
                    BoxShadow(
                      color: const Color(0xFF6C63FF).withValues(alpha: 0.25),
                      blurRadius: 20,
                      offset: const Offset(0, 8),
                    ),
                  ]
                : [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.05),
                      blurRadius: 12,
                      offset: const Offset(0, 6),
                    ),
                  ],
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: isDark
                                ? Colors.white.withValues(alpha: 0.15)
                                : const Color(
                                    0xFF6C63FF,
                                  ).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.auto_awesome,
                                size: 12,
                                color: isDark
                                    ? Colors.white
                                    : const Color(0xFF6C63FF),
                              ),
                              const SizedBox(width: 4),
                              Text(
                                LanguageService().text(
                                  'TRỢ LÝ AI DJ',
                                  'AI DJ ASSISTANT',
                                ),
                                style: TextStyle(
                                  color: isDark
                                      ? Colors.white
                                      : const Color(0xFF6C63FF),
                                  fontSize: 9,
                                  fontWeight: FontWeight.w900,
                                  letterSpacing: 0.5,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      LanguageService().text(
                        'Tạo danh sách phát theo cảm xúc cùng Gemini AI',
                        'Create mood-based playlists with Gemini AI',
                      ),
                      style: TextStyle(
                        color: isDark ? Colors.white : const Color(0xFF1A202C),
                        fontSize: 16,
                        fontWeight: FontWeight.w900,
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      LanguageService().text(
                        'Nói chuyện hoặc dùng giọng nói để nhận danh sách nhạc ngay!',
                        'Chat or use voice to get an instant playlist!',
                      ),
                      style: TextStyle(
                        color: isDark
                            ? Colors.white.withValues(alpha: 0.8)
                            : const Color(0xFF4A5568),
                        fontSize: 12,
                        height: 1.3,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              if (onVoiceTap != null)
                InkWell(
                  onTap: onVoiceTap,
                  borderRadius: BorderRadius.circular(24),
                  child: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: AppColors.secondary.withValues(alpha: 0.2),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: AppColors.secondary.withValues(alpha: 0.5),
                      ),
                    ),
                    child: const Icon(
                      Icons.mic_rounded,
                      color: AppColors.secondary,
                      size: 22,
                    ),
                  ),
                ),
              const SizedBox(width: 8),
              Container(
                width: 44,
                height: 44,
                decoration: const BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  boxShadow: [BoxShadow(color: Colors.black12, blurRadius: 8)],
                ),
                child: Icon(
                  Icons.chat_bubble_outline_rounded,
                  color: HomePalette.primary,
                  size: 22,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
