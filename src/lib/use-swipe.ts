import { useRef, useState, type MouseEvent, type PointerEvent } from "react";

/** Below this distance a press is still a tap. */
const TAP_TOLERANCE_PX = 10;
const SWIPE_DISTANCE_PX = 50;

/**
 * Horizontal swipes with a finger or a pen; a mouse keeps selecting text. The element needs `touch-action: pan-y`, so
 * the browser scrolls vertically and cancels the gesture itself. `offset` is how far the finger has moved the element;
 * it stays 0 when the user prefers reduced motion.
 */
export function useSwipe(onSwipe: (direction: 1 | -1) => void) {
  const gesture = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const [offset, setOffset] = useState(0);

  function onPointerDown(event: PointerEvent) {
    ignoreClick.current = false;
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    gesture.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function onPointerMove(event: PointerEvent) {
    const current = gesture.current;
    if (current?.pointerId !== event.pointerId) return;
    const distance = event.clientX - current.x;
    if (Math.abs(distance) > TAP_TOLERANCE_PX) current.moved = true;
    if (current.moved && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) setOffset(distance);
  }

  function onPointerUp(event: PointerEvent) {
    const current = gesture.current;
    if (current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    setOffset(0);
    const distance = event.clientX - current.x;
    // The browser may still send a click to the button or link where the gesture started.
    ignoreClick.current = current.moved || Math.abs(distance) > TAP_TOLERANCE_PX;
    if (Math.abs(distance) >= SWIPE_DISTANCE_PX && Math.abs(distance) > Math.abs(event.clientY - current.y)) {
      onSwipe(distance < 0 ? 1 : -1);
    }
  }

  function onPointerCancel(event: PointerEvent) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    setOffset(0);
  }

  function onClickCapture(event: MouseEvent) {
    // A click from the keyboard has no pointer before it, so its `detail` is 0.
    if (!ignoreClick.current || event.detail === 0) return;
    ignoreClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return { offset, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture } };
}
