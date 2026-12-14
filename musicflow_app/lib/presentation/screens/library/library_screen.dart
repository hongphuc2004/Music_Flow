import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/services/language_service.dart';
import '../../../data/models/song_model.dart';
import '../../../data/models/playlist_model.dart';
import '../../../data/services/playlist_api_service.dart';
import '../../../data/services/play_history_service.dart';
import '../../../data/services/auth_service.dart';
import '../../../data/services/favorite_service.dart';
import '../../../data/services/song_api_service.dart';
import '../../../data/services/offline_song_service.dart';
import '../library/history_screen.dart';

import '../settings/settings_screen.dart';
import '../library/your_uploads_screen.dart';
import '../library/favorites_screen.dart';
import '../library/playlists_screen.dart';
import '../library/downloaded_songs_screen.dart';
import '../library/following_screen.dart';
import '../../../data/services/artist_api_service.dart';

class LibraryScreen extends StatefulWidget {
  final Function(Song)? onSongTap;
  final Function(List<Song>, {int startIndex})? onPlayAll;

  const LibraryScreen({super.key, this.onSongTap, this.onPlayAll});

  @override
  State<LibraryScreen> createState() => LibraryScreenState();
}

class _MenuData {
  final IconData icon;
  final Color color;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  _MenuData({
    required this.icon,
    required this.color,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });
}

class LibraryScreenState extends State<LibraryScreen> {
  List<Playlist> _playlists = [];
  List<Song> _recentHistory = [];
  List<Song> _favoriteSongs = [];
  int _uploadedSongsCount = 0;
  int _downloadedSongsCount = 0;
  int _followingCount = 0;

  bool _isLoadingHistory = false;
  bool _isLoggedIn = false;

  @override
  void initState() {
    super.initState();
    AuthService.currentUserNotifier.addListener(_handleAuthChanged);
    _loadData();
  }

  @override
  void dispose() {
    AuthService.currentUserNotifier.removeListener(_handleAuthChanged);
    super.dispose();
  }

  Future<void> refresh() async {
    await _loadData();
  }

  Future<void> refreshFavorites() async {
    await _loadFavorites();
  }

  Future<void> _loadData() async {
    try {
      await _checkLoginStatus();
      await Future.wait([
        _loadPlaylists(),
        _loadRecentHistory(),
        _loadFavorites(),
        _loadUploadedSongsCount(),
        _loadDownloadedSongsCount(),
        _loadFollowingCount(),
      ]);
    } catch (e) {
      debugPrint('[LibraryScreen] _loadData error: $e');
    }
  }

  Future<void> _loadFollowingCount() async {
    if (!_isLoggedIn) {
      if (mounted) setState(() => _followingCount = 0);
      return;
    }
    try {
      final list = await ArtistApiService.fetchFollowingArtists(limit: 100);
      if (mounted) {
        setState(() {
          _followingCount = list.length;
        });
      }
    } catch (e) {
      debugPrint('[LibraryScreen] _loadFollowingCount error: $e');
    }
  }

  Future<void> _checkLoginStatus() async {
    try {
      final isLoggedIn = await AuthService.isLoggedIn();
      if (mounted) {
        setState(() {
          _isLoggedIn = isLoggedIn;
          if (!isLoggedIn) {
            _clearUserScopedData();
          }
        });
      }
    } catch (e) {
      debugPrint('[LibraryScreen] _checkLoginStatus error: $e');
    }
  }

  void _handleAuthChanged() {
    final isLoggedIn = AuthService.currentUserNotifier.value != null;
    if (!mounted) return;

    setState(() {
      _isLoggedIn = isLoggedIn;
      if (!isLoggedIn) {
        _clearUserScopedData();
      }
    });
  }

  void _clearUserScopedData() {
    _playlists = [];
    _favoriteSongs = [];
    _uploadedSongsCount = 0;
    _downloadedSongsCount = 0;
    _followingCount = 0;
  }

  Future<void> _loadPlaylists() async {
    if (!_isLoggedIn) {
      if (mounted) {
        setState(() {
          _playlists = [];
        });
      }
      return;
    }

    try {
      final result = await PlaylistApiService.getPlaylists();

      if (mounted && result.success) {
        setState(() {
          _playlists = result.playlists ?? [];
        });
      }
    } catch (e) {
      debugPrint('[LibraryScreen] _loadPlaylists error: $e');
    }
  }

