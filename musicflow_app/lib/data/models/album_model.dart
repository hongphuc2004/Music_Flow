import 'song_model.dart';

class AlbumItem {
  final String id;
  final String title;
  final String slug;
  final String coverImage;
  final String description;
  final int? releaseYear;
  final List<String> artists;
  final List<Song> songs;
  final int songCount;

  const AlbumItem({
    required this.id,
    required this.title,
    this.slug = '',
    this.coverImage = '',
    this.description = '',
    this.releaseYear,
    this.artists = const [],
    this.songs = const [],
    this.songCount = 0,
  });

  String get artistNames =>
      artists.isNotEmpty ? artists.join(', ') : 'MusicFlow';

  factory AlbumItem.fromJson(Map<String, dynamic> json) {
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

    final rawSongs = json['songs'];
    final parsedSongs = <Song>[];
    if (rawSongs is List) {
      for (final item in rawSongs) {
        if (item is Map<String, dynamic>) {
          parsedSongs.add(Song.fromJson(item));
        }
      }
    }

    final rawCount = rawSongs is List ? rawSongs.length : 0;

    return AlbumItem(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      title: (json['title'] ?? json['name'] ?? '').toString(),
      slug: (json['slug'] ?? '').toString(),
      coverImage: (json['coverImage'] ?? json['imageUrl'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      releaseYear: json['releaseYear'] != null
          ? int.tryParse(json['releaseYear'].toString())
          : null,
      artists: parsedArtists,
      songs: parsedSongs,
      songCount: int.tryParse((json['songCount'] ?? rawCount).toString()) ??
          rawCount,
    );
  }
}
