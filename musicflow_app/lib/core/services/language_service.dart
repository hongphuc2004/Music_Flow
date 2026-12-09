import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class LanguageService extends ChangeNotifier {
  static final LanguageService _instance = LanguageService._internal();
  factory LanguageService() => _instance;
  LanguageService._internal();

  static const String _langKey = 'app_language';
  String _languageCode = 'vi';

  String get languageCode => _languageCode;
  bool get isEnglish => _languageCode == 'en';
  bool get isVietnamese => _languageCode == 'vi';

  Future<void> init() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_langKey);
      if (saved == 'en' || saved == 'vi') {
        _languageCode = saved!;
      }
    } catch (_) {
      _languageCode = 'vi';
    }
    notifyListeners();
  }

  Future<void> setLanguage(String code) async {
    if (code != 'vi' && code != 'en') return;
    if (_languageCode == code) return;
    _languageCode = code;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_langKey, code);
    } catch (_) {}
  }

  String tr(String key) {
    final table = _languageCode == 'en' ? _en : _vi;
    return table[key] ?? _vi[key] ?? key;
  }

  static const Map<String, String> _vi = {
    // Navigation
    'nav.home': 'Trang chủ',
    'nav.trending': 'BXH',
    'nav.search': 'Tìm kiếm',
    'nav.aiAssistant': 'Trợ lý AI',
    'nav.library': 'Thư viện',

    // Settings
    'settings.title': 'Cài đặt',
    'settings.appearance': 'Giao diện',
    'settings.darkMode': 'Chế độ tối',
    'settings.darkModeSub': 'Sử dụng giao diện màu tối cho ứng dụng',
    'settings.language': 'Ngôn ngữ',
    'settings.languageSub': 'Chọn ngôn ngữ hiển thị (Tiếng Việt / English)',
    'settings.other': 'Khác',
    'settings.about': 'Về ứng dụng',

    // Rankings / Charts
    'rankings.title': 'Bảng Xếp Hạng',
    'rankings.subtitle': 'Bài hát, nghệ sĩ và MV nổi bật',
    'rankings.today': 'Hôm nay',
    'rankings.week': 'Tuần này',
    'rankings.month': 'Tháng này',
    'rankings.songsTab': 'Bài hát',
    'rankings.artistsTab': 'Nghệ sĩ',
    'rankings.mvsTab': 'MV',
    'rankings.playAll': 'Phát tất cả',
    'rankings.fallbackNotice':
        'Một số danh mục chưa có đủ lượt phát trong kỳ. Dữ liệu được bổ sung từ lượt nghe tích lũy hoặc thống kê YouTube.',
    'rankings.emptySongs': 'Chưa có bài hát nào.',
    'rankings.emptyArtists': 'Chưa có nghệ sĩ nào.',
    'rankings.emptyMvs': 'Chưa có MV nào.',
    'rankings.playsInPeriod': 'lượt nghe trong kỳ',
    'rankings.cumulativePlays': 'lượt nghe tích lũy',
    'rankings.likes': 'lượt thích',
    'rankings.inCatalog': 'Có trong MusicFlow',
    'rankings.songsCount': 'ca khúc',
    'rankings.youtubeViews': 'lượt xem YouTube',
    'rankings.mvPlays': 'lượt phát',
    'rankings.newOnMusicFlow': 'Mới trên MusicFlow',
    'rankings.loadError': 'Không thể tải bảng xếp hạng.',
    'rankings.retry': 'Thử lại',

    // Albums & MVs
    'albums.title': 'Album Chính Thức',
    'albums.seeAll': 'Xem tất cả',
    'albums.empty': 'Chưa có album nào.',
    'albums.tracks': 'bài hát',
    'albums.playAll': 'Phát Album',
    'albums.loadError': 'Không thể tải danh sách album.',
    'mv.featured': 'MV Nổi Bật',
    'mv.watchOnYoutube': 'Xem trên YouTube',
    'mv.playLinkedSong': 'Nghe bài hát gốc',
    'mv.plays': 'lượt phát',
    'mv.cannotOpenYoutube': 'Không thể mở liên kết YouTube.',
  };

  static const Map<String, String> _en = {
    // Navigation
    'nav.home': 'Home',
    'nav.trending': 'Charts',
    'nav.search': 'Search',
    'nav.aiAssistant': 'AI Assistant',
    'nav.library': 'Library',

    // Settings
    'settings.title': 'Settings',
    'settings.appearance': 'Appearance',
    'settings.darkMode': 'Dark mode',
    'settings.darkModeSub': 'Use dark theme across the app',
    'settings.language': 'Language',
    'settings.languageSub': 'Choose display language (Tiếng Việt / English)',
    'settings.other': 'Other',
    'settings.about': 'About',

    // Rankings / Charts
    'rankings.title': 'Music Charts',
    'rankings.subtitle': 'Top trending songs, artists, and MVs',
    'rankings.today': 'Today',
    'rankings.week': 'This Week',
    'rankings.month': 'This Month',
    'rankings.songsTab': 'Songs',
    'rankings.artistsTab': 'Artists',
    'rankings.mvsTab': 'MVs',
    'rankings.playAll': 'Play All',
    'rankings.fallbackNotice':
        'Some categories do not have enough plays in this period yet. Supplemented with cumulative plays or YouTube stats.',
    'rankings.emptySongs': 'No songs available yet.',
    'rankings.emptyArtists': 'No artists available yet.',
    'rankings.emptyMvs': 'No MVs available yet.',
    'rankings.playsInPeriod': 'plays in period',
    'rankings.cumulativePlays': 'total plays',
    'rankings.likes': 'likes',
    'rankings.inCatalog': 'Available on MusicFlow',
    'rankings.songsCount': 'tracks',
    'rankings.youtubeViews': 'YouTube views',
    'rankings.mvPlays': 'plays',
    'rankings.newOnMusicFlow': 'New on MusicFlow',
    'rankings.loadError': 'Could not load rankings.',
    'rankings.retry': 'Retry',

    // Albums & MVs
    'albums.title': 'Official Albums',
    'albums.seeAll': 'See all',
    'albums.empty': 'No albums available yet.',
    'albums.tracks': 'tracks',
    'albums.playAll': 'Play Album',
    'albums.loadError': 'Could not load albums.',
    'mv.featured': 'Featured MVs',
    'mv.watchOnYoutube': 'Watch on YouTube',
    'mv.playLinkedSong': 'Play original track',
    'mv.plays': 'plays',
    'mv.cannotOpenYoutube': 'Could not open YouTube link.',
  };
}
