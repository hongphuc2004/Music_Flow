import 'package:musicflow_app/data/models/lrc_line_model.dart';

class LrcParser {
  static final RegExp _timestampRegExp = RegExp(
    r'\[(\d{1,2})\s*:\s*(\d{1,2})(?:[\.,](\d{1,3}))?\]',
  );
  static final RegExp _wordTagRegExp = RegExp(
    r'<(\d{1,2})\s*:\s*(\d{1,2})(?:[\.,](\d{1,3}))?>',
  );

  static List<LrcLine> parse(String lrcContent) {
    if (lrcContent.trim().isEmpty) {
      return const [];
    }

    // Normalize line endings and handle literal "\\n" copied from some editors/APIs.
    var normalized = lrcContent.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
    if (!normalized.contains('\n') && normalized.contains(r'\n')) {
      normalized = normalized.replaceAll(r'\n', '\n');
    }

    final List<LrcLine> parsed = [];
    final lines = normalized.split('\n');

    for (final rawLine in lines) {
      final line = rawLine.trim();
      if (line.isEmpty) {
        continue;
      }

      final matches = _timestampRegExp.allMatches(line).toList();
      if (matches.isEmpty) {
        continue;
      }

      final rawBody = line.replaceAll(_timestampRegExp, '').trim();
      final wordMatches = _wordTagRegExp.allMatches(rawBody).toList();
      final List<LrcWord> words = [];
      String text = rawBody;

      if (wordMatches.isNotEmpty) {
        final List<Duration> tagTimes = wordMatches.map((wm) {
          final m = int.tryParse(wm.group(1) ?? '0') ?? 0;
          final s = int.tryParse(wm.group(2) ?? '0') ?? 0;
          final f = _fractionToMilliseconds(wm.group(3) ?? '0');
          return Duration(minutes: m, seconds: s, milliseconds: f);
        }).toList();

        for (int i = 0; i < wordMatches.length; i++) {
          final wStart = tagTimes[i];
          final nextStart = i + 1 < wordMatches.length ? tagTimes[i + 1] : null;
          final segEnd = i + 1 < wordMatches.length ? wordMatches[i + 1].start : rawBody.length;
          final wText = rawBody.substring(wordMatches[i].end, segEnd).trim();
          if (wText.isEmpty) continue;
          final wEnd = nextStart != null && nextStart >= wStart
              ? nextStart
              : wStart + const Duration(milliseconds: 400);
          words.add(LrcWord(startTime: wStart, endTime: wEnd, text: wText));
        }
        text = words.isNotEmpty
            ? words.map((w) => w.text).join(' ')
            : rawBody.replaceAll(_wordTagRegExp, '').trim();
      }

      for (final match in matches) {
        final minute = int.tryParse(match.group(1) ?? '0') ?? 0;
        final second = int.tryParse(match.group(2) ?? '0') ?? 0;
        final fractionRaw = match.group(3) ?? '0';
        final millisecond = _fractionToMilliseconds(fractionRaw);

        parsed.add(
          LrcLine(
            timestamp: Duration(
              minutes: minute,
              seconds: second,
              milliseconds: millisecond,
            ),
            text: text,
            words: words,
          ),
        );
      }
    }

    parsed.sort((a, b) => a.timestamp.compareTo(b.timestamp));
    return parsed;
  }

  static int _fractionToMilliseconds(String fraction) {
    if (fraction.length == 1) {
      return int.parse(fraction) * 100;
    }
    if (fraction.length == 2) {
      return int.parse(fraction) * 10;
    }
    return int.parse(fraction.substring(0, 3));
  }
}