  Future<void> _loadRecentHistory() async {
    try {
      setState(() => _isLoadingHistory = true);

      final history = await PlayHistoryService.getRecentHistory(limit: 6);

      if (mounted) {
        setState(() {
          _isLoadingHistory = false;
          _recentHistory = history;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoadingHistory = false);
      }
      debugPrint('[LibraryScreen] _loadRecentHistory error: $e');
    }
  }

  Future<void> _loadFavorites() async {
    if (!_isLoggedIn) {
      if (mounted) {
        setState(() {
          _favoriteSongs = [];
        });
      }
      return;
    }

    try {
      final result = await FavoriteService.getFavorites();

      if (mounted && result.success) {
        setState(() {
          _favoriteSongs = result.favorites ?? [];
        });
      }
    } catch (e) {
      debugPrint('[LibraryScreen] _loadFavorites error: $e');
    }
  }

  Future<void> _loadUploadedSongsCount() async {
    if (!_isLoggedIn) {
      if (mounted) {
        setState(() {
          _uploadedSongsCount = 0;
        });
      }
      return;
    }

    try {
      final result = await SongApiService.getMyUploads();

      if (mounted && result.success) {
        setState(() {
          _uploadedSongsCount = result.songs.length;
        });
      }
    } catch (e) {
      debugPrint('[LibraryScreen] _loadUploadedSongsCount error: $e');
    }
  }

  Future<void> _loadDownloadedSongsCount() async {
    if (!_isLoggedIn || kIsWeb) {
      if (mounted) {
        setState(() {
          _downloadedSongsCount = 0;
        });
      }
      return;
    }

    try {
      final count = await OfflineSongService().getDownloadedSongsCount();

      if (mounted) {
        setState(() {
          _downloadedSongsCount = count;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _downloadedSongsCount = 0;
        });
      }
      debugPrint('[LibraryScreen] _loadDownloadedSongsCount error: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: RefreshIndicator(
        onRefresh: _loadData,
        color: theme.colorScheme.primary,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverAppBar(
              backgroundColor: Colors.transparent,
              elevation: 0,
              floating: true,
              title: Text(
                LanguageService().text('Thư viện', 'Library'),
                style: theme.textTheme.titleLarge?.copyWith(
                  fontSize: 24,
                  fontWeight: FontWeight.w900,
                ),
              ),
              actions: [
                IconButton(
                  icon: Icon(
                    Icons.settings_rounded,
                    color: isDark ? Colors.white : AppColors.lightTextPrimary,
                  ),
                  onPressed: _openSettings,
                  tooltip: LanguageService().text('Cài đặt', 'Settings'),
                ),
              ],
            ),
            SliverToBoxAdapter(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: AppSpacing.sm),
                  _buildMenuSection(),
                  const SizedBox(height: AppSpacing.lg),
                  _buildRecentlyPlayedSection(),
                  const SizedBox(height: AppSpacing.lg),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMenuSection() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    final l = LanguageService();
    final items = [
      _MenuData(
        icon: Icons.favorite_rounded,
        color: AppColors.accentPink,
        title: l.text('Bài hát yêu thích', 'Favorite Songs'),
        subtitle: l.text('${_favoriteSongs.length} bài hát', '${_favoriteSongs.length} songs'),
        onTap: _openFavorites,
      ),
      _MenuData(
        icon: Icons.playlist_play_rounded,
        color: AppColors.secondary,
        title: l.text('Danh sách phát', 'Playlists'),
        subtitle: l.text('${_playlists.length} danh sách', '${_playlists.length} playlists'),
        onTap: _openPlaylists,
      ),
      _MenuData(
        icon: Icons.how_to_reg_rounded,
        color: const Color(0xFF10B981),
        title: l.text('Đang theo dõi', 'Following'),
        subtitle: l.text('$_followingCount nghệ sĩ', '$_followingCount artists'),
        onTap: _openFollowing,
      ),
      _MenuData(
        icon: Icons.cloud_upload_rounded,
        color: AppColors.primary,
        title: l.text('Bài hát của bạn', 'Your Uploads'),
        subtitle: l.text('$_uploadedSongsCount bài hát', '$_uploadedSongsCount songs'),
        onTap: _openYourUploads,
      ),
      _MenuData(
        icon: Icons.download_done_rounded,
        color: AppColors.secondary,
        title: l.text('Bài hát đã tải', 'Downloaded Songs'),
        subtitle: l.text('$_downloadedSongsCount bài hát', '$_downloadedSongsCount songs'),
        onTap: _openDownloadedSongs,
      ),
    ];

    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        crossAxisSpacing: AppSpacing.md,
        mainAxisSpacing: AppSpacing.md,
        childAspectRatio: 1.35,
      ),
      itemCount: items.length,
      itemBuilder: (context, index) {
        final item = items[index];
        return GestureDetector(
          onTap: item.onTap,
          child: Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: isDark ? AppColors.darkSurfaceGlass : AppColors.lightSurfaceGlass,
              borderRadius: AppRadius.mediumBorder,
              border: Border.all(
                color: isDark ? AppColors.darkBorderGlass : AppColors.lightBorderGlass,
              ),
              boxShadow: isDark
                  ? [
                      BoxShadow(
                        color: item.color.withOpacity(0.04),
                        blurRadius: 10,
                        offset: const Offset(0, 4),
                      )
                    ]
                  : [
                      BoxShadow(
                        color: Colors.black.withOpacity(0.02),
                        blurRadius: 8,
                        offset: const Offset(0, 4),
                      )
                    ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(
                  padding: const EdgeInsets.all(AppSpacing.xs),
                  decoration: BoxDecoration(
                    color: item.color.withOpacity(0.12),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(item.icon, color: item.color, size: 24),
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  item.title,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 2),
                Text(
                  item.subtitle,
                  style: TextStyle(
                    color: isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary,
                    fontSize: 11,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildRecentlyPlayedSection() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  const Icon(
                    Icons.history_rounded,
                    color: AppColors.secondary,
                    size: 24,
                  ),
                  const SizedBox(width: 8),
                  Text(
                    LanguageService().text('Nghe gần đây', 'Recently Played'),
                    style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                  ),
                ],
              ),
              TextButton(
                onPressed: _openFullHistory,
                child: Text(
                  LanguageService().text('Xem tất cả', 'See all'),
                  style: TextStyle(color: isDark ? AppColors.secondary : AppColors.primary),
                ),
              ),
            ],
          ),
        ),

        if (_isLoadingHistory)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(20),
              child: CircularProgressIndicator(color: AppColors.primary),
            ),
          )
        else if (_recentHistory.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 12),
            child: Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: isDark ? AppColors.darkSurface : AppColors.lightSurface,
                borderRadius: AppRadius.mediumBorder,
              ),
              child: Row(
                children: [
                  Icon(Icons.music_note_rounded, color: theme.disabledColor, size: 36),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Text(
                      LanguageService().text(
                        'Chưa có lịch sử phát nhạc.\nHãy phát một bài hát!',
                        'No listening history yet.\nPlay a song!',
                      ),
                      style: TextStyle(
                        color: isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary,
                        fontSize: 13,
                        height: 1.4,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          )
        else
          SizedBox(
            height: 146,
            child: ListView.builder(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
              itemCount: _recentHistory.length,
              itemBuilder: (context, index) {
                final song = _recentHistory[index];
                return GestureDetector(
                  onTap: () => widget.onSongTap?.call(song),
                  child: Container(
                    width: 100,
                    margin: const EdgeInsets.only(right: AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        ClipRRect(
                          borderRadius: AppRadius.smallBorder,
                          child: Stack(
                            children: [
                              Image.network(
                                song.imageUrl,
                                width: 100,
                                height: 100,
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => Container(
                                  width: 100,
                                  height: 100,
                                  color: isDark ? AppColors.darkBorder : AppColors.lightBorder,
                                  child: const Icon(Icons.music_note_rounded, color: Colors.white24),
                                ),
                              ),
                              Positioned(
                                right: 6,
                                bottom: 6,
                                child: Container(
                                  padding: const EdgeInsets.all(4),
                                  decoration: const BoxDecoration(
                                    color: Colors.black54,
                                    shape: BoxShape.circle,
                                  ),
                                  child: const Icon(
                                    Icons.play_arrow_rounded,
                                    color: Colors.white,
                                    size: 14,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          song.title,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                            fontSize: 12,
                            color: isDark ? Colors.white : AppColors.lightTextPrimary,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        Text(
                          song.artists.join(', '),
                          style: TextStyle(
                            color: isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary,
                            fontSize: 10,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
      ],
    );
  }

  void _openFullHistory() async {
    final allHistory = await PlayHistoryService.getHistory();
    if (!mounted) return;

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => HistoryScreen(
          history: allHistory,
          onSongTap: widget.onSongTap,
          onPlayAll: widget.onPlayAll,
        ),
      ),
    ).then((_) => _loadRecentHistory());
  }

  void _openSettings() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => SettingsScreen(
          onLogout: () {
            _loadData();
          },
        ),
      ),
    ).then((_) => _loadData());
  }

  void _openYourUploads() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => YourUploadsScreen(
          onSongTap: widget.onSongTap,
          onPlayAll: widget.onPlayAll,
        ),
      ),
    ).then((_) => _loadUploadedSongsCount());
  }

  void _openFavorites() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => FavoritesScreen(
          onSongTap: widget.onSongTap,
          onPlayAll: widget.onPlayAll,
        ),
      ),
    ).then((_) => _loadFavorites());
  }

  void _openPlaylists() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => PlaylistsScreen(
          onSongTap: widget.onSongTap,
          onPlayAll: widget.onPlayAll,
        ),
      ),
    ).then((_) => _loadPlaylists());
  }

  void _openDownloadedSongs() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => DownloadedSongsScreen(
          onSongTap: widget.onSongTap,
          onPlayAll: widget.onPlayAll,
        ),
      ),
    ).then((_) => _loadDownloadedSongsCount());
  }

  void _openFollowing() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => FollowingScreen(
          onSongTap: widget.onSongTap,
          onPlayAll: widget.onPlayAll,
        ),
      ),
    ).then((_) => _loadFollowingCount());
  }
}
