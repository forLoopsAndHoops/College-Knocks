import { EventType } from '../types/type';

export interface EventTypeConfig {
  colors: [string, string, ...string[]];
  emojis: string;
  label: string;
  borderColor?: string;
}

export const eventTypeBadgeProps: Record<string, EventTypeConfig> = {
  'Dorm Party': {
    colors: ['orange','lightgreen'],
    emojis: '🏠🎉',
    label: 'Dorm Party',
    borderColor: 'orange',
  },
  'Chill Sesh': {
    colors: ['lightblue', 'orange'],
    emojis: '🎮🍃',
    label: 'Chill Sesh',
    borderColor: 'pink',
  },
  'Party': {
    colors: ['purple', 'red',],
    emojis: '🎊🎈',
    label: 'Party',
    borderColor: 'purple',
  },
  'Live Music': {
    colors: ['#8A2BE2', '#FF00FF', '#1E90FF'],
    emojis: '🪕🎤🎵',
    label: 'Live Music',
    borderColor: '#8A2BE2',
  },
  'On-campus Club': {
    colors: ['white', 'brown', 'white'],
    emojis: '🏫🎓',
    label: 'On-campus Club',
    borderColor: 'white',
  },
  'Greek Life': {
    colors: ['gold', 'silver', '#87CEFA'],
    emojis: '🏛️🧑‍🎓',
    label: 'Greek Life',
    borderColor: 'lightblue',    
  },
  'Fundraiser': {
    colors: ['blue', 'lightblue', 'blue'],
    emojis: '💝',
    label: 'Fundraiser',
    borderColor: 'blue',
  },
  'Food': {
    colors: ['red', 'yellow'],
    emojis: '🍔',
    label: 'Food',
    borderColor: 'red',
  },
  'Misc': {
    colors: ['#bdc3c7', '#2c3e50', 'black'],
    emojis: '🎲',
    label: 'Misc',
    borderColor: 'black',
  },
};
