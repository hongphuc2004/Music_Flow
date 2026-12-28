import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import 'package:musicflow_app/core/config/api_config.dart';
import 'package:musicflow_app/core/config/api_client.dart';
import '../models/playlist_model.dart';
import 'auth_service.dart';

class PlaylistCover {
  final String url;
  final String thumbnail;
  final Map<String, String> metadata;
  final Uint8List? bytes;
  final String? format;

  const PlaylistCover({this.url = '', this.thumbnail = '', this.metadata = const {}, this.bytes, this.format});

  factory PlaylistCover.preset(Map data) => PlaylistCover(
    url: data['coverUrl'] ?? '',
    thumbnail: data['thumbnailUrl'] ?? data['coverUrl'] ?? '',
    metadata: {
      'photoId': data['id'] ?? '',
      for (final key in ['photographer', 'photographerUrl', 'unsplashUrl'])
        key: data[key] ?? '',
    },
  );

  static const maxBytes = 5 * 1024 * 1024;
  static PlaylistCover? upload(Uint8List bytes) {
    if (bytes.length < 12 || bytes.length > maxBytes) return null;
    final format = switch (bytes) {
      [0xff, 0xd8, 0xff, ...] => 'jpeg',
      [137, 80, 78, 71, 13, 10, 26, 10, ...] => 'png',
      [82, 73, 70, 70, _, _, _, _, 87, 69, 66, 80, ...] => 'webp',
      _ => null,
    };
    return format == null ? null : PlaylistCover(bytes: bytes, format: format);
  }

  void attach(http.MultipartRequest request) {
    if (bytes != null) {
      request.fields['coverSource'] = 'upload';
      request.files.add(http.MultipartFile.fromBytes('coverImageFile', bytes!,
        filename: 'cover.$format', contentType: http.MediaType('image', format!)));
    } else {
      request.fields.addAll({
        'coverSource': metadata.isEmpty ? '' : 'unsplash',
        'coverImage': url,
        ...metadata,
      });
    }
  }
}

class PlaylistApiService {
  static String get baseUrl => ApiConfig.playlistsEndpoint;

