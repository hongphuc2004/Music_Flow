import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:musicflow_app/core/services/language_service.dart';
import 'package:musicflow_app/data/models/lrc_line_model.dart';

class SyncedLyricsView extends StatefulWidget {
  final List<LrcLine> lyrics;
  final Color accent;
  final Duration currentPosition;
  final ValueChanged<Duration>? onLineTap;
  final bool isSynced;
  final bool isKaraokeMode;

  const SyncedLyricsView({
    super.key,
    required this.lyrics,
    this.accent = const Color(0xff93e9f5),
    required this.currentPosition,
    this.onLineTap,
    this.isSynced = true,
    this.isKaraokeMode = true,
  });

  @override
  State<SyncedLyricsView> createState() => _SyncedLyricsViewState();
}

class _SyncedLyricsViewState extends State<SyncedLyricsView>
    with SingleTickerProviderStateMixin {
  final ScrollController _scrollController = ScrollController();
  final Map<int, GlobalKey> _lineKeys = {};
  final Stopwatch _positionWatch = Stopwatch();
  late final Ticker _ticker;
  Duration _basePosition = Duration.zero;
  Duration _smoothPosition = Duration.zero;
  int _activeIndex = -1;

  bool get _hasWordSync =>
      widget.isKaraokeMode && widget.isSynced && widget.lyrics.isNotEmpty;

  GlobalKey _getKeyForIndex(int index) {
    return _lineKeys.putIfAbsent(index, () => GlobalKey());
  }

  @override
  void initState() {
    super.initState();
    _basePosition = widget.currentPosition;
    _smoothPosition = widget.currentPosition;
    _ticker = createTicker(_onTick);
    if (_hasWordSync) {
      _ticker.start();
    }
    if (widget.isSynced) {
      _activeIndex = _findActiveIndex(_smoothPosition, widget.lyrics);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _autoScrollToActiveLine();
      });
    }
  }

  void _onTick(Duration _) {
    if (!mounted || !_hasWordSync || !_positionWatch.isRunning) return;
    final elapsed = _positionWatch.elapsed;
    if (elapsed > const Duration(milliseconds: 280)) {
      _positionWatch.stop();
      return;
    }
    final nextPos = _basePosition + elapsed;
    final nextActive = _findActiveIndex(nextPos, widget.lyrics);
    final activeChanged = nextActive != _activeIndex;
    setState(() {
      _smoothPosition = nextPos;
      if (activeChanged) {
        _activeIndex = nextActive;
      }
    });
    if (activeChanged) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _autoScrollToActiveLine();
      });
    }
  }

  @override
  void didUpdateWidget(covariant SyncedLyricsView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_hasWordSync && !_ticker.isActive) {
      _ticker.start();
    } else if (!_hasWordSync && _ticker.isActive) {
      _ticker.stop();
    }

    if (widget.currentPosition != oldWidget.currentPosition) {
      _basePosition = widget.currentPosition;
      _smoothPosition = widget.currentPosition;
      if (widget.currentPosition > Duration.zero) {
        _positionWatch
          ..reset()
          ..start();
      } else {
        _positionWatch.stop();
      }
    }

    if (!widget.isSynced) {
      _activeIndex = -1;
      return;
    }

    final nextActive = _findActiveIndex(_smoothPosition, widget.lyrics);

    if (nextActive != _activeIndex) {
      _activeIndex = nextActive;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _autoScrollToActiveLine();
      });
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    _positionWatch.stop();
    _scrollController.dispose();
    super.dispose();
  }

  int _findActiveIndex(Duration position, List<LrcLine> lines) {
    if (lines.isEmpty) {
      return -1;
    }

    for (int i = lines.length - 1; i >= 0; i--) {
      if (position >= lines[i].timestamp) {
        return i;
      }
    }

    return -1;
  }

  void _autoScrollToActiveLine() {
    if (!mounted || _activeIndex < 0) {
      return;
    }

    if (_activeIndex <= 0) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          0.0,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOutCubic,
        );
      }
      return;
    }

    final key = _lineKeys[_activeIndex];
    final ctx = key?.currentContext;
    if (ctx != null) {
      Scrollable.ensureVisible(
        ctx,
        alignment: 0.35,
        duration: const Duration(milliseconds: 320),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.lyrics.isEmpty) {
      return Center(
        child: Text(
          LanguageService().text('Bài hát chưa có lời', 'No lyrics available'),
          style: const TextStyle(color: Colors.white54, fontSize: 16),
        ),
      );
    }

    return ShaderMask(
      blendMode: BlendMode.dstIn,
      shaderCallback: (bounds) => const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [
          Colors.transparent,
          Colors.white,
          Colors.white,
          Colors.transparent,
        ],
        stops: [0, .06, .88, 1],
      ).createShader(bounds),
      child: ListView.builder(
        controller: _scrollController,
        physics: const BouncingScrollPhysics(),
        cacheExtent: 5000.0,
        padding: const EdgeInsets.only(
          left: 20,
          right: 20,
          top: 14,
          bottom: 120,
        ),
        itemCount: widget.lyrics.length,
        itemBuilder: (context, index) {
          final line = widget.lyrics[index];
          final isActive = index == _activeIndex;

          final nextLine = index + 1 < widget.lyrics.length
              ? widget.lyrics[index + 1]
              : null;
          final karaokeWords =
              widget.isKaraokeMode && isActive && widget.isSynced
              ? _getKaraokeWords(line, nextLine)
              : const <LrcWord>[];

          return InkWell(
            key: _getKeyForIndex(index),
            onTap: !widget.isSynced || widget.onLineTap == null
                ? null
                : () => widget.onLineTap!(line.timestamp),
            highlightColor: Colors.transparent,
            splashColor: Colors.transparent,
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              margin: const EdgeInsets.symmetric(vertical: 3),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              alignment: Alignment.centerLeft,
              decoration: BoxDecoration(
                color: isActive
                    ? widget.accent.withValues(alpha: .10)
                    : Colors.transparent,
                borderRadius: BorderRadius.circular(16),
              ),
              child: isActive && widget.isSynced && karaokeWords.isNotEmpty
                  ? _buildKaraokeWordLine(karaokeWords, _smoothPosition)
                  : AnimatedDefaultTextStyle(
                      duration: const Duration(milliseconds: 220),
                      textAlign: TextAlign.start,
                      style: TextStyle(
                        color: widget.isSynced
                            ? (isActive ? widget.accent : Colors.white60)
                            : Colors.white.withValues(alpha: .86),
                        fontSize: widget.isSynced ? 20 : 18,
                        fontWeight: isActive
                            ? FontWeight.w800
                            : FontWeight.w600,
                        letterSpacing: -.2,
                        height: 1.38,
                        shadows: isActive && widget.isSynced && !_hasWordSync
                            ? [
                                Shadow(
                                  color: Colors.black.withOpacity(0.85),
                                  offset: const Offset(0, 2),
                                  blurRadius: 10,
                                ),
                              ]
                            : null,
                      ),
                      child: Text(
                        line.text.isEmpty ? '...' : line.text,
                        textAlign: TextAlign.start,
                        softWrap: true,
                      ),
                    ),
            ),
          );
        },
      ),
    );
  }

  List<LrcWord> _getKaraokeWords(LrcLine line, LrcLine? nextLine) {
    if (line.words.isNotEmpty) return line.words;
    final tokens = line.text
        .trim()
        .split(RegExp(r'\s+'))
        .where((t) => t.isNotEmpty)
        .toList();
    if (tokens.isEmpty) return const [];

    final startMs = line.timestamp.inMilliseconds;
    final nextMs = nextLine?.timestamp.inMilliseconds;
    final endMs = (nextMs != null && nextMs > startMs)
        ? nextMs
        : startMs + (tokens.length * 350).clamp(1500, 5000);
    final totalMs = (endMs - startMs).clamp(400, 60000);
    final totalWeight = tokens.fold<int>(0, (sum, t) => sum + t.length + 1);

    double cursor = startMs.toDouble();
    final List<LrcWord> estimated = [];
    for (int i = 0; i < tokens.length; i++) {
      final token = tokens[i];
      final share = ((token.length + 1) / totalWeight) * totalMs;
      final wStartMs = cursor.round();
      final wEndMs = i == tokens.length - 1 ? endMs : (cursor + share).round();
      cursor += share;
      estimated.add(
        LrcWord(
          startTime: Duration(milliseconds: wStartMs),
          endTime: Duration(
            milliseconds: wEndMs <= wStartMs ? wStartMs + 50 : wEndMs,
          ),
          text: token,
        ),
      );
    }
    return estimated;
  }

  Widget _buildKaraokeWordLine(List<LrcWord> words, Duration position) {
    final activeColor = widget.accent;
    const dimColor = Colors.white60;
    const baseStyle = TextStyle(
      fontSize: 20,
      fontWeight: FontWeight.w800,
      letterSpacing: -0.2,
      height: 1.38,
      color: Colors.white,
    );

    return Wrap(
      alignment: WrapAlignment.start,
      spacing: 6,
      runSpacing: 4,
      children: words.map((w) {
        final wStartMs = w.startTime.inMilliseconds;
        final wEndMs = w.endTime.inMilliseconds;
        final posMs = position.inMilliseconds;

        if (posMs >= wEndMs) {
          return Text(w.text, style: baseStyle.copyWith(color: activeColor));
        }
        if (posMs <= wStartMs) {
          return Text(w.text, style: baseStyle.copyWith(color: dimColor));
        }

        final durMs = (wEndMs - wStartMs).clamp(60, 60000);
        final ratio = ((posMs - wStartMs) / durMs).clamp(0.0, 1.0);
        final featherEnd = (ratio + 0.08).clamp(0.0, 1.0);

        return ShaderMask(
          blendMode: BlendMode.srcIn,
          shaderCallback: (bounds) => LinearGradient(
            colors: [activeColor, activeColor, dimColor, dimColor],
            stops: [0.0, ratio, featherEnd, 1.0],
          ).createShader(bounds),
          child: Text(w.text, style: baseStyle),
        );
      }).toList(),
    );
  }
}
