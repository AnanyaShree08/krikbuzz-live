import { useRef, useState, useEffect } from "react";
type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: () => void;
};
type Constructor = new () => Recognition;
export function Voice({ onText, disabled }: { onText: (text: string) => void; disabled: boolean }) {
  const browser = window as Window & {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  };
  const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const active = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(
    () => () => {
      const engine = active.current;
      active.current = null;
      engine?.abort();
    },
    [],
  );
  if (!Engine) return null;
  function toggle() {
    if (active.current) {
      const engine = active.current;
      active.current = null;
      engine.abort();
      setListening(false);
      setNotice("");
      return;
    }
    if (!Engine) return;
    const engine = new Engine();
    active.current = engine;
    engine.lang = "en-IN";
    engine.onresult = (e) => {
      if (active.current !== engine) return;
      const transcript = e.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onText(transcript.slice(0, 200));
        setNotice("Review the question, then press Ask.");
      }
    };
    engine.onerror = () => {
      if (active.current === engine) {
        setNotice("Voice unavailable. Type your question instead.");
        active.current = null;
        setListening(false);
      }
    };
    engine.onend = () => {
      if (active.current === engine) {
        active.current = null;
        setListening(false);
      }
    };
    setNotice("");
    setListening(true);
    try {
      engine.start();
    } catch {
      engine.onerror();
    }
  }
  return (
    <div className="voice">
      <button
        type="button"
        className="light"
        disabled={disabled && !listening}
        aria-pressed={listening}
        onClick={toggle}
      >
        {listening ? "Cancel listening" : "Use voice"}
      </button>
      <small role="status">{listening ? "Listening…" : notice}</small>
    </div>
  );
}
