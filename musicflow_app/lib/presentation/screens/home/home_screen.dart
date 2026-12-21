import 'package:flutter/material.dart';
import '../../widgets/music_motion.dart';
import 'package:musicflow_app/core/config/api_client.dart';
import 'package:musicflow_app/data/models/playlist_model.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/data/models/user_model.dart';
import 'package:musicflow_app/data/services/artist_api_service.dart';
import 'package:musicflow_app/data/services/auth_service.dart';
import 'package:musicflow_app/data/services/music_preferences.dart';
import 'package:musicflow_app/data/services/playlist_api_service.dart';
import 'package:musicflow_app/data/services/song_api_service.dart';
import 'package:musicflow_app/data/services/play_history_service.dart';
import 'package:musicflow_app/data/models/topic_model.dart';
import 'package:musicflow_app/data/services/topic_api_service.dart';
import 'package:musicflow_app/presentation/screens/home/home_playlist_detail_screen.dart';
import 'package:musicflow_app/presentation/screens/home/home_artist_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_playlist_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_recommended_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_shared.dart';
import 'package:musicflow_app/presentation/screens/home/home_song_list_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_top_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_topic_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_new_releases_section.dart';
import 'package:musicflow_app/presentation/screens/home/home_new_song_releases_section.dart';
import 'package:musicflow_app/presentation/widgets/ad_banner_widget.dart';
import 'package:musicflow_app/presentation/widgets/voice_ai_dj_sheet.dart';
import 'package:musicflow_app/presentation/screens/ai_dj/ai_dj_screen.dart';
import 'package:musicflow_app/core/services/app_tab_service.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/data/models/album_model.dart';
import 'package:musicflow_app/data/models/mv_model.dart';
import 'package:musicflow_app/data/services/album_api_service.dart';
import 'package:musicflow_app/data/services/mv_api_service.dart';
import 'package:musicflow_app/presentation/screens/album/albums_screen.dart';

class HomeScreen extends StatefulWidget {
  final Function(Song)? onSongTap;
  final Function(List<Song>, {int startIndex})? onPlayAll;

  const HomeScreen({super.key, this.onSongTap, this.onPlayAll});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<Song> songs = [];
  List<Playlist> systemPlaylists = [];
  List<Song> recommendedSongs = [];
  List<Song> recentHistory = [];
  List<Topic> topics = [];
  List<AlbumItem> officialAlbums = [];
  List<MvItem> featuredMvs = [];
  final Map<String, String> _artistAvatarByName = {};
  User? _currentUser;
  bool isLoading = true;
  String? errorMessage;
  String _selectedMood = '🎯 Tất cả';

  Song? get _featuredSong {
    if (recommendedSongs.isNotEmpty) return recommendedSongs.first;
    if (songs.isNotEmpty) return songs.first;
    return null;
  }

  List<HomeArtistPreview> get _featuredArtists {
    final mergedSongs = [...recommendedSongs, ...songs];
    final seen = <String>{};
    final artists = <HomeArtistPreview>[];

    for (final song in mergedSongs) {
      for (final artistName in song.artists) {
        final normalized = artistName.trim().toLowerCase();
        if (normalized.isEmpty || seen.contains(normalized)) continue;

        seen.add(normalized);
        final verified = Song.artistVerified[normalized] ?? false;
        final followers = Song.artistFollowers[normalized] ?? 0;
        artists.add(
          HomeArtistPreview(
            name: artistName.trim(),
            imageUrl: _artistAvatarByName[normalized] ?? song.imageUrl,
            isVerified: verified,
            followersCount: followers,
          ),
        );

        if (artists.length >= 12) {
          return artists;
        }
      }
    }

    return artists;
  }

  @override
  void initState() {
    super.initState();
    AuthService.currentUserNotifier.addListener(_handleCurrentUserChanged);
    _profileReady = _loadCurrentUser();
    fetchData();
  }

  @override
  void dispose() {
    AuthService.currentUserNotifier.removeListener(_handleCurrentUserChanged);
    super.dispose();
  }

  MusicPreferences _preferences = const MusicPreferences();
  late final Future<void> _profileReady;

  Future<void> _loadCurrentUser() async {
    final user = await AuthService.getCurrentUser();
    _preferences = await MusicPreferences.forUser(user?.id);
    if (!mounted) return;

    setState(() {
      _currentUser = user;
    });
  }

