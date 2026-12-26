import React, { useEffect, useRef } from "react";

interface WaveformCanvasProps {
  waveform: number[];
  progress: number; // 0..1
  accentColor?: string;
  onSeek: (ratio: number) => void;
}

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  waveform,
  progress,
  accentColor,
  onSeek,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const barColor =
      accentColor || styles.getPropertyValue("--vs-accent").trim() || "#2DD4BF";
    const activeColor =
      styles.getPropertyValue("--vs-secondary").trim() || "#7DF7E7";
    const textColor =
      styles.getPropertyValue("--vs-text").trim() || "#E6F0F3";

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const midY = h / 2;

    ctx.clearRect(0, 0, w, h);

    const bars = waveform.length > 0 ? waveform : Array(120).fill(0.03);
    const step = w / bars.length;
    const barWidth = Math.max(1.5, Math.min(3, step * 0.42));

    for (let i = 0; i < bars.length; i++) {
      const amp = Math.max(0.025, Math.min(1, bars[i]));
      const barH = Math.max(2, amp * (h * 0.84));
      const x = i * step + (step - barWidth) / 2;
      const ratio = i / Math.max(1, bars.length - 1);

      ctx.globalAlpha = ratio <= progress && progress > 0 ? 1 : amp < 0.06 ? 0.45 : 0.92;
      ctx.fillStyle = ratio <= progress && progress > 0 ? activeColor : barColor;
      ctx.fillRect(x, midY - barH / 2, barWidth, barH);
    }

    ctx.globalAlpha = 1;
    if (progress > 0 && progress <= 1) {
      const px = Math.round(progress * w);
      ctx.fillStyle = textColor;
      ctx.fillRect(px, 0, 1.5, h);
    }
  }, [waveform, progress, accentColor]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      className="h-[116px] w-full cursor-pointer border border-vs-border bg-vs-input"
      title="Click waveform to seek"
    />
  );
};
