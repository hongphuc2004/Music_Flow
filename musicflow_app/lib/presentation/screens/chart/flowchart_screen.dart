import 'dart:async';
import 'package:flutter/material.dart';
import '../../../core/services/language_service.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/models/mv_model.dart';
import '../../../data/models/song_model.dart';
import '../../../data/services/mv_api_service.dart';
import '../../../data/services/song_api_service.dart';
import '../artist/artist_screen.dart';
import '../../widgets/song_options_menu.dart';

class FlowchartScreen extends StatefulWidget {
  final void Function(Song song)? onSongTap;
  final void Function(List<Song> songs, int startIndex)? onPlayWithQueue;
  final int refreshTrigger;

  const FlowchartScreen({
    super.key,
    this.onSongTap,
    this.onPlayWithQueue,
    this.refreshTrigger = 0,
  });

  @override
  State<FlowchartScreen> createState() => _FlowchartScreenState();
}

class _FlowchartScreenState extends State<FlowchartScreen> {
  static const List<String> _periods = ['today', 'week', 'month'];

  bool _isLoading = true;
  String? _error;
  String _selectedPeriod = 'week';
  int _selectedSection = 0; // 0: Songs, 1: Artists, 2: MVs
  RankingsDataResult? _data;
  Timer? _realtimeRefreshTimer;

  @override
  void initState() {
    super.initState();
    _loadRankingsData();
    _realtimeRefreshTimer = Timer.periodic(const Duration(minutes: 2), (_) {
      _loadRankingsData(showLoading: false);
    });
  }

  @override
  void dispose() {
    _realtimeRefreshTimer?.cancel();
    super.dispose();
  }

