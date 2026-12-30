import React, { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, Volume2 } from 'lucide-react';
import {
  setSanctuaryVolume,
  startSanctuaryAudio,
  stopSanctuaryAudio,
} from '../../utils/audioHaptics';
import { ExpressiveIconButton } from './ExpressiveControls';

export interface SanctuaryAudioBarProps {
  autoPlay?: boolean;
  audioEnabled?: boolean;
  compact?: boolean;
  onHaptic: (color?: string) => void;
}

export const SanctuaryAudioBar: React.FC<SanctuaryAudioBarProps> = ({
  autoPlay = false,
  audioEnabled = true,
  compact = false,
  onHaptic,
}) => {
  const [playing, setPlaying] = useState(autoPlay && audioEnabled);
  const [volume, setVolume] = useState(0.68);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  useEffect(() => {
    if (!audioEnabled) {
      setPlaying(false);
    }
  }, [audioEnabled]);

  useEffect(() => {
    if (playing) {
      startSanctuaryAudio(volumeRef.current);
    } else {
      stopSanctuaryAudio();
    }
    return () => {
      stopSanctuaryAudio();
    };
  }, [playing]);

  useEffect(() => {
    if (playing) {
      setSanctuaryVolume(volume);
    }
  }, [volume, playing]);

  return (
    <div
      data-no-swipe
      className={`flex w-full items-center justify-between gap-2 rounded-[14px] border border-[#2B312F] bg-[#161A19] ${
        compact ? 'px-2 py-1.5' : 'px-2.5 py-2'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <ExpressiveIconButton
          variant="tonal"
          toggled={playing}
          size={compact ? 38 : 40}
          onClick={() => {
            onHaptic();
            setPlaying((p) => !p);
          }}
          ariaLabel={playing ? 'Pause Soothing Sanctuary audio' : 'Play Soothing Sanctuary audio'}
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
        </ExpressiveIconButton>

        <div className="min-w-0 text-left">
          <div className="flex items-center gap-1">
            <Music aria-hidden="true" className="h-3 w-3 shrink-0 text-[#63D4A3]" />
            <span className="truncate text-[10.5px] font-semibold text-[#F4F6F5]">
              Soothing Sanctuary
            </span>
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
                playing ? 'bg-[#63D4A3]' : 'bg-[#4E5754]'
              }`}
            />
          </div>
          <p className="truncate text-[10px] text-[#9CA3A0]">
            {compact
              ? `Sanctuary · ${playing ? 'Playing' : 'Paused'}`
              : `Piano & Harp · ${playing ? 'Playing' : 'Paused'}`}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Volume2 aria-hidden="true" className="h-3.5 w-3.5 text-[#63D4A3]" />
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          aria-label="Sanctuary audio volume"
          aria-valuetext={`${Math.round(volume * 100)} percent`}
          className={`studio-slider min-h-[36px] cursor-pointer py-2 ${compact ? 'w-14' : 'w-16'}`}
        />
      </div>
    </div>
  );
};
