import 'package:flutter/material.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/data/models/song_model.dart';
import 'package:musicflow_app/presentation/widgets/song_options_menu.dart';
import 'home_shared.dart';

enum _ReleaseRegion { all, vietnam, international }

class HomeNewSongReleasesSection extends StatefulWidget {
  final List<Song> songs;
  final Function(Song, {List<Song>? queue}) onSongTap;

  const HomeNewSongReleasesSection({
    super.key,
    required this.songs,
    required this.onSongTap,
  });

  @override
  State<HomeNewSongReleasesSection> createState() =>
      _HomeNewSongReleasesSectionState();
}

class _HomeNewSongReleasesSectionState
    extends State<HomeNewSongReleasesSection> {
  _ReleaseRegion _selectedRegion = _ReleaseRegion.all;
  bool _showExpanded = false;

  static final RegExp _vietnameseCharRegex = RegExp(
    r'[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]',
    caseSensitive: false,
  );

  static const _vnTopicKeywords = [
    'việt',
    'v-pop',
    'vpop',
    'nhạc trẻ',
    'bolero',
    'trữ tình',
    'rap việt',
    'cách mạng',
    'quê hương',
  ];

  static const _intlTopicKeywords = [
    'us-uk',
    'âu mỹ',
    'k-pop',
    'kpop',
    'j-pop',
    'c-pop',
    'hàn quốc',
    'quốc tế',
    'latin',
  ];

  _ReleaseRegion _classifySong(Song song) {
    final topicText = song.topicIds.join(' ').toLowerCase();
    if (topicText.isNotEmpty) {
      if (_vnTopicKeywords.any(topicText.contains)) {
        return _ReleaseRegion.vietnam;
      }
      if (_intlTopicKeywords.any(topicText.contains)) {
        return _ReleaseRegion.international;
      }
    }

    final combined = '${song.title} ${song.artists.join(' ')}';
    return _vietnameseCharRegex.hasMatch(combined)
        ? _ReleaseRegion.vietnam
        : _ReleaseRegion.international;
  }

  String _formatTimeAgo(DateTime? date) {
    final l = LanguageService();
    if (date == null) return l.text('Mới phát hành', 'New release');
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final target = DateTime(date.year, date.month, date.day);
    final diffDays = today.difference(target).inDays;

    if (diffDays <= 0) return l.text('Hôm nay', 'Today');
    if (diffDays == 1) return l.text('Hôm qua', 'Yesterday');
    if (diffDays < 7) return l.text('$diffDays ngày trước', '$diffDays days ago');
    final weeks = diffDays ~/ 7;
    if (weeks < 4) return l.text('$weeks tuần trước', '$weeks weeks ago');
    final months = diffDays ~/ 30;
    if (months < 12) return l.text('$months tháng trước', '$months months ago');
    return l.text('${diffDays ~/ 365} năm trước', '${diffDays ~/ 365} years ago');
  }

  @override
  Widget build(BuildContext context) {
    if (widget.songs.isEmpty) return const SizedBox.shrink();

    final sorted = List<Song>.from(widget.songs)
      ..sort((a, b) {
        if (a.createdAt == null && b.createdAt == null) return 0;
        if (a.createdAt == null) return 1;
        if (b.createdAt == null) return -1;
        return b.createdAt!.compareTo(a.createdAt!);
      });

    final filtered = _selectedRegion == _ReleaseRegion.all
        ? sorted
        : sorted.where((s) => _classifySong(s) == _selectedRegion).toList();

    final displaySongs = filtered.take(_showExpanded ? 24 : 12).toList();

    // Group into columns of 4 songs for ZingMP3-style horizontal swiping on mobile
    final List<List<Song>> columns = [];
    for (int i = 0; i < displaySongs.length; i += 4) {
      columns.add(
        displaySongs.sublist(
          i,
          (i + 4 > displaySongs.length) ? displaySongs.length : i + 4,
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        HomeSectionHeader(
          title: LanguageService().text('Mới Phát Hành', 'New Releases'),
          subtitle: LanguageService().text('Những ca khúc vừa cập nhật trên hệ thống', 'Freshly updated tracks'),
          trailing: TextButton(
            onPressed: () => setState(() => _showExpanded = !_showExpanded),
            child: Text(
              _showExpanded
                  ? LanguageService().text('Thu gọn', 'Collapse')
                  : LanguageService().text('Tất cả >', 'All >'),
            ),
          ),
        ),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              _RegionPill(
                label: LanguageService().text('TẤT CẢ', 'ALL'),
                selected: _selectedRegion == _ReleaseRegion.all,
                onTap: () => setState(() => _selectedRegion = _ReleaseRegion.all),
              ),
              const SizedBox(width: 8),
              _RegionPill(
                label: LanguageService().text('VIỆT NAM', 'VIETNAM'),
                selected: _selectedRegion == _ReleaseRegion.vietnam,
                onTap: () =>
                    setState(() => _selectedRegion = _ReleaseRegion.vietnam),
              ),
              const SizedBox(width: 8),
              _RegionPill(
                label: LanguageService().text('QUỐC TẾ', 'INTERNATIONAL'),
                selected: _selectedRegion == _ReleaseRegion.international,
                onTap: () => setState(
                    () => _selectedRegion = _ReleaseRegion.international),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        if (displaySongs.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
            decoration: BoxDecoration(
              color: HomePalette.card(context),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: HomePalette.cardBorder(context)),
            ),
            child: Text(
              LanguageService().text(
                'Chưa có bài hát mới phát hành ở khu vực này.',
                'No new releases in this region yet.',
              ),
              textAlign: TextAlign.center,
              style: TextStyle(
                color: HomePalette.textSecondary(context),
                fontWeight: FontWeight.w600,
              ),
            ),
          )
        else
          SizedBox(
            height: 304,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: columns.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (context, colIndex) {
                final colSongs = columns[colIndex];
                final colWidth =
                    (MediaQuery.of(context).size.width - 48).clamp(260.0, 340.0);
                return SizedBox(
                  width: colWidth,
                  child: Column(
                    children: colSongs.map((song) {
                      return _NewReleaseSongTile(
                        song: song,
                        timeAgo: _formatTimeAgo(song.createdAt),
                        onTap: () => widget.onSongTap(song, queue: displaySongs),
                      );
                    }).toList(),
                  ),
                );
              },
            ),
          ),
      ],
    );
  }
}

