import 'dart:math' as math;
import 'package:flutter/material.dart';

class IntroArtwork extends StatelessWidget {
  final bool ai;
  final List<String> covers;
  final Duration motion;
  const IntroArtwork({
    super.key,
    required this.ai,
    required this.covers,
    required this.motion,
  });

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: RepaintBoundary(
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: motion * 2,
        curve: Curves.easeOutCubic,
        builder: (_, v, child) => ai
            ? CustomPaint(painter: _Soundscape(v))
            : Transform.scale(scale: 1.1 - .1 * v, child: child),
        child: ai
            ? null
            : ShaderMask(
                blendMode: BlendMode.dstIn,
                shaderCallback: (r) => const LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Colors.transparent,
                    Colors.white,
                    Colors.white,
                    Colors.transparent,
                  ],
                  stops: [0, .19, .73, 1],
                ).createShader(r),
                child: ClipRect(
                  child: LayoutBuilder(
                    builder: (_, box) {
                      final side = math.max(box.maxWidth, box.maxHeight) * .385;
                      return Transform.rotate(
                        angle: -.18,
                        child: Stack(
                          clipBehavior: Clip.none,
                          children: [
                            for (int i = 0; i < 9; i++)
                              Positioned(
                                left:
                                    (box.maxWidth - side) / 2 +
                                    (i % 3 - 1) * (side + 11),
                                top:
                                    (box.maxHeight - side) / 2 +
                                    (i ~/ 3 - 1) * (side + 11) +
                                    (i % 3 == 1 ? 0 : side * .21),
                                width: side,
                                height: side,
                                child: _cover(i),
                              ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ),
      ),
    ),
  );

  Widget _cover(int index) {
    final fallback = CustomPaint(painter: _CoverArt(index));
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: index >= covers.length
          ? fallback
          : Image.network(
              covers[index],
              fit: BoxFit.cover,
              cacheWidth: 480,
              frameBuilder: (_, child, frame, __) =>
                  frame == null ? fallback : child,
              errorBuilder: (_, __, ___) => fallback,
            ),
    );
  }
}

class _CoverArt extends CustomPainter {
  final int index;
  const _CoverArt(this.index);
  @override
  void paint(Canvas c, Size s) {
    const colors = [
      0xffab83ff,
      0xffffae72,
      0xff59cde0,
      0xffff7b99,
      0xff8972ff,
      0xff8be0c2,
      0xff648aff,
      0xffed90dc,
      0xffffba84,
    ];
    final ink = Color(colors[index]);
    final dark = Color.lerp(ink, const Color(0xff060515), .83)!;
    final r = Offset.zero & s;
    c.drawRect(
      r,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [ink, dark],
        ).createShader(r),
    );
    final u = s.width;
    if (index % 3 == 1) {
      c.drawCircle(
        Offset(u * .5, u * .42),
        u * .23,
        Paint()..color = const Color(0xffffeacb),
      );
      for (int j = 0; j < 6; j++) {
        final y = u * (.5 + j * .09);
        c.drawPath(
          Path()
            ..moveTo(0, y)
            ..quadraticBezierTo(u * .35, y - u * .28, u * .65, y)
            ..lineTo(u, y - u * .14)
            ..lineTo(u, u)
            ..lineTo(0, u)
            ..close(),
          Paint()..color = Color.lerp(ink, dark, (j + 1) / 6)!,
        );
      }
    } else {
      for (int j = 0; j < 22; j++) {
        c.drawOval(
          Rect.fromCenter(
            center: Offset(
              u * (index.isEven ? 0.35 : .65),
              u * (.12 + j * .036),
            ),
            width: u * (.25 + .56 * math.sin(j * .15)),
            height: u * .36,
          ),
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.6
            ..color = Color.lerp(Colors.white, ink, j / 22)!,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_CoverArt old) => old.index != index;
}

class _Soundscape extends CustomPainter {
  final double phase;
  const _Soundscape(this.phase);
  @override
  void paint(Canvas c, Size s) {
    final r = Offset.zero & s;
    c.drawRect(
      r,
      Paint()
        ..shader = const RadialGradient(
          colors: [Color(0x705e42de), Color(0x00110e22)],
          radius: .54,
        ).createShader(r),
    );
    final p = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..shader = const LinearGradient(
        colors: [
          Color(0x307758ff),
          Color(0xdc9e83ff),
          Color(0xe4f7b4ee),
          Color(0xe553f5ed),
          Color(0x3349a7ff),
        ],
      ).createShader(r);
    for (int i = 0; i < 46; i++) {
      final t = i / 45;
      final path = Path();
      for (int k = 0; k <= 144; k++) {
        final x = k / 144;
        final envelope = math.sin(math.pi * x);
        final amp =
            math.sin(x * 10 + phase * 3 + t * 3.5) * .23 +
            math.cos(x * 16 - t * 4) * .11;
        final y = s.height * (.5 + envelope * amp + (t - .5) * .1);
        if (k == 0) {
          path.moveTo(0, y);
        } else {
          path.lineTo(x * s.width, y);
        }
      }
      c.drawPath(path, p);
    }
    final rand = math.Random(21);
    for (int i = 0; i < 72; i++) {
      final point = Offset(
        rand.nextDouble() * s.width,
        s.height * (.1 + .8 * rand.nextDouble()),
      );
      c.drawCircle(
        point,
        rand.nextDouble() * 1.6,
        Paint()
          ..color = Colors.white.withValues(
            alpha: .2 + rand.nextDouble() * .55,
          ),
      );
    }
  }

  @override
  bool shouldRepaint(_Soundscape old) => phase != old.phase;
}
