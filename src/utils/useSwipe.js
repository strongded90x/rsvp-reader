import { useRef } from 'react';
import { PanResponder } from 'react-native';

/**
 * useSwipe — panHandlers для View: тап и свайпы в 4 стороны.
 * Обработчики читаются из ref, поэтому всегда актуальны (без пересоздания PanResponder).
 */
export function useSwipe(handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  const pan = useRef(
    PanResponder.create({
      // Берём касание сразу — иначе тап без движения никогда не дойдёт до onTap
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        const h = ref.current;
        const { dx, dy, vx, vy } = g;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        if (absX < 12 && absY < 12) {
          h.onTap && h.onTap();
          return;
        }

        const THRESHOLD = 50;
        const VELOCITY = 0.15;

        if (absX > absY) {
          if (dx > THRESHOLD || vx > VELOCITY * 3) h.onSwipeRight && h.onSwipeRight();
          else if (dx < -THRESHOLD || vx < -VELOCITY * 3) h.onSwipeLeft && h.onSwipeLeft();
        } else if (dy > THRESHOLD || vy > VELOCITY * 3) h.onSwipeDown && h.onSwipeDown();
        else if (dy < -THRESHOLD || vy < -VELOCITY * 3) h.onSwipeUp && h.onSwipeUp();
      },
    })
  ).current;

  return pan.panHandlers;
}
