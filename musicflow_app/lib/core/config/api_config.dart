import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import '../utils/slug_util.dart';

/// Android debug follows the USB data connection, independently of API health.
class ApiConfig {
  static const String baseUrlDev = "http://172.16.39.11:5001";
  static const String baseUrlProd = "https://music-flow-30us.onrender.com";

  static const String webBaseUrlDev = "http://localhost:5173";
  static const String webBaseUrlProd = "https://music-flow-bay.vercel.app";

  // Explicit env override if passed via --dart-define
  static const String _customApiBaseUrl = String.fromEnvironment("API_BASE_URL", defaultValue: "");
  static const String _customAppEnv = String.fromEnvironment("APP_ENV", defaultValue: "");

  static String _activeBaseUrl = baseUrlProd;
  static bool _hasInitialized = false;

  static const _usb = MethodChannel('musicflow/usb');
  static Timer? _pendingChange;
  static VoidCallback? onEnvironmentChanged;
  static bool get followsUsb => kDebugMode && !kIsWeb &&
      defaultTargetPlatform == TargetPlatform.android &&
      _customApiBaseUrl.isEmpty && _customAppEnv != 'prod';
  static String get _loopback =>
      Uri.parse(baseUrlDev).replace(host: '127.0.0.1').toString();

  static void _setUsb(bool connected) {
    final next = connected ? _loopback : baseUrlProd;
    if (_activeBaseUrl == next) return;
    _activeBaseUrl = next;
    if (_hasInitialized) {
      debugPrint('[ApiConfig] USB connected=$connected, API: $next');
      onEnvironmentChanged?.call();
    }
  }

  static Future<void> watchUsb() async {
    if (!followsUsb) return;
    _usb.setMethodCallHandler((call) async {
      if (call.method != 'changed' || call.arguments is! bool) return;
      _pendingChange?.cancel();
      // A USB mode change may briefly report a disconnect.
      _pendingChange = Timer(const Duration(milliseconds: 800),
          () => _setUsb(call.arguments as bool));
    });
    try {
      final connected = await _usb.invokeMethod<bool>('watch');
      if (connected != null) _setUsb(connected);
    } on MissingPluginException {
      debugPrint('[ApiConfig] USB status unavailable, keeping current API');
    } on PlatformException catch (e) {
      debugPrint('[ApiConfig] USB status unavailable: ${e.code}');
    }
  }

  static Future<void> init() async {
    if (_hasInitialized) return;

    if (_customApiBaseUrl.isNotEmpty) {
      _activeBaseUrl = _customApiBaseUrl.replaceFirst(RegExp(r'/+$'), '');
    } else if (_customAppEnv == 'prod' || !kDebugMode) {
      _activeBaseUrl = baseUrlProd;
    } else if (followsUsb) {
      _activeBaseUrl = _loopback;
      await watchUsb();
    } else {
      _activeBaseUrl = kIsWeb ? _loopback : baseUrlDev;
    }
    _hasInitialized = true;
    if (kDebugMode) debugPrint('[ApiConfig] API: ${Uri.parse(baseUrl).origin}');
  }

  static String get baseUrl => _activeBaseUrl;
  static bool get isProduction => baseUrl == baseUrlProd;
  static String get webBaseUrl => isProduction ? webBaseUrlProd : webBaseUrlDev;

  // Dynamic API endpoints
  static String get songsEndpoint => "$baseUrl/api/songs";
  static String get authEndpoint => "$baseUrl/api/auth";
  static String get topicsEndpoint => "$baseUrl/api/topics";
  static String get playlistsEndpoint => "$baseUrl/api/playlists";
  static String get favoritesEndpoint => "$baseUrl/api/favorites";
  static String get songLikesEndpoint => "$baseUrl/api/song-likes";
  static String get commentsEndpoint => "$baseUrl/api/comments";
  static String get artistEndpoint => "$baseUrl/api/artist";
  static String get aiPlaylistEndpoint => "$baseUrl/api/ai/playlist";
  static String get aiMoodHistoryEndpoint => "$baseUrl/api/ai/mood/history";
  static String get aiMoodConversationEndpoint => "$baseUrl/api/ai/mood/conversations";
  static String get assistantEndpoint => "$baseUrl/api/ai/assistant";
  static String get assistantMessagesEndpoint => "$assistantEndpoint/messages";
  static String get assistantConversationsEndpoint => "$assistantEndpoint/conversations";
  static String aiMoodConversationByIdEndpoint(String conversationId) => "$aiMoodConversationEndpoint/$conversationId";
  static String get usersMeEndpoint => "$baseUrl/api/users/me";
  static String get usersUpdateEndpoint => "$baseUrl/api/users/update";
  static String get plansEndpoint => "$baseUrl/api/plans";
  static String get subscriptionsEndpoint => "$baseUrl/api/subscriptions";
  static String get adsEndpoint => "$baseUrl/api/ads";
  static String get checkNextAdEndpoint => "$adsEndpoint/check-next";
  static String get bannerAdsEndpoint => "$adsEndpoint/banners";
  static String adImpressionEndpoint(String id) => "$adsEndpoint/$id/impression";
  static String adClickEndpoint(String id) => "$adsEndpoint/$id/click";
  static String get notificationsEndpoint => "$baseUrl/api/notifications";
  static String markNotificationReadEndpoint(String id) => "$notificationsEndpoint/$id/read";
  static String get markAllNotificationsReadEndpoint => "$notificationsEndpoint/read-all";
  static String songStreamUrl(String songId) => "$songsEndpoint/$songId/stream";

  static String get ttsEndpoint => "$baseUrl/api/ai/tts";

  static String artistProfileUrlByName(String artistName) =>
      "$artistEndpoint/profile?name=${Uri.encodeComponent(artistName)}";

  static String artistSuggestionsUrl({
    String? artistId,
    String? artistName,
    int limit = 4,
  }) {
    final queryParams = <String>['limit=$limit'];
    if (artistId != null && artistId.isNotEmpty) {
      queryParams.add('artistId=${Uri.encodeComponent(artistId)}');
    }
    if (artistName != null && artistName.isNotEmpty) {
      queryParams.add('artistName=${Uri.encodeComponent(artistName)}');
    }
    return "$artistEndpoint/suggestions?${queryParams.join('&')}";
  }

  static String songShareUrl(
    String songId, {
    String? title,
    String? artistName,
    String source = 'clipboard',
    String medium = 'share',
  }) {
    if (title != null && title.isNotEmpty) {
      final songSlug = slugify(title);
      final artistSlug = (artistName != null && artistName.isNotEmpty)
          ? slugify(artistName)
          : 'artist';
      return "$webBaseUrl/$artistSlug/$songSlug?utm_source=$source&utm_medium=$medium&utm_campaign=social_sharing";
    }
    return "$webBaseUrl/client/songs/$songId?utm_source=$source&utm_medium=$medium&utm_campaign=social_sharing";
  }

  static String artistShareUrl(
    String? artistId, {
    String? artistName,
    String source = 'clipboard',
    String medium = 'share',
  }) {
    final slug = (artistName != null && artistName.isNotEmpty)
        ? slugify(artistName)
        : (artistId ?? 'artist');
    return "$webBaseUrl/$slug?utm_source=$source&utm_medium=$medium&utm_campaign=artist_sharing";
  }
}
