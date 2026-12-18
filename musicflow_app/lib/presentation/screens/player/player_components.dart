import 'package:flutter/material.dart';
import '../../../core/services/language_service.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/models/song_model.dart';
import '../../widgets/rive/rive_audio_visualizer.dart';

const defaultPlayerAccent = Color(0xff93e9f5);

Future<Color> albumAccent(ImageProvider? cover) async {
  if (cover == null) return defaultPlayerAccent;
  try {
    final scheme = await ColorScheme.fromImageProvider(
      provider: cover,
      brightness: Brightness.dark,
    );
    return scheme.primary;
  } catch (_) {
    return defaultPlayerAccent;
  }
}

class PlayerBackdrop extends StatelessWidget {
  final Color accent;
  const PlayerBackdrop({super.key, required this.accent});

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 650),
      decoration: BoxDecoration(
        gradient: RadialGradient(
          center: const Alignment(.15, -.62),
          radius: 1.35,
          colors: [
            Color.lerp(AppColors.darkBackground, accent, .38)!,
            Color.lerp(AppColors.darkBackground, accent, .12)!,
            AppColors.darkBackground,
          ],
        ),
      ),
    );
  }
}

class PlayerTabs extends StatelessWidget {
  final Color accent;
  final bool hasQueue;
  final int page;
  final ValueChanged<int> onTap;
  const PlayerTabs({
    super.key,
    required this.accent,
    required this.page,
    required this.hasQueue,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    final tabs = [
      (Icons.album_rounded, l.text('Đang phát', 'Now playing')),
      (Icons.lyrics_outlined, l.text('Lời bài hát', 'Lyrics')),
      if (hasQueue) (Icons.queue_music_rounded, l.text('Hàng chờ', 'Queue')),
    ];
    return Material(
      color: Colors.white.withValues(alpha: .07),
      borderRadius: BorderRadius.circular(24),
      clipBehavior: Clip.antiAlias,
      child: Row(
        children: [
          for (final (i, tab) in tabs.indexed)
            Expanded(
              flex: i == page ? 2 : 1,
              child: Semantics(
                button: true,
                selected: i == page,
                child: Tooltip(
                  message: tab.$2,
                  excludeFromSemantics: i == page,
                  child: InkWell(
                    onTap: () => onTap(i),
                    child: AnimatedContainer(
                      duration: AppDurations.hover,
                      height: 44,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: i == page ? accent : Colors.transparent,
                        borderRadius: BorderRadius.circular(24),
                      ),
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                      child: i == page
                          ? FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                tab.$2,
                                maxLines: 1,
                                style: const TextStyle(
                                  color: AppColors.darkBackground,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            )
                          : Icon(tab.$1, color: Colors.white70, size: 20),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class PlayerQueue extends StatelessWidget {
  static const rowHeight = 72.0;
  final List<Song> songs;
  final int currentIndex;
  final bool playing;
  final Color accent;
  final bool autoplay;
  final VoidCallback toggleAutoplay;
  final ValueChanged<int> onSelect;
  final ScrollController controller;

  const PlayerQueue({
    super.key,
    required this.songs,
    required this.currentIndex,
    required this.playing,
    required this.accent,
    required this.autoplay,
    required this.toggleAutoplay,
    required this.onSelect,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  l.text('${songs.length} bài hát', '${songs.length} tracks'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 17,
                  ),
                ),
              ),
              Text(
                l.text('Tự phát', 'Autoplay'),
                style: const TextStyle(color: Colors.white70, fontSize: 13),
              ),
              Semantics(
                label: l.text('Tự phát', 'Autoplay'),
                child: Switch(
                  activeTrackColor: accent,
                  activeThumbColor: AppColors.darkBackground,
                  value: autoplay,
                  onChanged: (_) => toggleAutoplay(),
                ),
              ),
            ],
          ),
          Expanded(
            child: ListView.builder(
              controller: controller,
              itemExtent: rowHeight,
              itemCount: songs.length,
              itemBuilder: (context, i) {
                final song = songs[i];
                final active = i == currentIndex;
                const fallback = Icon(
                  Icons.music_note_rounded,
                  color: Colors.white54,
                );
                final seconds = song.duration?.toInt() ?? 0;
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 3),
                  child: Semantics(
                    selected: active,
                    button: true,
                    child: Material(
                      color: active
                          ? accent.withValues(alpha: .14)
                          : Colors.transparent,
                      borderRadius: BorderRadius.circular(16),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: active ? null : () => onSelect(i),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 10),
                          child: Row(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(10),
                                child: Container(
                                  width: 46,
                                  height: 46,
                                  color: Colors.white10,
                                  child: song.imageUrl.isEmpty
                                      ? fallback
                                      : Image.network(
                                          song.imageUrl,
                                          fit: BoxFit.cover,
                                          errorBuilder: (_, _, _) => fallback,
                                        ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Flexible(
                                      child: Text(
                                        song.title,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: active ? accent : Colors.white,
                                          fontSize: 15,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Flexible(
                                      child: Text(
                                        song.artists.join(', '),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          color: Colors.white70,
                                          fontSize: 12,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 8),
                              if (active && playing)
                                RiveAudioVisualizer(
                                  isPlaying: true,
                                  barCount: 4,
                                  width: 22,
                                  height: 20,
                                  barWidth: 3,
                                  spacing: 2,
                                  color: accent,
                                )
                              else if (active)
                                Icon(Icons.pause_rounded, color: accent)
                              else if (seconds > 0)
                                Text(
                                  '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}',
                                  style: const TextStyle(
                                    color: Colors.white60,
                                    fontSize: 12,
                                  ),
                                )
                              else
                                const Icon(
                                  Icons.play_arrow_rounded,
                                  color: Colors.white54,
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
