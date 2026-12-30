import React, { useEffect, useRef, useState } from 'react';
import { Check, Mic, X } from 'lucide-react';
import { GRATITUDE_QUICK_CHIPS, SIMULATED_VOICE_GRATITUDES } from '../../../data/seedData';
import { playConfirmChime, stopSanctuaryAudio } from '../../../utils/audioHaptics';
import { ExpressiveChip, ExpressiveIconButton } from '../../watch/ExpressiveControls';
import { SanctuaryAudioBar } from '../../watch/SanctuaryAudioBar';
import {
  CurvedTimeText,
  EdgeActionButton,
  WearScrollColumn,
} from '../../watch/WearPrimitives';

export interface GratitudeCaptureViewProps {
  timeText: string;
  activeEmotion: string;
  durationMin: number;
  audioEnabled: boolean;
  crownDelta: { seq: number; delta: number };
  onScrollReport: (ratio: number, hasOverflow: boolean) => void;
  onSave: (text: string, tag: string) => void;
  onBack: () => void;
  onHaptic: (color?: string) => void;
}

export const GratitudeCaptureView: React.FC<GratitudeCaptureViewProps> = ({
  timeText,
  activeEmotion,
  durationMin,
  audioEnabled,
  crownDelta,
  onScrollReport,
  onSave,
  onBack,
  onHaptic,
}) => {
  const [text, setText] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('Quiet Moment');
  const [listening, setListening] = useState(false);
  const [promptIdx, setPromptIdx] = useState(0);
  const micTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (micTimerRef.current) window.clearTimeout(micTimerRef.current);
      stopSanctuaryAudio();
    };
  }, []);

  const isReplaceableTemplate = (val: string) => {
    const t = val.trim();
    if (!t) return true;
    return (
      GRATITUDE_QUICK_CHIPS.some(
        (c) => t === `Grateful for a steady moment of ${c.toLowerCase()} today.`
      ) || SIMULATED_VOICE_GRATITUDES.some((v) => t === v.text)
    );
  };

  const handleMicTap = () => {
    onHaptic();
    if (listening) {
      if (micTimerRef.current) window.clearTimeout(micTimerRef.current);
      setListening(false);
      return;
    }
    setListening(true);
    micTimerRef.current = window.setTimeout(() => {
      micTimerRef.current = null;
      const sample = SIMULATED_VOICE_GRATITUDES[promptIdx % SIMULATED_VOICE_GRATITUDES.length];
      setText((prev) =>
        isReplaceableTemplate(prev) ? sample.text : `${prev.trim()} — ${sample.text}`
      );
      setSelectedTag(sample.tag);
      setPromptIdx((i) => i + 1);
      setListening(false);
      playConfirmChime(audioEnabled);
    }, 1100);
  };

  const handleSave = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onHaptic();
    playConfirmChime(audioEnabled);
    onSave(trimmed, selectedTag);
  };

  return (
    <div className="animate-radial-reveal relative h-full w-full bg-[#121514]">
      <CurvedTimeText timeText={timeText} label="Gratitude" />

      <WearScrollColumn
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        paddingTopClass="pt-[52px]"
        paddingBottomClass="pb-[76px]"
      >
        <div className="mx-auto flex w-full max-w-[292px] flex-col gap-2 text-left">
          {/* Circular-safe centered header */}
          <div className="mx-auto flex w-full max-w-[224px] items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-mono text-[10px] text-[#9CA3A0] tabular-nums">
                {`For ${activeEmotion} · ${durationMin} min`}
              </p>
              <h3 className="truncate text-[13.5px] font-bold text-[#F4F6F5]">Gratitude Capture</h3>
            </div>
            <ExpressiveIconButton
              variant="outlined"
              size={38}
              ariaLabel="Close Gratitude Capture"
              onClick={() => {
                onHaptic();
                onBack();
              }}
            >
              <X className="h-4 w-4" />
            </ExpressiveIconButton>
          </div>

          <SanctuaryAudioBar
            autoPlay={audioEnabled}
            audioEnabled={audioEnabled}
            compact
            onHaptic={onHaptic}
          />

          <p className="px-0.5 text-[10px] leading-snug text-[#D1D6D4]">
            Capture one concrete moment, person, or steady anchor from today. Saving adds a
            Grateful entry directly to your Mood Log.
          </p>

          <textarea
            id="gratitude-note-input"
            aria-label="Gratitude note"
            data-no-swipe
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Today I'm grateful for..."
            className="w-full resize-none rounded-[16px] border border-[#2E3532] bg-[#0F1211] p-2 text-[11.5px] leading-snug text-[#F4F6F5] placeholder-[#7B8480] focus:border-[#63D4A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/65"
          />

          <div className="flex items-center justify-between gap-2">
            <ExpressiveChip
              label={listening ? 'Listening…' : 'Voice Note'}
              selected={listening}
              size="sm"
              icon={<Mic className="h-3 w-3 text-[#63D4A3]" />}
              onClick={handleMicTap}
            />
            <span className="text-[9.5px] text-[#9CA3A0]">or tap anchor:</span>
          </div>

          <div className="mx-auto flex w-full max-w-[266px] flex-wrap justify-center gap-1">
            {GRATITUDE_QUICK_CHIPS.map((chip) => {
              const isSelected = selectedTag === chip && text.length > 0;
              return (
                <ExpressiveChip
                  key={chip}
                  label={chip}
                  selected={isSelected}
                  showCheckOnSelect
                  size="xs"
                  onClick={() => {
                    onHaptic();
                    setSelectedTag(chip);
                    setText((prev) =>
                      isReplaceableTemplate(prev)
                        ? `Grateful for a steady moment of ${chip.toLowerCase()} today.`
                        : prev
                    );
                  }}
                />
              );
            })}
          </div>
        </div>
      </WearScrollColumn>

      <EdgeActionButton
        onClick={handleSave}
        disabled={text.trim().length === 0}
        label="Save Gratitude to Log"
        icon={<Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        variant="emerald"
      />
    </div>
  );
};
