import { useRef } from 'react';
import { PanResponder } from 'react-native';

/**
 * useSwipe — возвращает panHandlers для View.
 * Распознаёт 4 направления: left/right/up/down.
 * Порог: 60px перемещения И скорость > 0.2.
 */
export function useSwipe({
  onSwipeLeft,
  onSwipeRight,
  onSwipeUp,
  onSwipeDown,
  onTap,
}) {
  const pan = useRef(
    PanResponder.create({
      // Перехватываем только ощутимые движения — иначе блокируем обычные тапы
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onPanResponderRelease: (_, g) => {
        const { dx, dy, vx, vy } = g;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        // Короткий тап без движения → onTap
        if (absX < 10 && absY < 10) {
          onTap && onTap();
          return;
        }

        const THRESHOLD = 60;
        const VELOCITY = 0.2;

        if (absX > absY) {
          // горизонтальный свайп
          if (dx > THRESHOLD && vx > VELOCITY) onSwipeRight && onSwipeRight();
          else if (dx < -THRESHOLD && vx < -VELOCITY) onSwipeLeft && onSwipeLeft();
        } else {
          // вертикальный свайп
          if (dy > THRESHOLD && vy > VELOCITY) onSwipeDown && onSwipeDown();
          else if (dy < -THRESHOLD && vy < -VELOCITY) onSwipeUp && onSwipeUp();
        }
      },
      // Разрешаем компонентам-детям обрабатывать тапы, если сами не двигаемся
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
    })
  ).current;

  return pan.panHandlers;
}
