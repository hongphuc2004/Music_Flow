import 'dart:async';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/services/language_service.dart';
import '../../widgets/voice_search_sheet.dart';
import '../../widgets/collection_tile.dart';
import '../../../data/services/song_api_service.dart';
import '../../../data/services/topic_api_service.dart';
import '../../../data/models/song_model.dart';
import '../../../data/models/topic_model.dart';
import '../../widgets/song_options_menu.dart';
import '../artist/artist_screen.dart';

enum _ResultType { all, songs, artists }

class SearchScreen extends StatefulWidget {
  final Function(Song)? onSongTap;

  const SearchScreen({super.key, this.onSongTap});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  final TextEditingController _searchController = TextEditingController();
  final FocusNode _searchFocusNode = FocusNode();

  List<Song> _searchResults = [];
  List<SearchArtist> _artistResults = [];
  List<String> _searchHistory = [];
  List<Topic> _topics = [];
  List<Song> _topicSongs = [];

  bool _isLoading = false;
  bool _isLoadingTopics = false;
  bool _isLoadingTopicSongs = false;
  String? _errorMessage;
  String? _topicsErrorMessage;
  String? _topicSongsErrorMessage;
  Timer? _debounceTimer;
  int _searchVersion = 0;
  _ResultType _filter = _ResultType.all;
  bool _hasSearched = false;
  bool _isSearchFocused = false;
  Topic? _selectedTopic;

  @override
  void initState() {
    super.initState();
    _loadSearchHistory();
    _loadTopics();
    _searchFocusNode.addListener(_onFocusChange);
  }

  @override
  void dispose() {
    _searchController.dispose();
    _searchFocusNode.removeListener(_onFocusChange);
    _searchFocusNode.dispose();
    _debounceTimer?.cancel();
    super.dispose();
  }

  Future<void> _toggleVoiceSearch() async {
    _searchFocusNode.unfocus();
    final query = await VoiceSearchSheet.show(context);
    if (!mounted) return;
    if (query != null && query.trim().isNotEmpty) {
      final cleanQuery = query.trim();
      _searchController.value = TextEditingValue(
        text: cleanQuery,
        selection: TextSelection.collapsed(offset: cleanQuery.length),
      );
      setState(() {
        _isSearchFocused = true;
        _hasSearched = true;
        _selectedTopic = null;
        _topicSongs = [];
      });
      _performSearch(cleanQuery);
    }
  }

  void _onFocusChange() {
    setState(() {
      _isSearchFocused = _searchFocusNode.hasFocus;
      if (_isSearchFocused) {
        _selectedTopic = null;
        _topicSongs = [];
      }
    });
  }

  Future<void> _loadTopics() async {
    setState(() {
      _isLoadingTopics = true;
      _topicsErrorMessage = null;
    });

    try {
      final topics = await TopicApiService.fetchTopics();
      if (!mounted) return;
      setState(() {
        _topics = topics;
        _isLoadingTopics = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _topicsErrorMessage = e.toString();
        _isLoadingTopics = false;
      });
    }
  }

  Future<void> _loadSongsByTopic(Topic topic) async {
    setState(() {
      _selectedTopic = topic;
      _isLoadingTopicSongs = true;
      _topicSongsErrorMessage = null;
      _isSearchFocused = false;
      _hasSearched = false;
      _searchResults = [];
    });

    _searchFocusNode.unfocus();

    try {
      final songs = await TopicApiService.fetchSongsByTopic(topic.id);
      if (!mounted || _selectedTopic?.id != topic.id) return;
      setState(() {
        _topicSongs = songs;
        _isLoadingTopicSongs = false;
      });
    } catch (e) {
      if (!mounted || _selectedTopic?.id != topic.id) return;
      setState(() {
        _topicSongsErrorMessage = e.toString();
        _isLoadingTopicSongs = false;
      });
    }
  }

  void _backToTopics() {
    setState(() {
      _selectedTopic = null;
      _topicSongs = [];
    });
  }