class _RegionPill extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _RegionPill({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    return InkWell(
      borderRadius: BorderRadius.circular(999),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 7),
        decoration: BoxDecoration(
          color: selected ? primary : Colors.transparent,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: selected ? primary : HomePalette.cardBorder(context),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.4,
            color: selected
                ? (Theme.of(context).brightness == Brightness.dark
                    ? Colors.black
                    : Colors.white)
                : HomePalette.textSecondary(context),
          ),
        ),
      ),
    );
  }
}

class _NewReleaseSongTile extends StatelessWidget {
  final Song song;
  final String timeAgo;
  final VoidCallback onTap;

  const _NewReleaseSongTile({
    required this.song,
    required this.timeAgo,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: song.imageUrl.isNotEmpty
                  ? Image.network(
                      song.imageUrl,
                      width: 60,
                      height: 60,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => _fallbackArt(context),
                    )
                  : _fallbackArt(context),
            ),
            const SizedBox(width: 12),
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
                      color: HomePalette.textPrimary(context),
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    song.artists.isNotEmpty
                        ? song.artists.join(', ')
                        : LanguageService().text('Nhiều nghệ sĩ', 'Various Artists'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: HomePalette.textSecondary(context),
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    timeAgo,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: Theme.of(context).hintColor,
                      fontSize: 11,
                    ),
                  ),
                ],
              ),
            ),
            SongOptionsMenu(song: song),
          ],
        ),
      ),
    );
  }

  Widget _fallbackArt(BuildContext context) {
    return Container(
      width: 60,
      height: 60,
      color: HomePalette.card(context),
      child: const Icon(Icons.music_note_rounded, size: 26),
    );
  }
}