  void _handleCurrentUserChanged() {
    if (!mounted) return;

    setState(() {
      _currentUser = AuthService.currentUserNotifier.value;
    });
  }

  Future<void> fetchData({bool refresh = false}) async {
    setState(() {
      isLoading = !refresh;
      errorMessage = null;
    });

    try {
      final history = await PlayHistoryService.getRecentHistory(limit: 8);

      final results = await Future.wait([
        SongApiService.fetchSongs(),
        SongApiService.fetchRecommendedSongs(limit: 12),
        PlaylistApiService.getSystemPlaylists(limit: 12),
        TopicApiService.fetchTopics(),
        AlbumApiService.fetchAlbums(limit: 8).catchError((_) => <AlbumItem>[]),
        MvApiService.fetchMvs(limit: 8).catchError((_) => <MvItem>[]),
      ]);

      await _profileReady;
      final systemPlaylistResult = results[2] as PlaylistResult;
      if (!systemPlaylistResult.success) {
        throw Exception(
          systemPlaylistResult.message ??
              LanguageService().text('Không thể tải playlist hệ thống', 'Could not load system playlists'),
        );
      }

      final rawAlbums = List<AlbumItem>.from(results[4] as List<AlbumItem>)
        ..sort((a, b) => b.songs.length.compareTo(a.songs.length));
      final rawMvs = List<MvItem>.from(results[5] as List<MvItem>)
        ..sort((a, b) {
          final viewsA = a.youtubeViewCount ?? a.playCount;
          final viewsB = b.youtubeViewCount ?? b.playCount;
          return viewsB.compareTo(viewsA);
        });

      if (!mounted) return;
      setState(() {
        songs = results[0] as List<Song>;
        systemPlaylists = systemPlaylistResult.playlists ?? [];
        topics = results[3] as List<Topic>;
        recommendedSongs = _preferences.recommend(
          results[1] as List<Song>, songs, topics,
        );
        officialAlbums = rawAlbums;
        featuredMvs = rawMvs;
        recentHistory = history;
        isLoading = false;
      });

      _loadFeaturedArtistAvatars();
    } on NetworkException catch (e) {
      if (!mounted) return;
      setState(() {
        errorMessage = e.message;
        isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        errorMessage = LanguageService().text('Đã xảy ra lỗi: $e', 'An error occurred: $e');
        isLoading = false;
      });
    }
  }

  Future<void> _refreshRecommendedSongs() async {
    try {
      final newRecommended = await SongApiService.fetchRecommendedSongs(
        limit: 12,
      );
      if (!mounted) return;
      setState(() {
        recommendedSongs = _preferences.recommend(newRecommended, songs, topics);
      });
      _loadFeaturedArtistAvatars();
    } catch (_) {}
  }

  Future<void> _loadFeaturedArtistAvatars() async {
    final mergedSongs = [...recommendedSongs, ...songs];

    final normalizedNames = <String>[];
    final queryNameByNormalized = <String, String>{};
    final seen = <String>{};

    for (final song in mergedSongs) {
      for (final artistName in song.artists) {
        final normalized = artistName.trim().toLowerCase();
        if (normalized.isEmpty || seen.contains(normalized)) continue;

        seen.add(normalized);
        normalizedNames.add(normalized);
        queryNameByNormalized[normalized] = artistName.trim();

        if (normalizedNames.length >= 16) {
          break;
        }
      }
      if (normalizedNames.length >= 16) {
        break;
      }
    }

    final targets = normalizedNames
        .where((name) => !_artistAvatarByName.containsKey(name))
        .toList();

    final remainingTargets = <String>[];
    for (final name in targets) {
      final queryName = queryNameByNormalized[name] ?? name;
      final cachedAvatar = ArtistApiService.getCachedAvatar(queryName);
      if (cachedAvatar != null && cachedAvatar.isNotEmpty) {
        _artistAvatarByName[name] = cachedAvatar;
      } else {
        remainingTargets.add(name);
      }
    }

    if (remainingTargets.isEmpty) {
      if (mounted) {
        setState(() {});
      }
      return;
    }

    final responses = await Future.wait(
      remainingTargets.map((name) {
        final queryName = queryNameByNormalized[name] ?? name;
        return ArtistApiService.fetchArtistProfileByName(queryName);
      }),
    );

    if (!mounted) {
      return;
    }

    final updates = <String, String>{};
    for (var i = 0; i < remainingTargets.length; i++) {
      final result = responses[i];
      final avatar = result.artist?.avatarUrl ?? '';
      updates[remainingTargets[i]] = avatar; 
      if (result.success && avatar.isNotEmpty) {
        final queryName =
            queryNameByNormalized[remainingTargets[i]] ?? remainingTargets[i];
        ArtistApiService.cacheAvatar(queryName, avatar);
      }
    }

    if (updates.isEmpty) {
      return;
    }

    setState(() {
      _artistAvatarByName.addAll(updates);
    });
  }

