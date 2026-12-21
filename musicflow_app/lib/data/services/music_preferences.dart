import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/song_model.dart';
import '../models/topic_model.dart';

class MusicPreferences {
  static const _key = 'musicflow.onboarding.v1';
  final Set<String> topics;
  final Set<String> artists;
  const MusicPreferences({this.topics = const {}, this.artists = const {}});

  static Future<bool> shouldIntroduce() async {
    try {
      return !(await SharedPreferences.getInstance()).containsKey(_key);
    } catch (_) {
      return false;
    }
  }

  Future<bool> finish({String? owner}) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      return await prefs.setString(
        _key,
        jsonEncode({
          if (owner != null && owner.isNotEmpty) 'owner': owner,
          'topics': topics.toList(),
          'artists': artists.toList(),
        }),
      );
    } catch (_) {
      return false;
    }
  }

  // Choices made before login belong only to the first signed-in account.
  static Future<MusicPreferences> forUser(String? id) async {
    const empty = MusicPreferences();
    if (id == null || id.isEmpty) return empty;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (raw == null) return empty;
      final data = jsonDecode(raw) as Map;
      if (data['owner'] != null && data['owner'] != id) return empty;
      final result = MusicPreferences(
        topics: Set<String>.from(data['topics']),
        artists: Set<String>.from(data['artists']),
      );
      if (data['owner'] == null) await result.finish(owner: id);
      return result;
    } catch (_) {
      return empty;
    }
  }

  List<Song> recommend(
    List<Song> suggestions,
    List<Song> catalog,
    List<Topic> genres,
  ) {
    if (topics.isEmpty && artists.isEmpty) return suggestions;
    final names = artists.map(_normalize).toSet();
    final tags = {
      ...topics.map(_normalize),
      for (final t in genres)
        if (topics.contains(t.id)) _normalize(t.name),
    };
    // Preserve the server order for ties and keep room for discovery.
    final seen = <String>{};
    final groups = List.generate(4, (_) => <Song>[]);
    for (final song in suggestions.followedBy(catalog)) {
      if (song.id.isEmpty || !seen.add(song.id)) continue;
      final artist = song.artists.any((a) => names.contains(_normalize(a)));
      final genre = song.topicIds.any((t) => tags.contains(_normalize(t)));
      groups[(artist ? 2 : 0) + (genre ? 1 : 0)].add(song);
    }
    final matches = [...groups[3], ...groups[2], ...groups[1]];
    if (matches.isEmpty) return suggestions;
    final picks = matches.take(8).toList();
    final ids = picks.map((s) => s.id).toSet();
    return [
      ...picks,
      for (final s in suggestions.followedBy(matches))
        if (ids.add(s.id)) s,
    ].take(12).toList();
  }

  static String _normalize(String value) => value.trim().toLowerCase();
}
