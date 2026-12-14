/** Bloqueia o zoom da página sem interromper os controles próprios do canvas. */
export function installPageZoomGuard(target: EventTarget = document) {
  const key = (event: Event) => {
    const keyboard = event as KeyboardEvent
    if ((keyboard.ctrlKey || keyboard.metaKey) &&
      (['+', '-', '=', '_'].includes(keyboard.key) || ['NumpadAdd', 'NumpadSubtract'].includes(keyboard.code))) {
      keyboard.preventDefault()
    }
    // Ctrl+0 permanece disponível para restaurar um zoom salvo anteriormente.
  }
  const wheel = (event: Event) => {
    const wheelEvent = event as WheelEvent
    if (wheelEvent.ctrlKey || wheelEvent.metaKey) wheelEvent.preventDefault()
  }
  const gesture = (event: Event) => event.preventDefault()
  target.addEventListener('keydown', key, true)
  target.addEventListener('wheel', wheel, { capture: true, passive: false })
  target.addEventListener('gesturestart', gesture, { passive: false })
  target.addEventListener('gesturechange', gesture, { passive: false })
  return () => {
    target.removeEventListener('keydown', key, { capture: true })
    target.removeEventListener('wheel', wheel, { capture: true })
    target.removeEventListener('gesturestart', gesture)
    target.removeEventListener('gesturechange', gesture)
  }
}
