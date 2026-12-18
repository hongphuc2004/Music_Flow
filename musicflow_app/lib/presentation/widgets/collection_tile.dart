import 'package:flutter/material.dart';

/// A category or library shortcut. The right edge holds artwork or a large icon.
class CollectionTile extends StatelessWidget {
  final String title;
  final String? subtitle;
  final String imageUrl;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;

  const CollectionTile({
    super.key,
    required this.title,
    this.subtitle,
    this.imageUrl = '',
    required this.icon,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final featured = subtitle != null && imageUrl.isNotEmpty;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final base = Color.lerp(color, const Color(0xff100b26), dark ? .48 : .32)!;
    return Material(
      color: base,
      clipBehavior: Clip.antiAlias,
      borderRadius: BorderRadius.circular(20),
      child: Stack(
        fit: StackFit.expand,
        children: [
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [base, Color.lerp(color, base, .28)!],
                begin: Alignment.bottomLeft,
                end: Alignment.topRight,
              ),
            ),
          ),
          Positioned(
            right: -12,
            top: -14,
            child: Transform.rotate(
              angle: .24,
              child: Icon(
                icon,
                size: 94,
                color: Colors.white.withValues(alpha: .14),
              ),
            ),
          ),
          if (imageUrl.isNotEmpty)
            Positioned(
              right: -6,
              top: 10,
              bottom: -16,
              child: Transform.rotate(
                angle: .22,
                child: AspectRatio(
                  aspectRatio: 1,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: Image.network(
                      imageUrl,
                      fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => const SizedBox.shrink(),
                    ),
                  ),
                ),
              ),
            ),
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.bottomLeft,
                end: Alignment.topRight,
                colors: [base, base.withValues(alpha: .85), Colors.transparent],
                stops: const [0, .37, .86],
              ),
            ),
          ),
          Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: onTap,
              child: Padding(
                padding: EdgeInsets.fromLTRB(14, 12, featured ? 88 : 10, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Icon(icon, size: 22, color: Colors.white),
                    ),
                    const Spacer(),
                    Flexible(
                      flex: 4,
                      fit: FlexFit.loose,
                      child: Align(
                        alignment: Alignment.bottomLeft,
                        child: Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                            height: 1.12,
                            fontSize: featured ? 20 : 15,
                          ),
                        ),
                      ),
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        subtitle!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
