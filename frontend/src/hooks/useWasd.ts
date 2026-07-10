import { useEffect, useRef } from "react";

/**
 * Set de teclas presionadas (por `event.code`), actualizado fuera de React —
 * el movimiento se lee cada frame en useFrame sin re-renders.
 */
export function usePressedKeys() {
  const pressed = useRef<Set<string>>(new Set());

  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      pressed.current.add(event.code);
    };
    const onUp = (event: KeyboardEvent) => {
      pressed.current.delete(event.code);
    };
    const onBlur = () => {
      pressed.current.clear();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  return pressed;
}
