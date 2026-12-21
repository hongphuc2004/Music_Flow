import 'package:flutter/material.dart';
import '../../widgets/music_motion.dart';
import '../../../core/services/language_service.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/models/album_model.dart';
import '../../../data/models/song_model.dart';
import '../../../data/services/album_api_service.dart';

class AlbumsScreen extends StatefulWidget {
  final void Function(Song song)? onSongTap;
  final void Function(List<Song> songs, {int startIndex})? onPlayAll;

  const AlbumsScreen({super.key, this.onSongTap, this.onPlayAll});

  @override
  State<AlbumsScreen> createState() => _AlbumsScreenState();
}

class _AlbumsScreenState extends State<AlbumsScreen> {
  List<AlbumItem> _albums = [];
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadAlbums();
  }

  Future<void> _loadAlbums() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final items = await AlbumApiService.fetchAlbums(limit: 40);
      if (mounted) {
        setState(() {
          _albums = items;
          _isLoading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = LanguageService().tr('albums.loadError');
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tr = LanguageService().tr;

    return Scaffold(
      appBar: AppBar(title: Text(tr('albums.title'))),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(_error!),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: _loadAlbums,
                    child: Text(tr('rankings.retry')),
                  ),
                ],
              ),
            )
          : _albums.isEmpty
          ? Center(child: Text(tr('albums.empty')))
          : RefreshIndicator(
              onRefresh: _loadAlbums,
              child: GridView.builder(
                padding: const EdgeInsets.all(AppSpacing.md),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: 14,
                  crossAxisSpacing: 14,
                  childAspectRatio: 0.76,
                ),
                itemCount: _albums.length,
                itemBuilder: (context, index) {
                  final album = _albums[index];
                  return PressScale(
                    child: InkWell(
                      borderRadius: BorderRadius.circular(16),
                      onTap: () {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => OfficialAlbumDetailScreen(
                              albumId: album.id,
                              source: CoverSource.albumGrid,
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
                          Expanded(
                            child: CoverTransition(
                              source: CoverSource.albumGrid,
                              id: album.id,
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(16),
                                child: album.coverImage.isNotEmpty
                                    ? Image.network(
                                        album.coverImage,
                                        width: double.infinity,
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, __, ___) =>
                                            _albumPlaceholder(isDark),
                                      )
                                    : _albumPlaceholder(isDark),
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            album.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                              color: isDark
                                  ? Colors.white
                                  : AppColors.lightTextPrimary,
                            ),
                          ),
                          Text(
                            '${album.artistNames} • ${album.songCount} ${tr('albums.tracks')}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              color: isDark
                                  ? AppColors.darkTextSecondary
                                  : AppColors.lightTextSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
    );
  }

  Widget _albumPlaceholder(bool isDark) {
    return Container(
      width: double.infinity,
      color: isDark ? const Color(0xFF1B233D) : Colors.grey.shade200,
      child: const Icon(Icons.album_rounded, size: 44, color: Colors.white54),
    );
  }
}

class OfficialAlbumDetailScreen extends StatefulWidget {
  final String albumId;
  final CoverSource source;
  final AlbumItem? initialAlbum;
  final void Function(Song song)? onSongTap;
  final void Function(List<Song> songs, {int startIndex})? onPlayAll;

  const OfficialAlbumDetailScreen({
    super.key,
    required this.albumId,
    this.source = CoverSource.album,
    this.initialAlbum,
    this.onSongTap,
    this.onPlayAll,
  });

  @override
  State<OfficialAlbumDetailScreen> createState() =>
      _OfficialAlbumDetailScreenState();
}

class _OfficialAlbumDetailScreenState extends State<OfficialAlbumDetailScreen> {
  AlbumItem? _album;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _album = widget.initialAlbum;
    _loadDetail();
  }

  Future<void> _loadDetail() async {
    final detail = await AlbumApiService.fetchAlbumById(widget.albumId);
    if (mounted) {
      setState(() {
        if (detail != null) _album = detail;
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tr = LanguageService().tr;
    final album = _album;
    final songs = album?.songs ?? [];

    return Scaffold(
      appBar: AppBar(title: Text(album?.title ?? tr('albums.title'))),
      body: _isLoading && album == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(AppSpacing.md),
              children: [
                if (album != null) ...[
                  Center(
                    child: CoverTransition(
                      source: widget.source,
                      id: widget.albumId,
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(20),
                        child: album.coverImage.isNotEmpty
                            ? Image.network(
                                album.coverImage,
                                width: 190,
                                height: 190,
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => Container(
                                  width: 190,
                                  height: 190,
                                  color: isDark
                                      ? const Color(0xFF1B233D)
                                      : Colors.grey.shade200,
                                  child: const Icon(
                                    Icons.album_rounded,
                                    size: 64,
                                  ),
                                ),
                              )
                            : Container(
                                width: 190,
                                height: 190,
                                color: isDark
                                    ? const Color(0xFF1B233D)
                                    : Colors.grey.shade200,
                                child: const Icon(
                                  Icons.album_rounded,
                                  size: 64,
                                ),
                              ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    album.title,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${album.artistNames} • ${songs.length} ${tr('albums.tracks')}',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: isDark
                          ? AppColors.darkTextSecondary
                          : AppColors.lightTextSecondary,
                    ),
                  ),
                  const SizedBox(height: 14),
                  if (songs.isNotEmpty)
                    Center(
                      child: ElevatedButton.icon(
                        onPressed: () {
                          if (widget.onPlayAll != null) {
                            widget.onPlayAll!(songs, startIndex: 0);
                          } else if (widget.onSongTap != null) {
                            widget.onSongTap!(songs.first);
                          }
                        },
                        icon: const Icon(Icons.play_arrow_rounded),
                        label: Text(tr('albums.playAll')),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF06B6D4),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 24,
                            vertical: 12,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(24),
                          ),
                        ),
                      ),
                    ),
                  const SizedBox(height: 18),
                ],
                ...List.generate(songs.length, (idx) {
                  final song = songs[idx];
                  return ListTile(
                    leading: ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: song.imageUrl.isNotEmpty
                          ? Image.network(
                              song.imageUrl,
                              width: 48,
                              height: 48,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => Container(
                                width: 48,
                                height: 48,
                                color: isDark
                                    ? const Color(0xFF1B233D)
                                    : Colors.grey.shade200,
                                child: const Icon(Icons.music_note_rounded),
                              ),
                            )
                          : const Icon(Icons.music_note_rounded),
                    ),
                    title: Text(
                      song.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      song.artists.join(', '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: Text(
                      '${idx + 1}',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    onTap: () {
                      if (widget.onPlayAll != null) {
                        widget.onPlayAll!(songs, startIndex: idx);
                      } else if (widget.onSongTap != null) {
                        widget.onSongTap!(song);
                      }
                    },
                  );
                }),
              ],
            ),
    );
  }
}
