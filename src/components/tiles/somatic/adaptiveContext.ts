import { RulerQuadrant, ScheduledRoutine } from '../../../types';

// Exact 5 duration presets shown in the companion smartphone Routines screen
export const DURATIONS = [1, 2, 3, 5, 8] as const;

export interface ActiveCheckInContext {
  accent: string;
  surface: string;
  border: string;
  headline: string;
  body: string;
  preferredTag: ScheduledRoutine['tag'];
  highlightGratitude: boolean;
  highlightPanic: boolean;
}

export function getAdaptiveContext(quadrant: RulerQuadrant): ActiveCheckInContext {
  switch (quadrant) {
    case 'blue':
      return {
        accent: '#93BBE0',
        surface: '#161F27',
        border: '#2B4359',
        headline: 'Restorative & low-friction routines prioritized',
        body: 'Gentle pacing, Reset Duration controls, and a low-friction Gratitude Capture prompt are highlighted to support low energy without pressure.',
        preferredTag: 'Restorative',
        highlightGratitude: true,
        highlightPanic: false,
      };
    case 'red':
      return {
        accent: '#E89B8C',
        surface: '#241918',
        border: '#5A342E',
        headline: 'De-escalation & slow exhale prioritized',
        body: 'Voice Panic Anchor and parasympathetic exhale sequences are highlighted to gently lower autonomic arousal right away.',
        preferredTag: 'De-escalation',
        highlightGratitude: false,
        highlightPanic: true,
      };
    case 'yellow':
      return {
        accent: '#E8C96D',
        surface: '#231F14',
        border: '#524622',
        headline: 'Steady focus & gratitude anchor prioritized',
        body: 'Coherent pacing and a quick Gratitude Capture are highlighted to channel positive momentum without burnout.',
        preferredTag: 'Focus',
        highlightGratitude: true,
        highlightPanic: false,
      };
    case 'green':
    default:
      return {
        accent: '#8FD8B5',
        surface: '#15221C',
        border: '#2A4D3D',
        headline: 'Restorative balance & resonance prioritized',
        body: 'Gentle pacing, Reset Duration controls, and Gratitude Capture are highlighted to protect your calm baseline.',
        preferredTag: 'Grounding',
        highlightGratitude: true,
        highlightPanic: false,
      };
  }
}
