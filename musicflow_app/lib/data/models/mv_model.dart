import 'song_model.dart';

class MvItem {
  final String id;
  final String title;
  final String slug;
  final String youtubeId;
  final String thumbnail;
  final List<String> artists;
  final Song? song;
  final int playCount;
  final int periodPlayCount;
  final int? youtubeViewCount;
  final String rankingSource;
  final int rank;
  final String? trend;

  const MvItem({
    required this.id,
    required this.title,
    this.slug = '',
    required this.youtubeId,
    this.thumbnail = '',
    this.artists = const [],
    this.song,
    this.playCount = 0,
    this.periodPlayCount = 0,
    this.youtubeViewCount,
    this.rankingSource = '',
    this.rank = 0,
    this.trend,
  });

  String get resolvedThumbnail => thumbnail.isNotEmpty
      ? thumbnail
      : (youtubeId.isNotEmpty
          ? 'https://i.ytimg.com/vi/$youtubeId/hqdefault.jpg'
          : '');

  String get artistNames =>
      artists.isNotEmpty ? artists.join(', ') : 'MusicFlow Artist';

  factory MvItem.fromJson(Map<String, dynamic> json) {
    final rawArtists = json['artists'];
    final parsedArtists = <String>[];
    if (rawArtists is List) {
      for (final item in rawArtists) {
        if (item is Map && item['name'] != null) {
          parsedArtists.add(item['name'].toString());
        } else if (item is String && item.trim().isNotEmpty) {
          parsedArtists.add(item.trim());
        }
      }
    }

    Song? linkedSong;
    if (json['songId'] is Map<String, dynamic>) {
      linkedSong = Song.fromJson(json['songId'] as Map<String, dynamic>);
    }

    final ytStats = json['youtubeStats'];
    int? ytViews;
    if (ytStats is Map && ytStats['viewCount'] != null) {
      ytViews = int.tryParse(ytStats['viewCount'].toString());
    }

    return MvItem(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      slug: (json['slug'] ?? '').toString(),
      youtubeId: (json['youtubeId'] ?? '').toString(),
      thumbnail: (json['thumbnail'] ?? '').toString(),
      artists: parsedArtists,
      song: linkedSong,
      playCount: int.tryParse((json['playCount'] ?? 0).toString()) ?? 0,
      periodPlayCount:
          int.tryParse((json['periodPlayCount'] ?? 0).toString()) ?? 0,
      youtubeViewCount: ytViews,
      rankingSource: (json['rankingSource'] ?? '').toString(),
      rank: int.tryParse((json['rank'] ?? 0).toString()) ?? 0,
      trend: json['trend']?.toString(),
    );
  }
}
