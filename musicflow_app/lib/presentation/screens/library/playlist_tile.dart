import 'package:flutter/material.dart';
import '../../widgets/music_motion.dart';
import '../../../core/services/language_service.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/models/playlist_model.dart';

class PlaylistTile extends StatelessWidget {
  final Playlist playlist;
  final bool grid;
  final bool playing;
  final VoidCallback onOpen;
  final VoidCallback onOptions;
  final VoidCallback onPlayPause;
  const PlaylistTile({
    super.key,
    required this.playlist,
    required this.grid,
    required this.playing,
    required this.onOpen,
    required this.onOptions,
    required this.onPlayPause,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l = LanguageService();
    final color = theme.brightness == Brightness.dark
        ? AppColors.secondary
        : AppColors.primary;
    final count = l.text(
      '${playlist.songCount} bài hát',
      '${playlist.songCount} songs',
    );
    final details = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          playlist.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: playing ? color : theme.colorScheme.onSurface,
            fontWeight: FontWeight.w800,
            fontSize: 15,
          ),
        ),
        const SizedBox(height: 3),
        Text(
          !grid && playlist.description.isNotEmpty
              ? '$count · ${playlist.description}'
              : count,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: theme.colorScheme.onSurfaceVariant,
            fontSize: 12,
          ),
        ),
      ],
    );
    final options = IconButton(
      tooltip: l.text('Tùy chọn', 'Options'),
      onPressed: onOptions,
      icon: const Icon(Icons.more_horiz_rounded),
    );
    final play = IconButton.filled(
      style: IconButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
      ),
      tooltip: playing
          ? l.text('Tạm dừng', 'Pause')
          : l.text('Phát playlist', 'Play playlist'),
      onPressed: onPlayPause,
      icon: Icon(playing ? Icons.pause_rounded : Icons.play_arrow_rounded),
    );
    final url = playlist.displayCoverImage;
    const fallback = Center(
      child: Icon(Icons.queue_music_rounded, color: Colors.white, size: 32),
    );
    final cover = CoverTransition(
      source: CoverSource.library,
      id: playlist.id,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(grid ? 18 : 12),
        child: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [AppColors.primary, AppColors.secondary],
            ),
          ),
          child: url.isEmpty
              ? fallback
              : Image.network(
                  url,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => fallback,
                ),
        ),
      ),
    );
    return Material(
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      color: grid ? Colors.transparent : theme.colorScheme.surfaceContainer,
      child: InkWell(
        onTap: onOpen,
        child: grid
            ? Column(
                children: [
                  Expanded(
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        cover,
                        if (playlist.songs.isNotEmpty)
                          Positioned(bottom: 4, right: 4, child: play),
                      ],
                    ),
                  ),
                  Row(
                    children: [
                      Expanded(child: details),
                      options,
                    ],
                  ),
                ],
              )
            : Padding(
                padding: const EdgeInsets.fromLTRB(10, 10, 0, 10),
                child: Row(
                  children: [
                    SizedBox.square(dimension: 58, child: cover),
                    const SizedBox(width: 10),
                    Expanded(child: details),
                    if (playlist.songs.isNotEmpty) play,
                    options,
                  ],
                ),
              ),
      ),
    );
  }
}
