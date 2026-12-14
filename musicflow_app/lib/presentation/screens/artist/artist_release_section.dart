import 'package:flutter/material.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/screens/artist/artist_shared.dart';

class ArtistReleaseSection extends StatelessWidget {
  final Song? latestSong;

  const ArtistReleaseSection({super.key, this.latestSong});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ArtistSectionHeader(
          title: LanguageService().text('Phát hành mới nhất', 'Latest Release'),
          subtitle: LanguageService().text(
            'Điểm nhấn mới nhất để fan bật vào nghe ngay',
            'Newest highlight for fans to listen right away',
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: ArtistPalette.surfaceSoft.withOpacity(0.95),
            borderRadius: BorderRadius.circular(26),
            border: Border.all(color: Colors.white.withOpacity(0.06)),
          ),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: SizedBox(
                  width: 92,
                  height: 92,
                  child: latestSong?.imageUrl.isNotEmpty == true
                      ? Image.network(
                          latestSong!.imageUrl,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => _fallback(),
                        )
                      : _fallback(),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: ArtistPalette.warmAccent.withOpacity(0.14),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        LanguageService().text('Mới ra mắt', 'New release'),
                        style: const TextStyle(
                          color: ArtistPalette.warmAccent,
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      latestSong?.title ??
                          LanguageService().text(
                            'Chưa có bản phát hành mới',
                            'No new release yet',
                          ),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      latestSong == null
                          ? LanguageService().text(
                              'Mục này sẽ rất hợp để nổi bật single hoặc album mới nhất.',
                              'This section highlights the newest single or album.',
                            )
                          : latestSong!.artists.join(', '),
                      style: TextStyle(
                        color: Colors.grey[400],
                        fontSize: 13,
                        height: 1.4,
                      ),
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _fallback() {
    return Container(
      color: ArtistPalette.surface,
      child: const Icon(Icons.album_rounded, color: Colors.white54, size: 34),
    );
  }
}