  void _onSongTap(Song song) async {
    widget.onSongTap?.call(song);
    await PlayHistoryService.addToHistory(song);
    final history = await PlayHistoryService.getRecentHistory(limit: 8);
    if (mounted) {
      setState(() {
        recentHistory = history;
      });
    }
  }

  void _onAlbumTap(Playlist playlist, {CoverSource? source}) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => AlbumDetailScreen(
          playlist: playlist,
          source: source,
          onSongTap: widget.onSongTap,
          onPlayAll: widget.onPlayAll,
        ),
      ),
    );
  }

  String _formatDuration(Duration? duration) {
    if (duration == null) return '--:--';

    final minutes = duration.inMinutes;
    final seconds = duration.inSeconds % 60;
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }

  String _resolveHomeDisplayName(User? user) {
    final name = user?.name.trim() ?? _currentUser?.name.trim();
    if (name != null && name.isNotEmpty) {
      return name;
    }
    return 'MusicFlow';
  }

  // Helper mapping Vietnamese mood keywords to search targets
  List<String> _resolveMoodKeywords(String moodLabel) {
    final filterKey = moodLabel.split(' ').skip(1).join(' ').toLowerCase();
    final Map<String, List<String>> keywordMap = {
      'thư giãn': ['thư giãn', 'chill', 'lofi', 'nhẹ nhàng', 'êm dịu'],
      'sôi động': ['sôi động', 'hype', 'party', 'edm', 'dance'],
      'tập trung': ['tập trung', 'focus', 'study', 'work', 'piano'],
      'mộc mạc': ['mộc mạc', 'acoustic', 'guitar', 'mộc'],
      'ngủ ngon': ['ngủ ngon', 'sleep', 'bedtime', 'ngủ', 'êm đềm'],
    };
    return keywordMap[filterKey] ?? [filterKey];
  }

  // Filter songs dynamically based on selected Mood Chip
  List<Song> get _filteredSongs {
    if (_selectedMood == '🎯 Tất cả') return songs;
    
    final keywords = _resolveMoodKeywords(_selectedMood);
    return songs.where((song) {
      final title = song.title.toLowerCase();
      final lyric = song.lyrics.toLowerCase();
      return keywords.any((k) => title.contains(k) || lyric.contains(k));
    }).toList();
  }

  List<Playlist> get _filteredPlaylists {
    if (_selectedMood == '🎯 Tất cả') return systemPlaylists;
    
    final keywords = _resolveMoodKeywords(_selectedMood);
    return systemPlaylists.where((p) {
      final name = p.name.toLowerCase();
      final desc = p.description.toLowerCase();
      return keywords.any((k) => name.contains(k) || desc.contains(k));
    }).toList();
  }

  // Calculate top trending songs sorted by likeCount descending
  List<Song> get _trendingSongs {
    final sList = _filteredSongs.isNotEmpty ? _filteredSongs : songs;
    final sorted = [...sList]..sort((a, b) => b.likeCount.compareTo(a.likeCount));
    return sorted;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: SafeArea(bottom: false, child: _buildBody()),
    );
  }

  Widget _buildBody() {
    final theme = Theme.of(context);

    if (isLoading) {
      return const SingleChildScrollView(child: MusicSkeleton(home: true));
    }

    if (errorMessage != null) {
      return _buildErrorWidget();
    }

    final filteredP = _filteredPlaylists;
    final trendingList = _trendingSongs;

    return RefreshIndicator(
      onRefresh: () => fetchData(refresh: true),
      color: theme.colorScheme.primary,
      backgroundColor: HomePalette.card(context),
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  HomeEntrance(order: 0, child: ValueListenableBuilder<User?>(
                    valueListenable: AuthService.currentUserNotifier,
                    builder: (context, currentUser, _) {
                      return HomeTopBar(
                        displayName: _resolveHomeDisplayName(currentUser),
                        onSearchTap: () {
                          AppTabService().switchTab(2, context: context);
                        },
                      );
                    },
                  )),
                  const SizedBox(height: 16),
                  HomeEntrance(order: 1, child: HomeMoodFilter(
                    selectedMood: _selectedMood,
                    onMoodChanged: (mood) {
                      setState(() {
                        _selectedMood = mood;
                      });
                    },
                  )),
                  const SizedBox(height: 20),
                  if (recommendedSongs.isNotEmpty) ...[
                    HomeEntrance(order: 2, child: HomeHeroCarousel(
                      recommendedSongs: recommendedSongs,
                      onPlaySong: _onSongTap,
                      onPlayRecommended: recommendedSongs.isEmpty
                          ? null
                          : () => widget.onPlayAll?.call(
                                recommendedSongs,
                                startIndex: 0,
                              ),
                    )),
                    const SizedBox(height: 20),
                  ],
                  HomeEntrance(order: 3, child: HomeQuickActions(
                    featuredSong: _featuredSong,
                    playlistCount: systemPlaylists.length,
                    recommendedCount: recommendedSongs.length,
                    onPlayFeatured: _featuredSong == null
                        ? null
                        : () => _onSongTap(_featuredSong!),
                    onOpenPlaylists: systemPlaylists.isEmpty
                        ? null
                        : () => _onAlbumTap(systemPlaylists.first),
                    onPlayRecommended: recommendedSongs.isEmpty
                        ? null
                        : () => widget.onPlayAll?.call(
                            recommendedSongs,
                            startIndex: 0,
                          ),
                  )),
                  const SizedBox(height: 28),
                  
                  // Recently Played (Nghe gần đây)
                  if (recentHistory.isNotEmpty) ...[
                    HomeSectionHeader(
                      title: LanguageService().text('Nghe gần đây', 'Recently Played'),
                      subtitle: LanguageService().text('Tiếp tục thưởng thức các giai điệu yêu thích', 'Continue enjoying your favorite melodies'),
                    ),
                    const SizedBox(height: 14),
                    HomeRecommendedList(
                      songs: recentHistory,
                      formatDuration: _formatDuration,
                      onPlayAll: (list, {startIndex = 0}) => widget.onPlayAll?.call(list, startIndex: startIndex),
                    ),
                    const SizedBox(height: 28),
                  ],

                  // AI DJ Banner Card
                  HomeAiDjBanner(
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => AiDjScreen(
                            onSongTap: (song) => widget.onSongTap?.call(song),
                            onPlayAll: (songs, {startIndex = 0}) =>
                                widget.onPlayAll?.call(songs, startIndex: startIndex),
                          ),
                        ),
                      );
                    },
                    onVoiceTap: () {
                      VoiceAiDjSheet.show(
                        context,
                        onExecuteActions: (actions, songs) {
                          if (actions == null || actions.isEmpty) return;
                          final hasPlay = actions.any((a) {
                            final type = (a is Map ? a['type'] : null)?.toString().toUpperCase();
                            return type == 'PLAY_SONG' || type == 'LOAD_PLAYLIST' || type == 'PLAY_PLAYLIST';
                          });
                          if (hasPlay && songs.isNotEmpty) {
                            widget.onPlayAll?.call(songs, startIndex: 0);
                          }
                        },
                      );
                    },
                  ),

                  const SizedBox(height: 28),

                  if (filteredP.isNotEmpty) ...[
                    HomeSectionHeader(
                      title: LanguageService().text('Danh sách phát nổi bật', 'Featured Playlists'),
                      subtitle: LanguageService().text('Chọn một tâm trạng phù hợp để bắt đầu nghe', 'Pick a mood to start listening'),
                      trailing: Text(
                        LanguageService().text('${filteredP.length} danh sách', '${filteredP.length} playlists'),
                        style: TextStyle(
                          color: HomePalette.textSecondary(context),
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    HomePlaylistCarousel(
                      playlists: filteredP,
                      onPlaylistTap: (playlist) => _onAlbumTap(playlist, source: CoverSource.featured),
                    ),
                    const SizedBox(height: 28),
                  ],
                  if (recommendedSongs.isNotEmpty) ...[
                    HomeSectionHeader(
                      title: LanguageService().text('Gợi ý dành cho bạn', 'Recommended for You'),
                      subtitle: LanguageService().text('Những bài hát giúp bạn thăng hoa cảm xúc', 'Tracks curated to elevate your mood'),
                      trailing: HomeGhostButton(
                        icon: Icons.refresh,
                        label: LanguageService().text('Làm mới', 'Refresh'),
                        onTap: _refreshRecommendedSongs,
                      ),
                    ),
                    const SizedBox(height: 14),
                    HomeRecommendedList(
                      songs: recommendedSongs,
                      formatDuration: _formatDuration,
                      onPlayAll: widget.onPlayAll,
                    ),
                    const SizedBox(height: 28),
                  ],
                  
                  // Top 5 Thịnh hành
                  if (trendingList.isNotEmpty) ...[
                    HomeSectionHeader(
                      title: LanguageService().text('Top 5 Thịnh Hành', 'Top 5 Trending'),
                      subtitle: LanguageService().text('Những bài hát đang thịnh hành nhất hệ thống', 'Most popular tracks right now'),
                      trailing: HomeCountBadge(
                        label: LanguageService().text('Thịnh hành 🔥', 'Trending 🔥'),
                      ),
                    ),
                    const SizedBox(height: 14),
                    HomeTrendingChart(
                      songs: trendingList,
                      onSongTap: _onSongTap,
                      formatDuration: _formatDuration,
                    ),
                    const SizedBox(height: 20),
                    const AdBannerWidget(),
                    const SizedBox(height: 20),
                  ],

                  if (_featuredArtists.isNotEmpty) ...[
                    HomeSectionHeader(
                      title: LanguageService().text('Nghệ sĩ nổi bật', 'Featured Artists'),
                      subtitle: LanguageService().text('Khám phá những gương mặt đang thịnh hành', 'Discover trending artists'),
                    ),
                    const SizedBox(height: 14),
                    HomeArtistCarousel(
                      artists: _featuredArtists.take(6).toList(),
                      allArtists: _featuredArtists,
                    ),
                  ],

                  // Chủ đề & Thể loại (Topics)
                  if (topics.isNotEmpty) ...[
                    const SizedBox(height: 28),
                    HomeSectionHeader(
                      title: LanguageService().text('Chủ đề & Thể loại', 'Moods & Genres'),
                      subtitle: LanguageService().text('Khám phá âm nhạc theo tâm trạng và phong cách', 'Explore music by mood and style'),
                    ),
                    const SizedBox(height: 14),
                    HomeTopicSection(
                      topics: topics,
                      onSongTap: _onSongTap,
                      onPlayAll: widget.onPlayAll,
                    ),
                  ],

                  // Mới Phát Hành (phong cách Zing MP3)
                  if (songs.isNotEmpty) ...[
                    const SizedBox(height: 28),
                    HomeNewSongReleasesSection(
                      songs: songs,
                      onSongTap: (song, {queue}) {
                        if (queue != null &&
                            queue.isNotEmpty &&
                            widget.onPlayAll != null) {
                          final startIdx =
                              queue.indexWhere((s) => s.id == song.id);
                          widget.onPlayAll!(
                            queue,
                            startIndex: startIdx >= 0 ? startIdx : 0,
                          );
                        } else {
                          _onSongTap(song);
                        }
                      },
                    ),
                  ],

                  // Album Hot
                  if (officialAlbums.isNotEmpty) ...[
                    const SizedBox(height: 28),
                    HomeSectionHeader(
                      title: 'Album Hot',
                      subtitle: '${officialAlbums.length} ${LanguageService().tr('albums.tracks')}',
                      trailing: TextButton(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => AlbumsScreen(
                                onSongTap: widget.onSongTap,
                                onPlayAll: widget.onPlayAll,
                              ),
                            ),
                          );
                        },
                        child: Text(LanguageService().tr('albums.seeAll')),
                      ),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      height: 196,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: officialAlbums.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 14),
                        itemBuilder: (context, index) {
                          final album = officialAlbums[index];
                          return PressScale(child: SizedBox(
                            width: 142,
                            child: InkWell(
                              borderRadius: BorderRadius.circular(14),
                              onTap: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => OfficialAlbumDetailScreen(
                                      albumId: album.id,
                                      initialAlbum: album,
                                      onSongTap: widget.onSongTap,
                                      onPlayAll: widget.onPlayAll,
                                    ),
                                  ),
                                );
                              },
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  CoverTransition(source: CoverSource.album, id: album.id, child: ClipRRect(
                                    borderRadius: BorderRadius.circular(14),
                                    child: album.coverImage.isNotEmpty
                                        ? Image.network(
                                            album.coverImage,
                                            width: 142,
                                            height: 142,
                                            fit: BoxFit.cover,
                                            errorBuilder: (_, __, ___) => Container(
                                              width: 142,
                                              height: 142,
                                              color: HomePalette.card(context),
                                              child: const Icon(Icons.album_rounded, size: 40),
                                            ),
                                          )
                                        : Container(
                                            width: 142,
                                            height: 142,
                                            color: HomePalette.card(context),
                                            child: const Icon(Icons.album_rounded, size: 40),
                                          ),
                                  )),
                                  const SizedBox(height: 8),
                                  Text(
                                    album.title,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                                  ),
                                  Text(
                                    album.artistNames,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(fontSize: 12, color: Theme.of(context).hintColor),
                                  ),
                                ],
                              ),
                            ),
                          ));
                        },
                      ),
                    ),
                  ],

                  // MV Nổi Bật
                  if (featuredMvs.isNotEmpty) ...[
                    const SizedBox(height: 28),
                    HomeSectionHeader(
                      title: LanguageService().tr('mv.featured'),
                      subtitle: LanguageService().tr('mv.watchOnYoutube'),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      height: 184,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: featuredMvs.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 14),
                        itemBuilder: (context, index) {
                          final mv = featuredMvs[index];
                          return SizedBox(
                            width: 224,
                            child: InkWell(
                              borderRadius: BorderRadius.circular(14),
                              onTap: () => MvApiService.showMvSheet(
                                context,
                                mv,
                                onPlaySong: widget.onSongTap,
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(14),
                                    child: Stack(
                                      alignment: Alignment.center,
                                      children: [
                                        Image.network(
                                          mv.resolvedThumbnail,
                                          width: 224,
                                          height: 126,
                                          fit: BoxFit.cover,
                                          errorBuilder: (_, __, ___) => Container(
                                            width: 224,
                                            height: 126,
                                            color: HomePalette.card(context),
                                            child: const Icon(Icons.music_video_rounded),
                                          ),
                                        ),
                                        Container(
                                          width: 40,
                                          height: 40,
                                          decoration: BoxDecoration(
                                            color: Colors.black.withValues(alpha: 0.6),
                                            shape: BoxShape.circle,
                                          ),
                                          child: const Icon(
                                            Icons.play_arrow_rounded,
                                            color: Colors.white,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  Text(
                                    mv.title,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                                  ),
                                  Text(
                                    mv.artistNames,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(fontSize: 12, color: Theme.of(context).hintColor),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ],

                  // Album & Tuyển Tập Mới (Playlists)
                  if (systemPlaylists.isNotEmpty) ...[
                    const SizedBox(height: 28),
                    HomeSectionHeader(
                      title: LanguageService().text('Album & Tuyển Tập Mới', 'New Albums & Collections'),
                      subtitle: LanguageService().text('Những tuyển tập âm nhạc vừa mới được ra mắt', 'Freshly released music collections'),
                    ),
                    const SizedBox(height: 14),
                    HomeNewReleasesSection(
                      playlists: systemPlaylists,
                      onPlaylistTap: (playlist) => _onAlbumTap(playlist, source: CoverSource.releases),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorWidget() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: HomePalette.card(context),
            borderRadius: BorderRadius.circular(28),
            border: Border.all(color: HomePalette.cardBorder(context)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.wifi_off_rounded,
                size: 56,
                color: theme.disabledColor,
              ),
              const SizedBox(height: 16),
              Text(
                LanguageService().text('Lỗi kết nối mạng', 'Network connection error'),
                style: TextStyle(
                  color: HomePalette.textPrimary(context),
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                errorMessage!,
                style: TextStyle(
                  color: HomePalette.textSecondary(context),
                  fontSize: 13,
                  height: 1.4,
                ),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 20),
              ElevatedButton.icon(
                onPressed: fetchData,
                icon: const Icon(Icons.refresh_rounded, size: 18),
                label: Text(LanguageService().text('Thử lại', 'Retry')),
                style: ElevatedButton.styleFrom(
                  backgroundColor: theme.colorScheme.primary,
                  foregroundColor: isDark ? Colors.black : Colors.white,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 22,
                    vertical: 12,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                  textStyle: const TextStyle(fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