  // ================= GET ALL PLAYLISTS =================
  /// Lấy tất cả playlist của user hiện tại
  static Future<PlaylistResult> getPlaylists() async {
    try {
      final response = await ApiClient.get(
        Uri.parse(baseUrl),
        requireAuth: true,
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        final rawPlaylists = data['playlists'];
        final playlists = <Playlist>[];
        if (rawPlaylists is List) {
          for (final item in rawPlaylists) {
            if (item is Map) {
              try {
                playlists.add(Playlist.fromJson(Map<String, dynamic>.from(item)));
              } catch (_) {}
            }
          }
        }
        return PlaylistResult(success: true, playlists: playlists);
      } else {
        return PlaylistResult(
          success: false,
          message: data['message'] ?? 'Lấy danh sách playlist thất bại',
        );
      }
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }

  // ================= GET SYSTEM PLAYLISTS (public) =================
  /// Lấy playlist hệ thống do admin tạo (public)
  static Future<PlaylistResult> getSystemPlaylists({int limit = 12}) async {
    try {
      final response = await ApiClient.get(
        Uri.parse('$baseUrl/system?limit=$limit'),
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        final List playlistsJson = data['playlists'] ?? [];
        final playlists = playlistsJson
            .map((json) => Playlist.fromJson(json))
            .toList();

        return PlaylistResult(success: true, playlists: playlists);
      }

      return PlaylistResult(
        success: false,
        message: data['message'] ?? 'Lấy playlist hệ thống thất bại',
      );
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }

  // ================= GET SINGLE SYSTEM PLAYLIST (public) =================
  /// Lấy chi tiết playlist hệ thống
  static Future<PlaylistResult> getSystemPlaylist(String playlistId) async {
    try {
      final response = await ApiClient.get(
        Uri.parse('$baseUrl/system/$playlistId'),
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        return PlaylistResult(
          success: true,
          playlist: Playlist.fromJson(data['playlist']),
        );
      }

      return PlaylistResult(
        success: false,
        message: data['message'] ?? 'Lấy chi tiết playlist hệ thống thất bại',
      );
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }

  // ================= GET SINGLE PLAYLIST =================
  /// Lấy chi tiết một playlist
  static Future<PlaylistResult> getPlaylist(String playlistId) async {
    try {
      final response = await ApiClient.get(
        Uri.parse('$baseUrl/$playlistId'),
        requireAuth: true,
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        return PlaylistResult(
          success: true,
          playlist: Playlist.fromJson(data['playlist']),
        );
      } else {
        return PlaylistResult(
          success: false,
          message: data['message'] ?? 'Lấy playlist thất bại',
        );
      }
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }

  static Future<List<PlaylistCover>> randomCovers() async {
    final response = await ApiClient.get(Uri.parse('$baseUrl/random-covers'));
    final data = jsonDecode(response.body);
    if (data['covers'] is! List) return [];
    final covers = (data['covers'] as List).whereType<Map>()
        .map(PlaylistCover.preset).where((cover) => cover.url.isNotEmpty).toList()..shuffle();
    return covers.take(5).toList();
  }

  static Future<PlaylistResult> savePlaylist({
    String? playlistId,
    required String name,
    required String description,
    required bool isPublic,
    PlaylistCover? cover,
  }) async {
    try {
      final create = playlistId == null;
      final uri = Uri.parse(create ? baseUrl : '$baseUrl/$playlistId');
      final response = await ApiClient.multipart(() {
        final request = http.MultipartRequest(create ? 'POST' : 'PUT', uri);
        request.fields.addAll({
          'name': name.trim(), 'description': description.trim(), 'isPublic': isPublic.toString(),
        });
        // Omit unchanged covers to retain their original source and attribution.
        cover?.attach(request);
        return request;
      });
      final data = jsonDecode(response.body);
      if (data['success'] == true && data['playlist'] is Map) {
        return PlaylistResult(success: true, playlist: Playlist.fromJson(data['playlist']));
      }
      return PlaylistResult(success: false, message: data['message']);
    } on NetworkException catch (e) {
      return PlaylistResult(success: false, message: e.message);
    } catch (_) {
      return PlaylistResult(success: false);
    }
  }

  // ================= DELETE PLAYLIST =================
  /// Xóa playlist
  static Future<PlaylistResult> deletePlaylist(String playlistId) async {
    try {
      http.Response response = await ApiClient.delete(
        Uri.parse('$baseUrl/$playlistId'),
      );
      if (response.statusCode == 401) {
        final refreshed = await AuthService.tryRefreshToken();
        if (refreshed) {
          response = await ApiClient.delete(Uri.parse('$baseUrl/$playlistId'));
        }
      }
      final data = jsonDecode(response.body);
      if (response.statusCode == 200 && data['success'] == true) {
        return PlaylistResult(
          success: true,
          message: data['message'] ?? 'Xóa playlist thành công',
        );
      } else {
        return PlaylistResult(
          success: false,
          message: data['message'] ?? 'Xóa playlist thất bại',
        );
      }
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }

  // ================= ADD SONG TO PLAYLIST =================
  /// Thêm bài hát vào playlist
  static Future<PlaylistResult> addSongToPlaylist({
    required String playlistId,
    required String songId,
  }) async {
    try {
      final response = await ApiClient.post(
        Uri.parse('$baseUrl/$playlistId/songs'),
        body: {'songId': songId},
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        return PlaylistResult(
          success: true,
          message: data['message'] ?? 'Thêm bài hát thành công',
          playlist: Playlist.fromJson(data['playlist']),
        );
      } else {
        return PlaylistResult(
          success: false,
          message: data['message'] ?? 'Thêm bài hát thất bại',
        );
      }
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }

  // ================= REMOVE SONG FROM PLAYLIST =================
  /// Xóa bài hát khỏi playlist
  static Future<PlaylistResult> removeSongFromPlaylist({
    required String playlistId,
    required String songId,
  }) async {
    try {
      final response = await ApiClient.delete(
        Uri.parse('$baseUrl/$playlistId/songs/$songId'),
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        return PlaylistResult(
          success: true,
          message: data['message'] ?? 'Xóa bài hát thành công',
          playlist: Playlist.fromJson(data['playlist']),
        );
      } else {
        return PlaylistResult(
          success: false,
          message: data['message'] ?? 'Xóa bài hát thất bại',
        );
      }
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }

  // ================= REORDER SONGS =================
  /// Sắp xếp lại thứ tự bài hát trong playlist
  static Future<PlaylistResult> reorderSongs({
    required String playlistId,
    required List<String> songIds,
  }) async {
    try {
      final response = await ApiClient.put(
        Uri.parse('$baseUrl/$playlistId/reorder'),
        body: {'songIds': songIds},
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        return PlaylistResult(
          success: true,
          message: data['message'] ?? 'Sắp xếp lại thành công',
          playlist: Playlist.fromJson(data['playlist']),
        );
      } else {
        return PlaylistResult(
          success: false,
          message: data['message'] ?? 'Sắp xếp lại thất bại',
        );
      }
    } on NetworkException catch (ne) {
      return PlaylistResult(success: false, message: ne.message);
    } catch (e) {
      return PlaylistResult(success: false, message: 'Lỗi: $e');
    }
  }
}

/// Kết quả trả về từ các API playlist
class PlaylistResult {
  final bool success;
  final String? message;
  final Playlist? playlist;
  final List<Playlist>? playlists;

  PlaylistResult({
    required this.success,
    this.message,
    this.playlist,
    this.playlists,
  });
}
