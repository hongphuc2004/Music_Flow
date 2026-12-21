import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:hive_flutter/hive_flutter.dart';
import '../models/song_model.dart';
import 'auth_service.dart';

String dayKey(DateTime day) => day.toIso8601String().substring(0, 10);

/// Only active player time advances this clock. Seeking changes media position,
/// never the stopwatch.
class ListeningClock {
  ListeningClock(this.save, {int Function()? elapsed})
    : _elapsed = elapsed ?? _newTimer();

  final void Function(String, Song, DateTime, int) save;
  final int Function() _elapsed;
  int? _start;
  Song? _song;
  String? _user;

  void update(String? user, Song? song, bool playing) {
    flush();
    _song = song;
    _user = user;
    _start =
        playing &&
            song != null &&
            song.id.isNotEmpty &&
            user != null &&
            user.isNotEmpty
        ? _elapsed()
        : null;
  }

  void flush({DateTime? now}) {
    if (_start == null) return;
    final end = now ?? DateTime.now();
    final tick = _elapsed();
    var cursor = end.subtract(Duration(milliseconds: tick - _start!));
    _start = tick;
    while (cursor.isBefore(end)) {
      final midnight = DateTime(cursor.year, cursor.month, cursor.day + 1);
      final until = midnight.isBefore(end) ? midnight : end;
      final ms = until.difference(cursor).inMilliseconds;
      if (ms > 0) save(_user!, _song!, cursor, ms);
      cursor = until;
    }
  }
}

int Function() _newTimer() {
  final watch = Stopwatch()..start();
  return () => watch.elapsedMilliseconds;
}

class ListeningStatsService extends ChangeNotifier {
  static final instance = ListeningStatsService._();
  ListeningStatsService._() {
    AuthService.currentUserNotifier.addListener(_accountChanged);
  }

  late final _clock = ListeningClock(_record);
  Timer? _timer;
  Future<void> _pending = Future.value();
  Future<Box<dynamic>>? _opening;
  String? get user => AuthService.currentUserNotifier.value?.id;

  void _accountChanged() {
    if (user == _clock._user) return;
    playback(null, false);
    notifyListeners();
  }

  void playback(Song? song, bool active) {
    _clock.update(user, song, active);
    if (_clock._start == null) {
      _timer?.cancel();
      _timer = null;
    } else {
      _timer ??= Timer.periodic(
        const Duration(seconds: 15),
        (_) => _clock.flush(),
      );
    }
  }

  Future<Box<dynamic>> _open() async {
    try {
      await Hive.initFlutter();
      return await Hive.openBox<dynamic>('listening_stats_v1');
    } catch (_) {
      _opening = null;
      rethrow;
    }
  }

  void _record(String owner, Song song, DateTime day, int ms) {
    _pending = _pending.then((_) async {
      try {
        final box = await (_opening ??= _open());
        final date = dayKey(day);
        final key = '$owner:$date:${song.id}';
        final old = box.get(key) as Map?;
        await box.put(key, {
          'date': date,
          'id': song.id,
          'title': song.title,
          'artists': song.artists,
          'topics': song.topicIds,
          'ms': (old?['ms'] as int? ?? 0) + ms,
        });
        if (user == owner) notifyListeners();
      } catch (error) {
        debugPrint('[Insights] $error');
      }
    });
  }

  Future<List<Map>> read({bool flush = false}) async {
    final owner = user;
    if (owner == null) return [];
    if (flush) _clock.flush();
    await _pending;
    final box = await (_opening ??= _open());
    if (owner != user) return [];
    return [
      for (final key in box.keys)
        if (key.toString().startsWith('$owner:')) box.get(key) as Map,
    ];
  }
}

enum ListeningPeriod { week, month, previous }

class ListeningReport {
  final days = <String, int>{};
  final songs = <String, int>{};
  final titles = <String, String>{};
  final artists = <String, int>{};
  final topics = <String, int>{};
  int total = 0;
  int lifetime = 0;

  ListeningReport(
    List<Map> rows,
    DateTime now,
    ListeningPeriod period,
    Map<String, String> names,
  ) {
    final previous = period == ListeningPeriod.previous;
    final start = switch (period) {
      ListeningPeriod.week => DateTime(now.year, now.month, now.day - 6),
      ListeningPeriod.month => DateTime(now.year, now.month),
      ListeningPeriod.previous => DateTime(now.year, now.month - 1),
    };
    final end = previous ? DateTime(now.year, now.month, 0) : now;
    for (
      var d = start;
      !d.isAfter(end);
      d = DateTime(d.year, d.month, d.day + 1)
    ) {
      days[dayKey(d)] = 0;
    }
    for (final row in rows) {
      final ms = row['ms'] as int;
      lifetime += ms;
      final date = row['date'] as String;
      if (!days.containsKey(date)) continue;
      total += ms;
      days[date] = days[date]! + ms;
      final id = row['id'] as String;
      titles[id] = row['title'] as String;
      songs[id] = (songs[id] ?? 0) + ms;
      for (final artist in (row['artists'] as List).cast<String>().toSet()) {
        if (artist.isNotEmpty) artists[artist] = (artists[artist] ?? 0) + ms;
      }
      for (final topic
          in (row['topics'] as List)
              .cast<String>()
              .map((t) => names[t] ?? t)
              .toSet()) {
        if (topic.isEmpty || RegExp(r'^[a-fA-F0-9]{24}$').hasMatch(topic)) {
          continue;
        }
        topics[topic] = (topics[topic] ?? 0) + ms;
      }
    }
  }
}
