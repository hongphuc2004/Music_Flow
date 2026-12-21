import 'dart:math';
import 'dart:ui';

import 'package:flutter/material.dart';
import '../../widgets/music_flow_backdrop.dart';
import '../../../core/theme/app_theme.dart';
import 'package:musicflow_app/core/audio/global_audio_state.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/core/utils/app_toast.dart';
import 'package:musicflow_app/data/models/artist_profile_model.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/data/services/artist_api_service.dart';
import 'package:musicflow_app/data/services/auth_service.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_about_section.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_header_section.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_popular_section.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_release_section.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_shared.dart';
import 'package:musicflow_app/presentation/widgets/artist_share_sheet.dart';
import 'package:musicflow_app/presentation/widgets/mini_player_wrapper.dart';

class ArtistScreen extends StatefulWidget {
  final String artistName;
  final void Function(Song song)? onSongTap;
  final void Function(List<Song> songs, {int startIndex})? onPlayAll;

  const ArtistScreen({
    super.key,
    required this.artistName,
    this.onSongTap,
    this.onPlayAll,
  });

  @override
  State<ArtistScreen> createState() => _ArtistScreenState();
}

class _ArtistScreenState extends State<ArtistScreen> {
  final GlobalAudioState _audioState = GlobalAudioState();
  ArtistProfile? _artist;
  bool _isLoading = true;
  bool _isFollowLoading = false;
  bool _isFollowing = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _loadArtist();
  }

  Future<void> _loadArtist() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final result = await ArtistApiService.fetchArtistProfileByName(
      widget.artistName,
    );
    if (!mounted) return;

    setState(() {
      _isLoading = false;
      _artist = result.artist;
      _errorMessage = result.success ? null : result.message;
    });

    if (result.success && result.artist != null) {
      await _loadFollowStatus(result.artist!.id);
    }
  }

  Future<void> _loadFollowStatus(String artistId) async {
    final isLoggedIn = await AuthService.isLoggedIn();
    if (!isLoggedIn || !mounted) {
      setState(() {
        _isFollowing = false;
      });
      return;
    }

    final followStatus = await ArtistApiService.getFollowStatus(artistId);
    if (!mounted) return;

    setState(() {
      _isFollowing = followStatus.isFollowing;
    });
  }

  void _handleSongTap(Song song, int index) {
    final songs = _artist?.songs ?? const <Song>[];
    if (songs.isEmpty) return;

    if (widget.onPlayAll != null) {
      widget.onPlayAll!(songs, startIndex: index);
    } else {
      _audioState.playPlaylist(songs, startIndex: index);
      widget.onSongTap?.call(song);
    }
  }

  void _handlePlayAll() {
    final songs = _artist?.songs ?? const <Song>[];
    if (songs.isEmpty) return;

    if (widget.onPlayAll != null) {
      widget.onPlayAll!(songs, startIndex: 0);
    } else {
      _audioState.playPlaylist(songs, startIndex: 0);
    }
  }

  void _handleShuffle() {
    final songs = List<Song>.from(_artist?.songs ?? const <Song>[]);
    if (songs.isEmpty) return;

    songs.shuffle(Random());
    if (widget.onPlayAll != null) {
      widget.onPlayAll!(songs, startIndex: 0);
    } else {
      _audioState.playPlaylist(songs, startIndex: 0);
    }
  }

  Future<void> _toggleFollow() async {
    final artist = _artist;
    if (artist == null || _isFollowLoading) return;

    final isLoggedIn = await AuthService.isLoggedIn();
    if (!isLoggedIn) {
      if (!mounted) return;
      AppToast.showInfo(
        context,
        LanguageService().text(
          'Vui lòng đăng nhập để theo dõi nghệ sĩ',
          'Please sign in to follow this artist',
        ),
      );
      return;
    }

    setState(() {
      _isFollowLoading = true;
    });

    final result = await ArtistApiService.toggleFollowArtist(artist.id);
    if (!mounted) return;

    final updatedIsFollowing = result.isFollowing ?? !_isFollowing;
    setState(() {
      _isFollowLoading = false;
      if (result.success) {
        _isFollowing = updatedIsFollowing;
        _artist = _artist?.copyWith(
          followers: result.followers ?? _artist!.followers,
        );
      }
    });

    if (result.success) {
      AppToast.showSuccess(
        context,
        result.message ??
            (_isFollowing
                ? LanguageService().text(
                    'Đã theo dõi ${artist.name}',
                    'Followed ${artist.name}',
                  )
                : LanguageService().text(
                    'Đã bỏ theo dõi ${artist.name}',
                    'Unfollowed ${artist.name}',
                  )),
      );
    } else {
      AppToast.showError(
        context,
        result.message ??
            LanguageService().text(
              'Không thể cập nhật theo dõi',
              'Could not update follow status',
            ),
      );
    }
  }

  void _handleShare() {
    final artist = _artist;
    if (artist == null) return;
    ArtistShareSheet.show(context, artist);
  }

  @override
  Widget build(BuildContext context) {
    return MusicFlowBackdrop(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          bottom: false,
          child: MiniPlayerWrapper(
            showFloatingNavBar: false,
            child: Stack(
              children: [
                _buildBody(),
                Positioned(
                  top: 24,
                  left: 28,
                  child: _buildFixedBackButton(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFixedBackButton() {
    return ClipOval(
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
        child: Material(
          color: Colors.black.withOpacity(0.42),
          shape: CircleBorder(
            side: BorderSide(
              color: Colors.white.withOpacity(0.18),
              width: 1.0,
            ),
          ),
          child: InkWell(
            onTap: () => Navigator.of(context).maybePop(),
            customBorder: const CircleBorder(),
            child: Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.35),
                    blurRadius: 10,
                    offset: const Offset(0, 3),
                  ),
                ],
              ),
              child: const Icon(
                Icons.arrow_back_rounded,
                color: Colors.white,
                size: 20,
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildBody() {
    if (_isLoading) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const CircularProgressIndicator(color: AppColors.primary),
            const SizedBox(height: 14),
            Text(
              LanguageService().text(
                'Đang tải không gian nghệ sĩ...',
                'Loading artist space...',
              ),
              style: const TextStyle(color: Colors.white70),
            ),
          ],
        ),
      );
    }

    if (_errorMessage != null || _artist == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: ArtistPalette.surface,
              borderRadius: BorderRadius.circular(26),
              border: Border.all(color: Colors.white.withOpacity(0.06)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.person_search_rounded,
                  size: 58,
                  color: Colors.white54,
                ),
                const SizedBox(height: 14),
                Text(
                  LanguageService().text(
                    'Không tìm thấy nghệ sĩ',
                    'Artist not found',
                  ),
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  _errorMessage ??
                      LanguageService().text(
                        'Nghệ sĩ này hiện chưa có dữ liệu để hiển thị.',
                        'This artist has no data to display yet.',
                      ),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: Colors.white70,
                    fontSize: 14,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 18),
                ElevatedButton.icon(
                  onPressed: _loadArtist,
                  icon: const Icon(Icons.refresh_rounded),
                  label: Text(LanguageService().text('Thử lại', 'Retry')),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadArtist,
      color: AppColors.primary,
      backgroundColor: ArtistPalette.surface,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ArtistHeaderSection(
                    artist: _artist!,
                    isFollowing: _isFollowing,
                    isFollowLoading: _isFollowLoading,
                    onPlayAll: _handlePlayAll,
                    onShuffle: _handleShuffle,
                    onFollow: _toggleFollow,
                    onShare: _handleShare,
                  ),
                  const SizedBox(height: 6),
                  ArtistPopularSection(
                    songs: _artist!.songs,
                    onSongTap: _handleSongTap,
                  ),
                  const SizedBox(height: 28),
                  ArtistReleaseSection(
                    latestSong: _artist!.songs.isNotEmpty
                        ? _artist!.songs.first
                        : null,
                  ),
                  const SizedBox(height: 28),
                  ArtistAboutSection(artist: _artist!),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
