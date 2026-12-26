// Voz en español con guarda: si speechSynthesis no existe (o el navegador
// exige gesto del usuario), simplemente no suena y el texto queda en el feed.
let lastSpokenAt = 0;

export function speakSpanish(text: string, enabled: boolean, priority = 3): boolean {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const now = Date.now();
  // Cooldown de voz: mínimo 4s entre frases salvo prioridad máxima.
  if (priority < 5 && now - lastSpokenAt < 4000) return false;
  try {
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'es-ES';
    utter.rate = 1.05;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('es'));
    if (voice) utter.voice = voice;
    if (priority >= 5) window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
    lastSpokenAt = now;
    return true;
  } catch {
    return false;
  }
}
