import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/api_client.dart';
import '../../core/config/api_config.dart';
import '../../core/services/language_service.dart';
import '../../core/theme/app_theme.dart';
import '../models/mv_model.dart';
import '../models/song_model.dart';

class MvApiService {
  static Future<List<MvItem>> fetchMvs({
    int page = 1,
    int limit = 20,
    String? artistId,
    String? query,
  }) async {
    final params = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (artistId != null && artistId.isNotEmpty) 'artistId': artistId,
      if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
    };
    final uri = Uri.parse('${ApiConfig.baseUrl}/api/mvs')
        .replace(queryParameters: params);
    final res = await ApiClient.get(uri, requireAuth: false);
    if (res.statusCode == 200) {
      final decoded = jsonDecode(res.body);
      final list = (decoded is Map ? decoded['data'] : decoded) as List? ?? [];
      return list
          .whereType<Map<String, dynamic>>()
          .map(MvItem.fromJson)
          .toList();
    }
    return [];
  }

  static Future<int?> registerMvPlay(String mvId) async {
    if (mvId.isEmpty) return null;
    try {
      final res = await ApiClient.post(
        Uri.parse('${ApiConfig.baseUrl}/api/mvs/$mvId/play'),
        requireAuth: false,
      );
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        final data = decoded['data'];
        if (data is Map && data['playCount'] != null) {
          return int.tryParse(data['playCount'].toString());
        }
      }
    } catch (_) {}
    return null;
  }

  static Future<void> showMvSheet(
    BuildContext context,
    MvItem mv, {
    void Function(Song song)? onPlaySong,
    void Function(int updatedPlayCount)? onPlayCountUpdated,
  }) async {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tr = LanguageService().tr;

    await showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (modalContext) {
        return Container(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
          decoration: BoxDecoration(
            color: isDark ? const Color(0xFF1B233D) : Colors.white,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: isDark ? Colors.white24 : Colors.black12,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: AspectRatio(
                    aspectRatio: 16 / 9,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        if (mv.resolvedThumbnail.isNotEmpty)
                          Image.network(
                            mv.resolvedThumbnail,
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => Container(
                              color: Colors.black26,
                              child: const Icon(
                                Icons.music_video_rounded,
                                size: 48,
                                color: Colors.white54,
                              ),
                            ),
                          )
                        else
                          Container(
                            color: Colors.black26,
                            child: const Icon(
                              Icons.music_video_rounded,
                              size: 48,
                              color: Colors.white54,
                            ),
                          ),
                        Container(color: Colors.black.withValues(alpha: 0.25)),
                        Center(
                          child: InkWell(
                            onTap: () => _launchYouTube(
                              modalContext,
                              mv,
                              onPlayCountUpdated,
                            ),
                            borderRadius: BorderRadius.circular(40),
                            child: Container(
                              width: 60,
                              height: 60,
                              decoration: const BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: LinearGradient(
                                  colors: [
                                    Color(0xFF06B6D4),
                                    AppColors.primary,
                                  ],
                                ),
                              ),
                              child: const Icon(
                                Icons.play_arrow_rounded,
                                color: Colors.white,
                                size: 36,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  mv.title,
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                    color: isDark ? Colors.white : AppColors.lightTextPrimary,
                  ),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 4),
                Text(
                  mv.artistNames,
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w600,
                    color: isDark
                        ? AppColors.darkTextSecondary
                        : AppColors.lightTextSecondary,
                  ),
                ),
                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: () =>
                        _launchYouTube(modalContext, mv, onPlayCountUpdated),
                    icon: const Icon(Icons.ondemand_video_rounded),
                    label: Text(tr('mv.watchOnYoutube')),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF06B6D4),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                  ),
                ),
                if (mv.song != null && onPlaySong != null) ...[
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.pop(modalContext);
                        onPlaySong(mv.song!);
                      },
                      icon: const Icon(Icons.headphones_rounded),
                      label: Text(tr('mv.playLinkedSong')),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  static Future<void> _launchYouTube(
    BuildContext context,
    MvItem mv,
    void Function(int updatedPlayCount)? onPlayCountUpdated,
  ) async {
    if (mv.youtubeId.isEmpty) return;
    final uri = Uri.parse('https://www.youtube.com/watch?v=${mv.youtubeId}');
    final launched =
        await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(LanguageService().tr('mv.cannotOpenYoutube')),
        ),
      );
      return;
    }
    final nextCount = await registerMvPlay(mv.id);
    if (nextCount != null) {
      onPlayCountUpdated?.call(nextCount);
    }
  }
}
