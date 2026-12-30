import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { SOMATIC_PROTOCOLS } from '../../../data/seedData';
import { ScheduledRoutine } from '../../../types';
import {
  ExpressiveChip,
  ExpressiveIconButton,
  ExpressiveSegmentButton,
} from '../../watch/ExpressiveControls';
import {
  CurvedTimeText,
  EdgeActionButton,
  WearScrollColumn,
} from '../../watch/WearPrimitives';
import { DURATIONS } from './adaptiveContext';

export interface NewRoutineViewProps {
  timeText: string;
  defaultDuration: number;
  crownDelta: { seq: number; delta: number };
  onScrollReport: (ratio: number, hasOverflow: boolean) => void;
  onSave: (routine: Omit<ScheduledRoutine, 'id' | 'active'>) => void;
  onCancel: () => void;
  onHaptic: (color?: string) => void;
}

const ROUTINE_PRESET_NAMES = [
  'Midday Reset',
  'Evening Wind-Down',
  'Pre-Meeting Calm',
  'Deep Sleep Prep',
];
const ROUTINE_TIMES = ['7:30 AM', '12:30 PM', '5:30 PM', '8:30 PM', '10:00 PM'];
const ROUTINE_DAYS = ['Daily', 'Weekdays', 'Mon, Wed, Fri, Sun', 'Weekends'];

export const NewRoutineView: React.FC<NewRoutineViewProps> = ({
  timeText,
  defaultDuration,
  crownDelta,
  onScrollReport,
  onSave,
  onCancel,
  onHaptic,
}) => {
  const [name, setName] = useState('Midday Reset');
  const [protocolId, setProtocolId] = useState(SOMATIC_PROTOCOLS[0].id);
  const [timeLabel, setTimeLabel] = useState('12:30 PM');
  const [daysLabel, setDaysLabel] = useState('Weekdays');
  const [durationMin, setDurationMin] = useState<number>(defaultDuration);
  const [tag, setTag] = useState<ScheduledRoutine['tag']>('Restorative');

  return (
    <div className="animate-radial-reveal relative h-full w-full bg-[#121514]">
      <CurvedTimeText timeText={timeText} label="New Routine" />

      <WearScrollColumn
        crownDelta={crownDelta}
        onScrollReport={onScrollReport}
        paddingTopClass="pt-[52px]"
        paddingBottomClass="pb-[84px]"
      >
        <div className="mx-auto flex w-full max-w-[296px] flex-col gap-2.5 text-left">
          <div className="mx-auto flex w-full max-w-[224px] items-center justify-between gap-2">
            <span className="truncate text-[12px] font-bold text-[#F4F6F5]">Create Routine</span>
            <ExpressiveIconButton
              variant="outlined"
              size={38}
              ariaLabel="Cancel new routine"
              onClick={() => {
                onHaptic();
                onCancel();
              }}
            >
              <X className="h-4 w-4" />
            </ExpressiveIconButton>
          </div>

          <div className="rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-2.5">
            <label
              htmlFor="new-routine-name-input"
              className="block text-[10px] font-semibold text-[#9CA3A0]"
            >
              Routine Name
            </label>
            <input
              id="new-routine-name-input"
              data-no-swipe
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-[10px] border border-[#2E3532] bg-[#121514] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#F4F6F5] focus:border-[#63D4A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#63D4A3]/65"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {ROUTINE_PRESET_NAMES.map((preset) => (
                <ExpressiveChip
                  key={preset}
                  label={preset}
                  selected={name === preset}
                  showCheckOnSelect
                  size="xs"
                  onClick={() => {
                    onHaptic();
                    setName(preset);
                  }}
                />
              ))}
            </div>
          </div>

          <div className="rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-2.5">
            <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Somatic Sequence</p>
            <div className="mt-1.5 flex flex-col gap-1">
              {SOMATIC_PROTOCOLS.map((p) => {
                const active = protocolId === p.id;
                return (
                  <ExpressiveSegmentButton
                    key={p.id}
                    selected={active}
                    selectedBg="#152920"
                    selectedColor="#63D4A3"
                    selectedBorder="#63D4A3"
                    idleBg="#202523"
                    idleColor="#E5E9E7"
                    idleBorder="#2E3532"
                    selectedRadius="11px"
                    idleRadius="16px"
                    className="w-full justify-between gap-2 px-2.5 py-1.5 text-left text-[10.5px]"
                    onClick={() => {
                      onHaptic();
                      setProtocolId(p.id);
                    }}
                  >
                    <span className="min-w-0 truncate">{p.name}</span>
                    <span className="shrink-0 text-[9px] font-normal opacity-80">
                      {p.shortSubtitle}
                    </span>
                  </ExpressiveSegmentButton>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-[18px] border border-[#2B312F] bg-[#181C1B] p-2.5">
            <div>
              <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Schedule Time</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {ROUTINE_TIMES.map((t) => (
                  <ExpressiveChip
                    key={t}
                    label={t}
                    selected={timeLabel === t}
                    size="xs"
                    selectedSurface="#63D4A3"
                    selectedBorder="#63D4A3"
                    accentColor="#0B1A13"
                    className="font-mono"
                    onClick={() => {
                      onHaptic();
                      setTimeLabel(t);
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Days</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {ROUTINE_DAYS.map((d) => (
                  <ExpressiveChip
                    key={d}
                    label={d}
                    selected={daysLabel === d}
                    showCheckOnSelect
                    size="xs"
                    onClick={() => {
                      onHaptic();
                      setDaysLabel(d);
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="text-[9.5px] font-semibold text-[#9CA3A0]">Duration &amp; Focus</p>
              <div className="mt-1 grid grid-cols-5 gap-1">
                {DURATIONS.map((m) => (
                  <ExpressiveSegmentButton
                    key={m}
                    selected={durationMin === m}
                    selectedBg="#63D4A3"
                    selectedColor="#0B1A13"
                    selectedBorder="#63D4A3"
                    idleBg="#202523"
                    idleColor="#D1D6D4"
                    idleBorder="#2E3532"
                    selectedRadius="9px"
                    idleRadius="999px"
                    className="py-1 font-mono text-[9.5px]"
                    onClick={() => {
                      onHaptic();
                      setDurationMin(m);
                    }}
                  >
                    {`${m}m`}
                  </ExpressiveSegmentButton>
                ))}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {(['Restorative', 'Grounding', 'De-escalation', 'Focus'] as const).map((t) => (
                  <ExpressiveChip
                    key={t}
                    label={t}
                    selected={tag === t}
                    showCheckOnSelect
                    size="xs"
                    onClick={() => {
                      onHaptic();
                      setTag(t);
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </WearScrollColumn>

      <EdgeActionButton
        onClick={() => {
          if (!name.trim()) return;
          onHaptic();
          onSave({
            name: name.trim(),
            protocolId,
            timeLabel,
            daysLabel,
            durationMin,
            tag,
          });
        }}
        disabled={!name.trim()}
        label="Save Routine"
        icon={<Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        variant="emerald"
      />
    </div>
  );
};
