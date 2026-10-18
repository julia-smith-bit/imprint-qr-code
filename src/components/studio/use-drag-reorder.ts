import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { dropTarget } from "@/lib/reorder";

/**
 * What happens after a move: it is said out loud ("Moved “Breakfast” to
 * position 6.") and focus follows the moved card's position picker.
 */
export function useMoveFeedback() {
  const [message, setMessage] = useState("");
  const [focus, setFocus] = useState<{ key: string; token: number } | null>(null);
  return {
    message,
    moved(key: string, label: string, to: number) {
      setMessage(`Moved ${label} to position ${to + 1}.`);
      setFocus((current) => ({ key, token: (current?.token ?? 0) + 1 }));
    },
    focusToken(key: string): number | undefined {
      return focus?.key === key ? focus.token : undefined;
    },
  };
}

/** Drag and drop only where it works well: a mouse or trackpad, desktop width. */
const DESKTOP = "(pointer: fine) and (min-width: 1024px)";

function useDesktop(): boolean {
  // False on the server and on first render, so markup matches before hydration.
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(DESKTOP);
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

/**
 * Native drag and drop for a studio list, desktop only. A card can only be
 * dragged by its grip (the card is draggable while the pointer is down on
 * it), so typing and selecting text in the card's fields still work.
 * `dropBefore` is where the drop line shows: before that row, or after the
 * last row when it equals the list length. Esc or dropping elsewhere cancels.
 */
export function useDragReorder(count: number, onMove: (from: number, to: number) => void) {
  const enabled = useDesktop();
  const [armed, setArmed] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropBefore, setDropBefore] = useState<number | null>(null);
  const dropRef = useRef<number | null>(null);

  useEffect(() => {
    if (armed === null) return;
    const release = () => setArmed((current) => (dragging === null ? null : current));
    window.addEventListener("pointerup", release);
    return () => window.removeEventListener("pointerup", release);
  }, [armed, dragging]);

  function reset() {
    setArmed(null);
    setDragging(null);
    setDropBefore(null);
    dropRef.current = null;
  }

  function gripProps(index: number) {
    return {
      onPointerDown: (event: PointerEvent) => {
        if (event.button === 0) setArmed(index);
      },
    };
  }

  function rowProps(index: number) {
    if (!enabled) return {};
    return {
      draggable: armed === index,
      onDragStart: (event: DragEvent) => {
        if (armed !== index) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(index));
        setDragging(index);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (dragging === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const box = event.currentTarget.getBoundingClientRect();
        const before = event.clientY < box.top + box.height / 2 ? index : index + 1;
        if (dropRef.current !== before) {
          dropRef.current = before;
          setDropBefore(before);
        }
      },
      onDrop: drop,
      onDragEnd: reset,
    };
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    const before = dropRef.current;
    const from = dragging;
    reset();
    if (from === null || before === null) return;
    const to = dropTarget(from, before);
    if (to !== from && to >= 0 && to < count) onMove(from, to);
  }

  /** On the list itself: a drop in the gap between cards uses the line shown last. */
  function listProps() {
    if (!enabled) return {};
    return {
      onDragOver: (event: DragEvent) => {
        if (dragging !== null) event.preventDefault();
      },
      onDrop: drop,
    };
  }

  return {
    enabled,
    dragging,
    /** The drop line: before this row (or after the last when it equals the count). */
    dropBefore: dragging === null ? null : dropBefore,
    gripProps,
    rowProps,
    listProps,
  };
}