  Future<void> _loadSearchHistory() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    setState(() {
      _searchHistory = prefs.getStringList('search_history') ?? [];
    });
  }

  Future<void> _saveToHistory(String query) async {
    if (query.trim().isEmpty) return;

    final prefs = await SharedPreferences.getInstance();
    _searchHistory.remove(query);
    _searchHistory.insert(0, query);
    if (_searchHistory.length > 10) {
      _searchHistory = _searchHistory.sublist(0, 10);
    }
    await prefs.setStringList('search_history', _searchHistory);
    if (mounted) setState(() {});
  }

  Future<void> _removeFromHistory(String query) async {
    final prefs = await SharedPreferences.getInstance();
    _searchHistory.remove(query);
    await prefs.setStringList('search_history', _searchHistory);
    setState(() {});
  }

  Future<void> _clearHistory() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('search_history');
    setState(() {
      _searchHistory = [];
    });
  }

  void _onSearch(String query) {
    _debounceTimer?.cancel();
    _searchVersion++;

    if (query.trim().isEmpty) {
      setState(() {
        _hasSearched = false;
        _searchResults = [];
        _artistResults = [];
      });
      return;
    }

    _debounceTimer = Timer(const Duration(milliseconds: 500), () {
      _performSearch(query);
    });
  }

  Future<void> _performSearch(String query) async {
    _debounceTimer?.cancel();
    if (query.trim().isEmpty) return;
    final version = ++_searchVersion;

    setState(() {
      _isLoading = true;
      _errorMessage = null;
      _hasSearched = true;
      _selectedTopic = null;
    });

    try {
      final result = await SongApiService.searchAll(query: query);
      if (!mounted || version != _searchVersion) return;
      setState(() {
        _filter = _ResultType.all;
        _searchResults = result.songs;
        _artistResults = result.artists;
        _isLoading = false;
      });
      _saveToHistory(query);
    } catch (e) {
      if (!mounted || version != _searchVersion) return;
      setState(() {
        _errorMessage = LanguageService().text(
          'Tìm kiếm thất bại',
          'Search failed',
        );
        _isLoading = false;
      });
    }
  }

  void _searchFromHistory(String query) {
    _searchController.text = query;
    _performSearch(query);
  }

  Future<bool> _onWillPop() async {
    if (_hasSearched || _searchController.text.isNotEmpty) {
      _searchController.clear();
      _onSearch('');
      return false;
    }

    if (_isSearchFocused) {
      _searchFocusNode.unfocus();
      setState(() {
        _isSearchFocused = false;
      });
      return false;
    }

    if (_selectedTopic != null) {
      _backToTopics();
      return false;
    }

    return true;
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        final shouldPop = await _onWillPop();
        if (shouldPop && context.mounted) {
          Navigator.of(context).maybePop();
        }
      },
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          child: Stack(
            children: [
              Column(
                children: [
                  _buildSearchBar(),
                  Expanded(child: _buildContent()),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSearchBar() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      child: Row(
        children: [
          Expanded(
            child: RepaintBoundary(
              child: TextField(
                controller: _searchController,
                focusNode: _searchFocusNode,
                textInputAction: TextInputAction.search,
                onChanged: _onSearch,
                onSubmitted: _performSearch,
                style: TextStyle(
                  color: isDark ? Colors.white : AppColors.lightTextPrimary,
                  fontSize: 15,
                ),
                decoration: InputDecoration(
                  hintText: LanguageService().text(
                    'Tìm bài hát, nghệ sĩ...',
                    'Search songs, artists...',
                  ),
                  hintStyle: TextStyle(
                    color: isDark
                        ? AppColors.darkTextSecondary.withOpacity(0.6)
                        : AppColors.lightTextSecondary.withOpacity(0.6),
                  ),
                  prefixIcon: Icon(
                    Icons.search_rounded,
                    color: isDark
                        ? AppColors.darkTextSecondary
                        : AppColors.lightTextSecondary,
                  ),
                  suffixIcon: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ValueListenableBuilder<TextEditingValue>(
                        valueListenable: _searchController,
                        builder: (context, value, _) {
                          if (value.text.isEmpty) {
                            return const SizedBox.shrink();
                          }
                          return IconButton(
                            icon: Icon(
                              Icons.clear_rounded,
                              color: isDark
                                  ? AppColors.darkTextSecondary
                                  : AppColors.lightTextSecondary,
                            ),
                            onPressed: () {
                              _searchController.clear();
                              _onSearch('');
                            },
                          );
                        },
                      ),
                      IconButton(
                        icon: const Icon(
                          Icons.mic_rounded,
                          color: AppColors.primary,
                        ),
                        tooltip: LanguageService().text(
                          'Tìm bằng giọng nói',
                          'Voice search',
                        ),
                        onPressed: _toggleVoiceSearch,
                      ),
                      const SizedBox(width: AppSpacing.xxs),
                    ],
                  ),
                  filled: true,
                  fillColor: isDark
                      ? Colors.white.withOpacity(0.04)
                      : Colors.black.withOpacity(0.02),
                  contentPadding: const EdgeInsets.symmetric(
                    vertical: AppSpacing.sm,
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(30),
                    borderSide: BorderSide(
                      color: isDark
                          ? AppColors.darkBorder
                          : AppColors.lightBorder,
                    ),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(30),
                    borderSide: const BorderSide(
                      color: AppColors.primary,
                      width: 1.5,
                    ),
                  ),
                ),
              ),
            ),
          ),
          if (_isSearchFocused) ...[
            const SizedBox(width: AppSpacing.xs),
            TextButton(
              onPressed: () {
                _searchFocusNode.unfocus();
                _searchController.clear();
                _onSearch('');
                setState(() => _isSearchFocused = false);
              },
              child: Text(
                LanguageService().text('Hủy', 'Cancel'),
                style: TextStyle(
                  color: isDark ? Colors.white : AppColors.lightTextPrimary,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildContent() {
    if (_isSearchFocused || _hasSearched) {
      if (_hasSearched) {
        return _buildSearchResult();
      }
      return _buildSearchHistory();
    }

    if (_selectedTopic != null) {
      return _buildTopicSongs();
    }

    return _buildTopicsGrid();
  }

  Widget _buildTopicsGrid() {
    final theme = Theme.of(context);

    if (_isLoadingTopics) {
      return Center(
        child: CircularProgressIndicator(color: theme.colorScheme.primary),
      );
    }

    if (_topicsErrorMessage != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.wifi_off_rounded,
                size: 56,
                color: theme.disabledColor,
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                LanguageService().text(
                  'Không tải được danh mục',
                  'Could not load categories',
                ),
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                _topicsErrorMessage!,
                style: theme.textTheme.bodyMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.md),
              ElevatedButton(
                onPressed: _loadTopics,
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: AppRadius.smallBorder,
                  ),
                ),
                child: Text(LanguageService().text('Thử lại', 'Retry')),
              ),
            ],
          ),
        ),
      );
    }

    if (_topics.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.category_outlined, size: 56, color: Colors.grey),
            const SizedBox(height: AppSpacing.md),
            Text(
              LanguageService().text(
                'Chưa có chủ đề nào',
                'No topics available yet',
              ),
              style: const TextStyle(color: Colors.grey, fontSize: 15),
            ),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.xs,
          ),
          child: Text(
            LanguageService().text('Khám phá thể loại', 'Explore genres'),
            style: theme.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        Expanded(
          child: GridView.builder(
            padding: const EdgeInsets.all(AppSpacing.md),
            gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 228,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              mainAxisExtent: 84 + MediaQuery.textScalerOf(context).scale(32),
            ),
            itemCount: _topics.length,
            itemBuilder: (context, index) {
              final topic = _topics[index];
              const styles = [
                (Color(0xff7865eb), Icons.graphic_eq_rounded),
                (Color(0xff14837e), Icons.headphones_rounded),
                (Color(0xffc54b75), Icons.album_rounded),
                (Color(0xff416bd2), Icons.piano_rounded),
                (Color(0xffc96b39), Icons.mic_rounded),
                (Color(0xff9054ba), Icons.music_note_rounded),
              ];
              final (color, icon) = styles[index % styles.length];
              return CollectionTile(
                title: topic.name,
                imageUrl: topic.avatar,
                icon: icon,
                color: color,
                onTap: () => _loadSongsByTopic(topic),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildTopicSongs() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    if (_isLoadingTopicSongs) {
      return Center(
        child: CircularProgressIndicator(color: theme.colorScheme.primary),
      );
    }

    if (_topicSongsErrorMessage != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(
                Icons.error_outline_rounded,
                size: 56,
                color: Colors.grey,
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                _topicSongsErrorMessage!,
                style: const TextStyle(color: Colors.grey, fontSize: 14),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.md),
              ElevatedButton(
                onPressed: _selectedTopic == null
                    ? null
                    : () => _loadSongsByTopic(_selectedTopic!),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                ),
                child: Text(LanguageService().text('Thử lại', 'Retry')),
              ),
            ],
          ),
        ),
      );
    }

    if (_topicSongs.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.music_off_rounded, size: 56, color: Colors.grey),
            const SizedBox(height: AppSpacing.md),
            Text(
              LanguageService().text(
                'Chưa có bài hát trong "${_selectedTopic?.name}"',
                'No songs in "${_selectedTopic?.name}" yet',
              ),
              style: const TextStyle(color: Colors.grey, fontSize: 15),
            ),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.xs,
          ),
          child: Row(
            children: [
              IconButton(
                icon: Icon(
                  Icons.arrow_back_ios_new_rounded,
                  color: isDark ? Colors.white : AppColors.lightTextPrimary,
                  size: 20,
                ),
                onPressed: _backToTopics,
              ),
              const SizedBox(width: AppSpacing.xs),
              Text(
                _selectedTopic?.name ?? '',
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.only(bottom: 24),
            itemCount: _topicSongs.length,
            itemBuilder: (context, index) {
              final song = _topicSongs[index];
              return _buildSongTile(song);
            },
          ),
        ),
      ],
    );
  }

  Widget _buildSearchHistory() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    if (_searchHistory.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.search_rounded,
              size: 64,
              color: isDark
                  ? AppColors.darkTextSecondary.withOpacity(0.5)
                  : AppColors.lightTextSecondary.withOpacity(0.5),
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              LanguageService().text(
                'Tìm kiếm bài hát, nghệ sĩ yêu thích',
                'Search for your favorite songs and artists',
              ),
              style: TextStyle(
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.lightTextSecondary,
                fontSize: 15,
              ),
            ),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.xs,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                LanguageService().text('Tìm kiếm gần đây', 'Recent Searches'),
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              TextButton(
                onPressed: _clearHistory,
                child: Text(
                  LanguageService().text('Xóa tất cả', 'Clear all'),
                  style: TextStyle(
                    color: isDark ? AppColors.secondary : AppColors.primary,
                  ),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: ListView.builder(
            itemCount: _searchHistory.length,
            itemBuilder: (context, index) {
              final query = _searchHistory[index];
              return ListTile(
                leading: Icon(
                  Icons.history_rounded,
                  color: isDark
                      ? AppColors.darkTextSecondary
                      : AppColors.lightTextSecondary,
                ),
                title: Text(
                  query,
                  style: TextStyle(
                    color: isDark ? Colors.white : AppColors.lightTextPrimary,
                  ),
                ),
                trailing: IconButton(
                  icon: Icon(
                    Icons.close_rounded,
                    color: isDark
                        ? AppColors.darkTextSecondary
                        : AppColors.lightTextSecondary,
                    size: 18,
                  ),
                  onPressed: () => _removeFromHistory(query),
                ),
                onTap: () => _searchFromHistory(query),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildSearchResult() {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    if (_isLoading) {
      return Center(
        child: CircularProgressIndicator(color: theme.colorScheme.primary),
      );
    }

    if (_errorMessage != null) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              _errorMessage!,
              style: TextStyle(
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.lightTextSecondary,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            ElevatedButton(
              onPressed: () => _performSearch(_searchController.text),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
              ),
              child: Text(LanguageService().text('Thử lại', 'Retry')),
            ),
          ],
        ),
      );
    }

    if (_searchResults.isEmpty && _artistResults.isEmpty) {
      return Center(
        child: Text(
          LanguageService().text('Không tìm thấy kết quả', 'No results found'),
          style: TextStyle(
            color: isDark
                ? AppColors.darkTextSecondary
                : AppColors.lightTextSecondary,
          ),
        ),
      );
    }

    final l = LanguageService();
    return ListView(
      padding: const EdgeInsets.only(bottom: 24),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      children: [
        if (_artistResults.isNotEmpty && _searchResults.isNotEmpty)
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              spacing: 8,
              children: [
                for (final (type, label) in [
                  (_ResultType.all, l.text('Tất cả', 'All')),
                  (_ResultType.songs, l.text('Bài hát', 'Songs')),
                  (_ResultType.artists, l.text('Nghệ sĩ', 'Artists')),
                ])
                  ChoiceChip(
                    label: Text(label),
                    selected: type == _filter,
                    showCheckmark: false,
                    shape: const StadiumBorder(),
                    onSelected: (_) => setState(() => _filter = type),
                  ),
              ],
            ),
          ),
        if (_artistResults.isNotEmpty && _filter != _ResultType.songs) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.md,
              AppSpacing.sm,
              AppSpacing.md,
              AppSpacing.xs,
            ),
            child: Text(
              LanguageService().text('Nghệ sĩ', 'Artists'),
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          ..._artistResults.map(_buildArtistTile),
          const SizedBox(height: AppSpacing.xs),
        ],
        if (_searchResults.isNotEmpty && _filter != _ResultType.artists) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.md,
              AppSpacing.sm,
              AppSpacing.md,
              AppSpacing.xs,
            ),
            child: Text(
              LanguageService().text('Bài hát', 'Songs'),
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          ..._searchResults.map(_buildSongTile),
        ],
      ],
    );
  }

  Widget _buildArtistTile(SearchArtist artist) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return ListTile(
      onTap: () {
        Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => ArtistScreen(artistName: artist.name),
          ),
        );
      },
      leading: CircleAvatar(
        radius: 22,
        backgroundColor: isDark ? AppColors.darkBorder : AppColors.lightBorder,
        backgroundImage: artist.avatar.isNotEmpty
            ? NetworkImage(artist.avatar)
            : null,
        child: artist.avatar.isEmpty
            ? Icon(
                Icons.person_rounded,
                color: isDark ? Colors.white70 : Colors.black45,
              )
            : null,
      ),
      title: Text(
        artist.name,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          color: isDark ? Colors.white : AppColors.lightTextPrimary,
          fontWeight: FontWeight.bold,
          fontSize: 14,
        ),
      ),
      subtitle: Text(
        LanguageService().text('Nghệ sĩ', 'Artist'),
        style: TextStyle(
          color: isDark
              ? AppColors.darkTextSecondary
              : AppColors.lightTextSecondary,
          fontSize: 12,
        ),
      ),
      trailing: Icon(
        Icons.chevron_right_rounded,
        color: isDark
            ? AppColors.darkTextSecondary
            : AppColors.lightTextSecondary,
      ),
    );
  }

  Widget _buildSongTile(Song song) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return InkWell(
      onTap: () => widget.onSongTap?.call(song),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.xs,
        ),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.small),
              child: Image.network(
                song.imageUrl,
                width: 52,
                height: 52,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => Container(
                  width: 52,
                  height: 52,
                  decoration: BoxDecoration(
                    color: isDark
                        ? AppColors.darkBorder
                        : AppColors.lightBorder,
                    borderRadius: BorderRadius.circular(AppRadius.small),
                  ),
                  child: Icon(
                    Icons.music_note_rounded,
                    color: isDark ? Colors.white30 : Colors.black26,
                  ),
                ),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    song.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: isDark ? Colors.white : AppColors.lightTextPrimary,
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    song.artists.join(', '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: isDark
                          ? AppColors.darkTextSecondary
                          : AppColors.lightTextSecondary,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Icon(
                        Icons.play_arrow_rounded,
                        color: isDark
                            ? AppColors.darkTextSecondary.withOpacity(0.7)
                            : AppColors.lightTextSecondary.withOpacity(0.7),
                        size: 14,
                      ),
                      const SizedBox(width: 2),
                      Text(
                        '${song.playCount}',
                        style: TextStyle(
                          color: isDark
                              ? AppColors.darkTextSecondary
                              : AppColors.lightTextSecondary,
                          fontSize: 11,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.xs),
                      Text(
                        '·',
                        style: TextStyle(
                          color: isDark
                              ? AppColors.darkTextSecondary
                              : AppColors.lightTextSecondary,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.xs),
                      Text(
                        _formatDuration(song.duration),
                        style: TextStyle(
                          color: isDark
                              ? AppColors.darkTextSecondary
                              : AppColors.lightTextSecondary,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            IconButton(
              icon: Icon(
                Icons.more_vert_rounded,
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.lightTextSecondary,
                size: 20,
              ),
              onPressed: () {
                showModalBottomSheet(
                  context: context,
                  backgroundColor: Colors.transparent,
                  isScrollControlled: true,
                  builder: (context) => SongOptionsSheet(song: song),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  String _formatDuration(double? durationInSeconds) {
    if (durationInSeconds == null) return "0:00";
    final int totalSeconds = durationInSeconds.toInt();
    final int minutes = totalSeconds ~/ 60;
    final int seconds = totalSeconds % 60;
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }
}
