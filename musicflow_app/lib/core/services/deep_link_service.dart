import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:musicflow_app/core/audio/global_audio_state.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/data/services/song_api_service.dart';
import 'package:musicflow_app/presentation/screens/player/player_screen.dart';

class DeepLinkService {
  static final GlobalKey<NavigatorState> navigatorKey =
      GlobalKey<NavigatorState>();
  static final AppLinks _appLinks = AppLinks();
  static StreamSubscription<Uri>? _linkSubscription;
  static String? _pendingUrl;
  static bool _isMainReady = false;
  static String? _lastHandledUrl;
  static DateTime? _lastHandledAt;
  static const _systemSegments = {
    'api',
    'auth',
    'admin',
    'artist',
    'client',
    'settings',
    'accounts',
    'topics',
    'playlists',
    'favorites',
    'share',
  };

  /// Extract song ID or SoundCloud-style slug from web share URLs or app custom links.
  static Map<String, String>? parseDeepLink(String urlOrPath) {
    if (urlOrPath.isEmpty) return null;
    final trimmed = urlOrPath.trim();

    // 1. Check ID-based link: /client/songs/:id or /songs/:id
    final idRegex = RegExp(r'(?:client\/)?songs\/([a-fA-F0-9]{24}|[a-zA-Z0-9_-]{10,40})');
    final idMatch = idRegex.firstMatch(trimmed);
    if (idMatch != null && idMatch.groupCount >= 1) {
      return {'type': 'id', 'id': idMatch.group(1)!};
    }

    // 2. Check SoundCloud-style link: /:artistSlug/:songSlug
    try {
      final uri = Uri.parse(trimmed.startsWith('http') || trimmed.startsWith('musicflow://')
          ? trimmed
          : 'https://musicflow.vn${trimmed.startsWith('/') ? '' : '/'}$trimmed');

      final rawSegments = uri.pathSegments.where((s) => s.isNotEmpty).toList();
      final segments =
          uri.scheme == 'musicflow' && uri.host.isNotEmpty
              ? [uri.host, ...rawSegments]
              : rawSegments;
      if (segments.length == 2) {
        final artistSlug = segments[0];
        final songSlug = segments[1];

        if (!_systemSegments.contains(artistSlug.toLowerCase())) {
          return {
            'type': 'slug',
            'artistSlug': artistSlug,
            'songSlug': songSlug,
          };
        }
      }
    } catch (_) {
      // ignore parsing error
    }

    return null;
  }

  /// Backward-compatible extraction of song ID
  static String? extractSongId(String urlOrPath) {
    final parsed = parseDeepLink(urlOrPath);
    if (parsed != null && parsed['type'] == 'id') {
      return parsed['id'];
    }
    return null;
  }

  /// Handles incoming URL or path, fetches song, starts playback, and opens PlayerScreen.
  static Future<bool> handleDeepLink(BuildContext context, String urlOrPath) async {
    final parsed = parseDeepLink(urlOrPath);
    if (parsed == null) return false;

    try {
      Song? song;
      if (parsed['type'] == 'slug') {
        song = await SongApiService.fetchSongBySlug(
          parsed['artistSlug']!,
          parsed['songSlug']!,
        );
      } else if (parsed['type'] == 'id') {
        song = await SongApiService.fetchSongById(parsed['id']!);
      }

      if (song == null) return false;

      // Start playback in global audio state
      GlobalAudioState().playSong(song);

      if (context.mounted) {
        Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => PlayerScreen(song: song!),

          ),
        );
      }
      return true;
    } catch (e) {
      debugPrint('DeepLinkService error: $e');
      return false;
    }
  }

  /// Initialize OS deep link listeners for cold-start and foreground links.
  static Future<void> init() async {
    try {
      final initialUri = await _appLinks.getInitialLink();
      if (initialUri != null) {
        _enqueueOrHandle(initialUri.toString());
      }
    } catch (e) {
      debugPrint('DeepLinkService getInitialLink error: $e');
    }

    await _linkSubscription?.cancel();
    _linkSubscription = _appLinks.uriLinkStream.listen(
      (uri) => _enqueueOrHandle(uri.toString()),
      onError: (err) => debugPrint('DeepLinkService stream error: $err'),
    );
  }

  /// Mark main navigation ready and open any queued cold-start deep link.
  static Future<void> markReadyAndConsumePending() async {
    _isMainReady = true;
    final pending = _pendingUrl;
    _pendingUrl = null;
    if (pending != null) {
      await _openWithNavigatorKey(pending);
    }
  }

  static void _enqueueOrHandle(String url) {
    if (parseDeepLink(url) == null) return;
    if (!_isMainReady || navigatorKey.currentState == null) {
      _pendingUrl = url;
      return;
    }
    unawaited(_openWithNavigatorKey(url));
  }

  static Future<void> _openWithNavigatorKey(String url) async {
    final now = DateTime.now();
    if (_lastHandledUrl == url &&
        _lastHandledAt != null &&
        now.difference(_lastHandledAt!).inSeconds < 2) {
      return;
    }
    _lastHandledUrl = url;
    _lastHandledAt = now;

    final ctx = navigatorKey.currentContext;
    if (ctx == null || !ctx.mounted) {
      _pendingUrl = url;
      return;
    }
    await handleDeepLink(ctx, url);
  }

  /// Backward-compatible handler by songId
  static Future<bool> handleSongDeepLink(BuildContext context, String songId) async {
    return handleDeepLink(context, '/client/songs/$songId');
  }
}
