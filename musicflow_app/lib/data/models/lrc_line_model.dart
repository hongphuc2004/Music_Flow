class LrcWord {
  final Duration startTime;
  final Duration endTime;
  final String text;

  const LrcWord({
    required this.startTime,
    required this.endTime,
    required this.text,
  });
}

class LrcLine {
  final Duration timestamp;
  final String text;
  final List<LrcWord> words;

  const LrcLine({
    required this.timestamp,
    required this.text,
    this.words = const [],
  });
}
