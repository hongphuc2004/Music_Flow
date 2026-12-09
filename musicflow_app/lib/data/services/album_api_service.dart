import 'dart:convert';
import '../../core/config/api_client.dart';
import '../../core/config/api_config.dart';
import '../models/album_model.dart';

class AlbumApiService {
  static Future<List<AlbumItem>> fetchAlbums({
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
    final uri = Uri.parse('${ApiConfig.baseUrl}/api/albums')
        .replace(queryParameters: params);
    final res = await ApiClient.get(uri, requireAuth: false);
    if (res.statusCode == 200) {
      final decoded = jsonDecode(res.body);
      final list = (decoded is Map ? decoded['data'] : decoded) as List? ?? [];
      return list
          .whereType<Map<String, dynamic>>()
          .map(AlbumItem.fromJson)
          .toList();
    }
    return [];
  }

  static Future<AlbumItem?> fetchAlbumById(String idOrSlug) async {
    if (idOrSlug.isEmpty) return null;
    final res = await ApiClient.get(
      Uri.parse('${ApiConfig.baseUrl}/api/albums/$idOrSlug'),
      requireAuth: false,
    );
    if (res.statusCode == 200) {
      final decoded = jsonDecode(res.body);
      final data = decoded is Map ? decoded['data'] : null;
      if (data is Map<String, dynamic>) {
        return AlbumItem.fromJson(data);
      }
    }
    return null;
  }
}