  @override
  void didUpdateWidget(covariant FlowchartScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.refreshTrigger != oldWidget.refreshTrigger) {
      _loadRankingsData(showLoading: false);
    }
  }

  Future<void> _loadRankingsData({bool showLoading = true}) async {
    if (showLoading) {
      setState(() {
        _isLoading = true;
        _error = null;
      });
    } else {
      setState(() => _error = null);
    }

    try {
      final result = await RankingsDataResult.fetch(
        period: _selectedPeriod,
        includeDiscoveryFallback: true,
      );
      if (!mounted) return;
      setState(() {
        _data = result;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _isLoading = false;
      });
    }
  }

  void _playSongAt(int index) {
    final items = _data?.songsInView ?? const <RankedSongItem>[];
    if (items.isEmpty) return;
    final queue = items.map((e) => e.song).toList();
    if (widget.onPlayWithQueue != null) {
      widget.onPlayWithQueue!(queue, index);
    } else if (widget.onSongTap != null) {
      widget.onSongTap!(queue[index]);
    }
  }

  String _formatCount(int value) {
    if (value >= 1000000) {
      return '${(value / 1000000).toStringAsFixed(1)}M';
    }
    if (value >= 1000) {
      return '${(value / 1000).toStringAsFixed(1)}K';
    }
    return '$value';
  }

  String _songMetricLabel(RankedSongItem item) {
    final tr = LanguageService().tr;
    if (item.periodPlayCount > 0) {
      return '${_formatCount(item.periodPlayCount)} ${tr('rankings.playsInPeriod')}';
    }
    final cumulative = item.cumulativePlayCount > 0
        ? item.cumulativePlayCount
        : item.song.playCount;
    if (cumulative > 0) {
      return '${_formatCount(cumulative)} ${tr('rankings.cumulativePlays')}';
    }
    if (item.song.likeCount > 0) {
      return '${_formatCount(item.song.likeCount)} ${tr('rankings.likes')}';
    }
    return tr('rankings.inCatalog');
  }

  String _artistMetricLabel(RankedArtist artist) {
    final tr = LanguageService().tr;
    if (_data?.hasPeriodArtistData == true && artist.periodPlayCount > 0) {
      return '${_formatCount(artist.periodPlayCount)} ${tr('rankings.playsInPeriod')}';
    }
    if (artist.cumulativePlayCount > 0) {
      return '${_formatCount(artist.cumulativePlayCount)} ${tr('rankings.cumulativePlays')}';
    }
    return '${artist.songCount} ${tr('rankings.songsCount')}';
  }

  String _mvMetricLabel(MvItem mv) {
    final tr = LanguageService().tr;
    if (_data?.hasPeriodMvData == true && mv.periodPlayCount > 0) {
      return '${_formatCount(mv.periodPlayCount)} ${tr('rankings.mvPlays')}';
    }
    if (mv.rankingSource == 'youtube' && mv.youtubeViewCount != null) {
      final yt = '${_formatCount(mv.youtubeViewCount!)} ${tr('rankings.youtubeViews')}';
      return mv.playCount > 0
          ? '$yt • ${_formatCount(mv.playCount)} ${tr('rankings.mvPlays')}'
          : yt;
    }
    if (mv.playCount > 0) {
      return '${_formatCount(mv.playCount)} ${tr('rankings.mvPlays')}';
    }
    return tr('rankings.newOnMusicFlow');
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tr = LanguageService().tr;
    final songs = _data?.songsInView ?? const <RankedSongItem>[];
    final artists = _data?.artistsInView ?? const <RankedArtist>[];
    final mvs = _data?.mvsInView ?? const <MvItem>[];

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => _loadRankingsData(showLoading: false),
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.md,
                    AppSpacing.md,
                    AppSpacing.md,
                    AppSpacing.sm,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  tr('rankings.title'),
                                  style: TextStyle(
                                    fontSize: 24,
                                    fontWeight: FontWeight.w900,
                                    color: isDark
                                        ? Colors.white
                                        : AppColors.lightTextPrimary,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  tr('rankings.subtitle'),
                                  style: TextStyle(
                                    fontSize: 13,
                                    color: isDark
                                        ? AppColors.darkTextSecondary
                                        : AppColors.lightTextSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (_selectedSection == 0 && songs.isNotEmpty)
                            ElevatedButton.icon(
                              onPressed: () => _playSongAt(0),
                              icon: const Icon(Icons.play_arrow_rounded, size: 18),
                              label: Text(tr('rankings.playAll')),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF06B6D4),
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 10,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(20),
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      // Period selector
                      Row(
                        children: _periods.map((period) {
                          final active = _selectedPeriod == period;
                          final label = period == 'today'
                              ? tr('rankings.today')
                              : period == 'week'
                                  ? tr('rankings.week')
                                  : tr('rankings.month');
                          return Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: Text(label),
                              selected: active,
                              onSelected: (_) {
                                if (_selectedPeriod == period) return;
                                setState(() => _selectedPeriod = period);
                                _loadRankingsData();
                              },
                              selectedColor: const Color(0xFF06B6D4),
                              labelStyle: TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 12.5,
                                color: active
                                    ? Colors.white
                                    : (isDark
                                        ? AppColors.darkTextSecondary
                                        : AppColors.lightTextSecondary),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 10),
                      // Category tabs: Songs / Artists / MVs
                      Row(
                        children: [
                          _buildSectionPill(
                            index: 0,
                            label: '${tr('rankings.songsTab')} (${songs.length})',
                            isDark: isDark,
                          ),
                          const SizedBox(width: 8),
                          _buildSectionPill(
                            index: 1,
                            label:
                                '${tr('rankings.artistsTab')} (${artists.length})',
                            isDark: isDark,
                          ),
                          const SizedBox(width: 8),
                          _buildSectionPill(
                            index: 2,
                            label: '${tr('rankings.mvsTab')} (${mvs.length})',
                            isDark: isDark,
                          ),
                        ],
                      ),
                      if (!_isLoading &&
                          _data?.isUsingDiscoveryFallback == true) ...[
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xFF06B6D4)
                                .withValues(alpha: isDark ? 0.14 : 0.1),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: const Color(0xFF38BDF8)
                                  .withValues(alpha: 0.35),
                            ),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.info_outline_rounded,
                                color: Color(0xFF38BDF8),
                                size: 18,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  tr('rankings.fallbackNotice'),
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: isDark
                                        ? Colors.white.withValues(alpha: 0.85)
                                        : AppColors.lightTextPrimary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              if (_isLoading)
                const SliverFillRemaining(
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (_error != null)
                SliverFillRemaining(
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            _error ?? tr('rankings.loadError'),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 12),
                          ElevatedButton(
                            onPressed: _loadRankingsData,
                            child: Text(tr('rankings.retry')),
                          ),
                        ],
                      ),
                    ),
                  ),
                )
              else if (_selectedSection == 0)
                _buildSongsSliver(songs, isDark, tr)
              else if (_selectedSection == 1)
                _buildArtistsSliver(artists, isDark, tr)
              else
                _buildMvsSliver(mvs, isDark, tr),
              const SliverToBoxAdapter(child: SizedBox(height: 120)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSectionPill({
    required int index,
    required String label,
    required bool isDark,
  }) {
    final active = _selectedSection == index;
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () => setState(() => _selectedSection = index),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            color: active
                ? AppColors.primary.withValues(alpha: 0.22)
                : (isDark ? const Color(0xFF1B233D) : Colors.white),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: active
                  ? AppColors.primary
                  : (isDark ? AppColors.darkBorder : AppColors.lightBorder),
            ),
          ),
          child: Text(
            label,
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 12.5,
              color: active
                  ? (isDark ? Colors.white : AppColors.primary)
                  : (isDark
                      ? AppColors.darkTextSecondary
                      : AppColors.lightTextSecondary),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSongsSliver(
    List<RankedSongItem> songs,
    bool isDark,
    String Function(String) tr,
  ) {
    if (songs.isEmpty) {
      return SliverFillRemaining(
        child: Center(child: Text(tr('rankings.emptySongs'))),
      );
    }
    return SliverList(
      delegate: SliverChildBuilderDelegate(
        (context, index) {
          final item = songs[index];
          final song = item.song;
          final rank = item.rank;
          final rankColor = rank == 1
              ? const Color(0xFFF59E0B)
              : rank == 2
                  ? const Color(0xFF94A3B8)
                  : rank == 3
                      ? const Color(0xFFF97316)
                      : (isDark
                          ? AppColors.darkTextSecondary
                          : AppColors.lightTextSecondary);

          return ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: 4,
            ),
            leading: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 28,
                  child: Text(
                    rank < 10 ? '0$rank' : '$rank',
                    style: TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 15,
                      color: rankColor,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: song.imageUrl.isNotEmpty
                      ? Image.network(
                          song.imageUrl,
                          width: 50,
                          height: 50,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) =>
                              const Icon(Icons.music_note_rounded, size: 32),
                        )
                      : const Icon(Icons.music_note_rounded, size: 32),
                ),
              ],
            ),
            title: Text(
              song.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontWeight: FontWeight.w700,
                color: isDark ? Colors.white : AppColors.lightTextPrimary,
              ),
            ),
            subtitle: Text(
              '${song.artists.join(', ')} • ${_songMetricLabel(item)}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.lightTextSecondary,
              ),
            ),
            trailing: SongOptionsMenu(song: song),
            onTap: () => _playSongAt(index),
          );
        },
        childCount: songs.length,
      ),
    );
  }

  Widget _buildArtistsSliver(
    List<RankedArtist> artists,
    bool isDark,
    String Function(String) tr,
  ) {
    if (artists.isEmpty) {
      return SliverFillRemaining(
        child: Center(child: Text(tr('rankings.emptyArtists'))),
      );
    }
    return SliverList(
      delegate: SliverChildBuilderDelegate(
        (context, index) {
          final artist = artists[index];
          final rank = index + 1;
          return ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: 6,
            ),
            leading: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 28,
                  child: Text(
                    rank < 10 ? '0$rank' : '$rank',
                    style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 15,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                CircleAvatar(
                  radius: 25,
                  backgroundImage: artist.avatar.isNotEmpty
                      ? NetworkImage(artist.avatar)
                      : null,
                  child: artist.avatar.isEmpty
                      ? const Icon(Icons.person_rounded)
                      : null,
                ),
              ],
            ),
            title: Text(
              artist.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(
              _artistMetricLabel(artist),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.lightTextSecondary,
              ),
            ),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => ArtistScreen(
                    artistName: artist.name,
                    onSongTap: widget.onSongTap,
                    onPlayAll: (list, {startIndex = 0}) =>
                        widget.onPlayWithQueue?.call(list, startIndex),
                  ),
                ),
              );
            },
          );
        },
        childCount: artists.length,
      ),
    );
  }

  Widget _buildMvsSliver(
    List<MvItem> mvs,
    bool isDark,
    String Function(String) tr,
  ) {
    if (mvs.isEmpty) {
      return SliverFillRemaining(
        child: Center(child: Text(tr('rankings.emptyMvs'))),
      );
    }
    return SliverList(
      delegate: SliverChildBuilderDelegate(
        (context, index) {
          final mv = mvs[index];
          final rank = index + 1;
          return ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: 6,
            ),
            leading: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 28,
                  child: Text(
                    rank < 10 ? '0$rank' : '$rank',
                    style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 15,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: SizedBox(
                    width: 84,
                    height: 48,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        if (mv.resolvedThumbnail.isNotEmpty)
                          Image.network(
                            mv.resolvedThumbnail,
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => Container(
                              color: Colors.black26,
                              child: const Icon(Icons.music_video_rounded),
                            ),
                          )
                        else
                          Container(
                            color: Colors.black26,
                            child: const Icon(Icons.music_video_rounded),
                          ),
                        const Center(
                          child: Icon(
                            Icons.play_circle_fill_rounded,
                            color: Colors.white,
                            size: 24,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            title: Text(
              mv.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(
              '${mv.artistNames} • ${_mvMetricLabel(mv)}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.lightTextSecondary,
              ),
            ),
            onTap: () => MvApiService.showMvSheet(
              context,
              mv,
              onPlaySong: widget.onSongTap,
              onPlayCountUpdated: (nextCount) {
                if (!mounted) return;
                setState(() {
                  final list = _data?.mvsInView;
                  if (list != null && index < list.length) {
                    list[index] = MvItem(
                      id: mv.id,
                      title: mv.title,
                      slug: mv.slug,
                      youtubeId: mv.youtubeId,
                      thumbnail: mv.thumbnail,
                      artists: mv.artists,
                      song: mv.song,
                      playCount: nextCount,
                      periodPlayCount: mv.periodPlayCount + 1,
                      youtubeViewCount: mv.youtubeViewCount,
                      rankingSource: mv.rankingSource,
                      rank: mv.rank,
                      trend: mv.trend,
                    );
                  }
                });
              },
            ),
          );
        },
        childCount: mvs.length,
      ),
    );
  }
}
