import 'package:flutter/material.dart';
import '../../core/services/language_service.dart';
import '../../core/theme/app_theme.dart';

enum CoverSource { featured, releases, library, album, albumGrid }

class PlayerArtworkHero extends StatelessWidget {
  final String url;
  final Widget child;
  const PlayerArtworkHero({super.key, required this.url, required this.child});

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    return Hero(
      tag: 'album_art',
      flightShuttleBuilder: url.isEmpty
          ? null
          : (_, animation, direction, from, to) {
              return AnimatedBuilder(
                animation: animation,
                child: Image.network(
                  url,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => const ColoredBox(
                    color: AppColors.primary,
                    child: Icon(Icons.music_note_rounded, color: Colors.white),
                  ),
                ),
                builder: (_, image) => ClipRRect(
                  borderRadius: BorderRadius.lerp(
                    BorderRadius.circular(AppRadius.small),
                    BorderRadius.circular(220),
                    animation.value.clamp(0.0, 1.0),
                  )!,
                  child: image,
                ),
              );
            },
      child: child,
    );
  }
}

class TrackChange extends StatelessWidget {
  final String track;
  final Widget child;
  const TrackChange({super.key, required this.track, required this.child});
  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 240),
      switchInCurve: Curves.easeOut,
      switchOutCurve: Curves.easeIn,
      child: KeyedSubtree(key: ValueKey(track), child: child),
    );
  }
}

class CoverTransition extends StatelessWidget {
  final CoverSource? source;
  final String id;
  final Widget child;
  const CoverTransition({
    super.key,
    required this.source,
    required this.id,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    if (source == null ||
        id.isEmpty ||
        MediaQuery.disableAnimationsOf(context)) {
      return child;
    }
    return Hero(tag: (source!, id), child: child);
  }
}

/// Leaves tap and scroll gestures to the child and its enclosing scroll view.
class PressScale extends StatefulWidget {
  final Widget child;
  const PressScale({super.key, required this.child});

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  int? _pointer;
  Offset _origin = Offset.zero;
  void _release(PointerEvent event) {
    if (event.pointer == _pointer) setState(() => _pointer = null);
  }

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return widget.child;
    return Listener(
      onPointerDown: (event) {
        if (_pointer != null) return;
        _origin = event.position;
        setState(() => _pointer = event.pointer);
      },
      onPointerMove: (event) {
        if ((event.position - _origin).distance > 12) _release(event);
      },
      onPointerUp: _release,
      onPointerCancel: _release,
      child: AnimatedScale(
        scale: _pointer == null ? 1 : .965,
        duration: Duration(milliseconds: _pointer == null ? 180 : 90),
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}

class HomeEntrance extends StatelessWidget {
  final int order;
  final Widget child;
  const HomeEntrance({super.key, required this.order, required this.child});

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final delay = order * 55;
    return TweenAnimationBuilder<double>(
      duration: Duration(milliseconds: 280 + delay),
      curve: Interval(delay / (280 + delay), 1, curve: Curves.easeOutCubic),
      tween: Tween(begin: 0, end: 1),
      child: child,
      builder: (_, value, content) => Opacity(
        opacity: value,
        child: Transform.translate(
          offset: Offset(0, 14 * (1 - value)),
          child: content,
        ),
      ),
    );
  }
}

class MusicSkeleton extends StatefulWidget {
  final bool home;
  const MusicSkeleton({super.key, this.home = false});
  @override
  State<MusicSkeleton> createState() => _MusicSkeletonState();
}

class _MusicSkeletonState extends State<MusicSkeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _pulse.stop();
      _pulse.value = 1;
    } else if (!_pulse.isAnimating) {
      _pulse.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tint = Theme.of(context).colorScheme.onSurface.withValues(alpha: .14);
    Widget block(double height, {double? width, double radius = 10}) =>
        Container(
          height: height,
          width: width,
          decoration: BoxDecoration(
            color: tint,
            borderRadius: BorderRadius.circular(radius),
          ),
        );
    return Semantics(
      label: LanguageService().text('Đang tải nhạc', 'Loading music'),
      child: FadeTransition(
        opacity: _pulse.drive(Tween(begin: .52, end: 1.0)),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (widget.home) ...[
                Row(
                  children: [
                    block(44, width: 44, radius: 22),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          block(10, width: 92),
                          const SizedBox(height: 8),
                          block(16, width: 146),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 22),
                Row(
                  spacing: 10,
                  children: [
                    for (int i = 0; i < 3; i++)
                      Expanded(child: block(36, radius: 18)),
                  ],
                ),
                const SizedBox(height: 22),
                block(224, radius: 26),
                const SizedBox(height: 20),
                Row(
                  spacing: 10,
                  children: [
                    for (int i = 0; i < 3; i++)
                      Expanded(child: block(96, radius: 20)),
                  ],
                ),
                const SizedBox(height: 24),
              ],
              for (int i = 0; i < 5; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 16),
                  child: Row(
                    children: [
                      block(52, width: 52, radius: 14),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            FractionallySizedBox(
                              widthFactor: i.isEven ? .76 : .58,
                              child: block(13),
                            ),
                            const SizedBox(height: 9),
                            FractionallySizedBox(
                              widthFactor: .4,
                              child: block(10),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
